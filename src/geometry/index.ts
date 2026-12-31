import {
  addQ,
  cmpQ,
  divQ,
  locate,
  mulQ,
  parseDecimalQ,
  rational,
  subQ,
  transform,
} from "../core/coords.ts";
import { HmdError } from "../core/errors.ts";
import type {
  Box,
  Check,
  Ctx,
  Entity,
  Face,
  Finding,
  Id,
  Pose,
  Q,
  Review,
  Route,
  Scene,
  V,
  Witness,
} from "../core/types.ts";
import { compareFindings, diagnostics } from "./diagnostics.ts";

const ZERO: Q = [0n, 1n];
const DEFAULT_GAP_LIMIT: Q = rational(1n, 8n); // 0.125 yards
const DEFAULT_PENETRATION_LIMIT: Q = rational(1n, 8n); // 0.125 yards
const DEFAULT_PULL_RADIUS: Q = rational(25n, 1n); // 25 yards
const PULL_BUFFER: Q = rational(3n, 1n); // +3 yards
const SQRT_SCALE = 1_000_000n;
const SQRT_SCALE_SQ = SQRT_SCALE * SQRT_SCALE;

const BLOCKER_KINDS = new Set(["blocker", "wall", "obstacle", "pillar"]);
const SHELL_KINDS = new Set(["floor", "room", "hall", "terrain", ...BLOCKER_KINDS]);
const SPAWN_KINDS = new Set(["spawn", "creature", "boss", "npc"]);
const CONTAINED_KINDS = new Set([...SPAWN_KINDS, "chest"]);

function negQ(a: Q): Q {
  return rational(-a[0], a[1]);
}

function absQ(a: Q): Q {
  return a[0] < 0n ? rational(-a[0], a[1]) : rational(a[0], a[1]);
}

function minQ(a: Q, b: Q): Q {
  return cmpQ(a, b) <= 0 ? a : b;
}

function maxQ(a: Q, b: Q): Q {
  return cmpQ(a, b) >= 0 ? a : b;
}

function qToNumber(q: Q): number {
  return Number(q[0]) / Number(q[1]);
}

function qToDecimalString(q: Q, maxPlaces = 4): string {
  const n = qToNumber(q);
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(maxPlaces).replace(/\.?0+$/, "");
}

function isqrt(n: bigint): bigint {
  if (n < 0n) return 0n;
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

/**
 * Exact rational square root when the radicand is a rational square,
 * otherwise a conservative floor approximation rounded to 10^-6.
 */
function sqrtQFloor(q: Q): Q {
  const [n, d] = rational(q[0], q[1]);
  if (n <= 0n) return ZERO;
  const sn = isqrt(n);
  const sd = isqrt(d);
  if (sn * sn === n && sd * sd === d) {
    return rational(sn, sd);
  }
  const scaled = (n * SQRT_SCALE_SQ) / d;
  return rational(isqrt(scaled), SQRT_SCALE);
}

function subV(a: V, b: V): V {
  return [subQ(a[0], b[0]), subQ(a[1], b[1]), subQ(a[2], b[2])];
}

function cross3(a: V, b: V): V {
  return [
    subQ(mulQ(a[1], b[2]), mulQ(a[2], b[1])),
    subQ(mulQ(a[2], b[0]), mulQ(a[0], b[2])),
    subQ(mulQ(a[0], b[1]), mulQ(a[1], b[0])),
  ];
}

function faceNormal(face: Face): V {
  const [v0, v1, v2] = face.vertices;
  return cross3(subV(v1, v0), subV(v2, v0));
}

function orient2D(ax: Q, ay: Q, bx: Q, by: Q, px: Q, py: Q): Q {
  return subQ(
    mulQ(subQ(bx, ax), subQ(py, ay)),
    mulQ(subQ(by, ay), subQ(px, ax)),
  );
}

function pointInTriangle2D(
  px: Q,
  py: Q,
  a: V,
  b: V,
  c: V,
): boolean {
  const o1 = orient2D(a[0], a[1], b[0], b[1], px, py);
  const o2 = orient2D(b[0], b[1], c[0], c[1], px, py);
  const o3 = orient2D(c[0], c[1], a[0], a[1], px, py);
  const hasNeg = cmpQ(o1, ZERO) < 0 || cmpQ(o2, ZERO) < 0 || cmpQ(o3, ZERO) < 0;
  const hasPos = cmpQ(o1, ZERO) > 0 || cmpQ(o2, ZERO) > 0 || cmpQ(o3, ZERO) > 0;
  return !(hasNeg && hasPos);
}

function faceZAtXY(face: Face, px: Q, py: Q): Q | null {
  const [v0, v1, v2] = face.vertices;
  if (!pointInTriangle2D(px, py, v0, v1, v2)) return null;
  const n = faceNormal(face);
  if (cmpQ(n[2], ZERO) === 0) return null;
  // n·(p - v0) = 0 => z = v0.z - (n.x*(px - v0.x) + n.y*(py - v0.y)) / n.z
  const dx = subQ(px, v0[0]);
  const dy = subQ(py, v0[1]);
  const numer = addQ(mulQ(n[0], dx), mulQ(n[1], dy));
  return subQ(v0[2], divQ(numer, n[2]));
}

export function transformBoxCorners(box: Box, pose: Pose, ctx: Ctx): readonly V[] {
  const xs = [box.min[0], box.max[0]] as const;
  const ys = [box.min[1], box.max[1]] as const;
  const zs = [box.min[2], box.max[2]] as const;
  const corners: V[] = [];
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        corners.push(transform([x, y, z], "L", "P", pose, ctx));
      }
    }
  }
  return corners;
}

function boundsOfPoints(pts: readonly V[]): Box {
  const first = pts[0]!;
  let minX = first[0];
  let maxX = first[0];
  let minY = first[1];
  let maxY = first[1];
  let minZ = first[2];
  let maxZ = first[2];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    minX = minQ(minX, p[0]);
    maxX = maxQ(maxX, p[0]);
    minY = minQ(minY, p[1]);
    maxY = maxQ(maxY, p[1]);
    minZ = minQ(minZ, p[2]);
    maxZ = maxQ(maxZ, p[2]);
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function findSupportAt(
  faces: readonly Face[],
  floor: Id,
  px: Q,
  py: Q,
): { readonly face: Face; readonly z: Q } | null {
  let bestFace: Face | null = null;
  let bestZ: Q | null = null;
  for (const f of faces) {
    if (!f.support || f.floor !== floor) continue;
    const z = faceZAtXY(f, px, py);
    if (z === null) continue;
    if (
      bestZ === null ||
      cmpQ(z, bestZ) > 0 ||
      (cmpQ(z, bestZ) === 0 && bestFace !== null && f.id < bestFace.id)
    ) {
      bestFace = f;
      bestZ = z;
    }
  }
  if (bestFace === null || bestZ === null) return null;
  return { face: bestFace, z: bestZ };
}

function footprintSamples(box: Box): readonly (readonly [Q, Q])[] {
  const cx = divQ(addQ(box.min[0], box.max[0]), [2n, 1n]);
  const cy = divQ(addQ(box.min[1], box.max[1]), [2n, 1n]);
  const raw: (readonly [Q, Q])[] = [
    [box.min[0], box.min[1]],
    [box.max[0], box.min[1]],
    [box.min[0], box.max[1]],
    [box.max[0], box.max[1]],
    [cx, cy],
  ];
  const seen = new Set<string>();
  const unique: (readonly [Q, Q])[] = [];
  for (const pt of raw) {
    const k = `${pt[0][0]}/${pt[0][1]},${pt[1][0]}/${pt[1][1]}`;
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(pt);
    }
  }
  return unique;
}

function pointToSegmentDistSq2D(
  px: Q,
  py: Q,
  ax: Q,
  ay: Q,
  bx: Q,
  by: Q,
): Q {
  const dx = subQ(bx, ax);
  const dy = subQ(by, ay);
  const lenSq = addQ(mulQ(dx, dx), mulQ(dy, dy));
  if (cmpQ(lenSq, ZERO) === 0) {
    const ex = subQ(px, ax);
    const ey = subQ(py, ay);
    return addQ(mulQ(ex, ex), mulQ(ey, ey));
  }
  const tRaw = divQ(
    addQ(mulQ(subQ(px, ax), dx), mulQ(subQ(py, ay), dy)),
    lenSq,
  );
  const t = cmpQ(tRaw, ZERO) < 0 ? ZERO : cmpQ(tRaw, [1n, 1n]) > 0 ? [1n, 1n] as const : tRaw;
  const projX = addQ(ax, mulQ(t, dx));
  const projY = addQ(ay, mulQ(t, dy));
  const ex = subQ(px, projX);
  const ey = subQ(py, projY);
  return addQ(mulQ(ex, ex), mulQ(ey, ey));
}

function pointToAABB2DDistSq(px: Q, py: Q, box: Box): Q {
  const dx =
    cmpQ(px, box.min[0]) < 0
      ? subQ(box.min[0], px)
      : cmpQ(px, box.max[0]) > 0
        ? subQ(px, box.max[0])
        : ZERO;
  const dy =
    cmpQ(py, box.min[1]) < 0
      ? subQ(box.min[1], py)
      : cmpQ(py, box.max[1]) > 0
        ? subQ(py, box.max[1])
        : ZERO;
  return addQ(mulQ(dx, dx), mulQ(dy, dy));
}

function cross2(ax: Q, ay: Q, bx: Q, by: Q): Q {
  return subQ(mulQ(ax, by), mulQ(ay, bx));
}

function segmentsIntersect2D(
  a0x: Q,
  a0y: Q,
  a1x: Q,
  a1y: Q,
  b0x: Q,
  b0y: Q,
  b1x: Q,
  b1y: Q,
): boolean {
  const d1 = cross2(subQ(a1x, a0x), subQ(a1y, a0y), subQ(b0x, a0x), subQ(b0y, a0y));
  const d2 = cross2(subQ(a1x, a0x), subQ(a1y, a0y), subQ(b1x, a0x), subQ(b1y, a0y));
  const d3 = cross2(subQ(b1x, b0x), subQ(b1y, b0y), subQ(a0x, b0x), subQ(a0y, b0y));
  const d4 = cross2(subQ(b1x, b0x), subQ(b1y, b0y), subQ(a1x, b0x), subQ(a1y, b0y));

  if (
    ((cmpQ(d1, ZERO) > 0 && cmpQ(d2, ZERO) < 0) || (cmpQ(d1, ZERO) < 0 && cmpQ(d2, ZERO) > 0)) &&
    ((cmpQ(d3, ZERO) > 0 && cmpQ(d4, ZERO) < 0) || (cmpQ(d3, ZERO) < 0 && cmpQ(d4, ZERO) > 0))
  ) {
    return true;
  }

  const onSeg = (px: Q, py: Q, qx: Q, qy: Q, rx: Q, ry: Q): boolean =>
    cmpQ(rx, minQ(px, qx)) >= 0 &&
    cmpQ(rx, maxQ(px, qx)) <= 0 &&
    cmpQ(ry, minQ(py, qy)) >= 0 &&
    cmpQ(ry, maxQ(py, qy)) <= 0;

  if (cmpQ(d1, ZERO) === 0 && onSeg(a0x, a0y, a1x, a1y, b0x, b0y)) return true;
  if (cmpQ(d2, ZERO) === 0 && onSeg(a0x, a0y, a1x, a1y, b1x, b1y)) return true;
  if (cmpQ(d3, ZERO) === 0 && onSeg(b0x, b0y, b1x, b1y, a0x, a0y)) return true;
  if (cmpQ(d4, ZERO) === 0 && onSeg(b0x, b0y, b1x, b1y, a1x, a1y)) return true;
  return false;
}

function segmentToSegmentDistSq2D(
  a0x: Q,
  a0y: Q,
  a1x: Q,
  a1y: Q,
  b0x: Q,
  b0y: Q,
  b1x: Q,
  b1y: Q,
): Q {
  if (segmentsIntersect2D(a0x, a0y, a1x, a1y, b0x, b0y, b1x, b1y)) return ZERO;
  const d1 = pointToSegmentDistSq2D(a0x, a0y, b0x, b0y, b1x, b1y);
  const d2 = pointToSegmentDistSq2D(a1x, a1y, b0x, b0y, b1x, b1y);
  const d3 = pointToSegmentDistSq2D(b0x, b0y, a0x, a0y, a1x, a1y);
  const d4 = pointToSegmentDistSq2D(b1x, b1y, a0x, a0y, a1x, a1y);
  return minQ(minQ(d1, d2), minQ(d3, d4));
}

function segmentToAABB2DDistSq(
  p0x: Q,
  p0y: Q,
  p1x: Q,
  p1y: Q,
  box: Box,
): Q {
  const inside = (x: Q, y: Q): boolean =>
    cmpQ(x, box.min[0]) >= 0 &&
    cmpQ(x, box.max[0]) <= 0 &&
    cmpQ(y, box.min[1]) >= 0 &&
    cmpQ(y, box.max[1]) <= 0;
  if (inside(p0x, p0y) || inside(p1x, p1y)) return ZERO;

  const edges: readonly (readonly [Q, Q, Q, Q])[] = [
    [box.min[0], box.min[1], box.max[0], box.min[1]],
    [box.max[0], box.min[1], box.max[0], box.max[1]],
    [box.max[0], box.max[1], box.min[0], box.max[1]],
    [box.min[0], box.max[1], box.min[0], box.min[1]],
  ];
  let best: Q | null = null;
  for (const [ex0, ey0, ex1, ey1] of edges) {
    const d = segmentToSegmentDistSq2D(p0x, p0y, p1x, p1y, ex0, ey0, ex1, ey1);
    if (best === null || cmpQ(d, best) < 0) best = d;
  }
  return best ?? ZERO;
}

function faceZBounds(face: Face): readonly [Q, Q] {
  const [v0, v1, v2] = face.vertices;
  return [
    minQ(minQ(v0[2], v1[2]), v2[2]),
    maxQ(maxQ(v0[2], v1[2]), v2[2]),
  ];
}

function isVerticalOverlap(aMin: Q, aMax: Q, bMin: Q, bMax: Q): boolean {
  return cmpQ(aMin, bMax) <= 0 && cmpQ(bMin, aMax) <= 0;
}

/**
 * Exact feasible vertical displacement to snap entity onto floor support,
 * or null if support is missing or gap interval is infeasible.
 */
export function snap(e: Entity, s: Scene): V | null {
  const corners = transformBoxCorners(e.bounds, e.pose, s.input.ctx);
  const worldBox = boundsOfPoints(corners);
  const supportZ = worldBox.min[2];
  const samples = footprintSamples(worldBox);

  let lo: Q | null = null;
  let hi: Q | null = null;
  let minGap: Q | null = null;

  for (const [px, py] of samples) {
    const hit = findSupportAt(s.faces, e.floor, px, py);
    if (hit === null) return null;
    const g = subQ(supportZ, hit.z);
    const localLo = subQ(negQ(DEFAULT_PENETRATION_LIMIT), g);
    const localHi = subQ(DEFAULT_GAP_LIMIT, g);
    lo = lo === null ? localLo : maxQ(lo, localLo);
    hi = hi === null ? localHi : minQ(hi, localHi);
    minGap = minGap === null ? g : minQ(minGap, g);
  }

  if (lo === null || hi === null || minGap === null || cmpQ(lo, hi) > 0) {
    return null;
  }

  const targetH = negQ(minGap);
  if (cmpQ(targetH, lo) < 0 || cmpQ(targetH, hi) > 0) {
    return null;
  }

  return [ZERO, ZERO, targetH];
}

function isHorizontalOverheadFace(face: Face, baseZ: Q): boolean {
  const n = faceNormal(face);
  const absNz = cmpQ(n[2], ZERO) < 0 ? negQ(n[2]) : n[2];
  if (cmpQ(absNz, ZERO) === 0) return false;
  const horizSq = addQ(mulQ(n[0], n[0]), mulQ(n[1], n[1]));
  const nzSq = mulQ(absNz, absNz);
  // Predominantly horizontal face (<= 45 deg slope) strictly above feet is a ceiling/slab, not a wall.
  if (cmpQ(horizSq, nzSq) <= 0) {
    const [, fMaxZ] = faceZBounds(face);
    if (cmpQ(fMaxZ, baseZ) > 0) return true;
  }
  return false;
}

/**
 * Minimum horizontal clearance from canonical point `p` on `floor`
 * to nearest non-support blocker face or blocker entity overlapping the
 * movement vertical body interval. Returns null when no blockers exist.
 */
export function clearance(s: Scene, p: V, floor: Id): Q | null {
  const bodyHeight = addQ(
    parseDecimalQ(String(s.input.ctx.profile.movement.heightYards)),
    parseDecimalQ(String(s.input.ctx.profile.movement.headMarginYards)),
  );
  const pMinZ = p[2];
  const pMaxZ = addQ(p[2], bodyHeight);

  let minDistSq: Q | null = null;

  for (const f of s.faces) {
    if (f.support || f.floor !== floor) continue;
    if (isHorizontalOverheadFace(f, pMinZ)) continue;
    const [fMinZ, fMaxZ] = faceZBounds(f);
    if (!isVerticalOverlap(pMinZ, pMaxZ, fMinZ, fMaxZ)) continue;

    const [v0, v1, v2] = f.vertices;
    if (pointInTriangle2D(p[0], p[1], v0, v1, v2)) {
      return ZERO;
    }
    const d1 = pointToSegmentDistSq2D(p[0], p[1], v0[0], v0[1], v1[0], v1[1]);
    const d2 = pointToSegmentDistSq2D(p[0], p[1], v1[0], v1[1], v2[0], v2[1]);
    const d3 = pointToSegmentDistSq2D(p[0], p[1], v2[0], v2[1], v0[0], v0[1]);
    const fd = minQ(minQ(d1, d2), d3);
    if (minDistSq === null || cmpQ(fd, minDistSq) < 0) {
      minDistSq = fd;
    }
  }

  for (const e of s.entities) {
    if (!BLOCKER_KINDS.has(e.kind) || e.floor !== floor) continue;
    const box = boundsOfPoints(transformBoxCorners(e.bounds, e.pose, s.input.ctx));
    if (!isVerticalOverlap(pMinZ, pMaxZ, box.min[2], box.max[2])) continue;
    const ed = pointToAABB2DDistSq(p[0], p[1], box);
    if (minDistSq === null || cmpQ(ed, minDistSq) < 0) {
      minDistSq = ed;
    }
  }

  if (minDistSq === null) return null;
  return sqrtQFloor(minDistSq);
}

function pullSegmentDistanceParity(a: V, b: V, p: V): number {
  const ax = Math.fround(qToNumber(a[0]));
  const ay = Math.fround(qToNumber(a[1]));
  const az = Math.fround(qToNumber(a[2]));
  const bx = Math.fround(qToNumber(b[0]));
  const by = Math.fround(qToNumber(b[1]));
  const bz = Math.fround(qToNumber(b[2]));
  const px = Math.fround(qToNumber(p[0]));
  const py = Math.fround(qToNumber(p[1]));
  const pz = Math.fround(qToNumber(p[2]));
  const abx = Math.fround(bx - ax);
  const aby = Math.fround(by - ay);
  const abz = Math.fround(bz - az);
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq === 0) {
    const dx0 = Math.fround(px - ax);
    const dy0 = Math.fround(py - ay);
    const dz0 = Math.fround(pz - az);
    return Math.sqrt(dx0 * dx0 + dy0 * dy0 + dz0 * dz0);
  }
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const tRaw = (apx * abx + apy * aby + apz * abz) / lenSq;
  const t = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
  const cx = Math.fround(ax + t * abx);
  const cy = Math.fround(ay + t * aby);
  const cz = Math.fround(az + t * abz);
  const dx = Math.fround(px - cx);
  const dy = Math.fround(py - cy);
  const dz = Math.fround(pz - cz);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function safeLocation(
  x: number,
  y: number,
  z: number,
): Finding["location"] | undefined {
  if (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(z) &&
    Math.abs(x) <= 1_000_000 &&
    Math.abs(y) <= 1_000_000 &&
    Math.abs(z) <= 1_000_000
  ) {
    return { frame: "map-canonical", x, y, z };
  }
  return undefined;
}

function makeFinding(
  base: Omit<Finding, "location">,
  loc: V | null,
): Finding {
  if (loc === null) return base;
  const safe = safeLocation(qToNumber(loc[0]), qToNumber(loc[1]), qToNumber(loc[2]));
  if (safe === undefined) return base;
  return { ...base, location: safe };
}

function checkEntityContactAndSlope(
  e: Entity,
  s: Scene,
  maxGrade: Q,
  outWitnesses: Witness[],
): void {
  const corners = transformBoxCorners(e.bounds, e.pose, s.input.ctx);
  const worldBox = boundsOfPoints(corners);
  const supportZ = worldBox.min[2];
  const samples = footprintSamples(worldBox);

  let maxGap: Q | null = null;
  let minGap: Q | null = null;
  let missingSupportAt: readonly [Q, Q] | null = null;
  let steepestFace: { readonly face: Face; readonly ratioSq: Q; readonly at: readonly [Q, Q] } | null = null;

  for (const [px, py] of samples) {
    const hit = findSupportAt(s.faces, e.floor, px, py);
    if (hit === null) {
      missingSupportAt = [px, py];
      break;
    }
    const g = subQ(supportZ, hit.z);
    maxGap = maxGap === null ? g : maxQ(maxGap, g);
    minGap = minGap === null ? g : minQ(minGap, g);

    const n = faceNormal(hit.face);
    const nZ = cmpQ(n[2], ZERO) < 0 ? negQ(n[2]) : n[2];
    if (cmpQ(nZ, ZERO) === 0) {
      const f: Finding = makeFinding(
        {
          code: "SLOPE_EXCEEDED",
          severity: "error",
          phase: "geometry",
          message: `Entity ${e.id} rests on a vertical or degenerate face.`,
          instancePath: e.pointer,
          objectId: e.id,
          checkId: "slope",
          measurements: [
            {
              metric: "grade",
              unit: "ratio",
              actual: Number.MAX_SAFE_INTEGER,
              threshold: qToNumber(maxGrade),
              comparison: "lte",
            },
          ],
          remediation: {
            suggestion: "Relocate placement onto a walkable surface within max grade.",
            targetPointer: e.pointer,
            actionId: "relocate-to-flat-support",
            recheckId: "slope-and-contact",
          },
        },
        [px, py, supportZ],
      );
      outWitnesses.push({
        finding: f,
        entity: e.id,
        actual: maxGrade,
        limit: maxGrade,
        deficit: maxGrade,
        shift: null,
      });
    } else {
      const horizSq = addQ(mulQ(n[0], n[0]), mulQ(n[1], n[1]));
      const limitSq = mulQ(mulQ(maxGrade, maxGrade), mulQ(nZ, nZ));
      if (cmpQ(horizSq, limitSq) > 0) {
        const ratioSq = divQ(horizSq, mulQ(nZ, nZ));
        if (steepestFace === null || cmpQ(ratioSq, steepestFace.ratioSq) > 0) {
          steepestFace = { face: hit.face, ratioSq, at: [px, py] };
        }
      }
    }
  }

  if (missingSupportAt !== null) {
    const f: Finding = makeFinding(
      {
        code: "SUPPORT_UNRESOLVED",
        severity: "error",
        phase: "geometry",
        message: `Required support surface is missing beneath ${e.id}.`,
        instancePath: e.pointer,
        objectId: e.id,
        checkId: "contact",
        remediation: {
          suggestion: "Provide verified collision support beneath the full placement footprint.",
          targetPointer: e.pointer,
          actionId: "provide-collision-support",
          recheckId: "contact-and-clearance",
        },
      },
      [missingSupportAt[0], missingSupportAt[1], supportZ],
    );
    outWitnesses.push({
      finding: f,
      entity: e.id,
      actual: ZERO,
      limit: DEFAULT_GAP_LIMIT,
      deficit: DEFAULT_GAP_LIMIT,
      shift: null,
    });
    return;
  }

  if (maxGap !== null && cmpQ(maxGap, DEFAULT_GAP_LIMIT) > 0) {
    const excess = subQ(maxGap, DEFAULT_GAP_LIMIT);
    const shift = snap(e, s);
    const f: Finding = makeFinding(
      {
        code: "PROP_FLOATING",
        severity: "error",
        phase: "geometry",
        message: `Base is ${qToDecimalString(maxGap)} yards above the floor.`,
        instancePath: e.pointer,
        objectId: e.id,
        checkId: "contact",
        measurements: [
          {
            metric: "gap",
            unit: "yards",
            actual: qToNumber(maxGap),
            threshold: qToNumber(DEFAULT_GAP_LIMIT),
            comparison: "lte",
          },
        ],
        remediation: {
          suggestion: `Lower the placement by ${qToDecimalString(maxGap)} yards and recheck all contacts.`,
          targetPointer: e.pointer,
          actionId: "lower-to-floor",
          recheckId: "contact-and-clearance",
        },
      },
      [e.pose.anchor[0], e.pose.anchor[1], supportZ],
    );
    outWitnesses.push({
      finding: f,
      entity: e.id,
      actual: maxGap,
      limit: DEFAULT_GAP_LIMIT,
      deficit: excess,
      shift,
    });
  }

  if (minGap !== null && cmpQ(minGap, negQ(DEFAULT_PENETRATION_LIMIT)) < 0) {
    const negLimit = negQ(DEFAULT_PENETRATION_LIMIT);
    const excess = subQ(negLimit, minGap);
    const shift = snap(e, s);
    const absPen = absQ(minGap);
    const f: Finding = makeFinding(
      {
        code: "PROP_PENETRATION",
        severity: "error",
        phase: "geometry",
        message: `Base penetrates ${qToDecimalString(absPen)} yards below the floor.`,
        instancePath: e.pointer,
        objectId: e.id,
        checkId: "contact",
        measurements: [
          {
            metric: "penetration",
            unit: "yards",
            actual: qToNumber(minGap),
            threshold: qToNumber(negLimit),
            comparison: "gte",
          },
        ],
        remediation: {
          suggestion: `Raise the placement by ${qToDecimalString(absPen)} yards and recheck all contacts.`,
          targetPointer: e.pointer,
          actionId: "raise-to-floor",
          recheckId: "contact-and-clearance",
        },
      },
      [e.pose.anchor[0], e.pose.anchor[1], supportZ],
    );
    outWitnesses.push({
      finding: f,
      entity: e.id,
      actual: minGap,
      limit: negLimit,
      deficit: excess,
      shift,
    });
  }

  if (steepestFace !== null) {
    const actualGrade = sqrtQFloor(steepestFace.ratioSq);
    const f: Finding = makeFinding(
      {
        code: "SLOPE_EXCEEDED",
        severity: "error",
        phase: "geometry",
        message: `Supporting face ${steepestFace.face.id} exceeds max grade ${qToDecimalString(maxGrade)}.`,
        instancePath: e.pointer,
        objectId: e.id,
        relatedObjectIds: [steepestFace.face.id],
        checkId: "slope",
        measurements: [
          {
            metric: "grade",
            unit: "ratio",
            actual: qToNumber(actualGrade),
            threshold: qToNumber(maxGrade),
            comparison: "lte",
          },
        ],
        remediation: {
          suggestion: "Relocate placement onto a flatter supporting surface.",
          targetPointer: e.pointer,
          actionId: "relocate-to-flat-support",
          recheckId: "slope-and-contact",
        },
      },
      [steepestFace.at[0], steepestFace.at[1], supportZ],
    );
    outWitnesses.push({
      finding: f,
      entity: e.id,
      actual: actualGrade,
      limit: maxGrade,
      deficit: subQ(actualGrade, maxGrade),
      shift: null,
    });
  }
}

function checkEntityContainment(
  e: Entity,
  s: Scene,
  outWitnesses: Witness[],
): void {
  const d = transform(e.pose.anchor, "P", "D", e.pose, s.input.ctx);
  try {
    locate(d);
  } catch (err) {
    if (err instanceof HmdError && err.problem.code === "COORD_OUT_OF_RANGE") {
      const f: Finding = makeFinding(
        {
          code: "SPAWN_OUT_OF_BOUNDS",
          severity: "error",
          phase: "geometry",
          message: `Entity ${e.id} lies outside map coordinate range [0, 64*T).`,
          instancePath: e.pointer,
          objectId: e.id,
          checkId: "containment",
          measurements: [
            { metric: "mapX", unit: "yards", actual: qToNumber(d[0]) },
            { metric: "mapY", unit: "yards", actual: qToNumber(d[1]) },
          ],
          remediation: {
            suggestion: "Move the spawn inside the authorized map bounds [0, 64*T).",
            targetPointer: e.pointer,
            actionId: "move-inside-bounds",
            recheckId: "containment",
          },
        },
        e.pose.anchor,
      );
      outWitnesses.push({
        finding: f,
        entity: e.id,
        actual: maxQ(absQ(d[0]), absQ(d[1])),
        limit: rational(102400n, 3n),
        deficit: ZERO,
        shift: null,
      });
    } else {
      throw err;
    }
  }
}

function checkRouteCorridorAndHeadroom(
  route: Route,
  s: Scene,
  requiredHalfWidth: Q,
  requiredHeadroom: Q,
  outWitnesses: Witness[],
): void {
  const requiredWidth = mulQ(requiredHalfWidth, [2n, 1n]);

  // Corridor width check for every segment.
  for (let i = 0; i + 1 < route.points.length; i++) {
    const p0 = route.points[i]!;
    const p1 = route.points[i + 1]!;
    const segMinZ = minQ(p0[2], p1[2]);
    const segMaxZ = addQ(maxQ(p0[2], p1[2]), requiredHeadroom);

    let minDistSq: Q | null = null;
    let nearestId: Id | null = null;

    for (const f of s.faces) {
      if (f.support || f.floor !== route.floor) continue;
      if (isHorizontalOverheadFace(f, segMinZ)) continue;
      const [fMinZ, fMaxZ] = faceZBounds(f);
      if (!(cmpQ(segMinZ, fMaxZ) < 0 && cmpQ(fMinZ, segMaxZ) < 0)) continue;

      const [v0, v1, v2] = f.vertices;
      const edges: readonly (readonly [Q, Q, Q, Q])[] = [
        [v0[0], v0[1], v1[0], v1[1]],
        [v1[0], v1[1], v2[0], v2[1]],
        [v2[0], v2[1], v0[0], v0[1]],
      ];
      for (const [bx0, by0, bx1, by1] of edges) {
        const dSq = segmentToSegmentDistSq2D(
          p0[0],
          p0[1],
          p1[0],
          p1[1],
          bx0,
          by0,
          bx1,
          by1,
        );
        if (minDistSq === null || cmpQ(dSq, minDistSq) < 0) {
          minDistSq = dSq;
          nearestId = f.id;
        }
      }
    }

    for (const e of s.entities) {
      if (!BLOCKER_KINDS.has(e.kind) || e.floor !== route.floor) continue;
      const box = boundsOfPoints(transformBoxCorners(e.bounds, e.pose, s.input.ctx));
      if (!isVerticalOverlap(segMinZ, segMaxZ, box.min[2], box.max[2])) continue;

      const dSq = segmentToAABB2DDistSq(p0[0], p0[1], p1[0], p1[1], box);
      if (minDistSq === null || cmpQ(dSq, minDistSq) < 0) {
        minDistSq = dSq;
        nearestId = e.id;
      }
    }

    if (minDistSq !== null) {
      const reqHalfSq = mulQ(requiredHalfWidth, requiredHalfWidth);
      if (cmpQ(minDistSq, reqHalfSq) < 0) {
        const actualHalf = sqrtQFloor(minDistSq);
        const actualWidth = mulQ(actualHalf, [2n, 1n]);
        const deficit = subQ(requiredWidth, actualWidth);
        const mid: V = [
          divQ(addQ(p0[0], p1[0]), [2n, 1n]),
          divQ(addQ(p0[1], p1[1]), [2n, 1n]),
          divQ(addQ(p0[2], p1[2]), [2n, 1n]),
        ];
        const f: Finding = makeFinding(
          {
            code: "CORRIDOR_NARROW",
            severity: "error",
            phase: "geometry",
            message: `Corridor width ${qToDecimalString(actualWidth)} yards is below required ${qToDecimalString(requiredWidth)} yards.`,
            objectId: route.id,
            ...(nearestId !== null ? { relatedObjectIds: [nearestId] } : {}),
            checkId: "corridor",
            measurements: [
              {
                metric: "corridorWidth",
                unit: "yards",
                actual: qToNumber(actualWidth),
                threshold: qToNumber(requiredWidth),
                comparison: "gte",
              },
            ],
            remediation: {
              suggestion: `Widen corridor or relocate blocker by at least ${qToDecimalString(deficit)} yards.`,
              actionId: "widen-corridor",
              recheckId: "corridor-clearance",
            },
          },
          mid,
        );
        outWitnesses.push({
          finding: f,
          entity: route.id,
          actual: actualWidth,
          limit: requiredWidth,
          deficit,
          shift: null,
        });
      }
    }
  }

  // Headroom check at route waypoints against overhead non-support faces.
  for (const pt of route.points) {
    for (const face of s.faces) {
      if (face.support || face.floor !== route.floor) continue;
      const z = faceZAtXY(face, pt[0], pt[1]);
      if (z === null) continue;
      const headroom = subQ(z, pt[2]);
      if (cmpQ(headroom, ZERO) > 0 && cmpQ(headroom, requiredHeadroom) < 0) {
        const deficit = subQ(requiredHeadroom, headroom);
        const f: Finding = makeFinding(
          {
            code: "HEADROOM_LOW",
            severity: "error",
            phase: "geometry",
            message: `Headroom ${qToDecimalString(headroom)} yards is below required ${qToDecimalString(requiredHeadroom)} yards.`,
            objectId: route.id,
            relatedObjectIds: [face.id],
            checkId: "headroom",
            measurements: [
              {
                metric: "headroom",
                unit: "yards",
                actual: qToNumber(headroom),
                threshold: qToNumber(requiredHeadroom),
                comparison: "gte",
              },
            ],
            remediation: {
              suggestion: `Raise ceiling or reroute to provide at least ${qToDecimalString(deficit)} yards additional headroom.`,
              actionId: "increase-headroom",
              recheckId: "corridor-clearance",
            },
          },
          pt,
        );
        outWitnesses.push({
          finding: f,
          entity: route.id,
          actual: headroom,
          limit: requiredHeadroom,
          deficit,
          shift: null,
        });
        break;
      }
    }
  }
}

function checkStateGates(s: Scene, outWitnesses: Witness[]): void {
  const knownIds = new Set<string>();
  for (const e of s.entities) knownIds.add(e.id);
  const routeById = new Map<string, Route>();
  for (const r of s.routes) {
    knownIds.add(r.id);
    routeById.set(r.id, r);
  }

  for (const r of s.routes) {
    for (const req of r.requires) {
      if (!knownIds.has(req)) {
        const f: Finding = makeFinding(
          {
            code: "ROUTE_LOCKED",
            severity: "error",
            phase: "geometry",
            message: `Route ${r.id} requires missing prerequisite ${req}.`,
            objectId: r.id,
            checkId: "state-gates",
            remediation: {
              suggestion: `Ensure prerequisite ${req} exists and is reachable before route ${r.id}.`,
              actionId: "fix-route-prerequisite",
              recheckId: "state-gates",
            },
          },
          r.points[0] ?? null,
        );
        outWitnesses.push({
          finding: f,
          entity: r.id,
          actual: ZERO,
          limit: [1n, 1n],
          deficit: [1n, 1n],
          shift: null,
        });
        continue;
      }

      // Detect self-lock or direct/indirect cycle among routes.
      const visited = new Set<string>([r.id]);
      const stack: string[] = [req];
      let cyclic = false;
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (cur === r.id) {
          cyclic = true;
          break;
        }
        if (visited.has(cur)) continue;
        visited.add(cur);
        const target = routeById.get(cur);
        if (target) {
          for (const nextReq of target.requires) {
            stack.push(nextReq);
          }
        }
      }
      if (cyclic) {
        const f: Finding = makeFinding(
          {
            code: "ROUTE_LOCKED",
            severity: "error",
            phase: "geometry",
            message: `Route ${r.id} has a circular unlock dependency involving ${req}.`,
            objectId: r.id,
            relatedObjectIds: [req],
            checkId: "state-gates",
            remediation: {
              suggestion: "Break the circular unlock dependency so the key is reachable before its gate.",
              actionId: "break-unlock-cycle",
              recheckId: "state-gates",
            },
          },
          r.points[0] ?? null,
        );
        outWitnesses.push({
          finding: f,
          entity: r.id,
          actual: ZERO,
          limit: [1n, 1n],
          deficit: [1n, 1n],
          shift: null,
        });
      }
    }
  }
}

function checkPullOverlaps(s: Scene, outWitnesses: Witness[]): void {
  const spawnEntities = s.entities.filter(
    (e) => e.spawn !== null || SPAWN_KINDS.has(e.kind),
  );

  for (const r of s.routes) {
    if (r.points.length === 0 || r.members.length === 0) continue;
    const baseRadius = r.radius ?? DEFAULT_PULL_RADIUS;
    const effectiveRadiusQ = addQ(baseRadius, PULL_BUFFER);
    const effectiveRadiusF32 = Math.fround(qToNumber(baseRadius)) + 3;
    const listedSet = new Set<string>(r.members);

    for (const mob of spawnEntities) {
      if (mob.floor !== r.floor) continue;
      if (listedSet.has(mob.id)) continue;

      let bestDist: number | null = null;
      if (r.points.length === 1) {
        bestDist = pullSegmentDistanceParity(r.points[0]!, r.points[0]!, mob.pose.anchor);
      } else {
        for (let i = 0; i + 1 < r.points.length; i++) {
          const d = pullSegmentDistanceParity(r.points[i]!, r.points[i + 1]!, mob.pose.anchor);
          if (bestDist === null || d < bestDist) {
            bestDist = d;
          }
        }
      }

      if (bestDist !== null && bestDist <= effectiveRadiusF32) {
        const distQ = parseDecimalQ(bestDist.toFixed(6));
        const deficit = subQ(effectiveRadiusQ, distQ);
        const f: Finding = makeFinding(
          {
            code: "PULL_OVERLAP",
            severity: "error",
            phase: "geometry",
            message: `Unlisted spawn ${mob.id} is within pull threshold ${qToDecimalString(effectiveRadiusQ)} yards of route ${r.id}.`,
            instancePath: mob.pointer,
            objectId: r.id,
            relatedObjectIds: [mob.id],
            checkId: "pull-overlap",
            measurements: [
              {
                metric: "pullDistance",
                unit: "yards",
                actual: bestDist,
                threshold: effectiveRadiusF32,
                comparison: "gt",
              },
            ],
            remediation: {
              suggestion: `Add ${mob.id} to pull group ${r.id} or reposition it beyond ${qToDecimalString(effectiveRadiusQ)} yards.`,
              targetPointer: mob.pointer,
              actionId: "separate-pull-group",
              recheckId: "pull-overlap",
            },
          },
          mob.pose.anchor,
        );
        outWitnesses.push({
          finding: f,
          entity: mob.id,
          actual: distQ,
          limit: effectiveRadiusQ,
          deficit: cmpQ(deficit, ZERO) > 0 ? deficit : ZERO,
          shift: null,
        });
      }
    }
  }
}

export function review(s: Scene): Review {
  const movement = s.input.ctx.profile.movement;
  const maxGrade = parseDecimalQ(String(movement.maxGrade));
  const requiredHalfWidth = addQ(
    parseDecimalQ(String(movement.radiusYards)),
    parseDecimalQ(String(movement.sideMarginYards)),
  );
  const requiredHeadroom = addQ(
    parseDecimalQ(String(movement.heightYards)),
    parseDecimalQ(String(movement.headMarginYards)),
  );

  const witnesses: Witness[] = [];

  const sortedEntities = [...s.entities].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const sortedRoutes = [...s.routes].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  for (const e of sortedEntities) {
    if (!SHELL_KINDS.has(e.kind)) {
      checkEntityContactAndSlope(e, s, maxGrade, witnesses);
    }
    if (CONTAINED_KINDS.has(e.kind) || e.spawn !== null) {
      checkEntityContainment(e, s, witnesses);
    }
  }

  for (const r of sortedRoutes) {
    checkRouteCorridorAndHeadroom(
      r,
      s,
      requiredHalfWidth,
      requiredHeadroom,
      witnesses,
    );
  }

  checkStateGates(s, witnesses);
  checkPullOverlaps(s, witnesses);

  witnesses.sort((a, b) => compareFindings(a.finding, b.finding));

  const report = diagnostics(
    s.input,
    witnesses.map((w) => w.finding),
  );

  const codesByCheck = new Map<string, Set<string>>();
  for (const f of report.findings) {
    const cid = f.checkId ?? "geometry";
    let set = codesByCheck.get(cid);
    if (!set) {
      set = new Set();
      codesByCheck.set(cid, set);
    }
    set.add(f.code);
  }

  const makeCheck = (checkId: string, expected: string): Check["checks"][number] => {
    const codes = codesByCheck.get(checkId);
    if (codes && codes.size > 0) {
      return {
        checkId,
        status: "fail",
        expected,
        observed: [...codes].sort().join(","),
        diagnosticCodes: [...codes].sort(),
      };
    }
    return {
      checkId,
      status: "pass",
      expected,
      observed: "ok",
    };
  };

  const check: Check = {
    schemaVersion: 1,
    reportId: `${report.reportId.slice(0, 56)}-check`,
    subject: {
      projectId: s.input.blueprint.projectId,
      targetProfileId: s.input.blueprint.targetProfileId,
      subjectSha256:
        report.subject.kind === "normalized"
          ? report.subject.canonicalSha256
          : report.subject.rawSha256,
    },
    tier: "semantic",
    evidenceMode: report.evidenceMode,
    validator: { name: "hmd-geometry", version: "0.1.0" },
    diagnosticsReportId: report.reportId,
    checks: [
      makeCheck("contact", "all entities supported within +/-0.125 yd"),
      makeCheck("slope", `all support faces <= grade ${qToDecimalString(maxGrade)}`),
      makeCheck("containment", "all spawns within [0, 64*T)"),
      makeCheck(
        "corridor",
        `width >= ${qToDecimalString(mulQ(requiredHalfWidth, [2n, 1n]))} yd`,
      ),
      makeCheck("headroom", `headroom >= ${qToDecimalString(requiredHeadroom)} yd`),
      makeCheck("state-gates", "all route prerequisites exist and are acyclic"),
      makeCheck("pull-overlap", "no unlisted spawns within radius + 3 yd"),
    ],
  };

  return { report, check, witnesses };
}

export * from "./heightfield.ts";
export * from "./map-check.ts";
export * from "./water-tools.ts";
