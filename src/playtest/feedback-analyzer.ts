import { parseDecimalQ, transform } from "../core/coords.ts";
import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { validate } from "../core/registry.ts";
import type {
  Bytes,
  Ctx,
  Doc,
  Inputs,
  J,
  Limits,
  Patch,
  Q,
  Run,
  Telemetry,
  V,
  Verified,
} from "../core/types.ts";

const IDENTITY_POSE = {
  anchor: [
    [0n, 1n],
    [0n, 1n],
    [0n, 1n],
  ] as V,
  yaw: [0n, 1n] as Q,
  scale: [1n, 1n] as Q,
};

function numToQ(n: number): Q {
  if (!Number.isFinite(n)) return [0n, 1n];
  return parseDecimalQ(String(n));
}

function qToNum(q: Q): number {
  const n = Number(q[0]) / Number(q[1]);
  return Object.is(n, -0) ? 0 : Number(n.toPrecision(7));
}

function wToP(x: number, y: number, z: number, ctx: Ctx): { x: number; y: number; z: number } {
  const p = transform([numToQ(x), numToQ(y), numToQ(z)], "W", "P", IDENTITY_POSE, ctx);
  return { x: qToNum(p[0]), y: qToNum(p[1]), z: qToNum(p[2]) };
}

function unescapePointerToken(tok: string): string {
  return tok.replace(/~1/g, "/").replace(/~0/g, "~");
}

function getAtPointer(root: J, pointer: string): { found: boolean; value: J } {
  if (pointer === "") return { found: true, value: root };
  if (!pointer.startsWith("/")) return { found: false, value: null };
  const tokens = pointer.slice(1).split("/").map(unescapePointerToken);
  let cur: J = root;
  for (const tok of tokens) {
    if (cur === null || typeof cur !== "object") return { found: false, value: null };
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(tok)) return { found: false, value: null };
      const idx = Number.parseInt(tok, 10);
      if (idx < 0 || idx >= cur.length) return { found: false, value: null };
      cur = cur[idx] as J;
    } else {
      const rec = cur as Readonly<Record<string, J>>;
      if (!Object.prototype.hasOwnProperty.call(rec, tok)) return { found: false, value: null };
      cur = rec[tok] as J;
    }
  }
  return { found: true, value: cur };
}

function opForProp(obj: Readonly<Record<string, J>>, prop: string): "add" | "replace" {
  return Object.prototype.hasOwnProperty.call(obj, prop) ? "replace" : "add";
}

function roundNum(n: number): number {
  const r = Number(n.toFixed(6));
  return Object.is(r, -0) ? 0 : r;
}

export type FeedbackCode =
  | "PLAYTEST_NAVMESH_FAILURE"
  | "PLAYTEST_HAZARD_BOX_HIT"
  | "PLAYTEST_UNPLANNED_AGGRO"
  | "PLAYTEST_BOSS_UNREACHABLE"
  | "PLAYTEST_DOOR_BLOCK";

const DEFAULT_LIMITS: Limits = {
  jsonBytes: 16 * 1024 * 1024,
  depth: 64,
  tiles: 4096,
  entities: 65536,
  visits: 65536,
  states: 65536,
  files: 4096,
  memberBytes: 64 * 1024 * 1024,
  expandedBytes: 256 * 1024 * 1024,
  pixels: 16 * 1024 * 1024,
  envelopeBytes: 16 * 1024 * 1024,
  workers: 4,
  cacheBytes: 64 * 1024 * 1024,
};

function asRec(v: unknown): Readonly<Record<string, J>> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Readonly<Record<string, J>>)
    : null;
}

function asStr(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function asNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function toIdToken(raw: string, fallback: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^[^a-z]+/, "")
    .slice(0, 63);
  return /^[a-z][a-z0-9-]{0,62}$/.test(s) ? s : fallback;
}

function wrapParsed(value: J, limits: Limits) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return parse(bytes, limits);
}

/**
 * Verify raw telemetry bytes against an expected SHA-256 digest BEFORE parsing.
 * Rejects stale or tampered telemetry bytes immediately.
 */
export function verifyTelemetryBytes(raw: Bytes, expectedSha256: string): void {
  const actual = sha256(raw);
  if (actual !== expectedSha256) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_STALE_DIGEST",
      stage: "playtest",
      message: `Telemetry SHA-256 mismatch: expected ${expectedSha256}, observed ${actual}.`,
      path: "/reports/telemetrySha256",
      span: null,
      profile: null,
      expected: expectedSha256,
      observed: actual,
      retryable: false,
    });
  }
}

type FindingAccum = {
  code: FeedbackCode;
  severity: "error" | "warning" | "info";
  status: "open" | "unresolved" | "accepted" | "deferred";
  planPointer: string;
  blueprintPointer?: string;
  candidatePointers: string[];
  objectIds: Set<string>;
  eventIds: Set<string>;
  evidenceIds: Set<string>;
  attribution: "observed" | "inferred" | "unresolved";
  reviewOwner: string;
  suggestion: string;
  patchOps: readonly { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[];
  recheckIds: readonly string[];
};

function compareFindings(a: FindingAccum, b: FindingAccum): number {
  if (a.planPointer !== b.planPointer) return a.planPointer < b.planPointer ? -1 : 1;
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  const ao = [...a.objectIds].sort().join(",");
  const bo = [...b.objectIds].sort().join(",");
  if (ao !== bo) return ao < bo ? -1 : 1;
  return 0;
}

export function analyze(
  v: Verified,
  i: Inputs,
  r: Run,
  t: Telemetry,
  rawTelemetryBytes?: Bytes,
): { feedback: Doc<"v1/playtest-feedback">; patches: Patch } {
  const limits = i.ctx.limits ?? DEFAULT_LIMITS;

  // Validate run and telemetry contracts
  validate("v1/playtest-run-manifest", wrapParsed(r, limits));
  const reportsRecPre = asRec(r["reports"]) ?? {};
  const expectedTelSha = asStr(reportsRecPre["telemetrySha256"]);
  if (rawTelemetryBytes !== undefined && expectedTelSha !== null) {
    verifyTelemetryBytes(rawTelemetryBytes, expectedTelSha);
  }
  validate("v1/playtest-telemetry", wrapParsed(t, limits));

  const rSubj = asRec(r["subject"])!;
  const tSubj = asRec(t["subject"])!;

  // Verify run/bundle/telemetry identity alignment (reject stale telemetry)
  if (rSubj["bundleManifestSha256"] !== v.receipt.manifestSha256) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_MANIFEST_MISMATCH",
      stage: "playtest",
      message: "Run manifest bundleManifestSha256 does not match verified receipt.",
      path: "/subject/bundleManifestSha256",
      span: null,
      profile: null,
      expected: v.receipt.manifestSha256,
      observed: rSubj["bundleManifestSha256"] ?? null,
      retryable: false,
    });
  }
  if (rSubj["bundleId"] !== v.manifest.bundleId) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_BUNDLE_MISMATCH",
      stage: "playtest",
      message: "Run manifest bundleId does not match verified bundle manifest.",
      path: "/subject/bundleId",
      span: null,
      profile: null,
      expected: v.manifest.bundleId,
      observed: rSubj["bundleId"] ?? null,
      retryable: false,
    });
  }
  if (
    rSubj["blueprintSha256"] !== v.manifest.subject.blueprintSha256 ||
    rSubj["blueprintSha256"] !== i.source.raw
  ) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_SUBJECT_MISMATCH",
      stage: "playtest",
      message: "Run manifest subject.blueprintSha256 does not match verified manifest / blueprint source digest.",
      path: "/subject/blueprintSha256",
      span: null,
      profile: null,
      expected: v.manifest.subject.blueprintSha256,
      observed: rSubj["blueprintSha256"] ?? null,
      retryable: false,
    });
  }
  if (rSubj["targetProfileId"] !== v.manifest.subject.targetProfileId) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_SUBJECT_MISMATCH",
      stage: "playtest",
      message: "Run manifest subject.targetProfileId does not match verified manifest.",
      path: "/subject/targetProfileId",
      span: null,
      profile: null,
      expected: v.manifest.subject.targetProfileId,
      observed: rSubj["targetProfileId"] ?? null,
      retryable: false,
    });
  }
  if (rSubj["targetProfileSha256"] !== v.manifest.subject.targetProfileSha256) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_SUBJECT_MISMATCH",
      stage: "playtest",
      message: "Run manifest subject.targetProfileSha256 does not match verified manifest.",
      path: "/subject/targetProfileSha256",
      span: null,
      profile: null,
      expected: v.manifest.subject.targetProfileSha256,
      observed: rSubj["targetProfileSha256"] ?? null,
      retryable: false,
    });
  }
  if (v.manifest.playtest) {
    if (rSubj["planPath"] !== v.manifest.playtest.planPath) {
      throw new HmdError({
        exit: 2,
        code: "TELEMETRY_SUBJECT_MISMATCH",
        stage: "playtest",
        message: "Run manifest subject.planPath does not match verified manifest playtest.planPath.",
        path: "/subject/planPath",
        span: null,
        profile: null,
        expected: v.manifest.playtest.planPath,
        observed: rSubj["planPath"] ?? null,
        retryable: false,
      });
    }
    if (rSubj["planName"] !== v.manifest.playtest.planName) {
      throw new HmdError({
        exit: 2,
        code: "TELEMETRY_SUBJECT_MISMATCH",
        stage: "playtest",
        message: "Run manifest subject.planName does not match verified manifest playtest.planName.",
        path: "/subject/planName",
        span: null,
        profile: null,
        expected: v.manifest.playtest.planName,
        observed: rSubj["planName"] ?? null,
        retryable: false,
      });
    }
    const planMember = v.members.find((m) => m.path === v.manifest.playtest!.planPath);
    if (planMember && rSubj["planSha256"] !== planMember.sha256) {
      throw new HmdError({
        exit: 2,
        code: "TELEMETRY_SUBJECT_MISMATCH",
        stage: "playtest",
        message: "Run manifest subject.planSha256 does not match verified plan member digest.",
        path: "/subject/planSha256",
        span: null,
        profile: null,
        expected: planMember.sha256,
        observed: rSubj["planSha256"] ?? null,
        retryable: false,
      });
    }
  }
  if (t["runId"] !== r["runId"]) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_RUN_ID_MISMATCH",
      stage: "playtest",
      message: "Telemetry runId does not match run manifest runId.",
      path: "/runId",
      span: null,
      profile: null,
      expected: r["runId"] ?? null,
      observed: t["runId"] ?? null,
      retryable: false,
    });
  }
  if (t["evidenceMode"] !== r["evidenceMode"]) {
    throw new HmdError({
      exit: 2,
      code: "TELEMETRY_EVIDENCE_MODE_MISMATCH",
      stage: "playtest",
      message: "Telemetry evidenceMode does not match run manifest evidenceMode.",
      path: "/evidenceMode",
      span: null,
      profile: null,
      expected: r["evidenceMode"] ?? null,
      observed: t["evidenceMode"] ?? null,
      retryable: false,
    });
  }
  const subjectKeys = [
    "bundleId",
    "bundleManifestSha256",
    "blueprintSha256",
    "targetProfileId",
    "targetProfileSha256",
    "planPath",
    "planName",
    "planVersion",
    "planSha256",
  ] as const;
  for (const k of subjectKeys) {
    if (tSubj[k] !== rSubj[k]) {
      throw new HmdError({
        exit: 2,
        code: "TELEMETRY_SUBJECT_MISMATCH",
        stage: "playtest",
        message: `Telemetry subject.${k} does not match run manifest subject.${k}.`,
        path: `/subject/${k}`,
        span: null,
        profile: null,
        expected: rSubj[k] ?? null,
        observed: tSubj[k] ?? null,
        retryable: false,
      });
    }
  }

  const coverage = asRec(t["coverage"])!;
  const hasCoverageAmbiguity =
    (asNum(coverage["sequenceGaps"]) ?? 0) > 0 ||
    (asNum(coverage["resets"]) ?? 0) > 0 ||
    coverage["stalePartyView"] === true ||
    coverage["droppedObservations"] === true;

  const eventsRaw = Array.isArray(t["events"]) ? t["events"] : [];
  const seenEventIds = new Set<string>();
  let prevElapsed = -1;
  for (let idx = 0; idx < eventsRaw.length; idx++) {
    const ev = asRec(eventsRaw[idx]);
    if (!ev) continue;
    const eid = asStr(ev["eventId"]) ?? "";
    if (seenEventIds.has(eid)) {
      throw new HmdError({
        exit: 2,
        code: "TELEMETRY_DUPLICATE_EVENT_ID",
        stage: "playtest",
        message: `Duplicate eventId "${eid}" in telemetry.`,
        path: `/events/${idx}/eventId`,
        span: null,
        profile: null,
        expected: "unique eventId",
        observed: eid,
        retryable: false,
      });
    }
    seenEventIds.add(eid);
    const elapsed = asNum(ev["elapsedMs"]) ?? 0;
    if (elapsed < prevElapsed) {
      throw new HmdError({
        exit: 2,
        code: "TELEMETRY_NON_MONOTONIC_TIME",
        stage: "playtest",
        message: `Event "${eid}" elapsedMs ${elapsed} precedes previous ${prevElapsed}.`,
        path: `/events/${idx}/elapsedMs`,
        span: null,
        profile: null,
        expected: `>= ${prevElapsed}`,
        observed: elapsed,
        retryable: false,
      });
    }
    prevElapsed = elapsed;
  }

  // Index manifest playtest bindings by planPointer
  const bindingMap = new Map<string, readonly { readonly planPointer: string; readonly blueprintPointer: string; readonly objectId: string }[]>();
  for (const b of v.manifest.playtest?.bindings ?? []) {
    const list = bindingMap.get(b.planPointer) ?? [];
    bindingMap.set(b.planPointer, [...list, b]);
  }

  // Track specific diagnoses per planPointer so door/boss take priority over generic navmesh
  const specificNavPointers = new Set<string>();
  for (const evRaw of eventsRaw) {
    const ev = asRec(evRaw);
    if (!ev) continue;
    const ptr = asStr(ev["planPointer"]) ?? "/legs/0/to";
    const kind = asStr(ev["kind"]);
    const payload = asRec(ev["payload"]) ?? {};
    const state = asStr(payload["state"]);
    if (kind === "object" && payload["locked"] === true && state !== null && state !== "" && state !== "unknown") {
      specificNavPointers.add(ptr);
    } else if (
      kind === "navigation" &&
      (payload["result"] === "no_path" || payload["result"] === "partial") &&
      (ptr.includes("/boss") || ptr.endsWith("/boss"))
    ) {
      specificNavPointers.add(ptr);
    }
  }

  const grouped = new Map<string, FindingAccum>();
  const addFinding = (
    code: FeedbackCode,
    planPointer: string,
    eventId: string,
    evidenceId: string,
    suggestion: string,
    patchOps: readonly { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[],
    recheckIds: readonly string[],
    reviewOwner: string,
    objectHint?: string,
  ): void => {
    const matches = bindingMap.get(planPointer) ?? [];
    const competing = matches.length > 1;
    const ambiguous = hasCoverageAmbiguity || competing;
    const singleBinding = matches.length === 1 ? matches[0] : undefined;
    const objectId = singleBinding
      ? toIdToken(singleBinding.objectId, "unknown-obj")
      : toIdToken(objectHint ?? "unresolved-obj", "unresolved-obj");
    const bpPtr = singleBinding?.blueprintPointer;

    const groupKey = `${code}|${planPointer}|${objectId}`;
    let acc = grouped.get(groupKey);
    if (!acc) {
      acc = {
        code,
        severity: ambiguous ? "warning" : "error",
        status: ambiguous ? "unresolved" : "open",
        planPointer,
        ...(bpPtr && !ambiguous ? { blueprintPointer: bpPtr } : {}),
        candidatePointers: competing ? matches.map((m) => m.blueprintPointer).sort() : [],
        objectIds: new Set(singleBinding ? [objectId] : objectHint ? [objectId] : []),
        eventIds: new Set(),
        evidenceIds: new Set(),
        attribution: ambiguous ? "unresolved" : singleBinding ? "observed" : "inferred",
        reviewOwner,
        suggestion: suggestion.slice(0, 600),
        patchOps: ambiguous ? [] : patchOps,
        recheckIds,
      };
      grouped.set(groupKey, acc);
    }
    acc.eventIds.add(eventId);
    acc.evidenceIds.add(evidenceId);
  };

  const bpJson = i.blueprint as unknown as J;

  for (const evRaw of eventsRaw) {
    const ev = asRec(evRaw);
    if (!ev) continue;
    const eventId = asStr(ev["eventId"]) ?? "ev-0";
    const evidenceId = asStr(ev["evidenceId"]) ?? "evi-0";
    const kind = asStr(ev["kind"]);
    const planPointer = asStr(ev["planPointer"]) ?? "/legs/0/to";
    const payload = asRec(ev["payload"]) ?? {};
    const legIdx = asNum(ev["legIndex"]) ?? 0;

    if (kind === "object") {
      const state = asStr(payload["state"]);
      const locked = payload["locked"] === true;
      // Require an explicit known state (missing, null, empty, or "unknown" never implies a locked door)
      if (locked && state !== null && state !== "" && state !== "unknown") {
        const objEntry = asNum(payload["objectEntry"]) ?? 0;
        const spawnId = asNum(payload["spawnId"]) ?? 0;
        const bpPtr = bindingMap.get(planPointer)?.[0]?.blueprintPointer ?? `/legs/${legIdx}`;
        const cur = getAtPointer(bpJson, bpPtr);
        const curObj = cur.found ? asRec(cur.value) : null;
        const ops: { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[] =
          curObj
            ? [
                { op: "test", path: bpPtr, value: curObj },
                { op: opForProp(curObj, "requires"), path: `${bpPtr}/requires`, value: [`encounter-${legIdx}`] },
              ]
            : [];
        addFinding(
          "PLAYTEST_DOOR_BLOCK",
          planPointer,
          eventId,
          evidenceId,
          `Door/object entry ${objEntry} (spawn ${spawnId}) remained locked (state=${state}) after required transition. Update prerequisite edge to the intended encounter and replay defeat/wipe/reset.`,
          ops,
          ["PT-04", "PT-05"],
          "architect",
          `door-${objEntry}`,
        );
      }
      continue;
    }

    if (kind === "navigation") {
      const result = asStr(payload["result"]);
      const remaining = asNum(payload["remainingYards"]) ?? 0;
      const isFail = result === "no_path" || (result === "partial" && remaining > 0);
      if (!isFail) continue;

      const goal = asRec(payload["goal"]) ?? { x: 0, y: 0, z: 0 };
      const gx = asNum(goal["x"]) ?? 0;
      const gy = asNum(goal["y"]) ?? 0;
      const gz = asNum(goal["z"]) ?? 0;
      const pGoal = wToP(gx, gy, gz, i.ctx);

      if (planPointer.includes("/boss")) {
        const bpPtr = bindingMap.get(planPointer)?.[0]?.blueprintPointer ?? `/encounters/${legIdx}`;
        const cur = getAtPointer(bpJson, bpPtr);
        const curObj = cur.found ? asRec(cur.value) : null;
        const ops: { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[] =
          curObj
            ? [
                { op: "test", path: bpPtr, value: curObj },
                { op: opForProp(curObj, "approachStand"), path: `${bpPtr}/approachStand`, value: pGoal },
              ]
            : [];
        addFinding(
          "PLAYTEST_BOSS_UNREACHABLE",
          planPointer,
          eventId,
          evidenceId,
          `Navigation ${result} (${remaining} yd remaining) to boss approach. Move approach stand to nearest supported arena point in range and verify leash and exit.`,
          ops,
          ["PT-03", "PT-04"],
          "architect",
          `boss-leg-${legIdx}`,
        );
      } else if (!specificNavPointers.has(planPointer)) {
        const bpPtr = bindingMap.get(planPointer)?.[0]?.blueprintPointer ?? `/legs/${legIdx}/via`;
        const cur = getAtPointer(bpJson, bpPtr);
        let ops: { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[] = [];
        if (cur.found) {
          if (Array.isArray(cur.value)) {
            ops = [
              { op: "test", path: bpPtr, value: cur.value },
              { op: "add", path: `${bpPtr}/-`, value: pGoal },
            ];
          } else {
            const curObj = asRec(cur.value);
            if (curObj) {
              const existingVia = curObj["via"];
              if (Array.isArray(existingVia)) {
                ops = [
                  { op: "test", path: `${bpPtr}/via`, value: existingVia },
                  { op: "add", path: `${bpPtr}/via/-`, value: pGoal },
                ];
              } else {
                ops = [
                  { op: "test", path: bpPtr, value: curObj },
                  { op: opForProp(curObj, "via"), path: `${bpPtr}/via`, value: [pGoal] },
                ];
              }
            }
          }
        }
        addFinding(
          "PLAYTEST_NAVMESH_FAILURE",
          planPointer,
          eventId,
          evidenceId,
          `Navigation ${result} (${remaining} yd remaining) on bound leg. Confirm matching MMAP revision and insert a verified same-floor via point around the failed segment.`,
          ops,
          ["PT-02", "PT-03"],
          "geometry",
          `leg-${legIdx}`,
        );
      }
      continue;
    }

    if (kind === "hazard") {
      const bindingName = asStr(payload["hazardBinding"]) ?? "hazard";
      const pos = asRec(payload["witnessedPosition"]) ?? { x: 0, y: 0, z: 0 };
      const px = asNum(pos["x"]) ?? 0;
      const py = asNum(pos["y"]) ?? 0;
      const pz = asNum(pos["z"]) ?? 0;
      const pWit = wToP(px, py, pz, i.ctx);
      const bpPtr = bindingMap.get(planPointer)?.[0]?.blueprintPointer ?? `/legs/${legIdx}/to`;
      const cur = getAtPointer(bpJson, bpPtr);
      const curObj = cur.found ? asRec(cur.value) : null;
      let ops: { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[] = [];
      if (curObj) {
        const minRec = asRec(curObj["min"]);
        const maxRec = asRec(curObj["max"]);
        let cx = pWit.x;
        let cy = pWit.y;
        let pushDist = 4;
        if (minRec && maxRec) {
          const minX = asNum(minRec["x"]);
          const minY = asNum(minRec["y"]);
          const maxX = asNum(maxRec["x"]);
          const maxY = asNum(maxRec["y"]);
          if (minX !== null && minY !== null && maxX !== null && maxY !== null) {
            cx = (minX + maxX) / 2;
            cy = (minY + maxY) / 2;
            const hx = (maxX - minX) / 2;
            const hy = (maxY - minY) / 2;
            pushDist = Math.max(4, Math.hypot(hx, hy) + 2);
          }
        } else if (asNum(curObj["x"]) !== null && asNum(curObj["y"]) !== null) {
          cx = asNum(curObj["x"])!;
          cy = asNum(curObj["y"])!;
        }
        let dx = pWit.x - cx;
        let dy = pWit.y - cy;
        const mag = Math.hypot(dx, dy);
        if (mag === 0) {
          dx = 1;
          dy = 0;
        } else {
          dx /= mag;
          dy /= mag;
        }
        const safePt = {
          x: roundNum(pWit.x + dx * pushDist),
          y: roundNum(pWit.y + dy * pushDist),
          z: pWit.z,
        };
        if (minRec && maxRec) {
          ops = [
            { op: "test", path: bpPtr, value: curObj },
            { op: opForProp(curObj, "avoidStand"), path: `${bpPtr}/avoidStand`, value: safePt },
          ];
        } else {
          ops = [
            { op: "test", path: bpPtr, value: curObj },
            { op: "replace", path: bpPtr, value: safePt },
          ];
        }
      }
      addFinding(
        "PLAYTEST_HAZARD_BOX_HIT",
        planPointer,
        eventId,
        evidenceId,
        `Active hazard "${bindingName}" hit at W(${px}, ${py}, ${pz}) / P(${pWit.x}, ${pWit.y}, ${pWit.z}). Reroute adjacent waypoint outside the inflated avoid volume without shrinking hazard coverage.`,
        ops,
        ["PT-02", "PT-06"],
        "geometry",
        bindingName,
      );
      continue;
    }

    if (kind === "combat") {
      const unexpected = payload["unexpected"] === true;
      const pulls = asNum(payload["pulls"]) ?? 0;
      if (unexpected && pulls > 0) {
        const entry = asNum(payload["templateEntry"]) ?? 0;
        const spawnAlias = asStr(payload["spawnAlias"]) ?? `spawn-${entry}`;
        const bpPtr = bindingMap.get(planPointer)?.[0]?.blueprintPointer ?? `/legs/${legIdx}/to`;
        const cur = getAtPointer(bpJson, bpPtr);
        const curObj = cur.found ? asRec(cur.value) : null;
        let ops: { readonly op: "test" | "add" | "replace"; readonly path: string; readonly value: J }[] = [];
        if (curObj) {
          const curRadius = asNum(curObj["radius"]);
          let nextRadius = 15;
          if (curRadius !== null && curRadius > 0) {
            const reduced =
              curRadius > 1
                ? Math.max(1, Number((curRadius * 0.75).toFixed(3)))
                : Number((curRadius * 0.5).toFixed(3));
            nextRadius = reduced < curRadius ? reduced : Number((curRadius * 0.5).toFixed(6));
          }
          ops = [
            { op: "test", path: bpPtr, value: curObj },
            { op: opForProp(curObj, "radius"), path: `${bpPtr}/radius`, value: nextRadius },
          ];
        }
        addFinding(
          "PLAYTEST_UNPLANNED_AGGRO",
          planPointer,
          eventId,
          evidenceId,
          `Unexpected aggro from entry ${entry} (${spawnAlias}, pulls=${pulls}). Separate the movable pack or shift the approach stand and repeat patrol sweeps.`,
          ops,
          ["PT-03", "PT-07"],
          "encounter-designer",
          spawnAlias,
        );
      }
    }
  }

  const sorted = [...grouped.values()].sort(compareFindings);
  const runIdToken = toIdToken(String(r["runId"]), "run-0");
  const feedbackId = toIdToken(`fb-${runIdToken}`, "fb-0");
  const reportsRec = asRec(r["reports"]) ?? {};
  const telemetrySha256 =
    asStr(reportsRec["telemetrySha256"]) ??
    sha256(new TextEncoder().encode(JSON.stringify(t)));

  const findingsOut = sorted.map((f) => {
    const out: Record<string, J> = {
      code: f.code,
      severity: f.severity,
      status: f.status,
      planPointer: f.planPointer,
      objectIds: [...f.objectIds].sort(),
      eventIds: [...f.eventIds].sort(),
      evidenceIds: [...f.evidenceIds].sort(),
      attribution: f.attribution,
      reviewOwner: f.reviewOwner,
      suggestion: f.suggestion,
    };
    if (f.blueprintPointer) out["blueprintPointer"] = f.blueprintPointer;
    if (f.candidatePointers.length > 0) out["candidatePointers"] = f.candidatePointers;
    return out;
  });

  const feedbackObj: Doc<"v1/playtest-feedback"> = {
    schemaVersion: 1,
    feedbackId,
    runId: String(r["runId"]),
    subject: {
      bundleId: rSubj["bundleId"]!,
      bundleManifestSha256: rSubj["bundleManifestSha256"]!,
      blueprintSha256: rSubj["blueprintSha256"]!,
      targetProfileId: rSubj["targetProfileId"]!,
      targetProfileSha256: rSubj["targetProfileSha256"]!,
      planPath: rSubj["planPath"]!,
      planName: rSubj["planName"]!,
      planVersion: 1,
      planSha256: rSubj["planSha256"]!,
    },
    telemetryReportId: String(t["reportId"]),
    telemetrySha256,
    evidenceMode: r["evidenceMode"]!,
    findings: findingsOut,
  };

  validate("v1/playtest-feedback", wrapParsed(feedbackObj, limits));

  const patchEntries: Patch["patches"][number][] = [];
  for (let idx = 0; idx < sorted.length; idx++) {
    const f = sorted[idx]!;
    if (f.patchOps.length === 0) continue;
    const objId = [...f.objectIds].sort()[0] ?? `obj-${idx}`;
    patchEntries.push({
      patchId: toIdToken(`patch-${idx}-${f.code.replace(/^PLAYTEST_/, "").replace(/_/g, "-")}`, `patch-${idx}`),
      feedbackId,
      findingIndex: idx,
      objectId: objId,
      evidenceIds: [...f.evidenceIds].sort(),
      recheckIds: [...f.recheckIds],
      operations: f.patchOps,
    });
  }

  const patches: Patch = {
    schemaVersion: 1,
    subjectSha256: String(rSubj["blueprintSha256"]),
    patches: patchEntries,
  };

  validate("patches", wrapParsed(patches as unknown as J, limits));

  return { feedback: feedbackObj, patches };
}
