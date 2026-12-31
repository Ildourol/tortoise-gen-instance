import { rational } from "../core/coords.ts";
import { member } from "../core/fs-safe.ts";
import { next } from "../core/prng.ts";
import type {
  Fluid,
  Ground,
  J,
  Model,
  Path,
  Q,
  Terrain,
  Tile,
  V,
} from "../core/types.ts";
import { CHUNK_COUNT, TILE_DIM } from "./partition.ts";

export const MCVT_COUNT = 145;
export const MCLQ_VERTICES = 81;
export const MCLQ_CELLS = 64;
export const MCAL_PACKED_SIZE = 2048;

const DEFAULT_TEX_BASE = member("Tileset/Terrain/Grass01.blp");
const DEFAULT_TEX_ROCK = member("Tileset/Terrain/Rock01.blp");
const DEFAULT_TEX_SAND = member("Tileset/Terrain/Sand01.blp");
const DEFAULT_TEX_ROAD = member("Tileset/Terrain/Road01.blp");

export type TerrainOp =
  | { readonly kind: "fbm"; readonly amplitude: number; readonly frequency: number; readonly octaves: number }
  | { readonly kind: "ridge"; readonly amplitude: number; readonly frequency: number; readonly octaves: number }
  | { readonly kind: "crater"; readonly cx: number; readonly cy: number; readonly radius: number; readonly depth: number }
  | { readonly kind: "plateau"; readonly cx: number; readonly cy: number; readonly radius: number; readonly height: number; readonly blend: number }
  | { readonly kind: "road"; readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly width: number; readonly height: number }
  | { readonly kind: "water"; readonly level: number; readonly kindFluid: "water" | "ocean" | "magma" | "slime" };

export type TerrainConfig = {
  readonly seed: number;
  readonly mapId: number;
  readonly areaId: number;
  readonly baseHeight: number;
  readonly operations: readonly TerrainOp[];
  readonly waterLevel: number | null;
  readonly fluidKind: "water" | "ocean" | "magma" | "slime";
  readonly textures?: readonly Path[];
};

function hash2i(seed: number, mapId: number, ix: number, iy: number, octave: number): number {
  let h = (seed ^ Math.imul(mapId, 0x9e3779b1)) >>> 0;
  h = (h ^ Math.imul(ix, 0x85ebca6b)) >>> 0;
  h = (h ^ Math.imul(iy, 0xc2b2ae35)) >>> 0;
  h = (h ^ Math.imul(octave, 0x27d4eb2f)) >>> 0;
  const [, w] = next(h);
  return w / 0x100000000; // [0, 1)
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function valueNoise2D(
  seed: number,
  mapId: number,
  gx: number,
  gy: number,
  octave: number,
): number {
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = fade(gx - ix);
  const fy = fade(gy - iy);

  const v00 = hash2i(seed, mapId, ix, iy, octave);
  const v10 = hash2i(seed, mapId, ix + 1, iy, octave);
  const v01 = hash2i(seed, mapId, ix, iy + 1, octave);
  const v11 = hash2i(seed, mapId, ix + 1, iy + 1, octave);

  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy) * 2 - 1; // [-1, 1]
}

function sampleFbm(
  seed: number,
  mapId: number,
  gx: number,
  gy: number,
  frequency: number,
  octaves: number,
  ridged: boolean,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = frequency;
  const oct = Math.max(1, Math.min(8, Math.floor(octaves)));
  for (let i = 0; i < oct; i++) {
    let n = valueNoise2D(seed, mapId, gx * freq, gy * freq, i + (ridged ? 100 : 0));
    if (ridged) {
      n = 1 - Math.abs(n);
      n = n * n;
    }
    sum += n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

function pointToSegmentDist(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-12) return Math.hypot(px - x0, py - y0);
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

function floatToQ(value: number): Q {
  if (!Number.isFinite(value)) return [0n, 1n];
  let n = BigInt(Math.round(value * 1024));
  if (n === 0n) return [0n, 1n];
  let d = 1024n;
  while ((n & 1n) === 0n && d > 1n) {
    n >>= 1n;
    d >>= 1n;
  }
  return [n, d];
}

function parseOp(raw: Readonly<Record<string, J>>): TerrainOp | null {
  const kind = raw["kind"] ?? raw["op"] ?? raw["type"];
  if (typeof kind !== "string") return null;
  const num = (k: string, fallback: number): number =>
    typeof raw[k] === "number" && Number.isFinite(raw[k]) ? raw[k]! : fallback;

  switch (kind) {
    case "fbm":
      return {
        kind: "fbm",
        amplitude: num("amplitude", 6),
        frequency: num("frequency", 0.04),
        octaves: num("octaves", 4),
      };
    case "ridge":
      return {
        kind: "ridge",
        amplitude: num("amplitude", 8),
        frequency: num("frequency", 0.03),
        octaves: num("octaves", 3),
      };
    case "crater":
      return {
        kind: "crater",
        cx: num("cx", 4160),
        cy: num("cy", 4160),
        radius: Math.max(1, num("radius", 16)),
        depth: num("depth", 6),
      };
    case "plateau":
      return {
        kind: "plateau",
        cx: num("cx", 4160),
        cy: num("cy", 4160),
        radius: Math.max(1, num("radius", 16)),
        height: num("height", 12),
        blend: Math.max(1, num("blend", 6)),
      };
    case "road":
      return {
        kind: "road",
        x0: num("x0", 0),
        y0: num("y0", 0),
        x1: num("x1", 64),
        y1: num("y1", 64),
        width: Math.max(0.5, num("width", 4)),
        height: num("height", 10),
      };
    case "water": {
      const fRaw = raw["fluid"] ?? raw["fluidKind"];
      const kindFluid =
        fRaw === "ocean" || fRaw === "magma" || fRaw === "slime" ? fRaw : "water";
      return {
        kind: "water",
        level: num("level", 2),
        kindFluid,
      };
    }
    default:
      return null;
  }
}

export function configFromGeneration(
  seed: number,
  mapId: number,
  areaId: number,
  operations: readonly Readonly<Record<string, J>>[],
): TerrainConfig {
  const parsed: TerrainOp[] = [];
  let waterLevel: number | null = null;
  let fluidKind: "water" | "ocean" | "magma" | "slime" = "water";
  for (const raw of operations) {
    const op = parseOp(raw);
    if (!op) continue;
    if (op.kind === "water") {
      waterLevel = op.level;
      fluidKind = op.kindFluid;
    } else {
      parsed.push(op);
    }
  }
  return {
    seed,
    mapId,
    areaId,
    baseHeight: 10,
    operations: parsed,
    waterLevel,
    fluidKind,
  };
}

/**
 * Global seamless lattice height sampler.
 * Because height depends solely on (seed, mapId, gx, gy, operations),
 * adjacent chunks and adjacent tiles share exact bit-for-bit identical border heights.
 */
export function sampleGlobalHeight(cfg: TerrainConfig, gx: number, gy: number): number {
  let h = cfg.baseHeight;
  for (const op of cfg.operations) {
    switch (op.kind) {
      case "fbm":
        h += op.amplitude * sampleFbm(cfg.seed, cfg.mapId, gx, gy, op.frequency, op.octaves, false);
        break;
      case "ridge":
        h += op.amplitude * sampleFbm(cfg.seed, cfg.mapId, gx, gy, op.frequency, op.octaves, true);
        break;
      case "crater": {
        const d = Math.hypot(gx - op.cx, gy - op.cy);
        if (d < op.radius) {
          const t = d / op.radius;
          h -= op.depth * (1 - t * t);
        } else if (d < op.radius * 1.25) {
          const rim = 1 - (d - op.radius) / (op.radius * 0.25);
          h += op.depth * 0.15 * fade(rim);
        }
        break;
      }
      case "plateau": {
        const d = Math.hypot(gx - op.cx, gy - op.cy);
        if (d <= op.radius) {
          h = op.height;
        } else if (d < op.radius + op.blend) {
          const t = fade(1 - (d - op.radius) / op.blend);
          h = lerp(h, op.height, t);
        }
        break;
      }
      case "road": {
        const d = pointToSegmentDist(gx, gy, op.x0, op.y0, op.x1, op.y1);
        if (d < op.width) {
          h = op.height;
        } else if (d < op.width * 2) {
          const t = fade(1 - (d - op.width) / op.width);
          h = lerp(h, op.height, t);
        }
        break;
      }
      case "water":
        break;
    }
  }
  return h;
}

function sampleRoadFactor(cfg: TerrainConfig, gx: number, gy: number): number {
  let factor = 0;
  for (const op of cfg.operations) {
    if (op.kind !== "road") continue;
    const d = pointToSegmentDist(gx, gy, op.x0, op.y0, op.x1, op.y1);
    if (d < op.width) return 1;
    if (d < op.width * 2) {
      factor = Math.max(factor, 1 - (d - op.width) / op.width);
    }
  }
  return factor;
}

function sampleNormalFloat(
  cfg: TerrainConfig,
  gx: number,
  gy: number,
): readonly [number, number, number] {
  const eps = 0.5;
  const hL = sampleGlobalHeight(cfg, gx - eps, gy);
  const hR = sampleGlobalHeight(cfg, gx + eps, gy);
  const hD = sampleGlobalHeight(cfg, gx, gy - eps);
  const hU = sampleGlobalHeight(cfg, gx, gy + eps);
  const nx = -(hR - hL);
  const ny = -(hU - hD);
  const nz = 1;
  const len = Math.hypot(nx, ny, nz);
  return [nx / len, ny / len, nz / len];
}

function bilerpGrid9(grid: Float64Array, x: number, y: number): number {
  const fx = (x * 8) / 63;
  const fy = (y * 8) / 63;
  const ix = Math.min(7, Math.floor(fx));
  const iy = Math.min(7, Math.floor(fy));
  const tx = fx - ix;
  const ty = fy - iy;
  const row0 = iy * 9;
  const row1 = (iy + 1) * 9;
  const v0 = grid[row0 + ix]! * (1 - tx) + grid[row0 + ix + 1]! * tx;
  const v1 = grid[row1 + ix]! * (1 - tx) + grid[row1 + ix + 1]! * tx;
  return v0 * (1 - ty) + v1 * ty;
}

function packAlphaMap(unpacked4096: Uint8Array): Uint8Array {
  const packed = new Uint8Array(MCAL_PACKED_SIZE);
  for (let i = 0; i < MCAL_PACKED_SIZE; i++) {
    const vLo = Math.max(0, Math.min(255, unpacked4096[i * 2]!));
    const vHi = Math.max(0, Math.min(255, unpacked4096[i * 2 + 1]!));
    const lo = Math.min(15, Math.floor((vLo + 8) / 17));
    const hi = Math.min(15, Math.floor((vHi + 8) / 17));
    packed[i] = lo | (hi << 4);
  }
  return packed;
}

export function generateTileTerrain(
  tile: Tile,
  cfg: TerrainConfig,
  owned: readonly number[],
): Terrain {
  const [tx, ty] = tile;
  const texList = cfg.textures ?? [
    DEFAULT_TEX_BASE,
    DEFAULT_TEX_ROCK,
    DEFAULT_TEX_SAND,
    DEFAULT_TEX_ROAD,
  ];
  const chunks: Ground[] = new Array<Ground>(CHUNK_COUNT);

  for (let cy = 0; cy < TILE_DIM; cy++) {
    for (let cx = 0; cx < TILE_DIM; cx++) {
      const idx = cy * TILE_DIM + cx;
      const baseGx = tx * TILE_DIM * 8 + cx * 8;
      const baseGy = ty * TILE_DIM * 8 + cy * 8;

      const heights: Q[] = new Array<Q>(MCVT_COUNT);
      const normals: V[] = new Array<V>(MCVT_COUNT);
      const outerH = new Float64Array(81);
      const outerNz = new Float64Array(81);
      const outerRoad = new Float64Array(81);
      let cursor = 0;
      let maxSlope = 0;
      let minH = Infinity;
      let hasRoad = false;

      // Interleaved MCVT layout: 8 rows of (9 outer + 8 inner), then 1 final row of 9 outer.
      for (let row = 0; row < 9; row++) {
        for (let col = 0; col < 9; col++) {
          const gx = baseGx + col;
          const gy = baseGy + row;
          const h = sampleGlobalHeight(cfg, gx, gy);
          const [nx, ny, nz] = sampleNormalFloat(cfg, gx, gy);
          const rf = sampleRoadFactor(cfg, gx, gy);
          const oIdx = row * 9 + col;
          outerH[oIdx] = h;
          outerNz[oIdx] = nz;
          outerRoad[oIdx] = rf;
          heights[cursor] = floatToQ(h);
          normals[cursor] = [floatToQ(nx), floatToQ(ny), floatToQ(nz)];
          if (h < minH) minH = h;
          maxSlope = Math.max(maxSlope, 1 - nz);
          if (rf > 0.1) hasRoad = true;
          cursor++;
        }
        if (row < 8) {
          for (let col = 0; col < 8; col++) {
            const gx = baseGx + col + 0.5;
            const gy = baseGy + row + 0.5;
            const h = sampleGlobalHeight(cfg, gx, gy);
            const [nx, ny, nz] = sampleNormalFloat(cfg, gx, gy);
            heights[cursor] = floatToQ(h);
            normals[cursor] = [floatToQ(nx), floatToQ(ny), floatToQ(nz)];
            if (h < minH) minH = h;
            maxSlope = Math.max(maxSlope, 1 - nz);
            cursor++;
          }
        }
      }

      const textures: Path[] = [texList[0]!];
      const alpha: Uint8Array[] = [];

      // Layer 1: rock on slopes (bilinearly interpolated from 9x9 normal grid)
      if (texList[1] && maxSlope > 0.08) {
        textures.push(texList[1]);
        const raw = new Uint8Array(4096);
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const nz = bilerpGrid9(outerNz, x, y);
            const blend = Math.max(0, Math.min(1, (1 - nz - 0.05) / 0.25));
            raw[y * 64 + x] = Math.round(blend * 255);
          }
        }
        alpha.push(packAlphaMap(raw));
      }

      // Layer 2: sand near water (bilinearly interpolated from 9x9 height grid)
      if (texList[2] && cfg.waterLevel !== null && minH <= cfg.waterLevel + 2.5) {
        textures.push(texList[2]);
        const raw = new Uint8Array(4096);
        const wThresh = cfg.waterLevel + 2.5;
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const h = bilerpGrid9(outerH, x, y);
            const blend = Math.max(0, Math.min(1, (wThresh - h) / 2.5));
            raw[y * 64 + x] = Math.round(blend * 255);
          }
        }
        alpha.push(packAlphaMap(raw));
      }

      // Layer 3: road overlay (bilinearly interpolated from 9x9 road grid)
      if (texList[3] && hasRoad && textures.length < 4) {
        textures.push(texList[3]);
        const raw = new Uint8Array(4096);
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const rf = bilerpGrid9(outerRoad, x, y);
            raw[y * 64 + x] = Math.round(rf * 255);
          }
        }
        alpha.push(packAlphaMap(raw));
      }

      // Optional MCLQ water layer (WoW 1.12.1: low nibble 0x0f means dry / no liquid)
      const fluids: Fluid[] = [];
      if (cfg.waterLevel !== null) {
        const wLevel = cfg.waterLevel;
        const wQ = floatToQ(wLevel);
        const cells = new Uint8Array(MCLQ_CELLS);
        cells.fill(0x0f);
        let anyWet = false;
        for (let sy = 0; sy < 8; sy++) {
          for (let sx = 0; sx < 8; sx++) {
            const h = sampleGlobalHeight(cfg, baseGx + sx + 0.5, baseGy + sy + 0.5);
            if (h < wLevel) {
              cells[sy * 8 + sx] = 0x04; // water visible bit
              anyWet = true;
            }
          }
        }
        if (anyWet) {
          const wHeights: Q[] = new Array<Q>(MCLQ_VERTICES).fill(wQ);
          const attributes = new Uint8Array(MCLQ_VERTICES * 4);
          for (let i = 0; i < MCLQ_VERTICES; i++) {
            attributes[i * 4] = 0x80; // depth byte
          }
          fluids.push({
            kind: cfg.fluidKind,
            heights: wHeights,
            attributes,
            cells,
            flows: [],
          });
        }
      }

      chunks[idx] = {
        area: cfg.areaId,
        holes: 0,
        heights,
        normals,
        textures,
        alpha,
        fluids,
      };
    }
  }

  return { tile, chunks, owned };
}

export function createFlatTerrain(
  tile: Tile,
  areaId: number,
  height: number,
  owned: readonly number[],
): Terrain {
  const cfg: TerrainConfig = {
    seed: 0,
    mapId: 0,
    areaId,
    baseHeight: height,
    operations: [],
    waterLevel: null,
    fluidKind: "water",
  };
  return generateTileTerrain(tile, cfg, owned);
}

const MCLQ_LAYER_SIZE = 804;
const MCNK_LIQUID_FLAGS: readonly {
  readonly flag: number;
  readonly kind: "water" | "ocean" | "magma" | "slime";
}[] = [
  { flag: 0x04, kind: "water" },
  { flag: 0x08, kind: "ocean" },
  { flag: 0x10, kind: "magma" },
  { flag: 0x20, kind: "slime" },
];

function decodeRleAlphaSlice(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(4096);
  let si = 0;
  let di = 0;
  while (di < 4096 && si < src.byteLength) {
    const ctrl = src[si++]!;
    const isRepeat = (ctrl & 0x80) !== 0;
    const count = ctrl & 0x7f;
    if (count === 0) break;
    if (isRepeat) {
      if (si >= src.byteLength) break;
      const val = src[si++]!;
      out.fill(val, di, Math.min(4096, di + count));
      di += count;
    } else {
      const take = Math.min(count, 4096 - di, src.byteLength - si);
      out.set(src.subarray(si, si + take), di);
      si += take;
      di += take;
    }
  }
  return out;
}

/**
 * Reconstructs a Terrain grid from a decoded ADT Model so geometry.review()
 * can re-verify round-tripped terrain bytes and edit-area preserves base chunks.
 */
export function reconstructTerrainFromAdt(
  model: Model,
  tile: Tile,
  owned: readonly number[],
): Terrain {
  // Gather MTEX texture pool (if present)
  const mtexStrings: Path[] = [];
  for (const rec of model.records) {
    if (rec.tag === "MTEX") {
      const rawStrings = rec.fields["strings"];
      if (Array.isArray(rawStrings)) {
        for (const s of rawStrings) {
          if (typeof s === "string" && s.length > 0) {
            try {
              mtexStrings.push(member(s.replaceAll("\\", "/")));
            } catch {
              mtexStrings.push(DEFAULT_TEX_BASE);
            }
          }
        }
      }
      break;
    }
  }

  const chunkSlots: (Ground | undefined)[] = new Array(CHUNK_COUNT);
  let seqIdx = 0;
  let currentHdr: Record<string, J> | null = null;
  let currentHeights: Q[] = [];
  let currentNormals: V[] = [];
  let currentFluids: Fluid[] = [];
  let currentTextures: Path[] = [];
  let currentLayerMeta: { texId: number; flags: number; ofsAlpha: number }[] = [];
  let currentMcalPayload: Uint8Array | null = null;

  const flushChunk = (): void => {
    if (currentHdr === null) return;
    const area = typeof currentHdr["areaId"] === "number" ? currentHdr["areaId"] : 0;
    const holes = typeof currentHdr["holes"] === "number" ? currentHdr["holes"] : 0;
    while (currentHeights.length < MCVT_COUNT) {
      currentHeights.push([0n, 1n]);
    }
    while (currentNormals.length < MCVT_COUNT) {
      currentNormals.push([[0n, 1n], [0n, 1n], [1n, 1n]]);
    }

    // Resolve textures and alpha slices from MCLY + MCAL
    const textures: Path[] = [];
    const alpha: Uint8Array[] = [];
    if (currentLayerMeta.length > 0) {
      for (let l = 0; l < currentLayerMeta.length; l++) {
        const meta = currentLayerMeta[l]!;
        textures.push(mtexStrings[meta.texId] ?? DEFAULT_TEX_BASE);
        if (l > 0) {
          const useAlpha = (meta.flags & 0x100) !== 0;
          const compressed = (meta.flags & 0x200) !== 0;
          if (useAlpha && currentMcalPayload !== null && meta.ofsAlpha < currentMcalPayload.byteLength) {
            const nextOfs =
              l + 1 < currentLayerMeta.length && currentLayerMeta[l + 1]!.ofsAlpha > meta.ofsAlpha
                ? Math.min(currentMcalPayload.byteLength, currentLayerMeta[l + 1]!.ofsAlpha)
                : currentMcalPayload.byteLength;
            const spanLen = nextOfs - meta.ofsAlpha;
            if (compressed) {
              alpha.push(decodeRleAlphaSlice(currentMcalPayload.subarray(meta.ofsAlpha, nextOfs)));
            } else if (spanLen >= 4096 && meta.ofsAlpha + 4096 <= currentMcalPayload.byteLength) {
              alpha.push(
                packAlphaMap(currentMcalPayload.subarray(meta.ofsAlpha, meta.ofsAlpha + 4096)),
              );
            } else if (meta.ofsAlpha + MCAL_PACKED_SIZE <= currentMcalPayload.byteLength) {
              alpha.push(
                Uint8Array.from(
                  currentMcalPayload.subarray(meta.ofsAlpha, meta.ofsAlpha + MCAL_PACKED_SIZE),
                ),
              );
            }
          }
        }
      }
    } else {
      textures.push(DEFAULT_TEX_BASE);
    }

    const ix = currentHdr["indexX"];
    const iy = currentHdr["indexY"];
    const slotIdx =
      typeof ix === "number" &&
      typeof iy === "number" &&
      ix >= 0 &&
      ix < TILE_DIM &&
      iy >= 0 &&
      iy < TILE_DIM
        ? iy * TILE_DIM + ix
        : seqIdx;

    if (slotIdx >= 0 && slotIdx < CHUNK_COUNT) {
      chunkSlots[slotIdx] = {
        area,
        holes,
        heights: currentHeights,
        normals: currentNormals,
        textures: textures.length > 0 ? textures : [DEFAULT_TEX_BASE],
        alpha,
        fluids: currentFluids,
      };
    }
    seqIdx++;
    currentHdr = null;
    currentHeights = [];
    currentNormals = [];
    currentFluids = [];
    currentTextures = [];
    currentLayerMeta = [];
    currentMcalPayload = null;
  };

  for (const rec of model.records) {
    if (rec.tag === "MCNK") {
      flushChunk();
      currentHdr = rec.fields;
      continue;
    }
    if (currentHdr === null) continue;
    if (rec.tag === "MCVT" && rec.payload.byteLength >= MCVT_COUNT * 4) {
      const baseZ =
        typeof currentHdr["positionZ"] === "number"
          ? currentHdr["positionZ"]
          : typeof currentHdr["posZ"] === "number"
            ? currentHdr["posZ"]
            : 0;
      const dv = new DataView(rec.payload.buffer, rec.payload.byteOffset, rec.payload.byteLength);
      currentHeights = [];
      for (let i = 0; i < MCVT_COUNT; i++) {
        currentHeights.push(floatToQ(baseZ + dv.getFloat32(i * 4, true)));
      }
    } else if (rec.tag === "MCNR" && rec.payload.byteLength >= MCVT_COUNT * 3) {
      currentNormals = [];
      for (let i = 0; i < MCVT_COUNT; i++) {
        const nx = (rec.payload[i * 3]! << 24) >> 24;
        const ny = (rec.payload[i * 3 + 1]! << 24) >> 24;
        const nz = (rec.payload[i * 3 + 2]! << 24) >> 24;
        currentNormals.push([rational(BigInt(nx), 127n), rational(BigInt(ny), 127n), rational(BigInt(nz), 127n)]);
      }
    } else if (rec.tag === "MCLY" && rec.payload.byteLength >= 16) {
      const dv = new DataView(rec.payload.buffer, rec.payload.byteOffset, rec.payload.byteLength);
      const count = Math.floor(rec.payload.byteLength / 16);
      currentLayerMeta = [];
      for (let i = 0; i < count; i++) {
        currentLayerMeta.push({
          texId: dv.getUint32(i * 16 + 0x00, true),
          flags: dv.getUint32(i * 16 + 0x04, true),
          ofsAlpha: dv.getUint32(i * 16 + 0x08, true),
        });
      }
    } else if (rec.tag === "MCAL" && rec.payload.byteLength > 0) {
      currentMcalPayload = new Uint8Array(rec.payload.byteLength);
      currentMcalPayload.set(rec.payload);
    } else if (rec.tag === "MCLQ" && rec.payload.byteLength >= MCLQ_LAYER_SIZE) {
      const hdrFlags = typeof currentHdr["flags"] === "number" ? currentHdr["flags"] : 0;
      const flagKinds = MCNK_LIQUID_FLAGS.filter((entry) => (hdrFlags & entry.flag) !== 0).map(
        (entry) => entry.kind,
      );
      const layerCount = Math.floor(rec.payload.byteLength / MCLQ_LAYER_SIZE);
      for (let li = 0; li < layerCount; li++) {
        const off = li * MCLQ_LAYER_SIZE;
        const dv = new DataView(rec.payload.buffer, rec.payload.byteOffset + off, MCLQ_LAYER_SIZE);
        const heights: Q[] = new Array<Q>(MCLQ_VERTICES);
        const attributes = new Uint8Array(MCLQ_VERTICES * 4);
        for (let vi = 0; vi < MCLQ_VERTICES; vi++) {
          const vOff = 8 + vi * 8;
          attributes[vi * 4 + 0] = rec.payload[off + vOff + 0]!;
          attributes[vi * 4 + 1] = rec.payload[off + vOff + 1]!;
          attributes[vi * 4 + 2] = rec.payload[off + vOff + 2]!;
          attributes[vi * 4 + 3] = rec.payload[off + vOff + 3]!;
          heights[vi] = floatToQ(dv.getFloat32(vOff + 4, true));
        }
        const cells = new Uint8Array(MCLQ_CELLS);
        cells.set(rec.payload.subarray(off + 8 + MCLQ_VERTICES * 8, off + 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS));
        const nFlows = Math.min(2, dv.getUint32(off + 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS, true));
        const flows: Uint8Array[] = [];
        const flowsStart = off + 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS + 4;
        for (let fi = 0; fi < nFlows; fi++) {
          const fSlice = new Uint8Array(40);
          fSlice.set(rec.payload.subarray(flowsStart + fi * 40, flowsStart + (fi + 1) * 40));
          flows.push(fSlice);
        }
        const recKind = rec.fields["kind"];
        const kind: "water" | "ocean" | "magma" | "slime" =
          flagKinds[li] ??
          (recKind === "ocean" || recKind === "magma" || recKind === "slime" ? recKind : "water");
        currentFluids.push({ kind, heights, attributes, cells, flows });
      }
    }
  }
  flushChunk();

  void currentTextures;

  const chunks: Ground[] = new Array<Ground>(CHUNK_COUNT);
  for (let i = 0; i < CHUNK_COUNT; i++) {
    chunks[i] = chunkSlots[i] ?? {
      area: 0,
      holes: 0,
      heights: new Array<Q>(MCVT_COUNT).fill([0n, 1n]),
      normals: new Array<V>(MCVT_COUNT).fill([[0n, 1n], [0n, 1n], [1n, 1n]]),
      textures: [DEFAULT_TEX_BASE],
      alpha: [],
      fluids: [],
    };
  }

  return {
    tile,
    chunks,
    owned,
  };
}
