/**
 * Static geometry verification, object grounding audit/repair, and WMO overlap checks.
 *
 * Clean-room TypeScript implementation inspired by:
 * - `noggit-cinder` (`f0cbf27`, `src/noggit/everwood/MapCheck.hpp`)
 * - `MangosSuperUI` (`c04f490`, `Services/WorldPacks/WorldPackAudit.cs` G2–G14, `WorldPackGeometry.cs`)
 */

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface EulerDeg {
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
}

export interface LocalBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

export interface GroundableObject {
  readonly id: string;
  readonly model: string;
  readonly position: Vec3;
  readonly rotation?: EulerDeg;
  readonly scale?: number;
  readonly bounds?: LocalBounds;
}

export type GroundingClassification =
  | "grounded"
  | "floating"
  | "partly_floating"
  | "buried"
  | "skipped";

export interface AuditGroundingOptions {
  /** Positive gap threshold (yards) above which an object is considered floating. Default: `0.15`. */
  readonly floatTolerance?: number;
  /** Positive depth threshold (yards) below which an object is considered buried. Default: `0.25`. */
  readonly buryTolerance?: number;
  /** Case-insensitive regexes or substrings of model names to skip (hanging/plant props). */
  readonly skipPatterns?: readonly (string | RegExp)[];
  /** If true, omit default hanging/plant skip patterns. Default: `false`. */
  readonly disableDefaultSkipPatterns?: boolean;
}

export interface GroundingFinding {
  readonly objectId: string;
  readonly model: string;
  readonly classification: GroundingClassification;
  /** Signed vertical gap at the worst/primary sample (`baseZ - groundZ`). */
  readonly deltaZ: number;
  /** Minimum `baseZ - groundZ` across sampled footprint points. */
  readonly minDeltaZ: number;
  /** Maximum `baseZ - groundZ` across sampled footprint points. */
  readonly maxDeltaZ: number;
  /** Suggested vertical offset to add to `object.position.z` to ground it cleanly. */
  readonly suggestedOffsetZ: number;
  /** Support terrain Z sampled at the object origin. */
  readonly supportZ: number;
  /** Present when `classification === "skipped"`. */
  readonly skipReason?: string;
}

export interface WmoPlacement {
  readonly id: string;
  readonly model: string;
  readonly position: Vec3;
  readonly rotation?: EulerDeg;
  readonly scale?: number;
  readonly bounds: LocalBounds;
}

export interface WmoOverlapFinding {
  readonly aId: string;
  readonly bId: string;
  readonly aModel: string;
  readonly bModel: string;
  /** Estimated minimum penetration depth in yards along the separating axis. */
  readonly overlapDepth: number;
  readonly tolerance: number;
  readonly usedObb: boolean;
}

export interface DuplicateWmoFinding {
  readonly aId: string;
  readonly bId: string;
  readonly model: string;
  readonly positionDistance: number;
  readonly rotationDeltaDeg: number;
}

export type GroundingFixMode = "rest" | "settle" | "align";

export interface FixGroundingOptions {
  /** Embed depth (yards) for `"settle"` mode. Default: `0.05`. */
  readonly settleDepth?: number;
  /** Maximum allowed tilt from vertical (degrees) for `"align"` mode. Default: `25`. */
  readonly maxTiltDeg?: number;
}

export interface GroundingFixResult<T extends GroundableObject = GroundableObject> {
  readonly object: T;
  readonly mode: GroundingFixMode;
  readonly offsetZ: number;
  readonly tiltDeg: number;
  readonly clamped: boolean;
}

export interface SpawnPoint {
  readonly id: string;
  readonly position: Vec3;
  readonly maxClearance?: number;
}

export interface PatrolWaypoint {
  readonly pathId: string;
  readonly index: number;
  readonly position: Vec3;
}

export interface ChunkSeamEdge {
  readonly id: string;
  readonly heightsA: readonly number[];
  readonly heightsB: readonly number[];
  readonly maxGap?: number;
}

export interface TerrainHole {
  readonly id: string;
  readonly position: Vec3;
  readonly size: number;
}

export interface WorldPackGeometryInput {
  readonly wmos?: readonly WmoPlacement[];
  readonly objects?: readonly GroundableObject[];
  readonly spawns?: readonly SpawnPoint[];
  readonly patrolWaypoints?: readonly PatrolWaypoint[];
  readonly chunkSeams?: readonly ChunkSeamEdge[];
  readonly terrainHoles?: readonly TerrainHole[];
  readonly getGroundZ?: (x: number, y: number) => number;
  readonly wmoOverlapTolerance?: number;
  readonly duplicatePosTolerance?: number;
  readonly duplicateRotTolerance?: number;
  readonly seamCrackTolerance?: number;
  readonly spawnClearanceTolerance?: number;
  readonly groundingOptions?: AuditGroundingOptions;
  readonly minScale?: number;
  readonly maxScale?: number;
}

export type WorldPackRuleId =
  | "G2"
  | "G3"
  | "G4"
  | "G5"
  | "G6"
  | "G7"
  | "G8"
  | "G9"
  | "G10"
  | "G11"
  | "G12"
  | "G13"
  | "G14";

export type WorldPackFindingSeverity = "error" | "warning" | "info";

export interface WorldPackFinding {
  readonly ruleId: WorldPackRuleId;
  readonly code: string;
  readonly severity: WorldPackFindingSeverity;
  readonly message: string;
  readonly objectId?: string;
  readonly relatedId?: string;
  readonly location?: Vec3;
  readonly value?: number;
  readonly threshold?: number;
}

export interface WorldPackRuleResult {
  readonly ruleId: WorldPackRuleId;
  readonly label: string;
  readonly status: "pass" | "fail" | "skipped";
  readonly findingCount: number;
}

export interface WorldPackGeometryReport {
  readonly passed: boolean;
  readonly rules: readonly WorldPackRuleResult[];
  readonly findings: readonly WorldPackFinding[];
  readonly summary: {
    readonly errorCount: number;
    readonly warningCount: number;
    readonly infoCount: number;
  };
}

const DEFAULT_SKIP_PATTERNS: readonly RegExp[] = [
  /hanging/i,
  /chandelier/i,
  /lantern.*chain/i,
  /vine/i,
  /ivy/i,
  /moss/i,
  /kelp/i,
  /seaweed/i,
  /banner/i,
  /drape/i,
  /cobweb/i,
  /icicle/i,
  /stalactite/i,
  /plant/i,
  /flower/i,
  /fern/i,
  /bush/i,
  /grass/i,
  /weed/i,
  /lilypad/i,
];

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPS = 1e-9;

function normalizeModelKey(model: string): string {
  return model.trim().replace(/\\/g, "/").toLowerCase();
}

function isFiniteVec3(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function matchesSkipPattern(
  model: string,
  patterns: readonly (string | RegExp)[],
): string | null {
  for (const pat of patterns) {
    if (typeof pat === "string") {
      if (pat.length > 0 && model.toLowerCase().includes(pat.toLowerCase())) {
        return pat;
      }
    } else if (pat.test(model)) {
      return pat.source;
    }
  }
  return null;
}

function rotationAxes(rot: EulerDeg | undefined): readonly [Vec3, Vec3, Vec3] {
  if (rot === undefined) {
    return [
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 1 },
    ];
  }
  const r = rot.roll * DEG_TO_RAD;
  const p = rot.pitch * DEG_TO_RAD;
  const y = rot.yaw * DEG_TO_RAD;

  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const cy = Math.cos(y);
  const sy = Math.sin(y);

  // Z (yaw) * Y (pitch) * X (roll)
  return [
    { x: cy * cp, y: sy * cp, z: -sp },
    { x: cy * sp * sr - sy * cr, y: sy * sp * sr + cy * cr, z: cp * sr },
    { x: cy * sp * cr + sy * sr, y: sy * sp * cr - cy * sr, z: cp * cr },
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vecLen(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function normalizeVec(a: Vec3): Vec3 | null {
  const len = vecLen(a);
  if (!Number.isFinite(len) || len <= EPS) return null;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

interface Obb {
  readonly center: Vec3;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly half: Vec3;
  readonly hasRotation: boolean;
}

function hasNonZeroRotation(rot: EulerDeg | undefined): boolean {
  if (rot === undefined) return false;
  return (
    Math.abs(rot.roll) > EPS ||
    Math.abs(rot.pitch) > EPS ||
    Math.abs(rot.yaw) > EPS
  );
}

function toObb(wmo: WmoPlacement): Obb {
  const scale = wmo.scale ?? 1;
  const localCenter: Vec3 = {
    x: (wmo.bounds.min.x + wmo.bounds.max.x) * 0.5 * scale,
    y: (wmo.bounds.min.y + wmo.bounds.max.y) * 0.5 * scale,
    z: (wmo.bounds.min.z + wmo.bounds.max.z) * 0.5 * scale,
  };
  const half: Vec3 = {
    x: Math.abs(wmo.bounds.max.x - wmo.bounds.min.x) * 0.5 * scale,
    y: Math.abs(wmo.bounds.max.y - wmo.bounds.min.y) * 0.5 * scale,
    z: Math.abs(wmo.bounds.max.z - wmo.bounds.min.z) * 0.5 * scale,
  };
  const axes = rotationAxes(wmo.rotation);
  const center: Vec3 = {
    x:
      wmo.position.x +
      axes[0].x * localCenter.x +
      axes[1].x * localCenter.y +
      axes[2].x * localCenter.z,
    y:
      wmo.position.y +
      axes[0].y * localCenter.x +
      axes[1].y * localCenter.y +
      axes[2].y * localCenter.z,
    z:
      wmo.position.z +
      axes[0].z * localCenter.x +
      axes[1].z * localCenter.y +
      axes[2].z * localCenter.z,
  };
  return {
    center,
    axes,
    half,
    hasRotation: hasNonZeroRotation(wmo.rotation),
  };
}

function worldAabbOfObb(obb: Obb): LocalBounds {
  const hx =
    Math.abs(obb.axes[0].x) * obb.half.x +
    Math.abs(obb.axes[1].x) * obb.half.y +
    Math.abs(obb.axes[2].x) * obb.half.z;
  const hy =
    Math.abs(obb.axes[0].y) * obb.half.x +
    Math.abs(obb.axes[1].y) * obb.half.y +
    Math.abs(obb.axes[2].y) * obb.half.z;
  const hz =
    Math.abs(obb.axes[0].z) * obb.half.x +
    Math.abs(obb.axes[1].z) * obb.half.y +
    Math.abs(obb.axes[2].z) * obb.half.z;
  return {
    min: { x: obb.center.x - hx, y: obb.center.y - hy, z: obb.center.z - hz },
    max: { x: obb.center.x + hx, y: obb.center.y + hy, z: obb.center.z + hz },
  };
}

function obbProjectRadius(obb: Obb, axis: Vec3): number {
  return (
    Math.abs(dot(obb.axes[0], axis)) * obb.half.x +
    Math.abs(dot(obb.axes[1], axis)) * obb.half.y +
    Math.abs(dot(obb.axes[2], axis)) * obb.half.z
  );
}

/**
 * Returns minimum penetration depth along any SAT separating axis,
 * or `0` if separated.
 */
function obbOverlapDepth(a: Obb, b: Obb): number {
  const d: Vec3 = {
    x: b.center.x - a.center.x,
    y: b.center.y - a.center.y,
    z: b.center.z - a.center.z,
  };

  let minOverlap = Number.POSITIVE_INFINITY;

  const testAxis = (rawAxis: Vec3): boolean => {
    const axis = normalizeVec(rawAxis);
    if (axis === null) return true;
    const dist = Math.abs(dot(d, axis));
    const ra = obbProjectRadius(a, axis);
    const rb = obbProjectRadius(b, axis);
    const overlap = ra + rb - dist;
    if (overlap <= 0) return false;
    if (overlap < minOverlap) minOverlap = overlap;
    return true;
  };

  for (const ax of a.axes) {
    if (!testAxis(ax)) return 0;
  }
  for (const bx of b.axes) {
    if (!testAxis(bx)) return 0;
  }
  if (a.hasRotation || b.hasRotation) {
    for (const ax of a.axes) {
      for (const bx of b.axes) {
        if (!testAxis(cross(ax, bx))) return 0;
      }
    }
  }

  return Number.isFinite(minOverlap) ? minOverlap : 0;
}

function pointInsideObb(p: Vec3, obb: Obb, margin = 0): boolean {
  const rel: Vec3 = {
    x: p.x - obb.center.x,
    y: p.y - obb.center.y,
    z: p.z - obb.center.z,
  };
  const lx = Math.abs(dot(rel, obb.axes[0]));
  const ly = Math.abs(dot(rel, obb.axes[1]));
  const lz = Math.abs(dot(rel, obb.axes[2]));
  return (
    lx < obb.half.x - margin &&
    ly < obb.half.y - margin &&
    lz < obb.half.z - margin
  );
}

function angleDiffDeg(a: number, b: number): number {
  let diff = ((a - b) % 360 + 540) % 360 - 180;
  if (diff < 0) diff = -diff;
  return diff;
}

function maxRotationDeltaDeg(a: EulerDeg | undefined, b: EulerDeg | undefined): number {
  const ar = a?.roll ?? 0;
  const ap = a?.pitch ?? 0;
  const ay = a?.yaw ?? 0;
  const br = b?.roll ?? 0;
  const bp = b?.pitch ?? 0;
  const by = b?.yaw ?? 0;
  return Math.max(angleDiffDeg(ar, br), angleDiffDeg(ap, bp), angleDiffDeg(ay, by));
}

function footprintSamplesForObject(obj: GroundableObject): readonly { x: number; y: number; baseZ: number }[] {
  const scale = obj.scale ?? 1;
  if (obj.bounds === undefined) {
    return [{ x: obj.position.x, y: obj.position.y, baseZ: obj.position.z }];
  }
  const minX = obj.bounds.min.x * scale;
  const maxX = obj.bounds.max.x * scale;
  const minY = obj.bounds.min.y * scale;
  const maxY = obj.bounds.max.y * scale;
  const minZ = obj.bounds.min.z * scale;
  const axes = rotationAxes(obj.rotation);
  const localCorners: readonly [number, number][] = [
    [(minX + maxX) * 0.5, (minY + maxY) * 0.5],
    [minX, minY],
    [maxX, minY],
    [minX, maxY],
    [maxX, maxY],
  ];
  return localCorners.map(([lx, ly]) => ({
    x: obj.position.x + axes[0].x * lx + axes[1].x * ly + axes[2].x * minZ,
    y: obj.position.y + axes[0].y * lx + axes[1].y * ly + axes[2].y * minZ,
    baseZ: obj.position.z + axes[0].z * lx + axes[1].z * ly + axes[2].z * minZ,
  }));
}

/**
 * Audits objects against a terrain/support height query and classifies each as
 * `grounded`, `floating`, `partly_floating`, `buried`, or `skipped`.
 */
export function auditObjectGrounding(
  objects: readonly GroundableObject[],
  getGroundZ: (x: number, y: number) => number,
  opts: AuditGroundingOptions = {},
): GroundingFinding[] {
  const floatTol = opts.floatTolerance ?? 0.15;
  const buryTol = opts.buryTolerance ?? 0.25;
  const patterns: readonly (string | RegExp)[] = opts.disableDefaultSkipPatterns
    ? (opts.skipPatterns ?? [])
    : [...DEFAULT_SKIP_PATTERNS, ...(opts.skipPatterns ?? [])];

  const findings: GroundingFinding[] = [];

  for (const obj of objects) {
    const skipReason = matchesSkipPattern(obj.model, patterns);
    if (skipReason !== null) {
      findings.push({
        objectId: obj.id,
        model: obj.model,
        classification: "skipped",
        deltaZ: 0,
        minDeltaZ: 0,
        maxDeltaZ: 0,
        suggestedOffsetZ: 0,
        supportZ: getGroundZ(obj.position.x, obj.position.y),
        skipReason,
      });
      continue;
    }

    const samples = footprintSamplesForObject(obj);
    let minDelta = Number.POSITIVE_INFINITY;
    let maxDelta = Number.NEGATIVE_INFINITY;
    let floatingCount = 0;
    let buriedCount = 0;
    let originSupportZ = getGroundZ(obj.position.x, obj.position.y);

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i]!;
      const gz = getGroundZ(s.x, s.y);
      if (i === 0) originSupportZ = gz;
      const d = s.baseZ - gz;
      if (d < minDelta) minDelta = d;
      if (d > maxDelta) maxDelta = d;
      if (d > floatTol) floatingCount++;
      if (d < -buryTol) buriedCount++;
    }

    let classification: GroundingClassification;
    let deltaZ: number;
    let suggestedOffsetZ: number;

    if (floatingCount === samples.length) {
      classification = "floating";
      deltaZ = minDelta;
      suggestedOffsetZ = -minDelta;
    } else if (floatingCount > 0) {
      classification = "partly_floating";
      deltaZ = maxDelta;
      suggestedOffsetZ = -maxDelta;
    } else if (buriedCount === samples.length || buriedCount > 0) {
      classification = "buried";
      deltaZ = minDelta;
      suggestedOffsetZ = -minDelta;
    } else {
      classification = "grounded";
      deltaZ = (minDelta + maxDelta) * 0.5;
      suggestedOffsetZ = 0;
    }

    findings.push({
      objectId: obj.id,
      model: obj.model,
      classification,
      deltaZ,
      minDeltaZ: minDelta,
      maxDeltaZ: maxDelta,
      suggestedOffsetZ,
      supportZ: originSupportZ,
    });
  }

  return findings;
}

/**
 * Detects 3D AABB/OBB overlap between placed WMOs beyond `tolerance` yards.
 */
export function detectWmoOverlaps(
  wmos: readonly WmoPlacement[],
  tolerance = 0.2,
): WmoOverlapFinding[] {
  const findings: WmoOverlapFinding[] = [];
  const obbs = wmos.map(toObb);
  const aabbs = obbs.map(worldAabbOfObb);

  for (let i = 0; i < wmos.length; i++) {
    const a = wmos[i]!;
    const boxA = aabbs[i]!;
    const obbA = obbs[i]!;
    for (let j = i + 1; j < wmos.length; j++) {
      const b = wmos[j]!;
      const boxB = aabbs[j]!;
      // Fast world AABB reject
      if (
        boxA.max.x - boxB.min.x <= tolerance ||
        boxB.max.x - boxA.min.x <= tolerance ||
        boxA.max.y - boxB.min.y <= tolerance ||
        boxB.max.y - boxA.min.y <= tolerance ||
        boxA.max.z - boxB.min.z <= tolerance ||
        boxB.max.z - boxA.min.z <= tolerance
      ) {
        continue;
      }

      const obbB = obbs[j]!;
      const depth = obbOverlapDepth(obbA, obbB);
      if (depth > tolerance) {
        findings.push({
          aId: a.id,
          bId: b.id,
          aModel: a.model,
          bModel: b.model,
          overlapDepth: depth,
          tolerance,
          usedObb: obbA.hasRotation || obbB.hasRotation,
        });
      }
    }
  }

  return findings;
}

/**
 * Detects duplicate WMO placements sharing the same model at nearly identical
 * position and rotation.
 */
export function detectDuplicateWmos(
  wmos: readonly WmoPlacement[],
  posTol = 0.05,
  rotTol = 0.5,
): DuplicateWmoFinding[] {
  const findings: DuplicateWmoFinding[] = [];
  const keys = wmos.map((w) => normalizeModelKey(w.model));

  for (let i = 0; i < wmos.length; i++) {
    const a = wmos[i]!;
    const keyA = keys[i]!;
    for (let j = i + 1; j < wmos.length; j++) {
      if (keyA !== keys[j]) continue;
      const b = wmos[j]!;
      const dist = Math.hypot(
        a.position.x - b.position.x,
        a.position.y - b.position.y,
        a.position.z - b.position.z,
      );
      if (dist > posTol) continue;
      const rotDelta = maxRotationDeltaDeg(a.rotation, b.rotation);
      if (rotDelta > rotTol) continue;
      findings.push({
        aId: a.id,
        bId: b.id,
        model: a.model,
        positionDistance: dist,
        rotationDeltaDeg: rotDelta,
      });
    }
  }

  return findings;
}

/**
 * Repositions (and optionally tilts) an object onto `supportZ`.
 * - `"rest"`: places the bottom of the object flush with `supportZ`.
 * - `"settle"`: embeds the object slightly into terrain by `settleDepth`.
 * - `"align"`: rests at `supportZ` and aligns roll/pitch to `surfaceNormal`,
 *   clamped to `maxTiltDeg` so the object stays upright.
 */
export function fixObjectGrounding<T extends GroundableObject>(
  obj: T,
  supportZ: number,
  mode: GroundingFixMode,
  surfaceNormal?: Vec3,
  opts: FixGroundingOptions = {},
): GroundingFixResult<T> {
  const scale = obj.scale ?? 1;
  const localMinZ = (obj.bounds?.min.z ?? 0) * scale;
  const settleDepth = opts.settleDepth ?? 0.05;
  const maxTiltDeg = Math.max(0, Math.min(89, opts.maxTiltDeg ?? 25));

  const targetZ =
    mode === "settle"
      ? supportZ - localMinZ - settleDepth
      : supportZ - localMinZ;
  const offsetZ = targetZ - obj.position.z;

  let nextRotation: EulerDeg | undefined = obj.rotation;
  let tiltDeg = 0;
  let clamped = false;

  if (mode === "align" && surfaceNormal !== undefined) {
    const unit = normalizeVec(surfaceNormal);
    if (unit !== null) {
      // Ensure normal points generally upward
      const nx = unit.z < 0 ? -unit.x : unit.x;
      const ny = unit.z < 0 ? -unit.y : unit.y;
      const nz = unit.z < 0 ? -unit.z : unit.z;

      const rawTiltRad = Math.acos(Math.max(-1, Math.min(1, nz)));
      const rawTiltDeg = rawTiltRad * RAD_TO_DEG;
      const maxTiltRad = maxTiltDeg * DEG_TO_RAD;

      let effNx = nx;
      let effNy = ny;
      let effNz = nz;

      if (rawTiltDeg > maxTiltDeg) {
        clamped = true;
        tiltDeg = maxTiltDeg;
        const horiz = Math.hypot(nx, ny);
        if (horiz > EPS) {
          const sinMax = Math.sin(maxTiltRad);
          effNx = (nx / horiz) * sinMax;
          effNy = (ny / horiz) * sinMax;
          effNz = Math.cos(maxTiltRad);
        }
      } else {
        tiltDeg = rawTiltDeg;
      }

      const yaw = obj.rotation?.yaw ?? 0;
      const yawRad = yaw * DEG_TO_RAD;
      const cy = Math.cos(yawRad);
      const sy = Math.sin(yawRad);

      // Transform upward normal into yaw-local frame to derive pitch/roll
      const localNx = cy * effNx + sy * effNy;
      const localNy = -sy * effNx + cy * effNy;
      const pitch = Math.atan2(localNx, effNz) * RAD_TO_DEG;
      const roll = Math.atan2(-localNy, effNz) * RAD_TO_DEG;

      nextRotation = { roll, pitch, yaw };
    }
  }

  const updatedPosition: Vec3 = {
    x: obj.position.x,
    y: obj.position.y,
    z: targetZ,
  };

  const updatedObject: T =
    nextRotation !== undefined
      ? { ...obj, position: updatedPosition, rotation: nextRotation }
      : { ...obj, position: updatedPosition };

  return {
    object: updatedObject,
    mode,
    offsetZ,
    tiltDeg,
    clamped,
  };
}

/**
 * Static G2–G14 geometry verifier for world-pack placements.
 * Checks WMO overlaps, duplicate WMOs, props inside WMOs, object grounding,
 * spawn/patrol ground clearance, chunk seam cracks, uncovered terrain holes,
 * scale validity, and coordinate finiteness.
 */
export function auditWorldPackGeometry(
  input: WorldPackGeometryInput,
): WorldPackGeometryReport {
  const wmos = input.wmos ?? [];
  const objects = input.objects ?? [];
  const spawns = input.spawns ?? [];
  const waypoints = input.patrolWaypoints ?? [];
  const seams = input.chunkSeams ?? [];
  const holes = input.terrainHoles ?? [];
  const getGroundZ = input.getGroundZ;

  const wmoOverlapTol = input.wmoOverlapTolerance ?? 0.2;
  const dupPosTol = input.duplicatePosTolerance ?? 0.05;
  const dupRotTol = input.duplicateRotTolerance ?? 0.5;
  const seamTol = input.seamCrackTolerance ?? 0.05;
  const spawnTol = input.spawnClearanceTolerance ?? 0.5;
  const minScale = input.minScale ?? 0.1;
  const maxScale = input.maxScale ?? 10;

  const findings: WorldPackFinding[] = [];
  const ruleMeta: readonly { id: WorldPackRuleId; label: string; active: boolean }[] = [
    { id: "G2", label: "WMO overlap check", active: wmos.length > 1 },
    { id: "G3", label: "Duplicate WMO check", active: wmos.length > 1 },
    { id: "G4", label: "Prop-inside-WMO check", active: wmos.length > 0 && objects.length > 0 },
    { id: "G5", label: "Object grounding audit", active: objects.length > 0 && getGroundZ !== undefined },
    { id: "G6", label: "Spawn ground clearance", active: spawns.length > 0 && getGroundZ !== undefined },
    { id: "G7", label: "Patrol waypoint ground clearance", active: waypoints.length > 0 && getGroundZ !== undefined },
    { id: "G8", label: "Chunk seam crack check", active: seams.length > 0 },
    { id: "G9", label: "Terrain hole WMO coverage", active: holes.length > 0 },
    { id: "G10", label: "WMO bounds validity", active: wmos.length > 0 },
    { id: "G11", label: "Object scale validity", active: objects.length > 0 || wmos.length > 0 },
    { id: "G12", label: "Spawn inside WMO check", active: spawns.length > 0 && wmos.length > 0 },
    { id: "G13", label: "Patrol waypoint continuity", active: waypoints.length > 1 },
    { id: "G14", label: "Coordinate finiteness hygiene", active: wmos.length > 0 || objects.length > 0 || spawns.length > 0 || waypoints.length > 0 },
  ];

  // G2: WMO overlaps
  for (const ov of detectWmoOverlaps(wmos, wmoOverlapTol)) {
    findings.push({
      ruleId: "G2",
      code: "WMO_OVERLAP",
      severity: "error",
      message: `WMO "${ov.aId}" overlaps "${ov.bId}" by ${ov.overlapDepth.toFixed(3)} yd (tol ${ov.tolerance}).`,
      objectId: ov.aId,
      relatedId: ov.bId,
      value: ov.overlapDepth,
      threshold: ov.tolerance,
    });
  }

  // G3: Duplicate WMOs
  for (const dup of detectDuplicateWmos(wmos, dupPosTol, dupRotTol)) {
    findings.push({
      ruleId: "G3",
      code: "WMO_DUPLICATE",
      severity: "warning",
      message: `Duplicate WMO "${dup.aId}" and "${dup.bId}" (${dup.model}) within ${dup.positionDistance.toFixed(3)} yd.`,
      objectId: dup.aId,
      relatedId: dup.bId,
      value: dup.positionDistance,
      threshold: dupPosTol,
    });
  }

  const wmoObbs = wmos.map((w) => ({ wmo: w, obb: toObb(w) }));

  // G4: Prop-inside-WMO
  for (const obj of objects) {
    for (const { wmo, obb } of wmoObbs) {
      if (pointInsideObb(obj.position, obb, 0.05)) {
        findings.push({
          ruleId: "G4",
          code: "PROP_INSIDE_WMO",
          severity: "warning",
          message: `Object "${obj.id}" origin sits inside WMO "${wmo.id}" bounds.`,
          objectId: obj.id,
          relatedId: wmo.id,
          location: obj.position,
        });
        break;
      }
    }
  }

  // G5: Floating / buried objects
  if (getGroundZ !== undefined && objects.length > 0) {
    for (const gf of auditObjectGrounding(objects, getGroundZ, input.groundingOptions)) {
      if (gf.classification === "floating" || gf.classification === "partly_floating") {
        findings.push({
          ruleId: "G5",
          code: gf.classification === "floating" ? "OBJECT_FLOATING" : "OBJECT_PARTLY_FLOATING",
          severity: "error",
          message: `Object "${gf.objectId}" is ${gf.classification} (deltaZ=${gf.deltaZ.toFixed(3)} yd).`,
          objectId: gf.objectId,
          value: gf.deltaZ,
        });
      } else if (gf.classification === "buried") {
        findings.push({
          ruleId: "G5",
          code: "OBJECT_BURIED",
          severity: "warning",
          message: `Object "${gf.objectId}" is buried (deltaZ=${gf.deltaZ.toFixed(3)} yd).`,
          objectId: gf.objectId,
          value: gf.deltaZ,
        });
      }
    }
  }

  // G6: Spawn ground clearance
  if (getGroundZ !== undefined) {
    for (const sp of spawns) {
      const gz = getGroundZ(sp.position.x, sp.position.y);
      const dz = Math.abs(sp.position.z - gz);
      const tol = sp.maxClearance ?? spawnTol;
      if (dz > tol) {
        findings.push({
          ruleId: "G6",
          code: "SPAWN_GROUND_CLEARANCE",
          severity: "error",
          message: `Spawn "${sp.id}" is ${dz.toFixed(3)} yd from ground (max ${tol}).`,
          objectId: sp.id,
          location: sp.position,
          value: dz,
          threshold: tol,
        });
      }
    }
  }

  // G7: Patrol waypoint ground clearance
  if (getGroundZ !== undefined) {
    for (const wp of waypoints) {
      const gz = getGroundZ(wp.position.x, wp.position.y);
      const dz = Math.abs(wp.position.z - gz);
      if (dz > spawnTol) {
        findings.push({
          ruleId: "G7",
          code: "PATROL_GROUND_CLEARANCE",
          severity: "error",
          message: `Patrol "${wp.pathId}[${wp.index}]" is ${dz.toFixed(3)} yd from ground (max ${spawnTol}).`,
          objectId: `${wp.pathId}#${wp.index}`,
          location: wp.position,
          value: dz,
          threshold: spawnTol,
        });
      }
    }
  }

  // G8: Chunk seam cracks
  for (const seam of seams) {
    const tol = seam.maxGap ?? seamTol;
    const len = Math.min(seam.heightsA.length, seam.heightsB.length);
    let maxObserved = 0;
    for (let i = 0; i < len; i++) {
      const gap = Math.abs((seam.heightsA[i] ?? 0) - (seam.heightsB[i] ?? 0));
      if (gap > maxObserved) maxObserved = gap;
    }
    if (seam.heightsA.length !== seam.heightsB.length) {
      findings.push({
        ruleId: "G8",
        code: "CHUNK_SEAM_LENGTH_MISMATCH",
        severity: "error",
        message: `Seam "${seam.id}" has mismatched vertex counts (${seam.heightsA.length} vs ${seam.heightsB.length}).`,
        objectId: seam.id,
      });
    } else if (maxObserved > tol) {
      findings.push({
        ruleId: "G8",
        code: "CHUNK_SEAM_CRACK",
        severity: "error",
        message: `Seam "${seam.id}" has max gap ${maxObserved.toFixed(4)} yd (tol ${tol}).`,
        objectId: seam.id,
        value: maxObserved,
        threshold: tol,
      });
    }
  }

  // G9: Terrain holes without WMO cover
  for (const hole of holes) {
    const covered = wmoObbs.some(({ obb }) => {
      const aabb = worldAabbOfObb(obb);
      const r = hole.size * 0.5;
      return (
        hole.position.x + r >= aabb.min.x &&
        hole.position.x - r <= aabb.max.x &&
        hole.position.y + r >= aabb.min.y &&
        hole.position.y - r <= aabb.max.y
      );
    });
    if (!covered) {
      findings.push({
        ruleId: "G9",
        code: "TERRAIN_HOLE_UNCOVERED",
        severity: "error",
        message: `Terrain hole "${hole.id}" at (${hole.position.x.toFixed(1)}, ${hole.position.y.toFixed(1)}) has no covering WMO.`,
        objectId: hole.id,
        location: hole.position,
      });
    }
  }

  // G10: WMO bounds validity
  for (const wmo of wmos) {
    if (
      wmo.bounds.max.x < wmo.bounds.min.x ||
      wmo.bounds.max.y < wmo.bounds.min.y ||
      wmo.bounds.max.z < wmo.bounds.min.z
    ) {
      findings.push({
        ruleId: "G10",
        code: "WMO_BOUNDS_INVERTED",
        severity: "error",
        message: `WMO "${wmo.id}" has inverted local bounds.`,
        objectId: wmo.id,
      });
    }
  }

  // G11: Scale validity
  for (const wmo of wmos) {
    const s = wmo.scale ?? 1;
    if (!Number.isFinite(s) || s < minScale || s > maxScale) {
      findings.push({
        ruleId: "G11",
        code: "WMO_SCALE_OUT_OF_RANGE",
        severity: "warning",
        message: `WMO "${wmo.id}" scale ${s} is outside [${minScale}, ${maxScale}].`,
        objectId: wmo.id,
        value: s,
      });
    }
  }
  for (const obj of objects) {
    const s = obj.scale ?? 1;
    if (!Number.isFinite(s) || s < minScale || s > maxScale) {
      findings.push({
        ruleId: "G11",
        code: "OBJECT_SCALE_OUT_OF_RANGE",
        severity: "warning",
        message: `Object "${obj.id}" scale ${s} is outside [${minScale}, ${maxScale}].`,
        objectId: obj.id,
        value: s,
      });
    }
  }

  // G12: Spawn inside WMO bounds (informational/warning)
  for (const sp of spawns) {
    for (const { wmo, obb } of wmoObbs) {
      if (pointInsideObb(sp.position, obb, 0)) {
        findings.push({
          ruleId: "G12",
          code: "SPAWN_INSIDE_WMO",
          severity: "info",
          message: `Spawn "${sp.id}" lies inside WMO "${wmo.id}" volume; verify floor collision.`,
          objectId: sp.id,
          relatedId: wmo.id,
          location: sp.position,
        });
        break;
      }
    }
  }

  // G13: Patrol waypoint continuity (duplicate consecutive waypoints)
  const byPath = new Map<string, PatrolWaypoint[]>();
  for (const wp of waypoints) {
    let list = byPath.get(wp.pathId);
    if (list === undefined) {
      list = [];
      byPath.set(wp.pathId, list);
    }
    list.push(wp);
  }
  for (const [pathId, list] of byPath.entries()) {
    list.sort((a, b) => a.index - b.index);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]!;
      const curr = list[i]!;
      const dist = Math.hypot(
        curr.position.x - prev.position.x,
        curr.position.y - prev.position.y,
        curr.position.z - prev.position.z,
      );
      if (dist < 0.01) {
        findings.push({
          ruleId: "G13",
          code: "PATROL_DUPLICATE_WAYPOINT",
          severity: "warning",
          message: `Patrol "${pathId}" waypoints ${prev.index} and ${curr.index} are nearly coincident (${dist.toFixed(4)} yd).`,
          objectId: `${pathId}#${curr.index}`,
          value: dist,
        });
      }
    }
  }

  // G14: Non-finite coordinate hygiene
  const checkFinite = (id: string, pos: Vec3): void => {
    if (!isFiniteVec3(pos)) {
      findings.push({
        ruleId: "G14",
        code: "NON_FINITE_COORDINATE",
        severity: "error",
        message: `Placement "${id}" contains NaN or infinite coordinates.`,
        objectId: id,
      });
    }
  };
  for (const w of wmos) checkFinite(w.id, w.position);
  for (const o of objects) checkFinite(o.id, o.position);
  for (const sp of spawns) checkFinite(sp.id, sp.position);
  for (const wp of waypoints) checkFinite(`${wp.pathId}#${wp.index}`, wp.position);

  const errorCount = findings.filter((f) => f.severity === "error").length;
  const warningCount = findings.filter((f) => f.severity === "warning").length;
  const infoCount = findings.filter((f) => f.severity === "info").length;

  const rules: WorldPackRuleResult[] = ruleMeta.map(({ id, label, active }) => {
    const ruleFindings = findings.filter((f) => f.ruleId === id);
    const hasError = ruleFindings.some((f) => f.severity === "error");
    return {
      ruleId: id,
      label,
      status: !active && ruleFindings.length === 0 ? "skipped" : hasError ? "fail" : "pass",
      findingCount: ruleFindings.length,
    };
  });

  return {
    passed: errorCount === 0,
    rules,
    findings,
    summary: { errorCount, warningCount, infoCount },
  };
}
