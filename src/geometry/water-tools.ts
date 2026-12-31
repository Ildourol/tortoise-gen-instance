/**
 * Grid-based water basin flood fill, river bank DDA walk, planar water ramps,
 * least-squares surface plane fitting, dry-cell liquid cropping, and shoreline depth bytes.
 *
 * Clean-room TypeScript implementation inspired by:
 * - `stonegiant` (`2675c52`, `water_fill.hpp`, `river_banks.hpp`, `water_slope.hpp`, `surface_fit.hpp`)
 * - `noggit-cinder` (`f0cbf27`, `ChunkWater.hpp`)
 * - `vale` (`38550d5`, `liquid.rs`)
 */

export interface GridCoord {
  readonly x: number;
  readonly y: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface Point3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Pure two-height cell grid used for conservative basin flood fill and bank walking.
 * For each cell `i = y * width + x`:
 * - `maxHeights[i] < level`  => passable (open water; expands to neighbors)
 * - `minHeights[i] < level`  => wet-but-blocking (shore/bank cell; marked wet, stops expansion)
 * - `minHeights[i] >= level` => dry
 */
export interface WaterGrid {
  readonly width: number;
  readonly height: number;
  readonly minHeights: Float64Array | readonly number[];
  readonly maxHeights: Float64Array | readonly number[];
}

export interface FloodFillParams {
  /** Water surface elevation. */
  readonly level: number;
  /** Maximum number of wet cells allowed before refusing with `"capped"`. Default: `width * height`. */
  readonly maxCells?: number;
  /** Expand wet mask by 1 cell (4-neighbor) around flooded cells for shoreline blending. Default: `false`. */
  readonly dilateShoreline?: boolean;
  /** Refuse with `"unbounded"` when flood reaches the grid border. Default: `true`. */
  readonly rejectBoundary?: boolean;
}

export type FloodFillStatus = "ok" | "unbounded" | "capped" | "dry-seed";

export interface FloodFillResult {
  readonly status: FloodFillStatus;
  /** Row-major binary mask (`1` = wet, `0` = dry) of length `width * height`. */
  readonly wetMask: Uint8Array;
  readonly cellCount: number;
  readonly boundaryHit: boolean;
  readonly wetCells: readonly GridCoord[];
}

export interface RiverBankWalkResult {
  readonly status: "ok" | "unbounded" | "invalid-direction" | "out-of-bounds";
  readonly leftBank: GridCoord | null;
  readonly rightBank: GridCoord | null;
  readonly leftSteps: number;
  readonly rightSteps: number;
  readonly widthCells: number | null;
}

export interface WaterRamp {
  readonly a: Point3D;
  readonly b: Point3D;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly lengthSq: number;
  readonly length: number;
  readonly halfWidth: number;
}

export interface SurfacePlaneFit {
  /** Centroid of input samples. */
  readonly centroid: Point3D;
  /** Slope `dz/dx`. */
  readonly dzdx: number;
  /** Slope `dz/dy`. */
  readonly dzdy: number;
  /** Unit normal pointing upward (`nz > 0`). */
  readonly normal: { readonly x: number; readonly y: number; readonly z: number };
  /** True when the fit fell back to a flat plane. */
  readonly flat: boolean;
  /** Relative conditioning ratio (`det / (sxx * syy)`). */
  readonly conditioning: number;
  readonly reason?: "insufficient-samples" | "ill-conditioned";
}

export interface CropDryCellsResult {
  readonly wetMask64: bigint;
  readonly clearedCount: number;
  readonly remainingCount: number;
}

const NEIGHBORS_4: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const PLANE_CONDITIONING_THRESHOLD = 1e-6;
const DEFAULT_RAMP_HALF_WIDTH = 2.0;

function inBounds(grid: WaterGrid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < grid.width && y < grid.height;
}

function cellIndex(grid: WaterGrid, x: number, y: number): number {
  return y * grid.width + x;
}

function cellMin(grid: WaterGrid, idx: number): number {
  return grid.minHeights[idx] ?? Number.POSITIVE_INFINITY;
}

function cellMax(grid: WaterGrid, idx: number): number {
  return grid.maxHeights[idx] ?? Number.POSITIVE_INFINITY;
}

/**
 * Pure-grid two-height flood fill:
 * - `max < level`: passable (marked wet and expands to 4-neighbors)
 * - `min < level`: wet-but-blocking (marked wet, does not expand past it)
 * - optional 1-cell shoreline dilation
 * - explicit refusal status: `"unbounded"`, `"capped"`, or `"dry-seed"`
 */
export function floodFillBasin(
  grid: WaterGrid,
  seed: GridCoord,
  params: FloodFillParams,
): FloodFillResult {
  const total = grid.width * grid.height;
  const wetMask = new Uint8Array(total);
  const { level } = params;
  const maxCells = params.maxCells ?? total;
  const rejectBoundary = params.rejectBoundary ?? true;
  const dilate = params.dilateShoreline ?? false;

  const sx = Math.trunc(seed.x);
  const sy = Math.trunc(seed.y);
  if (!inBounds(grid, sx, sy)) {
    return {
      status: "dry-seed",
      wetMask,
      cellCount: 0,
      boundaryHit: false,
      wetCells: [],
    };
  }

  const seedIdx = cellIndex(grid, sx, sy);
  if (cellMin(grid, seedIdx) >= level) {
    return {
      status: "dry-seed",
      wetMask,
      cellCount: 0,
      boundaryHit: false,
      wetCells: [],
    };
  }

  const queue: number[] = [];
  let head = 0;
  let cellCount = 0;
  let boundaryHit = false;
  let capped = false;

  wetMask[seedIdx] = 1;
  cellCount++;
  if (cellMax(grid, seedIdx) < level) {
    queue.push(seedIdx);
  }
  if (sx === 0 || sy === 0 || sx === grid.width - 1 || sy === grid.height - 1) {
    boundaryHit = true;
  }

  while (head < queue.length) {
    const curIdx = queue[head++]!;
    const cx = curIdx % grid.width;
    const cy = (curIdx - cx) / grid.width;

    for (const [ox, oy] of NEIGHBORS_4) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (!inBounds(grid, nx, ny)) {
        boundaryHit = true;
        continue;
      }
      const nIdx = cellIndex(grid, nx, ny);
      if (wetMask[nIdx] === 1) continue;

      const nMin = cellMin(grid, nIdx);
      if (nMin >= level) continue;

      if (cellCount >= maxCells) {
        capped = true;
        break;
      }

      wetMask[nIdx] = 1;
      cellCount++;
      if (nx === 0 || ny === 0 || nx === grid.width - 1 || ny === grid.height - 1) {
        boundaryHit = true;
      }

      if (cellMax(grid, nIdx) < level) {
        queue.push(nIdx);
      }
    }

    if (capped) break;
  }

  if (dilate && !capped && !(rejectBoundary && boundaryHit)) {
    const toAdd: number[] = [];
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const idx = cellIndex(grid, x, y);
        if (wetMask[idx] !== 1) continue;
        for (const [ox, oy] of NEIGHBORS_4) {
          const nx = x + ox;
          const ny = y + oy;
          if (!inBounds(grid, nx, ny)) continue;
          const nIdx = cellIndex(grid, nx, ny);
          if (wetMask[nIdx] === 0) {
            toAdd.push(nIdx);
          }
        }
      }
    }
    for (const idx of toAdd) {
      if (wetMask[idx] === 0) {
        wetMask[idx] = 1;
        cellCount++;
      }
    }
  }

  const wetCells: GridCoord[] = [];
  for (let i = 0; i < total; i++) {
    if (wetMask[i] === 1) {
      const x = i % grid.width;
      const y = (i - x) / grid.width;
      wetCells.push({ x, y });
    }
  }

  let status: FloodFillStatus = "ok";
  if (capped) {
    status = "capped";
  } else if (rejectBoundary && boundaryHit) {
    status = "unbounded";
  }

  return {
    status,
    wetMask,
    cellCount,
    boundaryHit,
    wetCells,
  };
}

/**
 * 4-connected Amanatides-Woo DDA perpendicular ray walk to find left/right river banks
 * from `origin` along `±perp(dir)`.
 */
function walkBankSideDda(
  grid: WaterGrid,
  origin: Point2D,
  dirX: number,
  dirY: number,
  level: number,
  maxReachCells: number,
): { bank: GridCoord | null; steps: number } {
  let cx = Math.floor(origin.x);
  let cy = Math.floor(origin.y);
  if (!inBounds(grid, cx, cy)) {
    return { bank: null, steps: 0 };
  }

  const stepX = dirX > 0 ? 1 : dirX < 0 ? -1 : 0;
  const stepY = dirY > 0 ? 1 : dirY < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dirX) : Number.POSITIVE_INFINITY;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dirY) : Number.POSITIVE_INFINITY;

  let tMaxX =
    stepX > 0
      ? (cx + 1 - origin.x) * tDeltaX
      : stepX < 0
        ? (origin.x - cx) * tDeltaX
        : Number.POSITIVE_INFINITY;
  let tMaxY =
    stepY > 0
      ? (cy + 1 - origin.y) * tDeltaY
      : stepY < 0
        ? (origin.y - cy) * tDeltaY
        : Number.POSITIVE_INFINITY;

  for (let steps = 1; steps <= maxReachCells; steps++) {
    // 4-connected Amanatides-Woo step (advance one axis per iteration)
    if (tMaxX <= tMaxY) {
      tMaxX += tDeltaX;
      cx += stepX;
    } else {
      tMaxY += tDeltaY;
      cy += stepY;
    }

    if (!inBounds(grid, cx, cy)) {
      return { bank: null, steps };
    }

    const idx = cellIndex(grid, cx, cy);
    if (cellMax(grid, idx) >= level) {
      return { bank: { x: cx, y: cy }, steps };
    }
  }

  return { bank: null, steps: maxReachCells };
}

/**
 * Walks left and right perpendicularly from `origin` along `dir` using
 * 4-connected Amanatides-Woo DDA until both banks (`max >= level`) are found
 * or `maxReachCells` / grid bounds are exceeded.
 */
export function walkRiverBanks(
  grid: WaterGrid,
  origin: Point2D,
  dir: Point2D,
  level: number,
  maxReachCells = 24,
): RiverBankWalkResult {
  const len = Math.hypot(dir.x, dir.y);
  if (!Number.isFinite(len) || len <= 1e-12) {
    return {
      status: "invalid-direction",
      leftBank: null,
      rightBank: null,
      leftSteps: 0,
      rightSteps: 0,
      widthCells: null,
    };
  }

  const ox = Math.floor(origin.x);
  const oy = Math.floor(origin.y);
  if (!inBounds(grid, ox, oy)) {
    return {
      status: "out-of-bounds",
      leftBank: null,
      rightBank: null,
      leftSteps: 0,
      rightSteps: 0,
      widthCells: null,
    };
  }

  // Unit perpendicular vectors: left = (-dy, dx), right = (dy, -dx)
  const ux = dir.x / len;
  const uy = dir.y / len;

  const left = walkBankSideDda(grid, origin, -uy, ux, level, maxReachCells);
  const right = walkBankSideDda(grid, origin, uy, -ux, level, maxReachCells);

  if (left.bank === null || right.bank === null) {
    return {
      status: "unbounded",
      leftBank: left.bank,
      rightBank: right.bank,
      leftSteps: left.steps,
      rightSteps: right.steps,
      widthCells: null,
    };
  }

  return {
    status: "ok",
    leftBank: left.bank,
    rightBank: right.bank,
    leftSteps: left.steps,
    rightSteps: right.steps,
    widthCells: left.steps + right.steps,
  };
}

/**
 * Derives an exact-endpoint planar water ramp between anchors `a` and `b`.
 */
export function deriveWaterRamp(
  a: Point3D,
  b: Point3D,
  halfWidth = DEFAULT_RAMP_HALF_WIDTH,
): WaterRamp {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dy * dy;
  return {
    a,
    b,
    dx,
    dy,
    dz,
    lengthSq,
    length: Math.sqrt(lengthSq),
    halfWidth,
  };
}

/**
 * Evaluates the water ramp elevation at `(x, y)`, clamped strictly to the
 * endpoints so `a` yields exact `a.z` and `b` yields exact `b.z`.
 */
export function waterRampHeightAt(ramp: WaterRamp, x: number, y: number): number {
  if (ramp.lengthSq <= 1e-18) {
    return ramp.a.z;
  }
  const tRaw = ((x - ramp.a.x) * ramp.dx + (y - ramp.a.y) * ramp.dy) / ramp.lengthSq;
  if (tRaw <= 0) return ramp.a.z;
  if (tRaw >= 1) return ramp.b.z;
  return ramp.a.z + tRaw * ramp.dz;
}

/**
 * Returns true if `(x, y)` projects within `[0, 1]` along the ramp segment
 * and within `ramp.halfWidth` perpendicular distance.
 */
export function waterRampCovers(
  ramp: WaterRamp,
  x: number,
  y: number,
  halfWidthOverride?: number,
): boolean {
  const hw = halfWidthOverride ?? ramp.halfWidth;
  if (ramp.lengthSq <= 1e-18) {
    return Math.hypot(x - ramp.a.x, y - ramp.a.y) <= hw;
  }
  const rx = x - ramp.a.x;
  const ry = y - ramp.a.y;
  const t = (rx * ramp.dx + ry * ramp.dy) / ramp.lengthSq;
  if (t < 0 || t > 1) return false;
  const perpDist = Math.abs(rx * ramp.dy - ry * ramp.dx) / ramp.length;
  return perpDist <= hw;
}

/**
 * Centroid-shifted least-squares plane fit with relative conditioning check (`1e-6`).
 * Returns a flat horizontal plane when given fewer than 3 samples or collinear points.
 */
export function fitSurfacePlane(samples: readonly Point3D[]): SurfacePlaneFit {
  const n = samples.length;
  if (n === 0) {
    return {
      centroid: { x: 0, y: 0, z: 0 },
      dzdx: 0,
      dzdy: 0,
      normal: { x: 0, y: 0, z: 1 },
      flat: true,
      conditioning: 0,
      reason: "insufficient-samples",
    };
  }

  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (const s of samples) {
    sumX += s.x;
    sumY += s.y;
    sumZ += s.z;
  }
  const cx = sumX / n;
  const cy = sumY / n;
  const cz = sumZ / n;
  const centroid: Point3D = { x: cx, y: cy, z: cz };

  if (n < 3) {
    return {
      centroid,
      dzdx: 0,
      dzdy: 0,
      normal: { x: 0, y: 0, z: 1 },
      flat: true,
      conditioning: 0,
      reason: "insufficient-samples",
    };
  }

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sxz = 0;
  let syz = 0;

  for (const s of samples) {
    const dx = s.x - cx;
    const dy = s.y - cy;
    const dz = s.z - cz;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
    sxz += dx * dz;
    syz += dy * dz;
  }

  const denom = sxx * syy;
  const det = sxx * syy - sxy * sxy;
  const conditioning = denom > 0 ? det / denom : 0;

  if (denom <= 0 || !Number.isFinite(conditioning) || conditioning < PLANE_CONDITIONING_THRESHOLD) {
    return {
      centroid,
      dzdx: 0,
      dzdy: 0,
      normal: { x: 0, y: 0, z: 1 },
      flat: true,
      conditioning,
      reason: "ill-conditioned",
    };
  }

  const dzdx = (syy * sxz - sxy * syz) / det;
  const dzdy = (sxx * syz - sxy * sxz) / det;
  const normLen = Math.hypot(-dzdx, -dzdy, 1);

  return {
    centroid,
    dzdx,
    dzdy,
    normal: { x: -dzdx / normLen, y: -dzdy / normLen, z: 1 / normLen },
    flat: false,
    conditioning,
  };
}

/**
 * Clears bits in a 64-bit liquid cell mask (`8x8` cells over `9x9` terrain height vertices)
 * wherever all 4 corner terrain vertices sit strictly above `level`.
 */
export function cropDryLiquidCells(
  heights81: Float64Array | Float32Array | readonly number[],
  level: number,
  wetMask64: bigint,
): CropDryCellsResult {
  let mask = BigInt.asUintN(64, wetMask64);
  let clearedCount = 0;
  let remainingCount = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const bit = 1n << BigInt(r * 8 + c);
      if ((mask & bit) === 0n) continue;

      const h00 = heights81[r * 9 + c] ?? Number.POSITIVE_INFINITY;
      const h01 = heights81[r * 9 + c + 1] ?? Number.POSITIVE_INFINITY;
      const h10 = heights81[(r + 1) * 9 + c] ?? Number.POSITIVE_INFINITY;
      const h11 = heights81[(r + 1) * 9 + c + 1] ?? Number.POSITIVE_INFINITY;

      if (h00 > level && h01 > level && h10 > level && h11 > level) {
        mask &= ~bit;
        clearedCount++;
      } else {
        remainingCount++;
      }
    }
  }

  return {
    wetMask64: mask,
    clearedCount,
    remainingCount,
  };
}

/**
 * Computes 81 uint8 shoreline depth bytes (`0..255`) derived from
 * `clamp((level - groundZ) / maxDepth, 0, 1) * 255` (replacing constant `0x80`).
 */
export function computeShorelineDepthBytes(
  heights81: Float64Array | Float32Array | readonly number[],
  level: number,
  maxDepth = 4.0,
): Uint8Array {
  const out = new Uint8Array(81);
  const safeMax = maxDepth > 0 && Number.isFinite(maxDepth) ? maxDepth : 4.0;

  for (let i = 0; i < 81; i++) {
    const gz = heights81[i];
    if (gz === undefined || !Number.isFinite(gz)) {
      out[i] = 0;
      continue;
    }
    const depth = level - gz;
    if (depth <= 0) {
      out[i] = 0;
    } else if (depth >= safeMax) {
      out[i] = 255;
    } else {
      out[i] = Math.round((depth / safeMax) * 255);
    }
  }

  return out;
}
