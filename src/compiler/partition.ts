import { HmdError } from "../core/errors.ts";
import type { Blueprint, Ground, Tile } from "../core/types.ts";

export const TILE_DIM = 16;
export const CHUNK_COUNT = TILE_DIM * TILE_DIM; // 256
export const DEFAULT_AREA_EDIT_CHUNKS: readonly number[] = [66, 67, 82, 83];

export type TilePartition = {
  readonly tile: Tile;
  readonly owned: readonly number[];
  readonly preserved: readonly number[];
  readonly lockedHalo: readonly number[];
  readonly fullTile: boolean;
};

function chunkIndex(cx: number, cy: number): number {
  return cy * TILE_DIM + cx;
}

function validateChunkIndex(idx: number): number {
  if (!Number.isSafeInteger(idx) || idx < 0 || idx >= CHUNK_COUNT) {
    throw new HmdError({
      exit: 2,
      code: "PARTITION_CHUNK_OUT_OF_RANGE",
      stage: "partition",
      message: `Chunk index ${idx} is outside 0..${CHUNK_COUNT - 1}.`,
      path: null,
      span: null,
      profile: null,
      expected: `0..${CHUNK_COUNT - 1}`,
      observed: idx,
      retryable: false,
    });
  }
  return idx;
}

export function extractOwnedChunkSet(bp: Blueprint, tile: Tile): readonly number[] | null {
  const [tx, ty] = tile;
  for (const rawTile of bp.tiles) {
    const rtx = rawTile["tileX"] ?? rawTile["x"];
    const rty = rawTile["tileY"] ?? rawTile["y"];
    if (rtx !== tx || rty !== ty) continue;
    const explicit = rawTile["owned"] ?? rawTile["ownedChunks"] ?? rawTile["editableChunks"];
    if (Array.isArray(explicit) && explicit.length > 0) {
      return explicit.map((v) => {
        if (typeof v !== "number") {
          throw new HmdError({
            exit: 2,
            code: "PARTITION_INVALID_CHUNK_INDEX",
            stage: "partition",
            message: `Owned chunk entry must be an integer, got ${typeof v}.`,
            path: null,
            span: null,
            profile: null,
            expected: "integer 0..255",
            observed: v,
            retryable: false,
          });
        }
        return validateChunkIndex(v);
      });
    }
  }
  if (bp.operation === "edit-area") {
    return DEFAULT_AREA_EDIT_CHUNKS;
  }
  return null;
}

export function partitionTile(
  tile: Tile,
  editableChunks: readonly number[] | null,
): TilePartition {
  if (editableChunks === null) {
    const owned = Array.from({ length: CHUNK_COUNT }, (_, i) => i);
    return {
      tile,
      owned,
      preserved: [],
      lockedHalo: [],
      fullTile: true,
    };
  }

  const ownedSet = new Set<number>();
  for (const rawIdx of editableChunks) {
    ownedSet.add(validateChunkIndex(rawIdx));
  }
  const owned = [...ownedSet].sort((a, b) => a - b);

  const preserved: number[] = [];
  const haloSet = new Set<number>();

  for (let idx = 0; idx < CHUNK_COUNT; idx++) {
    if (!ownedSet.has(idx)) {
      preserved.push(idx);
    }
  }

  // 8-neighbor halo (cardinal + diagonal) outside owned set must remain locked.
  for (const idx of owned) {
    const cx = idx % TILE_DIM;
    const cy = Math.floor(idx / TILE_DIM);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= TILE_DIM || ny < 0 || ny >= TILE_DIM) continue;
        const nIdx = chunkIndex(nx, ny);
        if (!ownedSet.has(nIdx)) {
          haloSet.add(nIdx);
        }
      }
    }
  }

  const lockedHalo = [...haloSet].sort((a, b) => a - b);
  return {
    tile,
    owned,
    preserved,
    lockedHalo,
    fullTile: owned.length === CHUNK_COUNT,
  };
}

export function mergeTerrainChunks(
  base: readonly Ground[],
  generated: readonly Ground[],
  owned: readonly number[],
): readonly Ground[] {
  if (base.length !== CHUNK_COUNT || generated.length !== CHUNK_COUNT) {
    throw new HmdError({
      exit: 2,
      code: "PARTITION_CHUNK_COUNT",
      stage: "partition",
      message: `Both base and generated terrain tiles must have ${CHUNK_COUNT} chunks.`,
      path: null,
      span: null,
      profile: null,
      expected: CHUNK_COUNT,
      observed: { base: base.length, generated: generated.length },
      retryable: false,
    });
  }
  const ownedSet = new Set<number>(owned.map(validateChunkIndex));
  const merged = new Array<Ground>(CHUNK_COUNT);
  for (let i = 0; i < CHUNK_COUNT; i++) {
    merged[i] = ownedSet.has(i) ? generated[i]! : base[i]!;
  }
  return merged;
}
