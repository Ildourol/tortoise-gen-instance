import { createRequire } from "node:module";
import { transform } from "../core/coords.ts";
import { HmdError } from "../core/errors.ts";
import { member } from "../core/fs-safe.ts";
import { canonical, sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { schema } from "../core/registry.ts";
import type {
  Doc,
  Dungeon,
  Entity,
  J,
  PlaytestBinding,
  Q,
  Route,
  Scene,
  V,
} from "../core/types.ts";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020.js") as new (opts: Record<string, unknown>) => {
  compile: (schemaDoc: object) => ((data: unknown) => boolean) & {
    errors?: readonly { instancePath?: string; message?: string; keyword?: string }[] | null;
  };
};
const planSchemaEntry = schema("v1/turtle-agent-plan");
const planAjv = new Ajv2020({
  strict: true,
  strictRequired: false,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
  validateFormats: false,
  allErrors: true,
});
const validatePlanFn = planAjv.compile(planSchemaEntry.document as object);

export function validatePlanDocument(value: J): Doc<"v1/turtle-agent-plan"> {
  if (!validatePlanFn(value)) {
    const first = validatePlanFn.errors?.[0];
    throw new HmdError({
      exit: 2,
      code: "SCHEMA_VALIDATION_FAILED",
      stage: "validate",
      message: `Validation failed for "v1/turtle-agent-plan": ${first?.message ?? "invalid value"}.`,
      path: first?.instancePath ?? "",
      span: null,
      profile: null,
      expected: planSchemaEntry.id,
      observed: (validatePlanFn.errors ?? []).map((e) => ({
        instancePath: e.instancePath ?? "",
        keyword: e.keyword ?? "",
        message: e.message ?? "",
      })),
      retryable: false,
    });
  }
  return value as Doc<"v1/turtle-agent-plan">;
}

const PLAN_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const MAX_COORD = 1_000_000;
const MAX_AVOID_BOXES = 32;
const MAX_AVOID_SPAN = 400;
const HIRE_CLASSES = new Set([
  "warrior",
  "paladin",
  "hunter",
  "rogue",
  "priest",
  "shaman",
  "mage",
  "warlock",
  "druid",
]);
const HIRE_ROLES = new Set(["tank", "healer", "dps"]);
const HYBRID_CLASSES = new Set(["paladin", "shaman", "druid"]);
const TANK_CLASSES = new Set(["warrior", "paladin", "druid"]);
const HEALER_CLASSES = new Set(["priest", "paladin", "shaman", "druid"]);

function classCanBe(cls: string, role: string): boolean {
  if (role === "tank") return TANK_CLASSES.has(cls);
  if (role === "healer") return HEALER_CLASSES.has(cls);
  return true;
}

const IDENTITY_POSE = {
  anchor: [
    [0n, 1n],
    [0n, 1n],
    [0n, 1n],
  ] as V,
  yaw: [0n, 1n] as Q,
  scale: [1n, 1n] as Q,
};

type WPoint = { readonly x: number; readonly y: number; readonly z: number };

function qToFloat32(q: Q, pointer: string): number {
  const raw = Number(q[0]) / Number(q[1]);
  if (!Number.isFinite(raw)) {
    throw new HmdError({
      exit: 2,
      code: "PLAN_NONFINITE_COORD",
      stage: "playtest",
      message: `Nonfinite coordinate at "${pointer}".`,
      path: pointer,
      span: null,
      profile: null,
      expected: "finite coordinate within [-1000000, 1000000]",
      observed: String(raw),
      retryable: false,
    });
  }
  const f = Math.fround(raw);
  if (!Number.isFinite(f) || Math.abs(f) > MAX_COORD) {
    throw new HmdError({
      exit: 2,
      code: "PLAN_COORD_RANGE",
      stage: "playtest",
      message: `Coordinate out of range at "${pointer}".`,
      path: pointer,
      span: null,
      profile: null,
      expected: `[-${MAX_COORD}, ${MAX_COORD}]`,
      observed: f,
      retryable: false,
    });
  }
  // Normalize -0 to 0 and keep clean float32 decimal round-trip
  return Object.is(f, -0) ? 0 : Number(f.toPrecision(7));
}

function toWPoint(v: V, s: Scene, pointer: string): WPoint {
  const w = transform(v, "P", "W", IDENTITY_POSE, s.input.ctx);
  return {
    x: qToFloat32(w[0], `${pointer}/x`),
    y: qToFloat32(w[1], `${pointer}/y`),
    z: qToFloat32(w[2], `${pointer}/z`),
  };
}

function sanitizePlanName(raw: string): string {
  const lower = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
  const name = lower.slice(0, 40).replace(/[-_]+$/g, "");
  if (!PLAN_NAME_RE.test(name)) {
    throw new HmdError({
      exit: 2,
      code: "PLAN_INVALID_NAME",
      stage: "playtest",
      message: `Derived plan name "${name}" does not match ^[a-z0-9][a-z0-9_-]{0,39}$.`,
      path: "/projectId",
      span: null,
      profile: null,
      expected: "^[a-z0-9][a-z0-9_-]{0,39}$",
      observed: raw,
      retryable: false,
    });
  }
  return name;
}

function compareBindings(a: PlaytestBinding, b: PlaytestBinding): number {
  if (a.planPointer !== b.planPointer) return a.planPointer < b.planPointer ? -1 : 1;
  if (a.blueprintPointer !== b.blueprintPointer) {
    return a.blueprintPointer < b.blueprintPointer ? -1 : 1;
  }
  if (a.objectId !== b.objectId) return a.objectId < b.objectId ? -1 : 1;
  return 0;
}

function asRecord(v: unknown): Readonly<Record<string, J>> | null {
  if (v !== null && typeof v === "object" && !Array.isArray(v)) {
    return v as Readonly<Record<string, J>>;
  }
  return null;
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function entityById(s: Scene): ReadonlyMap<string, Entity> {
  const m = new Map<string, Entity>();
  for (const e of s.entities) m.set(e.id, e);
  return m;
}

function extractPointFromRecord(rec: Readonly<Record<string, J>>): WPoint | null {
  const x = asNumber(rec["x"]);
  const y = asNumber(rec["y"]);
  const z = asNumber(rec["z"]);
  if (x === null || y === null || z === null) return null;
  const fx = Object.is(Math.fround(x), -0) ? 0 : Number(Math.fround(x).toPrecision(7));
  const fy = Object.is(Math.fround(y), -0) ? 0 : Number(Math.fround(y).toPrecision(7));
  const fz = Object.is(Math.fround(z), -0) ? 0 : Number(Math.fround(z).toPrecision(7));
  return { x: fx, y: fy, z: fz };
}

function resolveMapId(s: Scene): number {
  const bpMap = asRecord(s.input.blueprint.map);
  const symbolic = bpMap ? asString(bpMap["id"]) : null;
  if (symbolic) {
    const alloc = s.allocation.ids.get(`map/${symbolic}`);
    if (alloc !== undefined && Number.isInteger(alloc) && alloc >= 1) return alloc;
  }
  const direct = bpMap ? asNumber(bpMap["numericId"]) ?? asNumber(bpMap["mapId"]) : null;
  if (direct !== null && Number.isInteger(direct) && direct >= 1) return direct;
  for (const entry of s.allocation.ledger.entries) {
    if (entry.namespace === "map" && Number.isInteger(entry.numericId) && entry.numericId >= 1) {
      return entry.numericId;
    }
  }
  throw new HmdError({
    exit: 2,
    code: "PLAN_MISSING_MAP_ID",
    stage: "playtest",
    message: "Cannot emit turtle-agent plan without a positive uint32 map ID allocation.",
    path: "/map",
    span: null,
    profile: null,
    expected: "positive uint32 map allocation",
    observed: null,
    retryable: false,
  });
}

function resolveAvoidBoxes(
  s: Scene,
  bindings: PlaytestBinding[],
): { readonly boxes: readonly Record<string, J>[] } {
  const bpPlaytest = asRecord(s.input.blueprint.playtest);
  const rawAvoid = bpPlaytest ? bpPlaytest["avoid"] : undefined;
  const boxes: Record<string, J>[] = [];
  if (Array.isArray(rawAvoid)) {
    if (rawAvoid.length > MAX_AVOID_BOXES) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_TOO_MANY_AVOID_BOXES",
        stage: "playtest",
        message: `Avoid box count ${rawAvoid.length} exceeds limit ${MAX_AVOID_BOXES}.`,
        path: "/playtest/avoid",
        span: null,
        profile: null,
        expected: `<= ${MAX_AVOID_BOXES}`,
        observed: rawAvoid.length,
        retryable: false,
      });
    }
    for (let idx = 0; idx < rawAvoid.length; idx++) {
      const item = asRecord(rawAvoid[idx]);
      if (!item) continue;
      const name = asString(item["name"]) ?? `hazard-${idx}`;
      const minRec = asRecord(item["min"]);
      const maxRec = asRecord(item["max"]);
      const minPt = minRec ? extractPointFromRecord(minRec) : null;
      const maxPt = maxRec ? extractPointFromRecord(maxRec) : null;
      if (!minPt || !maxPt) {
        throw new HmdError({
          exit: 2,
          code: "PLAN_INVALID_AVOID_BOX",
          stage: "playtest",
          message: `Avoid box "${name}" is missing valid min/max coordinates.`,
          path: `/playtest/avoid/${idx}`,
          span: null,
          profile: null,
          expected: "{ min: point, max: point }",
          observed: item,
          retryable: false,
        });
      }
      // Strict ordering and max span <= 400 yards per axis
      if (
        !(minPt.x < maxPt.x && minPt.y < maxPt.y && minPt.z < maxPt.z) ||
        maxPt.x - minPt.x > MAX_AVOID_SPAN ||
        maxPt.y - minPt.y > MAX_AVOID_SPAN ||
        maxPt.z - minPt.z > MAX_AVOID_SPAN
      ) {
        throw new HmdError({
          exit: 2,
          code: "PLAN_AVOID_BOUNDS",
          stage: "playtest",
          message: `Avoid box "${name}" violates strict ordering or ${MAX_AVOID_SPAN}-yard span limit.`,
          path: `/avoid/${idx}`,
          span: null,
          profile: null,
          expected: `min < max and span <= ${MAX_AVOID_SPAN}`,
          observed: { min: minPt, max: maxPt },
          retryable: false,
        });
      }
      const box: Record<string, J> = {
        name,
        min: minPt,
        max: maxPt,
      };
      const why = asString(item["why"]);
      if (why !== null) box["why"] = why.slice(0, 1000);
      boxes.push(box);
      bindings.push({
        planPointer: `/avoid/${boxes.length - 1}`,
        blueprintPointer: `/playtest/avoid/${idx}`,
        objectId: asString(item["id"]) ?? `avoid-${idx}`,
      });
    }
    return { boxes };
  }

  // Derive conservative avoid boxes from hazard entities in the scene
  for (const e of s.entities) {
    if (e.kind !== "hazard") continue;
    if (boxes.length >= MAX_AVOID_BOXES) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_TOO_MANY_AVOID_BOXES",
        stage: "playtest",
        message: `Scene hazard count exceeds limit ${MAX_AVOID_BOXES}.`,
        path: e.pointer,
        span: null,
        profile: null,
        expected: `<= ${MAX_AVOID_BOXES}`,
        observed: boxes.length + 1,
        retryable: false,
      });
    }
    const c1 = toWPoint(e.bounds.min, s, `${e.pointer}/min`);
    const c2 = toWPoint(e.bounds.max, s, `${e.pointer}/max`);
    const minPt: WPoint = {
      x: Math.min(c1.x, c2.x),
      y: Math.min(c1.y, c2.y),
      z: Math.min(c1.z, c2.z),
    };
    const maxPt: WPoint = {
      x: Math.max(c1.x, c2.x),
      y: Math.max(c1.y, c2.y),
      z: Math.max(c1.z, c2.z),
    };
    if (
      !(minPt.x < maxPt.x && minPt.y < maxPt.y && minPt.z < maxPt.z) ||
      maxPt.x - minPt.x > MAX_AVOID_SPAN ||
      maxPt.y - minPt.y > MAX_AVOID_SPAN ||
      maxPt.z - minPt.z > MAX_AVOID_SPAN
    ) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_AVOID_BOUNDS",
        stage: "playtest",
        message: `Hazard entity "${e.id}" produces invalid avoid box bounds.`,
        path: e.pointer,
        span: null,
        profile: null,
        expected: `min < max and span <= ${MAX_AVOID_SPAN}`,
        observed: { min: minPt, max: maxPt },
        retryable: false,
      });
    }
    boxes.push({
      name: e.id,
      min: minPt,
      max: maxPt,
      why: `Derived from hazard entity ${e.id}.`,
    });
    bindings.push({
      planPointer: `/avoid/${boxes.length - 1}`,
      blueprintPointer: e.pointer,
      objectId: e.id,
    });
  }

  return { boxes };
}

function validateLevelBand(raw: unknown): readonly [number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 2) return null;
  const low = asNumber(raw[0]);
  const high = asNumber(raw[1]);
  if (
    low === null ||
    high === null ||
    !Number.isInteger(low) ||
    !Number.isInteger(high) ||
    low < 1 ||
    high > 60 ||
    low > high
  ) {
    throw new HmdError({
      exit: 2,
      code: "PLAN_INVALID_LEVEL_BAND",
      stage: "playtest",
      message: "level_band must be ordered integers [low, high] within 1..60.",
      path: "/level_band",
      span: null,
      profile: null,
      expected: "1 <= low <= high <= 60",
      observed: raw as J,
      retryable: false,
    });
  }
  return [low, high];
}

function validateHireComposition(raw: unknown): readonly string[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length < 2 || raw.length > 5) {
    throw new HmdError({
      exit: 2,
      code: "PLAN_INVALID_HIRE_COMPOSITION",
      stage: "playtest",
      message: "hire_composition must contain 2..5 party members.",
      path: "/hire_composition",
      span: null,
      profile: null,
      expected: "2..5 hire tokens",
      observed: raw.length,
      retryable: false,
    });
  }
  let tanks = 0;
  let healers = 0;
  const tokens: string[] = [];
  for (const item of raw) {
    const tok = asString(item);
    if (!tok) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_INVALID_HIRE_TOKEN",
        stage: "playtest",
        message: `Invalid hire_composition token "${String(item)}".`,
        path: "/hire_composition",
        span: null,
        profile: null,
        expected: "class[:tank|healer|dps]",
        observed: item as J,
        retryable: false,
      });
    }
    const parts = tok.trim().toLowerCase().split(":");
    const cls = parts[0] ?? "";
    if (parts.length > 2 || !HIRE_CLASSES.has(cls)) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_INVALID_HIRE_TOKEN",
        stage: "playtest",
        message: `Invalid hire_composition token "${tok}".`,
        path: "/hire_composition",
        span: null,
        profile: null,
        expected: "class[:tank|healer|dps]",
        observed: tok,
        retryable: false,
      });
    }
    let role: string;
    if (parts.length === 2) {
      role = parts[1] ?? "";
      if (!HIRE_ROLES.has(role)) {
        throw new HmdError({
          exit: 2,
          code: "PLAN_INVALID_HIRE_TOKEN",
          stage: "playtest",
          message: `Invalid hire_composition role in "${tok}"; role must be tank, healer, or dps.`,
          path: "/hire_composition",
          span: null,
          profile: null,
          expected: "tank|healer|dps",
          observed: role,
          retryable: false,
        });
      }
    } else if (cls === "warrior") {
      role = "tank";
    } else if (cls === "priest") {
      role = "healer";
    } else if (HYBRID_CLASSES.has(cls)) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_INVALID_HIRE_TOKEN",
        stage: "playtest",
        message: `Hybrid class "${cls}" requires an explicit role (${cls}:tank, ${cls}:healer, or ${cls}:dps).`,
        path: "/hire_composition",
        span: null,
        profile: null,
        expected: `${cls}:tank|${cls}:healer|${cls}:dps`,
        observed: tok,
        retryable: false,
      });
    } else {
      role = "dps";
    }
    if (!classCanBe(cls, role)) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_INVALID_HIRE_TOKEN",
        stage: "playtest",
        message: `Class "${cls}" cannot fill role "${role}".`,
        path: "/hire_composition",
        span: null,
        profile: null,
        expected: `valid role for ${cls}`,
        observed: tok,
        retryable: false,
      });
    }
    if (role === "tank") tanks++;
    if (role === "healer") healers++;
    tokens.push(tok);
  }
  if (tanks !== 1 || healers !== 1) {
    throw new HmdError({
      exit: 2,
      code: "PLAN_MISSING_PARTY_ROLES",
      stage: "playtest",
      message: `hire_composition has ${tanks} tank(s) and ${healers} healer(s); exactly 1 of each is required.`,
      path: "/hire_composition",
      span: null,
      profile: null,
      expected: "exactly 1 tank and 1 healer",
      observed: tokens,
      retryable: false,
    });
  }
  return tokens;
}

function pointInAvoidBox(pt: WPoint, box: Readonly<Record<string, J>>): boolean {
  const minRec = asRecord(box["min"]);
  const maxRec = asRecord(box["max"]);
  if (!minRec || !maxRec) return false;
  const minX = asNumber(minRec["x"]);
  const minY = asNumber(minRec["y"]);
  const minZ = asNumber(minRec["z"]);
  const maxX = asNumber(maxRec["x"]);
  const maxY = asNumber(maxRec["y"]);
  const maxZ = asNumber(maxRec["z"]);
  if (
    minX === null ||
    minY === null ||
    minZ === null ||
    maxX === null ||
    maxY === null ||
    maxZ === null
  ) {
    return false;
  }
  return (
    pt.x >= minX &&
    pt.x <= maxX &&
    pt.y >= minY &&
    pt.y <= maxY &&
    pt.z >= minZ &&
    pt.z <= maxZ
  );
}

function assertOffAvoid(
  entrance: WPoint,
  legs: readonly Readonly<Record<string, J>>[],
  avoidBoxes: readonly Readonly<Record<string, J>>[],
): void {
  if (avoidBoxes.length === 0) return;
  const checkPt = (path: string, raw: unknown): void => {
    const rec = asRecord(raw);
    if (!rec) return;
    const x = asNumber(rec["x"]);
    const y = asNumber(rec["y"]);
    const z = asNumber(rec["z"]);
    if (x === null || y === null || z === null) return;
    const pt: WPoint = { x, y, z };
    for (const box of avoidBoxes) {
      if (pointInAvoidBox(pt, box)) {
        const boxName = asString(box["name"]) ?? "avoid";
        throw new HmdError({
          exit: 2,
          code: "PLAN_POINT_IN_AVOID",
          stage: "playtest",
          message: `Plan point at ${path} (${pt.x}, ${pt.y}, ${pt.z}) lies inside avoid box "${boxName}".`,
          path,
          span: null,
          profile: null,
          expected: "point outside avoid boxes",
          observed: { point: pt, avoid: boxName },
          retryable: false,
        });
      }
    }
  };
  checkPt("/entrance", entrance);
  for (let li = 0; li < legs.length; li++) {
    const leg = legs[li]!;
    const lp = `/legs/${li}`;
    const via = leg["via"];
    if (Array.isArray(via)) {
      for (let vi = 0; vi < via.length; vi++) {
        checkPt(`${lp}/via/${vi}`, via[vi]);
      }
    }
    checkPt(`${lp}/to`, leg["to"]);
    const pullGroups = leg["pull_groups"];
    if (Array.isArray(pullGroups)) {
      for (let gi = 0; gi < pullGroups.length; gi++) {
        const pg = asRecord(pullGroups[gi]);
        const positions = pg ? pg["positions"] : undefined;
        if (Array.isArray(positions)) {
          for (let pi = 0; pi < positions.length; pi++) {
            checkPt(`${lp}/pull_groups/${gi}/positions/${pi}`, positions[pi]);
          }
        }
      }
    }
    const boss = asRecord(leg["boss"]);
    if (boss) {
      checkPt(`${lp}/boss/position`, boss["position"]);
    }
    const afterBoss = leg["after_boss"];
    if (Array.isArray(afterBoss)) {
      for (let si = 0; si < afterBoss.length; si++) {
        const step = asRecord(afterBoss[si]);
        const lootObj = step ? asRecord(step["loot_object"]) : null;
        if (lootObj && lootObj["stand"] !== undefined) {
          checkPt(`${lp}/after_boss/${si}/loot_object/stand`, lootObj["stand"]);
        }
      }
    }
  }
}

function sanitizeLegName(raw: string, idx: number): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/^[^a-z]+/, "");
  const name = cleaned.slice(0, 63);
  return /^[a-z][a-z0-9_-]{0,62}$/.test(name) ? name : `leg-${idx}`;
}

export function emit(s: Scene): Dungeon {
  const bp = s.input.blueprint;
  const bpPlaytest = asRecord(bp.playtest);
  const rawName = (bpPlaytest ? asString(bpPlaytest["planName"]) : null) ?? bp.projectId;
  const planName = sanitizePlanName(rawName);
  const planPathStr = `playtest/dungeons/${planName}.json`;
  const planPath = member(planPathStr);
  const mapId = resolveMapId(s);
  const entities = entityById(s);
  const bindings: PlaytestBinding[] = [];

  // Entrance point: prefer portal landing entity, else first route point, else first entity
  const portalEntities = s.entities.filter((e) => e.kind === "portal");
  let entrance: WPoint;
  if (portalEntities.length > 0) {
    const pe = portalEntities[0]!;
    entrance = toWPoint(pe.pose.anchor, s, pe.pointer);
    bindings.push({
      planPointer: "/entrance",
      blueprintPointer: pe.pointer,
      objectId: pe.id,
    });
  } else if (s.routes.length > 0 && s.routes[0]!.points.length > 0) {
    const r0 = s.routes[0]!;
    entrance = toWPoint(r0.points[0]!, s, `/routes/${r0.id}/points/0`);
    bindings.push({
      planPointer: "/entrance",
      blueprintPointer: `/routes/${r0.id}/points/0`,
      objectId: r0.id,
    });
  } else if (s.entities.length > 0) {
    const e0 = s.entities[0]!;
    entrance = toWPoint(e0.pose.anchor, s, e0.pointer);
    bindings.push({
      planPointer: "/entrance",
      blueprintPointer: e0.pointer,
      objectId: e0.id,
    });
  } else {
    throw new HmdError({
      exit: 2,
      code: "PLAN_MISSING_ENTRANCE",
      stage: "playtest",
      message: "Scene has no portal, route, or entity to derive an entrance point.",
      path: "/entrance",
      span: null,
      profile: null,
      expected: "at least one landing point",
      observed: null,
      retryable: false,
    });
  }

  // Optional entrance_trigger and exterior portal
  let entranceTrigger: number | undefined;
  let exteriorPortal: Record<string, J> | undefined;
  for (let i = 0; i < bp.portals.length; i++) {
    const p = asRecord(bp.portals[i]);
    if (!p) continue;
    const pId = asString(p["id"]) ?? `portal-${i}`;
    if (entranceTrigger === undefined) {
      const trig = s.allocation.ids.get(`trigger/${pId}`);
      if (trig !== undefined && Number.isInteger(trig) && trig >= 1) {
        entranceTrigger = trig;
      }
    }
    const ext = asRecord(p["exterior"]) ?? asRecord(p["source"]);
    if (!exteriorPortal && ext) {
      const extMap = asNumber(ext["map"]) ?? asNumber(ext["mapId"]);
      const extPt = extractPointFromRecord(ext);
      if (extMap !== null && Number.isInteger(extMap) && extMap >= 1 && extPt) {
        if (extMap === mapId) {
          throw new HmdError({
            exit: 2,
            code: "PLAN_PORTAL_SAME_MAP",
            stage: "playtest",
            message: "Exterior portal map must differ from instance map ID.",
            path: "/portal/map",
            span: null,
            profile: null,
            expected: `!= ${mapId}`,
            observed: extMap,
            retryable: false,
          });
        }
        exteriorPortal = { map: extMap, x: extPt.x, y: extPt.y, z: extPt.z };
        bindings.push({
          planPointer: "/portal",
          blueprintPointer: `/portals/${i}`,
          objectId: pId,
        });
      }
    }
  }

  // Also check explicit playtest.portal if not supplied via portals[]
  if (!exteriorPortal && bpPlaytest) {
    const ptPortal = asRecord(bpPlaytest["portal"]);
    if (ptPortal) {
      const pMap = asNumber(ptPortal["map"]);
      const pt = extractPointFromRecord(ptPortal);
      if (pMap !== null && Number.isInteger(pMap) && pMap >= 1 && pt && pMap !== mapId) {
        exteriorPortal = { map: pMap, x: pt.x, y: pt.y, z: pt.z };
      }
    }
  }

  const levelBand = bpPlaytest ? validateLevelBand(bpPlaytest["level_band"]) : null;
  const hireComp = bpPlaytest ? validateHireComposition(bpPlaytest["hire_composition"]) : null;
  const { boxes: avoidBoxes } = resolveAvoidBoxes(s, bindings);

  // Build legs from routes (sorted order preserved, deduplicating bosses, pull groups, and chests across legs)
  const legs: Record<string, J>[] = [];
  const emittedPulls = new Set<string>();
  const emittedBosses = new Set<string>();
  const emittedChests = new Set<string>();

  const buildLegFromRoute = (route: Route, legIdx: number): Record<string, J> | null => {
    if (route.points.length === 0) return null;
    const wPoints = route.points.map((pt, pi) =>
      toWPoint(pt, s, `/routes/${route.id}/points/${pi}`),
    );
    const to = wPoints[wPoints.length - 1]!;
    const via = wPoints.length > 1 ? wPoints.slice(0, -1) : undefined;

    const pullEntries: number[] = [];
    const pullPositions: WPoint[] = [];
    const pullIds: string[] = [];
    const seenRouteMembers = new Set<string>();
    let boss: Record<string, J> | undefined;
    let bossId: string | undefined;
    let bossPtr: string | undefined;
    const afterBoss: Record<string, J>[] = [];
    const lootBindings: { readonly idx: number; readonly entity: Entity }[] = [];

    for (const memberId of route.members) {
      if (seenRouteMembers.has(memberId)) continue;
      seenRouteMembers.add(memberId);
      const ent = entities.get(memberId);
      if (!ent) continue;
      if (ent.kind === "boss" && ent.entry !== null && !boss && !emittedBosses.has(ent.id)) {
        boss = {
          entry: ent.entry,
          position: toWPoint(ent.pose.anchor, s, ent.pointer),
        };
        bossId = ent.id;
        bossPtr = ent.pointer;
      } else if (
        ent.kind === "chest" &&
        ent.entry !== null &&
        ent.spawn !== null &&
        !emittedChests.has(ent.id)
      ) {
        const near = toWPoint(ent.pose.anchor, s, ent.pointer);
        const lootObj: Record<string, J> = {
          entry: ent.entry,
          spawn: ent.spawn,
          near,
        };
        afterBoss.push({ loot_object: lootObj });
        lootBindings.push({ idx: afterBoss.length - 1, entity: ent });
      } else if (
        ent.entry !== null &&
        (ent.kind === "creature" || ent.kind === "trash" || ent.kind === "pack") &&
        !emittedPulls.has(ent.id)
      ) {
        pullEntries.push(ent.entry);
        pullPositions.push(toWPoint(ent.pose.anchor, s, ent.pointer));
        pullIds.push(ent.id);
      }
    }

    // Schema requires at least one of pull_groups, boss, or after_boss
    if (pullEntries.length === 0 && !boss && afterBoss.length === 0) {
      return null;
    }

    for (const pid of pullIds) emittedPulls.add(pid);
    if (bossId) emittedBosses.add(bossId);
    for (const lb of lootBindings) emittedChests.add(lb.entity.id);

    const leg: Record<string, J> = {
      name: sanitizeLegName(route.id, legIdx),
      to,
    };
    if (via && via.length > 0) leg["via"] = via;

    if (pullEntries.length > 0) {
      const pg: Record<string, J> = {
        entries: pullEntries,
        positions: pullPositions,
      };
      if (route.radius !== null) {
        const r = qToFloat32(route.radius, `/routes/${route.id}/radius`);
        if (r >= 1 && r <= 60) {
          pg["radius"] = r;
        }
      }
      leg["pull_groups"] = [pg];
      bindings.push({
        planPointer: `/legs/${legIdx}/pull_groups/0`,
        blueprintPointer: entities.get(pullIds[0]!)?.pointer ?? `/routes/${route.id}`,
        objectId: pullIds[0]!,
        ...(pullIds.length > 1 ? { relatedObjectIds: pullIds.slice(1) } : {}),
      });
    }

    if (boss && bossId && bossPtr) {
      leg["boss"] = boss;
      bindings.push({
        planPointer: `/legs/${legIdx}/boss`,
        blueprintPointer: bossPtr,
        objectId: bossId,
      });
    }

    if (afterBoss.length > 0) {
      leg["after_boss"] = afterBoss;
      for (const lb of lootBindings) {
        bindings.push({
          planPointer: `/legs/${legIdx}/after_boss/${lb.idx}/loot_object`,
          blueprintPointer: lb.entity.pointer,
          objectId: lb.entity.id,
        });
      }
    }

    bindings.push({
      planPointer: `/legs/${legIdx}/to`,
      blueprintPointer: `/routes/${route.id}`,
      objectId: route.id,
    });

    return leg;
  };

  for (const route of s.routes) {
    const leg = buildLegFromRoute(route, legs.length);
    if (leg) legs.push(leg);
  }

  // Ensure any unemitted chests with entry+spawn are included in after_boss
  if (legs.length > 0) {
    const unemittedChests = s.entities.filter(
      (e) => e.kind === "chest" && e.entry !== null && e.spawn !== null && !emittedChests.has(e.id),
    );
    if (unemittedChests.length > 0) {
      let targetLegIdx = legs.length - 1;
      for (let li = legs.length - 1; li >= 0; li--) {
        if (legs[li]!["boss"] !== undefined) {
          targetLegIdx = li;
          break;
        }
      }
      const targetLeg = legs[targetLegIdx]!;
      const existingAfter = Array.isArray(targetLeg["after_boss"])
        ? [...(targetLeg["after_boss"] as Record<string, J>[])]
        : [];
      for (const chest of unemittedChests) {
        emittedChests.add(chest.id);
        const stepIdx = existingAfter.length;
        existingAfter.push({
          loot_object: {
            entry: chest.entry!,
            spawn: chest.spawn!,
            near: toWPoint(chest.pose.anchor, s, chest.pointer),
          },
        });
        bindings.push({
          planPointer: `/legs/${targetLegIdx}/after_boss/${stepIdx}/loot_object`,
          blueprintPointer: chest.pointer,
          objectId: chest.id,
        });
      }
      targetLeg["after_boss"] = existingAfter;
    }
  }

  // Fallback: synthesize a single leg from boss/creature/chest entities if routes yielded none
  if (legs.length === 0) {
    const bosses = s.entities.filter((e) => e.kind === "boss" && e.entry !== null);
    const mobs = s.entities.filter(
      (e) =>
        e.entry !== null &&
        (e.kind === "creature" || e.kind === "trash" || e.kind === "pack"),
    );
    const chests = s.entities.filter(
      (e) => e.kind === "chest" && e.entry !== null && e.spawn !== null,
    );
    if (bosses.length === 0 && mobs.length === 0 && chests.length === 0) {
      throw new HmdError({
        exit: 2,
        code: "PLAN_EMPTY_LEGS",
        stage: "playtest",
        message: "Scene contains no route legs, pull groups, bosses, or loot objects to emit.",
        path: "/legs",
        span: null,
        profile: null,
        expected: "at least one leg with pull_groups, boss, or after_boss",
        observed: 0,
        retryable: false,
      });
    }
    const anchor = bosses[0] ?? mobs[0] ?? chests[0]!;
    const leg: Record<string, J> = {
      name: "main-route",
      to: toWPoint(anchor.pose.anchor, s, anchor.pointer),
    };
    if (mobs.length > 0) {
      leg["pull_groups"] = [
        {
          entries: mobs.map((m) => m.entry!),
          positions: mobs.map((m) => toWPoint(m.pose.anchor, s, m.pointer)),
        },
      ];
      bindings.push({
        planPointer: "/legs/0/pull_groups/0",
        blueprintPointer: mobs[0]!.pointer,
        objectId: mobs[0]!.id,
        ...(mobs.length > 1 ? { relatedObjectIds: mobs.slice(1).map((m) => m.id) } : {}),
      });
    }
    if (bosses.length > 0) {
      const b = bosses[0]!;
      leg["boss"] = {
        entry: b.entry!,
        position: toWPoint(b.pose.anchor, s, b.pointer),
      };
      bindings.push({
        planPointer: "/legs/0/boss",
        blueprintPointer: b.pointer,
        objectId: b.id,
      });
    }
    if (chests.length > 0) {
      leg["after_boss"] = chests.map((c, idx) => {
        bindings.push({
          planPointer: `/legs/0/after_boss/${idx}/loot_object`,
          blueprintPointer: c.pointer,
          objectId: c.id,
        });
        return {
          loot_object: {
            entry: c.entry!,
            spawn: c.spawn!,
            near: toWPoint(c.pose.anchor, s, c.pointer),
          },
        };
      });
    }
    legs.push(leg);
  }

  assertOffAvoid(entrance, legs, avoidBoxes);

  const docObj: Record<string, J> = {
    version: 1,
    name: planName,
    kind: "dungeon",
    status: "draft",
    map: mapId,
    entrance,
    legs,
  };
  if (entranceTrigger !== undefined) docObj["entrance_trigger"] = entranceTrigger;
  if (exteriorPortal !== undefined) docObj["portal"] = exteriorPortal;
  if (levelBand !== null) docObj["level_band"] = levelBand;
  if (hireComp !== null) docObj["hire_composition"] = hireComp;
  if (avoidBoxes.length > 0) docObj["avoid"] = avoidBoxes;

  const bytes = canonical(docObj);
  const reparsed = parse(bytes, s.input.ctx.limits);
  const validated = validatePlanDocument(reparsed.value);
  const digest = sha256(bytes);

  const agentRevision =
    (bpPlaytest ? asString(bpPlaytest["agentRevision"]) : null) ??
    "b52ca58c297e00ecfc3ca741b9412360f5195e7d";
  const profileCapabilityId =
    (bpPlaytest ? asString(bpPlaytest["profileCapabilityId"]) : null) ??
    "turtle-agent-plan-v1";

  bindings.sort(compareBindings);

  return {
    document: validated,
    member: {
      path: planPath,
      bytes,
      sha256: digest,
      byteCount: bytes.byteLength,
      role: "turtle-agent-plan",
      logicalPath: null,
      pairId: null,
    },
    binding: {
      planPath: planPathStr,
      planName,
      planVersion: 1,
      mapId,
      agentRevision,
      profileCapabilityId,
      transformId: s.input.ctx.profile.transform.id,
      bindings,
    },
  };
}
