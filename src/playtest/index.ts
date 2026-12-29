import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { validate } from "../core/registry.ts";
import type { Ctx, Doc, Finding, J, Reply, Verified } from "../core/types.ts";

import { validatePlanDocument } from "./plan-emitter.ts";

export { emit } from "./plan-emitter.ts";
export { analyze, verifyTelemetryBytes } from "./feedback-analyzer.ts";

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

function pointerExists(doc: J, pointer: string): boolean {
  if (pointer === "") return true;
  if (!pointer.startsWith("/")) return false;
  const tokens = pointer
    .slice(1)
    .split("/")
    .map((t) => t.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cur: J = doc;
  for (const tok of tokens) {
    if (cur === null || typeof cur !== "object") return false;
    if (Array.isArray(cur)) {
      const idx = Number(tok);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return false;
      cur = cur[idx]!;
    } else {
      const rec = cur as Readonly<Record<string, J>>;
      if (!Object.prototype.hasOwnProperty.call(rec, tok)) return false;
      cur = rec[tok]!;
    }
  }
  return true;
}

export function check(v: Verified, c: Ctx): readonly Finding[] {
  const findings: Finding[] = [];
  const pt = v.manifest.playtest;
  if (!pt) {
    return [
      {
        code: "PLAYTEST_SECTION_MISSING",
        severity: "error",
        phase: "verify",
        message: "Bundle manifest is missing the playtest section.",
      },
    ];
  }

  const memberEntry = v.members.find((m) => m.path === pt.planPath);
  if (!memberEntry) {
    return [
      {
        code: "PLAYTEST_PLAN_MISSING",
        severity: "error",
        phase: "verify",
        message: `Playtest plan member "${pt.planPath}" is missing from bundle inventory.`,
        instancePath: pt.planPath,
      },
    ];
  }

  // Verify digest and byteCount match member bytes
  const actualSha = sha256(memberEntry.bytes);
  if (actualSha !== memberEntry.sha256 || memberEntry.bytes.byteLength !== memberEntry.byteCount) {
    findings.push({
      code: "PLAYTEST_PLAN_DIGEST_DRIFT",
      severity: "error",
      phase: "verify",
      message: `Playtest plan "${pt.planPath}" failed integrity digest verification.`,
      instancePath: pt.planPath,
    });
    return findings;
  }

  // Parse and validate schema
  let doc: Doc<"v1/turtle-agent-plan">;
  try {
    const parsed = parse(memberEntry.bytes, c.limits);
    doc = validatePlanDocument(parsed.value);
  } catch (err) {
    findings.push({
      code: "PLAYTEST_PLAN_SCHEMA_INVALID",
      severity: "error",
      phase: "verify",
      message: err instanceof Error ? err.message : String(err),
      instancePath: pt.planPath,
    });
    return findings;
  }

  // Semantic checks
  if (doc["name"] !== pt.planName) {
    findings.push({
      code: "PLAYTEST_PLAN_NAME_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `Plan name "${String(doc["name"])}" does not match manifest "${pt.planName}".`,
      instancePath: "/name",
    });
  }
  if (doc["map"] !== pt.mapId) {
    findings.push({
      code: "PLAYTEST_MAP_ID_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `Plan map ${String(doc["map"])} does not match manifest mapId ${pt.mapId}.`,
      instancePath: "/map",
    });
  }

  const portal = asRec(doc["portal"]);
  if (portal && asNum(portal["map"]) === doc["map"]) {
    findings.push({
      code: "PLAYTEST_PORTAL_SAME_MAP",
      severity: "error",
      phase: "verify",
      message: "Exterior portal map must differ from instance map ID.",
      instancePath: "/portal/map",
    });
  }

  const levelBand = doc["level_band"];
  if (Array.isArray(levelBand) && levelBand.length === 2) {
    const low = asNum(levelBand[0]);
    const high = asNum(levelBand[1]);
    if (low === null || high === null || low > high) {
      findings.push({
        code: "PLAYTEST_LEVEL_BAND_UNORDERED",
        severity: "error",
        phase: "verify",
        message: "level_band must satisfy low <= high.",
        instancePath: "/level_band",
      });
    }
  }

  const hireComp = doc["hire_composition"];
  if (Array.isArray(hireComp)) {
    const hasTank = hireComp.some((t) => typeof t === "string" && t.endsWith(":tank"));
    const hasHealer = hireComp.some((t) => typeof t === "string" && t.endsWith(":healer"));
    if (!hasTank || !hasHealer) {
      findings.push({
        code: "PLAYTEST_HIRE_ROLES_MISSING",
        severity: "error",
        phase: "verify",
        message: "hire_composition must include at least one :tank and one :healer.",
        instancePath: "/hire_composition",
      });
    }
  }

  const avoid = doc["avoid"];
  if (Array.isArray(avoid)) {
    for (let idx = 0; idx < avoid.length; idx++) {
      const box = asRec(avoid[idx]);
      const minP = box ? asRec(box["min"]) : null;
      const maxP = box ? asRec(box["max"]) : null;
      if (!minP || !maxP) continue;
      const minX = asNum(minP["x"]) ?? 0;
      const minY = asNum(minP["y"]) ?? 0;
      const minZ = asNum(minP["z"]) ?? 0;
      const maxX = asNum(maxP["x"]) ?? 0;
      const maxY = asNum(maxP["y"]) ?? 0;
      const maxZ = asNum(maxP["z"]) ?? 0;
      if (!(minX < maxX && minY < maxY && minZ < maxZ)) {
        findings.push({
          code: "PLAYTEST_AVOID_UNORDERED",
          severity: "error",
          phase: "verify",
          message: `Avoid box #${idx} must have strictly ordered min < max on all axes.`,
          instancePath: `/avoid/${idx}`,
        });
      }
      if (maxX - minX > 400 || maxY - minY > 400 || maxZ - minZ > 400) {
        findings.push({
          code: "PLAYTEST_AVOID_SPAN_EXCEEDED",
          severity: "error",
          phase: "verify",
          message: `Avoid box #${idx} exceeds 400-yard per-axis span limit.`,
          instancePath: `/avoid/${idx}`,
        });
      }
    }
  }

  // Verify all bindings point to real locations in the plan document
  for (const b of pt.bindings) {
    if (!pointerExists(doc, b.planPointer)) {
      findings.push({
        code: "PLAYTEST_BINDING_DANGLING",
        severity: "error",
        phase: "verify",
        message: `Binding planPointer "${b.planPointer}" for "${b.objectId}" does not resolve in plan.`,
        instancePath: b.planPointer,
        objectId: b.objectId,
      });
    }
  }

  return findings;
}

export function rehearse(
  v: Verified,
  r: Doc<"v1/attached-runner-config">,
  c: Ctx,
): Reply {
  // Validate runner config strictly against schema
  const bytes = new TextEncoder().encode(JSON.stringify(r));
  validate("v1/attached-runner-config", parse(bytes, c.limits));

  const rpc = asRec(r["rpc"])!;
  if (rpc["host"] !== "127.0.0.1") {
    throw new HmdError({
      exit: 3,
      code: "RPC_NON_LOOPBACK",
      stage: "playtest",
      message: "Runner config RPC host must be literal 127.0.0.1.",
      path: "/rpc/host",
      span: null,
      profile: null,
      expected: "127.0.0.1",
      observed: rpc["host"] ?? null,
      retryable: false,
    });
  }

  const checkFindings = check(v, c);
  const warnings = checkFindings.map((f) => ({
    code: f.code,
    message: f.message,
    ...(f.instancePath ? { instancePath: f.instancePath } : {}),
  }));

  const missingApprovals: string[] = [];
  if (v.manifest.evidenceMode === "synthetic") {
    missingApprovals.push("G4-observed-bundle-evidence");
  }
  if (r["evidenceMode"] === "synthetic") {
    missingApprovals.push("G5-observed-runner-config");
  }
  if (r["enabled"] !== true) {
    missingApprovals.push("G5-runner-enabled");
  }
  const approvalRef = asStr(r["approvalRef"]);
  if (!approvalRef) {
    missingApprovals.push("G5-approval-ref");
  } else {
    missingApprovals.push(`G5-owner-approval:${approvalRef}`);
  }
  missingApprovals.push("G5-loopback-test-server-consent");

  const budgets = (asRec(r["budgets"]) ?? {}) as Readonly<Record<string, J>>;

  return {
    kind: "playtest_review",
    data: {
      phases: [
        "verified",
        "leased",
        "staged",
        "attached",
        "ready",
        "navigation",
        "running",
        "terminal",
        "cleanup",
      ],
      budgets,
      missingApprovals,
      cleanupOwner: "playtest-runner",
    },
    warnings,
  };
}
