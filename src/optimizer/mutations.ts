import { addQ, cmpQ, mulQ, rational } from "../core/coords.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type {
  Blueprint,
  Build,
  J,
  Patch,
  Policy,
  Q,
  Trial,
  Witness,
} from "../core/types.ts";
import { isPointerEditable } from "./policy.ts";

export type Operator = Trial["operator"];

export const OPERATOR_RANK: Readonly<Record<Operator, number>> = Object.freeze({
  snap: 0,
  widen: 1,
  split: 2,
  smooth: 3,
  adjust: 4,
});

const MAX_GRADE_DELTA_PER_ITER = 0.25;
const MAP_MIN_YARDS = 0;
const MAP_MAX_YARDS_EXCLUSIVE = 102400 / 3;
const MAP_MAX_YARDS_CLAMP = 34133.333;
const HARD_PROTECTED_PREFIXES = [
  "/tiles",
  "/map",
  "/lootTables",
  "/artifactRoles",
  "/targetProfileId",
  "/projectId",
] as const;

function pointerMatchesPrefix(pointer: string, prefix: string): boolean {
  if (prefix === "") return true;
  if (pointer === prefix) return true;
  return pointer.startsWith(`${prefix}/`);
}

function clampMapCoord(val: number): number {
  if (val < MAP_MIN_YARDS) return MAP_MIN_YARDS;
  if (val >= MAP_MAX_YARDS_EXCLUSIVE) return MAP_MAX_YARDS_CLAMP;
  return val;
}

function hasNonFiniteNumber(v: J): boolean {
  if (typeof v === "number") return !Number.isFinite(v);
  if (v === null || typeof v !== "object") return false;
  if (Array.isArray(v)) {
    for (const item of v) {
      if (hasNonFiniteNumber(item)) return true;
    }
    return false;
  }
  for (const val of Object.values(v)) {
    if (hasNonFiniteNumber(val as J)) return true;
  }
  return false;
}

function isEntityCoordPointer(pointer: string): boolean {
  return /^\/(placements|encounters|chests|portals)\/\d+\/(x|y)$/.test(pointer);
}

function isEdgePointer(pointer: string): boolean {
  return /^\/generation\/edges\/\d+(\/width)?$/.test(pointer);
}

function isLockedBlueprintPointer(bp: Blueprint, pointer: string, policy?: Policy): boolean {
  for (const prot of HARD_PROTECTED_PREFIXES) {
    if (pointerMatchesPrefix(pointer, prot)) return true;
  }
  if (bp.operation === "edit-area" && pointerMatchesPrefix(pointer, "/generation/operations")) {
    return true;
  }
  if (policy && !isPointerEditable(pointer, policy)) {
    return true;
  }
  return false;
}

export function classifyOperator(code: string): Operator | null {
  switch (code) {
    case "PROP_FLOATING":
    case "PROP_PENETRATION":
      return "snap";
    case "CORRIDOR_NARROW":
      return "widen";
    case "PULL_OVERLAP":
      return "split";
    case "SLOPE_EXCEEDED":
      return "smooth";
    case "SPAWN_OUT_OF_BOUNDS":
    case "SUPPORT_UNRESOLVED":
    case "HEADROOM_LOW":
    case "ROUTE_LOCKED":
      return "adjust";
    default:
      return null;
  }
}

function unescapePointerToken(token: string): string {
  return token.replace(/~1/g, "/").replace(/~0/g, "~");
}

function splitPointer(pointer: string): readonly string[] {
  if (pointer === "") return [];
  if (!pointer.startsWith("/")) return [pointer];
  return pointer.slice(1).split("/").map(unescapePointerToken);
}

function getAtPointer(root: J, pointer: string): { found: boolean; value: J } {
  const tokens = splitPointer(pointer);
  let cur: J = root;
  for (const tok of tokens) {
    if (cur === null || typeof cur !== "object") {
      return { found: false, value: null };
    }
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(tok)) return { found: false, value: null };
      const idx = Number.parseInt(tok, 10);
      if (idx < 0 || idx >= cur.length) return { found: false, value: null };
      cur = cur[idx] as J;
    } else {
      const rec = cur as Record<string, J>;
      if (!Object.prototype.hasOwnProperty.call(rec, tok)) {
        return { found: false, value: null };
      }
      cur = rec[tok] as J;
    }
  }
  return { found: true, value: cur };
}

function cloneJson(v: J): J {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((item) => cloneJson(item));
  const out: Record<string, J> = {};
  for (const [k, val] of Object.entries(v)) {
    out[k] = cloneJson(val as J);
  }
  return out;
}

function setAtPointer(
  root: J,
  pointer: string,
  value: J,
  mode: "add" | "replace",
): boolean {
  const tokens = splitPointer(pointer);
  if (tokens.length === 0) return false;
  let cur: J = root;
  for (let i = 0; i < tokens.length - 1; i++) {
    const tok = tokens[i]!;
    if (cur === null || typeof cur !== "object") return false;
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(tok)) return false;
      const idx = Number.parseInt(tok, 10);
      if (idx < 0 || idx >= cur.length) return false;
      cur = cur[idx] as J;
    } else {
      const rec = cur as Record<string, J>;
      if (!Object.prototype.hasOwnProperty.call(rec, tok)) return false;
      cur = rec[tok] as J;
    }
  }
  const last = tokens[tokens.length - 1]!;
  if (cur === null || typeof cur !== "object") return false;
  if (Array.isArray(cur)) {
    const mutable = cur as J[];
    if (mode === "add" && last === "-") {
      mutable.push(cloneJson(value));
      return true;
    }
    if (!/^\d+$/.test(last)) return false;
    const idx = Number.parseInt(last, 10);
    if (mode === "replace") {
      if (idx < 0 || idx >= mutable.length) return false;
      mutable[idx] = cloneJson(value);
      return true;
    }
    if (idx < 0 || idx > mutable.length) return false;
    mutable.splice(idx, 0, cloneJson(value));
    return true;
  }
  const rec = cur as Record<string, J>;
  if (last === "__proto__" || last === "constructor" || last === "prototype") {
    return false;
  }
  if (mode === "replace" && !Object.prototype.hasOwnProperty.call(rec, last)) {
    return false;
  }
  rec[last] = cloneJson(value);
  return true;
}

function jsonEqual(a: J, b: J): boolean {
  return sha256(canonical(a)) === sha256(canonical(b));
}

export function applyPatchToBlueprint(
  bp: Blueprint,
  patch: Patch,
  policy?: Policy,
): { readonly ok: true; readonly blueprint: Blueprint } | { readonly ok: false; readonly code: string } {
  const draft = cloneJson(bp as unknown as J);
  for (const p of patch.patches) {
    for (const op of p.operations) {
      if (hasNonFiniteNumber(op.value)) {
        return { ok: false, code: "PATCH_NONFINITE_VALUE" };
      }
      if (op.op === "test") {
        const cur = getAtPointer(draft, op.path);
        if (!cur.found || !jsonEqual(cur.value, op.value)) {
          return { ok: false, code: "PATCH_TEST_FAILED" };
        }
      } else {
        if (isLockedBlueprintPointer(bp, op.path, policy)) {
          return { ok: false, code: "PATCH_LOCKED_POINTER" };
        }
        if (isEntityCoordPointer(op.path)) {
          if (
            typeof op.value !== "number" ||
            !Number.isFinite(op.value) ||
            op.value < MAP_MIN_YARDS ||
            op.value >= MAP_MAX_YARDS_EXCLUSIVE
          ) {
            return { ok: false, code: "PATCH_OUT_OF_BOUNDS" };
          }
        }
        if (op.path.endsWith("/width") || op.path.endsWith("/radius")) {
          if (typeof op.value !== "number" || op.value <= 0) {
            return { ok: false, code: "PATCH_OUT_OF_BOUNDS" };
          }
        }
        if (
          op.path.endsWith("/amplitude") ||
          op.path.endsWith("/height") ||
          op.path.endsWith("/blend")
        ) {
          if (typeof op.value !== "number" || op.value < 0) {
            return { ok: false, code: "PATCH_OUT_OF_BOUNDS" };
          }
        }
        const ok = setAtPointer(draft, op.path, op.value, op.op);
        if (!ok) {
          return { ok: false, code: "PATCH_APPLY_FAILED" };
        }
      }
    }
  }
  return { ok: true, blueprint: draft as unknown as Blueprint };
}

export type GridOffset = {
  readonly dx: number;
  readonly dy: number;
  readonly distance2: Q;
};

function toQ(val: number): Q {
  const scaled = BigInt(Math.round(val * 10000));
  return rational(scaled, 10000n);
}

/**
 * Enumerate deterministic 2D horizontal grid offsets ordered by:
 * squared distance ascending, then signed east (dx), then signed north (dy).
 */
export function enumerateGridOffsets(
  gridStepYards: number,
  maxOffsetYards: number,
  maxVariants: number,
): readonly GridOffset[] {
  const step = gridStepYards > 0 ? gridStepYards : 0.25;
  const maxSteps = Math.max(1, Math.floor(maxOffsetYards / step + 1e-9));
  const offsets: GridOffset[] = [];

  for (let ix = -maxSteps; ix <= maxSteps; ix++) {
    for (let iy = -maxSteps; iy <= maxSteps; iy++) {
      if (ix === 0 && iy === 0) continue;
      const dx = Number((ix * step).toFixed(6));
      const dy = Number((iy * step).toFixed(6));
      const d2Num = dx * dx + dy * dy;
      if (d2Num > maxOffsetYards * maxOffsetYards + 1e-9) continue;
      offsets.push({ dx, dy, distance2: toQ(d2Num) });
    }
  }

  offsets.sort((a, b) => {
    const dc = cmpQ(a.distance2, b.distance2);
    if (dc !== 0) return dc;
    if (a.dx !== b.dx) return a.dx - b.dx;
    return a.dy - b.dy;
  });

  return offsets.slice(0, Math.max(1, maxVariants));
}

function sanitizePatchId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `p-${cleaned || "fix"}`;
  return prefixed.slice(0, 63);
}

function roundCoord(val: number, step: number): number {
  const inv = 1 / step;
  return Number((Math.round(val * inv) / inv).toFixed(6));
}

function qToNum(q: Q): number {
  return Number(q[0]) / Number(q[1]);
}

function makePatch(
  subjectSha256: string,
  patchId: string,
  objectId: string,
  evidenceIds: readonly string[],
  recheckIds: readonly string[],
  operations: readonly {
    readonly op: "test" | "add" | "replace";
    readonly path: string;
    readonly value: J;
  }[],
): Patch {
  return {
    schemaVersion: 1,
    subjectSha256,
    patches: [
      {
        patchId: sanitizePatchId(patchId),
        objectId: objectId.slice(0, 64) || "unknown",
        evidenceIds: [...evidenceIds],
        recheckIds: [...recheckIds],
        operations,
      },
    ],
  };
}

function entityPointerFor(b: Build, w: Witness): string {
  const entity = b.scene.entities.find((e) => e.id === w.entity);
  if (entity?.pointer) return entity.pointer;
  if (w.finding.instancePath) return w.finding.instancePath;
  return "";
}

function isEntityMovable(b: Build, entityId: string): boolean {
  const entity = b.scene.entities.find((e) => e.id === entityId);
  return entity ? entity.movable : false;
}

function hasLockedSeam(b: Build, pointer: string): boolean {
  // Any tile ownership pointer or locked chunk marker cannot be mutated by optimizer.
  if (pointer.startsWith("/tiles")) return true;
  const bp = b.scene.input.blueprint;
  if (bp.operation === "edit-area" && pointer.startsWith("/generation/operations")) {
    return true;
  }
  return false;
}

function sortWitnesses(b: Build, witnesses: readonly Witness[]): readonly {
  readonly witness: Witness;
  readonly operator: Operator;
  readonly pointer: string;
}[] {
  const tagged: { witness: Witness; operator: Operator; pointer: string }[] = [];
  for (const w of witnesses) {
    const op = classifyOperator(w.finding.code);
    if (op === null) continue;
    tagged.push({ witness: w, operator: op, pointer: entityPointerFor(b, w) });
  }
  tagged.sort((a, bItem) => {
    const ra = OPERATOR_RANK[a.operator];
    const rb = OPERATOR_RANK[bItem.operator];
    if (ra !== rb) return ra - rb;
    if (a.witness.finding.code !== bItem.witness.finding.code) {
      return a.witness.finding.code < bItem.witness.finding.code ? -1 : 1;
    }
    if (a.pointer !== bItem.pointer) {
      return a.pointer < bItem.pointer ? -1 : 1;
    }
    if (a.witness.entity !== bItem.witness.entity) {
      return a.witness.entity < bItem.witness.entity ? -1 : 1;
    }
    return 0;
  });
  return tagged;
}

export function mutations(b: Build, p: Policy): readonly Trial[] {
  const bp = b.scene.input.blueprint;
  const bpJson = bp as unknown as J;
  const subjectSha256 = b.scene.input.source.raw;
  const sorted = sortWitnesses(b, b.review.witnesses);
  const gridOffsets = enumerateGridOffsets(
    p.gridStepYards,
    p.maxHorizontalOffsetYards,
    p.maxVariantsPerWitness,
  );
  const trials: Trial[] = [];
  const seenPatchHashes = new Set<string>();

  const pushTrial = (operator: Operator, patch: Patch, distance2: Q): void => {
    const h = sha256(canonical(patch.patches as unknown as J));
    if (seenPatchHashes.has(h)) return;
    seenPatchHashes.add(h);
    trials.push({ operator, patch, distance2 });
  };

  for (let wi = 0; wi < sorted.length; wi++) {
    const { witness: w, operator, pointer } = sorted[wi]!;
    if (!pointer || !isPointerEditable(pointer, p) || hasLockedSeam(b, pointer)) {
      continue;
    }
    if (!isEntityMovable(b, w.entity) && operator !== "smooth") {
      continue;
    }
    const evidenceId = w.finding.evidenceId ?? `${w.finding.code}:${w.entity}`;
    const recheckId = w.finding.checkId ?? `recheck:${w.finding.code}`;
    let produced = 0;

    if (operator === "snap") {
      const zPtr = `${pointer}/z`;
      const curZ = getAtPointer(bpJson, zPtr);
      if (!curZ.found || typeof curZ.value !== "number") continue;

      let dz = 0;
      if (w.shift !== null) {
        dz = qToNum(w.shift[2]);
      } else {
        const def = qToNum(w.deficit);
        dz = w.finding.code === "PROP_FLOATING" ? -def : def;
      }
      if (dz === 0) continue;

      const nextZ = Number((curZ.value + dz).toFixed(6));
      const dQ = toQ(dz);
      const patch = makePatch(
        subjectSha256,
        `snap-${wi}-0`,
        w.entity,
        [evidenceId],
        [recheckId],
        [
          { op: "test", path: zPtr, value: curZ.value },
          { op: "replace", path: zPtr, value: nextZ },
        ],
      );
      pushTrial("snap", patch, mulQ(dQ, dQ));
      produced++;
    } else if (operator === "widen") {
      if (isEdgePointer(pointer)) {
        const widthPtr = pointer.endsWith("/width") ? pointer : `${pointer}/width`;
        const curW = getAtPointer(bpJson, widthPtr);
        if (!curW.found || typeof curW.value !== "number" || !Number.isFinite(curW.value)) {
          continue;
        }
        const def = qToNum(w.deficit);
        const dw = Math.max(
          p.gridStepYards,
          roundCoord(def > 0 ? def : p.gridStepYards, p.gridStepYards),
        );
        const nextW = Number((curW.value + dw).toFixed(6));
        const dQ = toQ(dw);
        const patch = makePatch(
          subjectSha256,
          `widen-${wi}-width`,
          w.entity,
          [evidenceId],
          [recheckId],
          [
            { op: "test", path: widthPtr, value: curW.value },
            { op: "replace", path: widthPtr, value: nextW },
          ],
        );
        pushTrial("widen", patch, mulQ(dQ, dQ));
        produced++;
        continue;
      }

      const xPtr = `${pointer}/x`;
      const yPtr = `${pointer}/y`;
      const curX = getAtPointer(bpJson, xPtr);
      const curY = getAtPointer(bpJson, yPtr);
      if (!curX.found || !curY.found || typeof curX.value !== "number" || typeof curY.value !== "number") {
        continue;
      }

      if (w.shift !== null) {
        const sx = qToNum(w.shift[0]);
        const sy = qToNum(w.shift[1]);
        const nextX = clampMapCoord(roundCoord(curX.value + sx, p.gridStepYards));
        const nextY = clampMapCoord(roundCoord(curY.value + sy, p.gridStepYards));
        if (nextX !== curX.value || nextY !== curY.value) {
          const d2 = addQ(
            mulQ(toQ(nextX - curX.value), toQ(nextX - curX.value)),
            mulQ(toQ(nextY - curY.value), toQ(nextY - curY.value)),
          );
          const patch = makePatch(
            subjectSha256,
            `widen-${wi}-shift`,
            w.entity,
            [evidenceId],
            [recheckId],
            [
              { op: "test", path: xPtr, value: curX.value },
              { op: "test", path: yPtr, value: curY.value },
              { op: "replace", path: xPtr, value: nextX },
              { op: "replace", path: yPtr, value: nextY },
            ],
          );
          pushTrial("widen", patch, d2);
          produced++;
        }
      }

      for (let oi = 0; oi < gridOffsets.length && produced < p.maxVariantsPerWitness; oi++) {
        const off = gridOffsets[oi]!;
        const nextX = clampMapCoord(roundCoord(curX.value + off.dx, p.gridStepYards));
        const nextY = clampMapCoord(roundCoord(curY.value + off.dy, p.gridStepYards));
        if (nextX === curX.value && nextY === curY.value) continue;
        const d2 = addQ(
          mulQ(toQ(nextX - curX.value), toQ(nextX - curX.value)),
          mulQ(toQ(nextY - curY.value), toQ(nextY - curY.value)),
        );
        const patch = makePatch(
          subjectSha256,
          `widen-${wi}-${oi}`,
          w.entity,
          [evidenceId],
          [recheckId],
          [
            { op: "test", path: xPtr, value: curX.value },
            { op: "test", path: yPtr, value: curY.value },
            { op: "replace", path: xPtr, value: nextX },
            { op: "replace", path: yPtr, value: nextY },
          ],
        );
        pushTrial("widen", patch, d2);
        produced++;
      }
    } else if (operator === "split") {
      const xPtr = `${pointer}/x`;
      const yPtr = `${pointer}/y`;
      const curX = getAtPointer(bpJson, xPtr);
      const curY = getAtPointer(bpJson, yPtr);
      if (!curX.found || !curY.found || typeof curX.value !== "number" || typeof curY.value !== "number") {
        continue;
      }
      const def = Math.max(p.gridStepYards, qToNum(w.deficit) + p.gridStepYards);
      const clampedDef = Math.min(def, p.maxHorizontalOffsetYards);
      const stepDist = roundCoord(clampedDef, p.gridStepYards);
      if (stepDist <= 0 || stepDist > p.maxHorizontalOffsetYards + 1e-9) {
        continue;
      }
      const dirs: readonly [number, number][] = [
        [stepDist, 0],
        [-stepDist, 0],
        [0, stepDist],
        [0, -stepDist],
      ];
      for (let di = 0; di < dirs.length && produced < p.maxVariantsPerWitness; di++) {
        const [dx, dy] = dirs[di]!;
        const nextX = clampMapCoord(roundCoord(curX.value + dx, p.gridStepYards));
        const nextY = clampMapCoord(roundCoord(curY.value + dy, p.gridStepYards));
        const actualDx = nextX - curX.value;
        const actualDy = nextY - curY.value;
        if (actualDx === 0 && actualDy === 0) continue;
        if (Math.hypot(actualDx, actualDy) > p.maxHorizontalOffsetYards + 1e-9) continue;
        const d2 = addQ(mulQ(toQ(actualDx), toQ(actualDx)), mulQ(toQ(actualDy), toQ(actualDy)));
        const patch = makePatch(
          subjectSha256,
          `split-${wi}-${di}`,
          w.entity,
          [evidenceId],
          [recheckId],
          [
            { op: "test", path: xPtr, value: curX.value },
            { op: "test", path: yPtr, value: curY.value },
            { op: "replace", path: xPtr, value: nextX },
            { op: "replace", path: yPtr, value: nextY },
          ],
        );
        pushTrial("split", patch, d2);
        produced++;
      }
    } else if (operator === "smooth") {
      // Smooth editable generation amplitude or plateau (blend, height), clamped to <= 0.25 yards per iteration.
      const isDirectBlend = pointer.endsWith("/blend");
      const isDirectHeight = pointer.endsWith("/height");
      const isDirectAmp = pointer.endsWith("/amplitude");

      if (!isDirectBlend && !isDirectHeight && produced < p.maxVariantsPerWitness) {
        const ampPtr = isDirectAmp ? pointer : `${pointer}/amplitude`;
        const curAmp = getAtPointer(bpJson, ampPtr);
        if (curAmp.found && typeof curAmp.value === "number" && Number.isFinite(curAmp.value) && curAmp.value > 0) {
          const delta = Math.min(MAX_GRADE_DELTA_PER_ITER, curAmp.value);
          const nextAmp = Number((curAmp.value - delta).toFixed(6));
          const dQ = toQ(delta);
          const patch = makePatch(
            subjectSha256,
            `smooth-${wi}-amp`,
            w.entity,
            [evidenceId],
            [recheckId],
            [
              { op: "test", path: ampPtr, value: curAmp.value },
              { op: "replace", path: ampPtr, value: nextAmp },
            ],
          );
          pushTrial("smooth", patch, mulQ(dQ, dQ));
          produced++;
        }
      }

      if (!isDirectAmp && !isDirectHeight && produced < p.maxVariantsPerWitness) {
        const blendPtr = isDirectBlend ? pointer : `${pointer}/blend`;
        const curBlend = getAtPointer(bpJson, blendPtr);
        if (curBlend.found && typeof curBlend.value === "number" && Number.isFinite(curBlend.value) && curBlend.value >= 0) {
          const nextBlend = Number((curBlend.value + MAX_GRADE_DELTA_PER_ITER).toFixed(6));
          const dQ = toQ(MAX_GRADE_DELTA_PER_ITER);
          const patch = makePatch(
            subjectSha256,
            `smooth-${wi}-blend`,
            w.entity,
            [evidenceId],
            [recheckId],
            [
              { op: "test", path: blendPtr, value: curBlend.value },
              { op: "replace", path: blendPtr, value: nextBlend },
            ],
          );
          pushTrial("smooth", patch, mulQ(dQ, dQ));
          produced++;
        }
      }

      if (!isDirectAmp && !isDirectBlend && produced < p.maxVariantsPerWitness) {
        const heightPtr = isDirectHeight ? pointer : `${pointer}/height`;
        const curHeight = getAtPointer(bpJson, heightPtr);
        if (curHeight.found && typeof curHeight.value === "number" && Number.isFinite(curHeight.value) && curHeight.value > 0) {
          const delta = Math.min(MAX_GRADE_DELTA_PER_ITER, curHeight.value);
          const nextHeight = Number((curHeight.value - delta).toFixed(6));
          const dQ = toQ(delta);
          const patch = makePatch(
            subjectSha256,
            `smooth-${wi}-height`,
            w.entity,
            [evidenceId],
            [recheckId],
            [
              { op: "test", path: heightPtr, value: curHeight.value },
              { op: "replace", path: heightPtr, value: nextHeight },
            ],
          );
          pushTrial("smooth", patch, mulQ(dQ, dQ));
          produced++;
        }
      }
    } else if (operator === "adjust") {
      // Do not pretend to fix HEADROOM_LOW or ROUTE_LOCKED with horizontal (x, y) nudges.
      if (w.finding.code === "HEADROOM_LOW" || w.finding.code === "ROUTE_LOCKED") {
        continue;
      }
      const xPtr = `${pointer}/x`;
      const yPtr = `${pointer}/y`;
      const curX = getAtPointer(bpJson, xPtr);
      const curY = getAtPointer(bpJson, yPtr);
      if (!curX.found || !curY.found || typeof curX.value !== "number" || typeof curY.value !== "number") {
        continue;
      }

      if (w.shift !== null && produced < p.maxVariantsPerWitness) {
        const sx = qToNum(w.shift[0]);
        const sy = qToNum(w.shift[1]);
        const nextX = clampMapCoord(roundCoord(curX.value + sx, p.gridStepYards));
        const nextY = clampMapCoord(roundCoord(curY.value + sy, p.gridStepYards));
        if (nextX !== curX.value || nextY !== curY.value) {
          const actualDx = nextX - curX.value;
          const actualDy = nextY - curY.value;
          const d2 = addQ(mulQ(toQ(actualDx), toQ(actualDx)), mulQ(toQ(actualDy), toQ(actualDy)));
          const patch = makePatch(
            subjectSha256,
            `adjust-${wi}-shift`,
            w.entity,
            [evidenceId],
            [recheckId],
            [
              { op: "test", path: xPtr, value: curX.value },
              { op: "test", path: yPtr, value: curY.value },
              { op: "replace", path: xPtr, value: nextX },
              { op: "replace", path: yPtr, value: nextY },
            ],
          );
          pushTrial("adjust", patch, d2);
          produced++;
        }
      }

      for (let oi = 0; oi < gridOffsets.length && produced < p.maxVariantsPerWitness; oi++) {
        const off = gridOffsets[oi]!;
        const nextX = clampMapCoord(roundCoord(curX.value + off.dx, p.gridStepYards));
        const nextY = clampMapCoord(roundCoord(curY.value + off.dy, p.gridStepYards));
        if (nextX === curX.value && nextY === curY.value) continue;
        const actualDx = nextX - curX.value;
        const actualDy = nextY - curY.value;
        const d2 = addQ(mulQ(toQ(actualDx), toQ(actualDx)), mulQ(toQ(actualDy), toQ(actualDy)));
        const patch = makePatch(
          subjectSha256,
          `adjust-${wi}-${oi}`,
          w.entity,
          [evidenceId],
          [recheckId],
          [
            { op: "test", path: xPtr, value: curX.value },
            { op: "test", path: yPtr, value: curY.value },
            { op: "replace", path: xPtr, value: nextX },
            { op: "replace", path: yPtr, value: nextY },
          ],
        );
        pushTrial("adjust", patch, d2);
        produced++;
      }
    }
  }

  return trials;
}
