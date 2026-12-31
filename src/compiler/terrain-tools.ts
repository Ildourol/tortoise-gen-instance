/**
 * Clean-room terrain authoring, normal, hole, shadow, MCCV, and alpha-layer
 * utilities for WoW 1.12.1 / ADT `MCNK` chunks.
 *
 * Design concepts referenced (no upstream source copied):
 * - `stonegiant` (`2675c52`, `alphamap.hpp`, `adt_holes.hpp`, `ground_effect_exclusion.hpp`)
 * - `vale` (`38550d5`, `heights.rs`, `grade.rs`, `road.rs`, `shadow.rs`, `colours.rs`)
 * - `noggit-cinder` (`f0cbf27`, `FlattenTool.hpp`, `hole_tool.hpp`)
 * - `salmiak-celguar` (`92e42a1`, `TerrainNormal.cs`, `TerrainShadow.cs`)
 * - `MangosSuperUI` (`c04f490`, `TerrainPaint.cs`)
 */

export const CHUNK_SIZE_DEFAULT = 33.333332;
export const MCVT_VERTEX_COUNT = 145;
export const MCSH_DIM = 64;
export const MCSH_BYTE_SIZE = 512; // 64 rows * 8 bytes (1 bit per texel)

export type FalloffCurve = "linear" | "smooth" | "gaussian" | "quadra";

export type LinearGradeSpec = {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly z0?: number;
  readonly z1?: number;
  readonly halfWidth: number;
  readonly blendWidth?: number;
};

export type SculptOp = {
  readonly kind: "raise" | "lower" | "flatten" | "smooth";
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  readonly strength: number;
  readonly falloff: FalloffCurve;
  readonly targetHeight?: number;
};

export type ChunkBounds2D = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type HoleOpening2D = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type MccvOptions = {
  readonly sunDir?: readonly [number, number, number];
  readonly ambient?: number;
  readonly diffuse?: number;
  readonly aoStrength?: number;
  readonly baseHeight?: number;
  readonly heightScale?: number;
  readonly baseColorBgra?: readonly [number, number, number, number];
};

export type ChunkLayerInput = {
  readonly texture: string;
  readonly alpha?: Uint8Array;
  readonly flags?: number;
  readonly effectId?: number;
};

export type ChunkLayerOutput = {
  readonly texture: string;
  readonly alpha?: Uint8Array;
  readonly flags: number;
  readonly effectId: number;
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clampByte(v: number): number {
  return Math.round(clamp(v, 0, 255));
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Nearest-lattice 8-bit alpha [0..255] to 4-bit nibble [0..15] quantization.
 * Using `floor((v + 8) / 17)` centers each bucket on `n * 17` instead of
 * floor-truncating via `>>> 4` (which biases midtones downward).
 */
export function alphaToNibble(value: number): number {
  const v = clamp(Math.floor(value), 0, 255);
  return Math.min(15, Math.floor((v + 8) / 17));
}

/**
 * Expands a 4-bit alpha nibble [0..15] back onto the uniform 8-bit lattice
 * `0, 17, 34, ..., 255`.
 */
export function nibbleToAlpha(nibble: number): number {
  const n = clamp(Math.floor(nibble), 0, 15);
  return n * 17;
}

/**
 * Extracts the 9x9 outer vertex heights from an interleaved 145-float MCVT array.
 */
function extractOuter9x9(heights145: ArrayLike<number>): Float64Array {
  const outer = new Float64Array(81);
  let cursor = 0;
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      outer[row * 9 + col] = heights145[cursor] ?? 0;
      cursor++;
    }
    if (row < 8) {
      cursor += 8; // skip 8 inner vertices
    }
  }
  return outer;
}

/**
 * Bilinearly samples a 9x9 chunk grid using normalized coordinates `(u, v)` in `[0, 1]`.
 * Mapping `[0..63]` to `[0..8]` via `(x * 8) / 63` avoids edge-texel drift.
 */
function sampleOuter9x9(outer: Float64Array, u: number, v: number): number {
  const fx = clamp(u, 0, 1) * 8;
  const fy = clamp(v, 0, 1) * 8;
  const ix = Math.min(7, Math.floor(fx));
  const iy = Math.min(7, Math.floor(fy));
  const tx = fx - ix;
  const ty = fy - iy;
  const row0 = iy * 9;
  const row1 = (iy + 1) * 9;
  const a = outer[row0 + ix]! * (1 - tx) + outer[row0 + ix + 1]! * tx;
  const b = outer[row1 + ix]! * (1 - tx) + outer[row1 + ix + 1]! * tx;
  return a * (1 - ty) + b * ty;
}

function sampleGridBilinear(
  heights: Float64Array,
  gridW: number,
  gridH: number,
  gx: number,
  gy: number,
): number {
  const cx = clamp(gx, 0, gridW - 1);
  const cy = clamp(gy, 0, gridH - 1);
  const ix = Math.min(gridW - 2, Math.floor(cx));
  const iy = Math.min(gridH - 2, Math.floor(cy));
  const tx = cx - Math.max(0, ix);
  const ty = cy - Math.max(0, iy);
  const x0 = Math.max(0, ix);
  const x1 = Math.min(gridW - 1, x0 + 1);
  const y0 = Math.max(0, iy);
  const y1 = Math.min(gridH - 1, y0 + 1);
  const v00 = heights[y0 * gridW + x0]!;
  const v10 = heights[y0 * gridW + x1]!;
  const v01 = heights[y1 * gridW + x0]!;
  const v11 = heights[y1 * gridW + x1]!;
  return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
}

/**
 * Computes interleaved 145x3 normalized vertex normals from a 145-height `MCVT` array.
 * Every normal is guaranteed normalized and forced into the `+Z` hemisphere.
 */
export function computeChunkNormals145(
  heights145: ArrayLike<number>,
  chunkSize = CHUNK_SIZE_DEFAULT,
): Float32Array {
  const outer = extractOuter9x9(heights145);
  const out = new Float32Array(MCVT_VERTEX_COUNT * 3);
  const step = chunkSize / 8;
  const epsU = 1 / 8;

  const writeNormal = (idx: number, u: number, v: number): void => {
    const uL = Math.max(0, u - epsU);
    const uR = Math.min(1, u + epsU);
    const vD = Math.max(0, v - epsU);
    const vU = Math.min(1, v + epsU);
    const du = (uR - uL) * chunkSize;
    const dv = (vU - vD) * chunkSize;

    const hL = sampleOuter9x9(outer, uL, v);
    const hR = sampleOuter9x9(outer, uR, v);
    const hD = sampleOuter9x9(outer, u, vD);
    const hU = sampleOuter9x9(outer, u, vU);

    const dhdx = du > 1e-9 ? (hR - hL) / du : 0;
    const dhdy = dv > 1e-9 ? (hU - hD) / dv : 0;

    let nx = -dhdx;
    let ny = -dhdy;
    let nz = 1;
    // Force +Z hemisphere
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    out[idx * 3 + 0] = nx / len;
    out[idx * 3 + 1] = ny / len;
    out[idx * 3 + 2] = nz / len;
  };

  let cursor = 0;
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      writeNormal(cursor, col / 8, row / 8);
      cursor++;
    }
    if (row < 8) {
      for (let col = 0; col < 8; col++) {
        // Inner vertex normal uses exact diagonal finite differences over its 4 surrounding outer corners
        const h00 = outer[row * 9 + col]!;
        const h10 = outer[row * 9 + col + 1]!;
        const h01 = outer[(row + 1) * 9 + col]!;
        const h11 = outer[(row + 1) * 9 + col + 1]!;
        const dhdx = (h10 + h11 - (h00 + h01)) / (2 * step);
        const dhdy = (h01 + h11 - (h00 + h10)) / (2 * step);
        let nx = -dhdx;
        let ny = -dhdy;
        let nz = 1;
        if (nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const len = Math.hypot(nx, ny, nz) || 1;
        out[cursor * 3 + 0] = nx / len;
        out[cursor * 3 + 1] = ny / len;
        out[cursor * 3 + 2] = nz / len;
        cursor++;
      }
    }
  }
  return out;
}

/**
 * Applies a smooth linear endpoint-to-endpoint grade (ramp/roadbed) across a height grid.
 * Returns a new `Float64Array` without mutating the input.
 */
export function applyLinearGrade(
  heights: Float64Array,
  gridW: number,
  gridH: number,
  cellSize: number,
  spec: LinearGradeSpec,
): Float64Array {
  const out = Float64Array.from(heights);
  if (gridW <= 0 || gridH <= 0 || cellSize <= 0) return out;

  const dx = spec.x1 - spec.x0;
  const dy = spec.y1 - spec.y0;
  const len2 = dx * dx + dy * dy;
  const z0 =
    spec.z0 !== undefined
      ? spec.z0
      : sampleGridBilinear(heights, gridW, gridH, spec.x0 / cellSize, spec.y0 / cellSize);
  const z1 =
    spec.z1 !== undefined
      ? spec.z1
      : sampleGridBilinear(heights, gridW, gridH, spec.x1 / cellSize, spec.y1 / cellSize);
  const halfW = Math.max(0, spec.halfWidth);
  const blendW = Math.max(0, spec.blendWidth ?? halfW);

  for (let y = 0; y < gridH; y++) {
    const wy = y * cellSize;
    for (let x = 0; x < gridW; x++) {
      const wx = x * cellSize;
      const t = len2 > 1e-12 ? clamp(((wx - spec.x0) * dx + (wy - spec.y0) * dy) / len2, 0, 1) : 0;
      const px = spec.x0 + t * dx;
      const py = spec.y0 + t * dy;
      const dist = Math.hypot(wx - px, wy - py);
      if (dist > halfW + blendW) continue;

      const targetZ = z0 + (z1 - z0) * smoothstep(t);
      const weight = dist <= halfW ? 1 : blendW > 1e-9 ? smoothstep(1 - (dist - halfW) / blendW) : 0;
      const idx = y * gridW + x;
      out[idx] = out[idx]! * (1 - weight) + targetZ * weight;
    }
  }
  return out;
}

function evalFalloff(normDist: number, curve: FalloffCurve): number {
  const d = clamp(normDist, 0, 1);
  if (d >= 1) return 0;
  switch (curve) {
    case "linear":
      return 1 - d;
    case "smooth":
      return smoothstep(1 - d);
    case "quadra": {
      const inv = 1 - d;
      return inv * inv;
    }
    case "gaussian":
      return Math.exp(-4.5 * d * d);
  }
}

/**
 * Applies a box-averaged Gaussian-like smoothing blur over a height grid.
 * Returns a new `Float64Array` without mutating the input.
 */
export function blurHeightGrid(
  heights: Float64Array,
  gridW: number,
  gridH: number,
  radius = 1,
  passes = 1,
): Float64Array {
  let src = Float64Array.from(heights);
  const r = Math.max(1, Math.floor(radius));
  const pCount = Math.max(0, Math.floor(passes));
  if (gridW <= 0 || gridH <= 0 || pCount === 0) return src;

  for (let p = 0; p < pCount; p++) {
    const dst = new Float64Array(src.length);
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        let sum = 0;
        let count = 0;
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(gridH - 1, y + r);
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(gridW - 1, x + r);
        for (let yy = y0; yy <= y1; yy++) {
          const rowOff = yy * gridW;
          for (let xx = x0; xx <= x1; xx++) {
            sum += src[rowOff + xx]!;
            count++;
          }
        }
        dst[y * gridW + x] = count > 0 ? sum / count : src[y * gridW + x]!;
      }
    }
    src = dst;
  }
  return src;
}

/**
 * Sculpts a height grid in-memory using a circular brush with selectable falloff curve.
 * Returns a new `Float64Array` without mutating the input.
 */
export function sculptHeightGrid(
  heights: Float64Array,
  gridW: number,
  gridH: number,
  op: SculptOp,
): Float64Array {
  const out = Float64Array.from(heights);
  if (gridW <= 0 || gridH <= 0 || op.radius <= 0) return out;

  const blurred = op.kind === "smooth" ? blurHeightGrid(heights, gridW, gridH, 1, 1) : null;
  const targetH =
    op.kind === "flatten"
      ? (op.targetHeight ?? sampleGridBilinear(heights, gridW, gridH, op.cx, op.cy))
      : 0;

  const minX = Math.max(0, Math.floor(op.cx - op.radius));
  const maxX = Math.min(gridW - 1, Math.ceil(op.cx + op.radius));
  const minY = Math.max(0, Math.floor(op.cy - op.radius));
  const maxY = Math.min(gridH - 1, Math.ceil(op.cy + op.radius));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x - op.cx, y - op.cy);
      if (dist >= op.radius) continue;
      const w = evalFalloff(dist / op.radius, op.falloff);
      const idx = y * gridW + x;
      const cur = out[idx]!;
      switch (op.kind) {
        case "raise":
          out[idx] = cur + op.strength * w;
          break;
        case "lower":
          out[idx] = cur - op.strength * w;
          break;
        case "flatten": {
          const alpha = clamp(op.strength * w, 0, 1);
          out[idx] = cur + (targetH - cur) * alpha;
          break;
        }
        case "smooth": {
          const alpha = clamp(op.strength * w, 0, 1);
          const avg = blurred![idx]!;
          out[idx] = cur + (avg - cur) * alpha;
          break;
        }
      }
    }
  }
  return out;
}

/**
 * Computes the 16-bit low-resolution `MCNK` terrain hole mask (4x4 grid) for
 * any rectangular openings overlapping the chunk bounds.
 */
export function carveTerrainHoleMask(
  chunkBounds: ChunkBounds2D,
  openings: readonly HoleOpening2D[],
): number {
  const width = chunkBounds.maxX - chunkBounds.minX;
  const height = chunkBounds.maxY - chunkBounds.minY;
  if (width <= 0 || height <= 0 || openings.length === 0) return 0;

  const cellW = width / 4;
  const cellH = height / 4;
  let mask = 0;

  for (let row = 0; row < 4; row++) {
    const cMinY = chunkBounds.minY + row * cellH;
    const cMaxY = cMinY + cellH;
    for (let col = 0; col < 4; col++) {
      const cMinX = chunkBounds.minX + col * cellW;
      const cMaxX = cMinX + cellW;
      for (const op of openings) {
        if (op.minX < cMaxX && op.maxX > cMinX && op.minY < cMaxY && op.maxY > cMinY) {
          mask |= 1 << (row * 4 + col);
          break;
        }
      }
    }
  }
  return mask & 0xffff;
}

/**
 * Downsamples an 8x8 high-resolution hole mask (`uint64` bigint) into a
 * 4x4 low-resolution 16-bit `MCNK` hole mask. Any set bit within a 2x2
 * sub-block marks the corresponding low-res bit.
 */
export function lowResHolesFromHighRes(highRes: bigint): number {
  let mask = 0;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const r0 = row * 2;
      const c0 = col * 2;
      const b00 = (highRes >> BigInt(r0 * 8 + c0)) & 1n;
      const b10 = (highRes >> BigInt(r0 * 8 + c0 + 1)) & 1n;
      const b01 = (highRes >> BigInt((r0 + 1) * 8 + c0)) & 1n;
      const b11 = (highRes >> BigInt((r0 + 1) * 8 + c0 + 1)) & 1n;
      if ((b00 | b10 | b01 | b11) !== 0n) {
        mask |= 1 << (row * 4 + col);
      }
    }
  }
  return mask & 0xffff;
}

/**
 * Bakes a 512-byte packed 64x64 `MCSH` terrain height-shadow bitmap using exact
 * `[0..63] / 63` texel mapping (no edge-row duplication per `salmiak-celguar`).
 * Set bit (`1`) indicates a texel occluded from the directional sun vector.
 */
export function bakeTerrainHeightShadows(
  heights145: ArrayLike<number>,
  chunkSize = CHUNK_SIZE_DEFAULT,
  sunElDeg = 35.4,
  sunAzDeg = -44.7,
): Uint8Array {
  const outer = extractOuter9x9(heights145);
  const out = new Uint8Array(MCSH_BYTE_SIZE);

  const elRad = (sunElDeg * Math.PI) / 180;
  const azRad = (sunAzDeg * Math.PI) / 180;
  const cosEl = Math.cos(elRad);
  const dirX = cosEl * Math.cos(azRad);
  const dirY = cosEl * Math.sin(azRad);
  const dirZ = Math.sin(elRad);

  const horizLen = Math.hypot(dirX, dirY);
  if (dirZ <= 1e-6 || horizLen <= 1e-6) {
    return out;
  }

  const stepDist = chunkSize / 63;
  const du = (dirX / horizLen) * (stepDist / chunkSize);
  const dv = (dirY / horizLen) * (stepDist / chunkSize);
  const dzPerStep = (dirZ / horizLen) * stepDist;

  for (let y = 0; y < MCSH_DIM; y++) {
    const v0 = y / 63;
    const rowByteOff = y * 8;
    for (let x = 0; x < MCSH_DIM; x++) {
      const u0 = x / 63;
      const h0 = sampleOuter9x9(outer, u0, v0);
      let shadowed = false;
      let u = u0 + du;
      let v = v0 + dv;
      let rayZ = h0 + dzPerStep;
      // March within chunk bounds up to diagonal (96 steps max)
      for (let s = 0; s < 96; s++) {
        if (u < 0 || u > 1 || v < 0 || v > 1) break;
        const hSample = sampleOuter9x9(outer, u, v);
        if (hSample > rayZ + 1e-4) {
          shadowed = true;
          break;
        }
        u += du;
        v += dv;
        rayZ += dzPerStep;
      }
      if (shadowed) {
        out[rowByteOff + (x >> 3)]! |= 1 << (x & 7);
      }
    }
  }
  return out;
}

/**
 * Computes 145x4 BGRA vertex color bytes for `MCCV` (where `0x7F` is neutral 1.0x
 * brightness in WoW's fixed-function shader).
 */
export function computeChunkMccv(
  normals145: ArrayLike<number>,
  heights145: ArrayLike<number>,
  opts?: MccvOptions,
): Uint8Array {
  const out = new Uint8Array(MCVT_VERTEX_COUNT * 4);
  const sx = opts?.sunDir?.[0] ?? 0.55;
  const sy = opts?.sunDir?.[1] ?? -0.55;
  const sz = opts?.sunDir?.[2] ?? 0.63;
  const sLen = Math.hypot(sx, sy, sz) || 1;
  const lx = sx / sLen;
  const ly = sy / sLen;
  const lz = sz / sLen;

  const ambient = opts?.ambient ?? 0.85;
  const diffuse = opts?.diffuse ?? 0.25;
  const aoStrength = opts?.aoStrength ?? 0.1;
  const baseHeight = opts?.baseHeight ?? 0;
  const heightScale = opts?.heightScale ?? 0;
  const baseB = opts?.baseColorBgra?.[0] ?? 0x7f;
  const baseG = opts?.baseColorBgra?.[1] ?? 0x7f;
  const baseR = opts?.baseColorBgra?.[2] ?? 0x7f;
  const baseA = opts?.baseColorBgra?.[3] ?? 0x7f;

  for (let i = 0; i < MCVT_VERTEX_COUNT; i++) {
    const nx = normals145[i * 3 + 0] ?? 0;
    const ny = normals145[i * 3 + 1] ?? 0;
    const nz = normals145[i * 3 + 2] ?? 1;
    const ndl = clamp(nx * lx + ny * ly + nz * lz, 0, 1);
    const slopeAo = 1 - aoStrength * (1 - clamp(nz, 0, 1));
    const h = heights145[i] ?? 0;
    const hTint = heightScale !== 0 ? clamp((h - baseHeight) * heightScale, -0.15, 0.15) : 0;
    const factor = clamp((ambient + diffuse * ndl) * slopeAo + hTint, 0, 2);

    out[i * 4 + 0] = clampByte(baseB * factor);
    out[i * 4 + 1] = clampByte(baseG * factor);
    out[i * 4 + 2] = clampByte(baseR * factor);
    out[i * 4 + 3] = clampByte(baseA);
  }
  return out;
}

/**
 * Deduplicates chunk texture layers by normalized path (merging overlay alpha
 * weights with max blend), removes effectively empty non-base layers, and
 * enforces the WoW 1.12.1 limit of at most `maxLayers` (1..4) layers per chunk.
 */
export function pruneAndDedupeChunkLayers(
  layers: readonly ChunkLayerInput[],
  maxLayers = 4,
): ChunkLayerOutput[] {
  if (layers.length === 0) return [];
  const cap = Math.max(1, Math.min(4, Math.floor(maxLayers)));

  const byKey = new Map<string, { texture: string; alpha?: Uint8Array; flags: number; effectId: number; isBase: boolean }>();
  const order: string[] = [];

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i]!;
    const key = layer.texture.replaceAll("\\", "/").toLowerCase();
    const existing = byKey.get(key);
    if (existing) {
      if (layer.alpha && !existing.isBase) {
        if (!existing.alpha) {
          existing.alpha = Uint8Array.from(layer.alpha);
        } else {
          const len = Math.min(existing.alpha.length, layer.alpha.length);
          for (let j = 0; j < len; j++) {
            const a = existing.alpha[j]!;
            const b = layer.alpha[j]!;
            existing.alpha[j] = a >= b ? a : b;
          }
        }
      }
      continue;
    }

    const entry: { texture: string; alpha?: Uint8Array; flags: number; effectId: number; isBase: boolean } = {
      texture: layer.texture,
      flags: layer.flags ?? (i > 0 ? 0x100 : 0),
      effectId: layer.effectId ?? 0,
      isBase: i === 0,
    };
    if (layer.alpha !== undefined) {
      entry.alpha = Uint8Array.from(layer.alpha);
    }
    byKey.set(key, entry);
    order.push(key);
  }

  const baseKey = order[0]!;
  const baseEntry = byKey.get(baseKey)!;
  const overlays: { entry: typeof baseEntry; weight: number }[] = [];

  for (let i = 1; i < order.length; i++) {
    const entry = byKey.get(order[i]!)!;
    if (entry.alpha) {
      let maxNib = 0;
      let sum = 0;
      for (let j = 0; j < entry.alpha.length; j++) {
        const nib = alphaToNibble(entry.alpha[j]!);
        if (nib > maxNib) maxNib = nib;
        sum += nib;
      }
      if (maxNib === 0) continue; // prune invisible overlay
      overlays.push({ entry, weight: sum });
    } else {
      overlays.push({ entry, weight: 1 });
    }
  }

  // Keep highest-coverage overlays if exceeding layer cap
  overlays.sort((a, b) => b.weight - a.weight);
  const kept = overlays.slice(0, cap - 1).map((o) => o.entry);

  const result: ChunkLayerOutput[] = [
    {
      texture: baseEntry.texture,
      flags: baseEntry.flags,
      effectId: baseEntry.effectId,
    },
  ];
  for (const ov of kept) {
    const out: ChunkLayerOutput =
      ov.alpha !== undefined
        ? {
            texture: ov.texture,
            alpha: ov.alpha,
            flags: ov.flags | 0x100,
            effectId: ov.effectId,
          }
        : {
            texture: ov.texture,
            flags: ov.flags,
            effectId: ov.effectId,
          };
    result.push(out);
  }
  return result;
}

/**
 * Blends a road overlay weight `[0..1]` into an existing 8-bit `MCAL` alpha value
 * `[0..255]` with optional organic noise modulation `[-1..1]`, preserving
 * higher existing alpha while guaranteeing smooth road edge visibility.
 */
export function paintRoadVisibleWeight(
  baseAlpha: number,
  roadWeight: number,
  noiseValue = 0,
): number {
  const base = clamp(baseAlpha, 0, 255) / 255;
  const w = clamp(roadWeight, 0, 1);
  if (w <= 0) return clampByte(base * 255);
  // Modulate road edge gently without breaking the solid core
  const edgeMask = 4 * w * (1 - w);
  const noisy = clamp(w + clamp(noiseValue, -1, 1) * 0.25 * edgeMask, 0, 1);
  const visible = 1 - (1 - base) * (1 - noisy);
  return clampByte(visible * 255);
}
