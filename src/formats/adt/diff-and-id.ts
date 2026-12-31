/**
 * Clean-room ADT semantic diffing, index-space canonicalization, placement ID minting,
 * Vanilla 1.12.1 ID ceiling checks, MCLQ vertex channel union coding, and MCSH 64x64 bit packing.
 *
 * Design references (clean-room TypeScript reimplementation, no upstream code copied):
 * - stonegiant (2675c52): semantic_diff_canonical.hpp
 * - vale (38550d5): place.rs
 * - salmiak-celguar (92e42a1): AdtFile.cs (MCLQ depth/UV union), AdtShadowInjector.cs
 * - MangosSuperUI (c04f490): WorldPackContent.cs
 */

/** Base ID reserved for newly minted ADT placement unique IDs (MDDF/MODF). */
export const MINTED_PLACEMENT_ID_BASE = 0x1000_0000;

/** Maximum 24-bit spawn GUID supported by Vanilla 1.12.1 / vMaNGOS. */
export const VANILLA_SPAWN_GUID_MAX = 0x00ff_ffff;

/** Maximum unsigned 16-bit ID ceiling (gossip menus, spell IDs in Vanilla 1.12.1). */
export const VANILLA_U16_MAX = 65535;

/** Maximum unsigned 32-bit value. */
const U32_MAX = 0xffff_ffff;

/** Dimension of an MCSH chunk shadow grid (64x64 = 4096 cells). */
const SHADOW_GRID_DIM = 64;
const SHADOW_GRID_BYTES = SHADOW_GRID_DIM * SHADOW_GRID_DIM; // 4096
const SHADOW_PACKED_BYTES = SHADOW_GRID_BYTES / 8; // 512

export interface AdtIndexSpaceInput {
  readonly textures?: readonly string[] | undefined;
  readonly models?: readonly string[] | undefined;
  readonly wmos?: readonly string[] | undefined;
  readonly textureRefs?: readonly number[] | undefined;
  readonly mddfRefs?: readonly number[] | undefined;
  readonly modfRefs?: readonly number[] | undefined;
}

export interface CanonicalAdtIndexSpaces {
  readonly textures: readonly string[];
  readonly models: readonly string[];
  readonly wmos: readonly string[];
  readonly textureRemap: readonly number[];
  readonly modelRemap: readonly number[];
  readonly wmoRemap: readonly number[];
  readonly textureRefs: readonly number[];
  readonly mddfRefs: readonly number[];
  readonly modfRefs: readonly number[];
}

export interface PoolSemanticDiff {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly refsChanged: boolean;
}

export interface AdtSemanticDiff {
  readonly equal: boolean;
  readonly textures: PoolSemanticDiff;
  readonly models: PoolSemanticDiff;
  readonly wmos: PoolSemanticDiff;
}

function normalizeAssetPath(raw: string): string {
  return raw.replace(/\\/g, "/").trim().toLowerCase();
}

function canonicalizePool(entries: readonly string[]): {
  readonly canonical: readonly string[];
  readonly remap: readonly number[];
} {
  const unique = new Set<string>();
  const normalized = entries.map((e) => {
    const n = normalizeAssetPath(e);
    unique.add(n);
    return n;
  });
  const canonical = [...unique].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const indexByPath = new Map<string, number>();
  for (let i = 0; i < canonical.length; i++) {
    indexByPath.set(canonical[i]!, i);
  }
  const remap = normalized.map((n) => indexByPath.get(n) ?? -1);
  return { canonical, remap };
}

function remapRefs(
  refs: readonly number[] | undefined,
  remap: readonly number[],
): readonly number[] {
  if (refs === undefined || refs.length === 0) return [];
  return refs.map((idx) => {
    if (idx >= 0 && idx < remap.length) {
      return remap[idx]!;
    }
    return -1;
  });
}

/**
 * Canonicalizes ADT texture (`MTEX`), doodad model (`MMDX`), and WMO (`MWMO`) pools
 * into sorted, slash-normalized, case-folded index spaces and remaps reference arrays.
 */
export function canonicalizeAdtIndexSpaces(input: AdtIndexSpaceInput): CanonicalAdtIndexSpaces {
  const tex = canonicalizePool(input.textures ?? []);
  const mdl = canonicalizePool(input.models ?? []);
  const wmo = canonicalizePool(input.wmos ?? []);

  return {
    textures: tex.canonical,
    models: mdl.canonical,
    wmos: wmo.canonical,
    textureRemap: tex.remap,
    modelRemap: mdl.remap,
    wmoRemap: wmo.remap,
    textureRefs: remapRefs(input.textureRefs, tex.remap),
    mddfRefs: remapRefs(input.mddfRefs, mdl.remap),
    modfRefs: remapRefs(input.modfRefs, wmo.remap),
  };
}

function diffPool(
  poolA: readonly string[],
  poolB: readonly string[],
  refsA: readonly number[],
  refsB: readonly number[],
): PoolSemanticDiff {
  const setA = new Set(poolA);
  const setB = new Set(poolB);
  const added: string[] = [];
  const removed: string[] = [];

  for (const item of poolB) {
    if (!setA.has(item)) added.push(item);
  }
  for (const item of poolA) {
    if (!setB.has(item)) removed.push(item);
  }

  let refsChanged = refsA.length !== refsB.length;
  if (!refsChanged) {
    for (let i = 0; i < refsA.length; i++) {
      const pathA = refsA[i]! >= 0 ? poolA[refsA[i]!] : undefined;
      const pathB = refsB[i]! >= 0 ? poolB[refsB[i]!] : undefined;
      if (pathA !== pathB) {
        refsChanged = true;
        break;
      }
    }
  }

  return { added, removed, refsChanged };
}

/**
 * Compares two ADT index-space snapshots semantically without index-order noise.
 */
export function diffAdtSemantic(a: AdtIndexSpaceInput, b: AdtIndexSpaceInput): AdtSemanticDiff {
  const ca = canonicalizeAdtIndexSpaces(a);
  const cb = canonicalizeAdtIndexSpaces(b);

  const textures = diffPool(ca.textures, cb.textures, ca.textureRefs, cb.textureRefs);
  const models = diffPool(ca.models, cb.models, ca.mddfRefs, cb.mddfRefs);
  const wmos = diffPool(ca.wmos, cb.wmos, ca.modfRefs, cb.modfRefs);

  const equal =
    textures.added.length === 0 &&
    textures.removed.length === 0 &&
    !textures.refsChanged &&
    models.added.length === 0 &&
    models.removed.length === 0 &&
    !models.refsChanged &&
    wmos.added.length === 0 &&
    wmos.removed.length === 0 &&
    !wmos.refsChanged;

  return { equal, textures, models, wmos };
}

/**
 * Mints the next unused placement unique ID starting at {@link MINTED_PLACEMENT_ID_BASE}.
 */
export function mintPlacementId(usedIds: Iterable<number>): number {
  const used = new Set<number>();
  for (const id of usedIds) {
    if (Number.isInteger(id) && id >= MINTED_PLACEMENT_ID_BASE && id <= U32_MAX) {
      used.add(id);
    }
  }
  for (let candidate = MINTED_PLACEMENT_ID_BASE; candidate <= U32_MAX; candidate++) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  throw new RangeError("Exhausted uint32 placement ID space above MINTED_PLACEMENT_ID_BASE.");
}

export interface CustomIdRangeCheck {
  readonly namespace: string;
  readonly ids: readonly number[];
  readonly min: number;
  readonly max: number;
  readonly reservedIds?: readonly number[] | undefined;
}

export interface VanillaIdRangeInput {
  readonly spawnGuids?: readonly number[] | undefined;
  readonly gossipMenuIds?: readonly number[] | undefined;
  readonly spellIds?: readonly number[] | undefined;
  readonly customRanges?: readonly CustomIdRangeCheck[] | undefined;
}

export interface VanillaIdRangeIssue {
  readonly category: "spawnGuid" | "gossipMenuId" | "spellId" | "customRange";
  readonly id: number;
  readonly message: string;
}

export interface VanillaIdRangeReport {
  readonly ok: boolean;
  readonly issues: readonly VanillaIdRangeIssue[];
}

/**
 * Validates Vanilla 1.12.1 hard ID ceilings and optional custom non-colliding ranges.
 */
export function validateVanillaIdRanges(ids: VanillaIdRangeInput): VanillaIdRangeReport {
  const issues: VanillaIdRangeIssue[] = [];

  for (const guid of ids.spawnGuids ?? []) {
    if (!Number.isInteger(guid) || guid < 1 || guid > VANILLA_SPAWN_GUID_MAX) {
      issues.push({
        category: "spawnGuid",
        id: guid,
        message: `Spawn GUID ${guid} is outside Vanilla 24-bit range [1, ${VANILLA_SPAWN_GUID_MAX}].`,
      });
    }
  }

  for (const menuId of ids.gossipMenuIds ?? []) {
    if (!Number.isInteger(menuId) || menuId < 0 || menuId > VANILLA_U16_MAX) {
      issues.push({
        category: "gossipMenuId",
        id: menuId,
        message: `Gossip menu ID ${menuId} is outside Vanilla u16 range [0, ${VANILLA_U16_MAX}].`,
      });
    }
  }

  for (const spellId of ids.spellIds ?? []) {
    if (!Number.isInteger(spellId) || spellId < 1 || spellId > VANILLA_U16_MAX) {
      issues.push({
        category: "spellId",
        id: spellId,
        message: `Spell ID ${spellId} is outside Vanilla u16 range [1, ${VANILLA_U16_MAX}].`,
      });
    }
  }

  const seenByNamespace = new Map<string, Set<number>>();
  for (const range of ids.customRanges ?? []) {
    const reserved = new Set<number>(range.reservedIds ?? []);
    let seen = seenByNamespace.get(range.namespace);
    if (seen === undefined) {
      seen = new Set<number>();
      seenByNamespace.set(range.namespace, seen);
    }

    for (const id of range.ids) {
      if (!Number.isInteger(id) || id < range.min || id > range.max) {
        issues.push({
          category: "customRange",
          id,
          message: `ID ${id} in namespace "${range.namespace}" is outside [${range.min}, ${range.max}].`,
        });
      }
      if (reserved.has(id)) {
        issues.push({
          category: "customRange",
          id,
          message: `ID ${id} in namespace "${range.namespace}" collides with a reserved ID.`,
        });
      }
      if (seen.has(id)) {
        issues.push({
          category: "customRange",
          id,
          message: `Duplicate ID ${id} in custom namespace "${range.namespace}".`,
        });
      } else {
        seen.add(id);
      }
    }
  }

  return { ok: issues.length === 0, issues };
}

/**
 * Maps a 0-based MCLQ liquid kind (0=water, 1=ocean, 2=magma, 3=slime) or a
 * 1-based Vanilla LiquidType.dbc ID (including green lava ID 15) to canonical kind 0..3.
 *
 * Kinds `< 2` use the `depth` channel union; kinds `>= 2` use the `uv` channel union.
 */
export function liquidKindOf(liquidId: number): number {
  if (!Number.isInteger(liquidId) || liquidId < 0) {
    return 0;
  }
  if (liquidId <= 3) {
    return liquidId;
  }
  if (liquidId === 15) {
    return 2; // green lava uses magma/UV channel
  }
  return (liquidId - 1) & 3;
}

export type MclqVertexChannel =
  | {
      readonly mode: "depth";
      readonly depth: number;
      readonly flow0Pct: number;
      readonly flow1Pct: number;
      readonly filler: number;
    }
  | {
      readonly mode: "uv";
      readonly s: number;
      readonly t: number;
    };

/**
 * Decodes the 32-bit attribute word of an MCLQ vertex according to its liquid kind.
 * - `kind < 2` (water/ocean): 4 bytes `[depth, flow0Pct, flow1Pct, filler]`.
 * - `kind >= 2` (lava/slime/green-lava-15): two u16 texture coords `[s, t]`.
 */
export function decodeMclqVertexChannel(u32: number, kind: number): MclqVertexChannel {
  const v = u32 >>> 0;
  if (kind < 2) {
    return {
      mode: "depth",
      depth: v & 0xff,
      flow0Pct: (v >>> 8) & 0xff,
      flow1Pct: (v >>> 16) & 0xff,
      filler: (v >>> 24) & 0xff,
    };
  }
  return {
    mode: "uv",
    s: v & 0xffff,
    t: (v >>> 16) & 0xffff,
  };
}

/**
 * Encodes an MCLQ vertex channel union back into its unsigned 32-bit wire representation.
 */
export function encodeMclqVertexChannel(channel: MclqVertexChannel, kind: number): number {
  if (kind < 2) {
    if (channel.mode !== "depth") {
      throw new TypeError(`Liquid kind ${kind} requires "depth" channel mode, got "${channel.mode}".`);
    }
    return (
      ((channel.depth & 0xff) |
        ((channel.flow0Pct & 0xff) << 8) |
        ((channel.flow1Pct & 0xff) << 16) |
        ((channel.filler & 0xff) << 24)) >>>
      0
    );
  }
  if (channel.mode !== "uv") {
    throw new TypeError(`Liquid kind ${kind} requires "uv" channel mode, got "${channel.mode}".`);
  }
  return ((channel.s & 0xffff) | ((channel.t & 0xffff) << 16)) >>> 0;
}

/**
 * Packs a 4096-byte (64x64) shadow grid into a 512-byte MCSH bitfield (LSB-first per byte).
 */
export function packShadowBits64(grid4096: Uint8Array): Uint8Array {
  if (grid4096.byteLength !== SHADOW_GRID_BYTES) {
    throw new RangeError(
      `Expected ${SHADOW_GRID_BYTES}-byte shadow grid, got ${grid4096.byteLength}.`,
    );
  }
  const out = new Uint8Array(SHADOW_PACKED_BYTES);
  for (let y = 0; y < SHADOW_GRID_DIM; y++) {
    const rowOut = y * 8;
    const rowIn = y * SHADOW_GRID_DIM;
    for (let x = 0; x < SHADOW_GRID_DIM; x++) {
      if (grid4096[rowIn + x] !== 0) {
        out[rowOut + (x >> 3)]! |= 1 << (x & 7);
      }
    }
  }
  return out;
}

/**
 * Unpacks a 512-byte MCSH bitfield into a 4096-byte (64x64) shadow grid (0 or 1 per sample).
 */
export function unpackShadowBits64(packed512: Uint8Array): Uint8Array {
  if (packed512.byteLength !== SHADOW_PACKED_BYTES) {
    throw new RangeError(
      `Expected ${SHADOW_PACKED_BYTES}-byte packed shadow map, got ${packed512.byteLength}.`,
    );
  }
  const out = new Uint8Array(SHADOW_GRID_BYTES);
  for (let y = 0; y < SHADOW_GRID_DIM; y++) {
    const rowIn = y * 8;
    const rowOut = y * SHADOW_GRID_DIM;
    for (let x = 0; x < SHADOW_GRID_DIM; x++) {
      const bit = (packed512[rowIn + (x >> 3)]! >>> (x & 7)) & 1;
      out[rowOut + x] = bit;
    }
  }
  return out;
}
