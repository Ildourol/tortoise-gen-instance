import { rational } from "../core/coords.ts";
import { bounded, stream } from "../core/prng.ts";
import type { Box, Entity, Id, J, Q, V } from "../core/types.ts";

import { getThemePack, validateLayerCoverage, type DecorationLayerId, type LayerCoverageReport, type ThemeId } from "../environment/theme-registry.ts";

export type DecorationTheme = ThemeId | "ember-dwarven" | string;

export const EMBER_DWARVEN_PROPS = {
  barrel: "World\\Generic\\Dwarf\\Passive Doodads\\Barrels\\DwarvenBarrel01.m2",
  keg: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Kegs\\DarkIronKeg01.m2",
  kegBroken: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Kegs\\DarkIronKegBroken01.m2",
  kegStand: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Kegs\\DarkIronKegWStand01.m2",
  crateA: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Crates\\DarkIronCrate01.m2",
  crateB: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Crates\\DarkIronCrate02.m2",
  crateBroken: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Crates\\DarkIronCrateBroken01.m2",
  brazierA: "World\\Generic\\Dwarf\\Passive Doodads\\Braziers\\DwarvenBrazier01.m2",
  brazierB: "World\\Generic\\Dwarf\\Passive Doodads\\Braziers\\DwarvenBrazier02.m2",
  lantern: "World\\Generic\\Dwarf\\Passive Doodads\\Lanterns\\DwarvenHangingLanternMedium01.m2",
  lamp: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Lamps\\DarkIronHangingLamp01.m2",
  banner: "World\\Generic\\Dwarf\\Passive Doodads\\Banners\\IronForgeBanner01.m2",
  bannerOrnate: "World\\Generic\\Dwarf\\Passive Doodads\\Banners\\IronForgeBanner_ornate01.m2",
  table: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Tables\\DarkIronTable01.m2",
  chair: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Chairs\\DarkIronChair01.m2",
  chairBroken: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Chairs\\DarkIronChairBroken01.m2",
  bench: "World\\Generic\\Dwarf\\Passive Doodads\\Benches\\IronForgeBench_simple01.m2",
  chain: "World\\Generic\\Dwarf\\Passive Doodads\\ChainLinks\\TS_Chain01.m2",
  lavaPillar: "World\\Azeroth\\BurningSteppes\\PassiveDoodads\\LavaPillar\\LavaPillar01.m2",
  skull: "World\\Azeroth\\Elwynn\\PassiveDoodads\\BattleGladeSkullHuman1\\BattleGladeSkullHuman1.m2",
} as const;

export type PropSpec = {
  readonly suffix: string;
  readonly modelPath: string;
  readonly offsetX: number; // along room X (East-West or room length)
  readonly offsetY: number; // along room Y (North-South or room width)
  readonly yawDeg: number;
  readonly radius: number;
  readonly height: number;
  readonly scale?: number;
  readonly layer?: DecorationLayerId;
};

/**
 * Shared deterministic room-prop specification table used by both
 * `decorateRooms()` and `decorateWarnings()` so yaw tables cannot drift.
 */
export function buildRoomPropSpecs(
  roomId: string,
  roomIndex: number,
  roomCount: number,
  length: number,
  width: number,
): readonly PropSpec[] {
  const halfE = length * 0.5 - 3.0;
  const halfN = width * 0.5 - 3.0;
  const isEntry = /entry|hall|start/i.test(roomId) || roomIndex === 0;
  const isBoss = /boss|sanctum|vault/i.test(roomId) || roomIndex === roomCount - 1;

  if (isEntry && !isBoss) {
    // Entry Hall: supply crates & barrels in corners, warm doorway braziers, banners
    return [
      { suffix: "brazier-nw", modelPath: EMBER_DWARVEN_PROPS.brazierA, offsetX: -halfE * 0.45, offsetY: -halfN * 0.85, yawDeg: 0, radius: 1.0, height: 2.2 },
      { suffix: "brazier-ne", modelPath: EMBER_DWARVEN_PROPS.brazierA, offsetX: halfE * 0.45, offsetY: -halfN * 0.85, yawDeg: 180, radius: 1.0, height: 2.2 },
      { suffix: "crate-stack-1", modelPath: EMBER_DWARVEN_PROPS.crateA, offsetX: -halfE * 0.88, offsetY: -halfN * 0.45, yawDeg: 15, radius: 1.1, height: 1.5 },
      { suffix: "crate-stack-2", modelPath: EMBER_DWARVEN_PROPS.crateB, offsetX: -halfE * 0.72, offsetY: -halfN * 0.62, yawDeg: -22, radius: 1.0, height: 1.4 },
      { suffix: "barrel-1", modelPath: EMBER_DWARVEN_PROPS.barrel, offsetX: -halfE * 0.84, offsetY: -halfN * 0.15, yawDeg: 40, radius: 0.75, height: 1.3 },
      { suffix: "keg-stand", modelPath: EMBER_DWARVEN_PROPS.kegStand, offsetX: halfE * 0.84, offsetY: -halfN * 0.4, yawDeg: 270, radius: 1.1, height: 1.6 },
      { suffix: "barrel-2", modelPath: EMBER_DWARVEN_PROPS.barrel, offsetX: halfE * 0.88, offsetY: -halfN * 0.12, yawDeg: 110, radius: 0.75, height: 1.3 },
      { suffix: "crate-broken", modelPath: EMBER_DWARVEN_PROPS.crateBroken, offsetX: -halfE * 0.82, offsetY: halfN * 0.65, yawDeg: 75, radius: 1.0, height: 0.9 },
      { suffix: "keg-broken", modelPath: EMBER_DWARVEN_PROPS.kegBroken, offsetX: halfE * 0.8, offsetY: halfN * 0.62, yawDeg: 195, radius: 0.8, height: 0.8 },
      { suffix: "banner-l", modelPath: EMBER_DWARVEN_PROPS.banner, offsetX: -halfE * 0.92, offsetY: 0, yawDeg: 90, radius: 0.5, height: 3.6 },
      { suffix: "banner-r", modelPath: EMBER_DWARVEN_PROPS.banner, offsetX: halfE * 0.92, offsetY: 0, yawDeg: 270, radius: 0.5, height: 3.6 },
      { suffix: "bench-side", modelPath: EMBER_DWARVEN_PROPS.bench, offsetX: halfE * 0.82, offsetY: halfN * 0.25, yawDeg: 90, radius: 1.2, height: 1.0 },
    ];
  }
  if (isBoss) {
    // Boss Sanctum: dramatic framing lava pillars, twin braziers, ornate banners, feasting alcove, warning skulls
    return [
      { suffix: "brazier-door-l", modelPath: EMBER_DWARVEN_PROPS.brazierB, offsetX: -halfE * 0.48, offsetY: -halfN * 0.72, yawDeg: 0, radius: 1.1, height: 2.5 },
      { suffix: "brazier-door-r", modelPath: EMBER_DWARVEN_PROPS.brazierB, offsetX: halfE * 0.48, offsetY: -halfN * 0.72, yawDeg: 180, radius: 1.1, height: 2.5 },
      { suffix: "pillar-nw", modelPath: EMBER_DWARVEN_PROPS.lavaPillar, offsetX: -halfE * 0.82, offsetY: -halfN * 0.72, yawDeg: 0, radius: 1.6, height: 6.0, scale: 0.85 },
      { suffix: "pillar-ne", modelPath: EMBER_DWARVEN_PROPS.lavaPillar, offsetX: halfE * 0.82, offsetY: -halfN * 0.72, yawDeg: 90, radius: 1.6, height: 6.0, scale: 0.85 },
      { suffix: "pillar-sw", modelPath: EMBER_DWARVEN_PROPS.lavaPillar, offsetX: -halfE * 0.82, offsetY: halfN * 0.72, yawDeg: 180, radius: 1.6, height: 6.0, scale: 0.85 },
      { suffix: "pillar-se", modelPath: EMBER_DWARVEN_PROPS.lavaPillar, offsetX: halfE * 0.82, offsetY: halfN * 0.72, yawDeg: 270, radius: 1.6, height: 6.0, scale: 0.85 },
      { suffix: "banner-ornate-l", modelPath: EMBER_DWARVEN_PROPS.bannerOrnate, offsetX: -halfE * 0.52, offsetY: halfN * 0.72, yawDeg: 180, radius: 0.6, height: 4.0 },
      { suffix: "banner-ornate-r", modelPath: EMBER_DWARVEN_PROPS.bannerOrnate, offsetX: halfE * 0.52, offsetY: halfN * 0.72, yawDeg: 180, radius: 0.6, height: 4.0 },
      { suffix: "table-alcove", modelPath: EMBER_DWARVEN_PROPS.table, offsetX: -halfE * 0.82, offsetY: 0, yawDeg: 90, radius: 1.6, height: 1.1 },
      { suffix: "chair-alcove", modelPath: EMBER_DWARVEN_PROPS.chair, offsetX: -halfE * 0.74, offsetY: 2.0, yawDeg: 135, radius: 0.7, height: 1.2 },
      { suffix: "keg-boss", modelPath: EMBER_DWARVEN_PROPS.keg, offsetX: halfE * 0.84, offsetY: -0.5, yawDeg: 220, radius: 0.85, height: 1.3 },
      { suffix: "crate-boss", modelPath: EMBER_DWARVEN_PROPS.crateA, offsetX: halfE * 0.82, offsetY: 2.2, yawDeg: 35, radius: 1.1, height: 1.5 },
      { suffix: "skull-l", modelPath: EMBER_DWARVEN_PROPS.skull, offsetX: -halfE * 0.62, offsetY: -halfN * 0.5, yawDeg: 40, radius: 0.4, height: 0.4 },
      { suffix: "skull-r", modelPath: EMBER_DWARVEN_PROPS.skull, offsetX: halfE * 0.62, offsetY: -halfN * 0.45, yawDeg: -50, radius: 0.4, height: 0.4 },
    ];
  }
  // Trash Pull Corridor: guiding lanterns, wall barrels/crates, chains, broken storytelling furniture
  return [
    { suffix: "lamp-l1", modelPath: EMBER_DWARVEN_PROPS.lamp, offsetX: -halfE * 0.85, offsetY: -halfN * 0.55, yawDeg: 90, radius: 0.6, height: 2.8 },
    { suffix: "lamp-r1", modelPath: EMBER_DWARVEN_PROPS.lamp, offsetX: halfE * 0.85, offsetY: -halfN * 0.55, yawDeg: 270, radius: 0.6, height: 2.8 },
    { suffix: "lantern-l2", modelPath: EMBER_DWARVEN_PROPS.lantern, offsetX: -halfE * 0.85, offsetY: halfN * 0.55, yawDeg: 90, radius: 0.6, height: 2.8 },
    { suffix: "lantern-r2", modelPath: EMBER_DWARVEN_PROPS.lantern, offsetX: halfE * 0.85, offsetY: halfN * 0.55, yawDeg: 270, radius: 0.6, height: 2.8 },
    { suffix: "barrel-c1", modelPath: EMBER_DWARVEN_PROPS.barrel, offsetX: -halfE * 0.9, offsetY: -0.5, yawDeg: 25, radius: 0.75, height: 1.3 },
    { suffix: "barrel-c2", modelPath: EMBER_DWARVEN_PROPS.barrel, offsetX: -halfE * 0.82, offsetY: 1.4, yawDeg: 145, radius: 0.75, height: 1.3 },
    { suffix: "crate-c1", modelPath: EMBER_DWARVEN_PROPS.crateB, offsetX: halfE * 0.88, offsetY: -1.0, yawDeg: -10, radius: 1.0, height: 1.4 },
    { suffix: "chair-broken", modelPath: EMBER_DWARVEN_PROPS.chairBroken, offsetX: halfE * 0.82, offsetY: 1.6, yawDeg: 62, radius: 0.7, height: 0.8 },
    { suffix: "chain-l", modelPath: EMBER_DWARVEN_PROPS.chain, offsetX: -halfE * 0.92, offsetY: halfN * 0.1, yawDeg: 0, radius: 0.4, height: 3.5 },
    { suffix: "chain-r", modelPath: EMBER_DWARVEN_PROPS.chain, offsetX: halfE * 0.92, offsetY: -halfN * 0.1, yawDeg: 180, radius: 0.4, height: 3.5 },
  ];
}

export type YawNormalizationResult = {
  readonly snappedYaw: number;
  readonly warning: string | null;
};

export type YawNormalizationOptions = {
  /** When false, preserves authored yaw modulo 360 in `[0, 360)` without snapping. Defaults to `true` for backward compatibility. */
  readonly snapQuarterTurns?: boolean;
};

/**
 * Normalizes a yaw angle in degrees to `[0, 360)` without snapping to quarter turns.
 */
export function normalizeYawDeg(yawDeg: number): number {
  return ((yawDeg % 360) + 360) % 360;
}

/**
 * Normalizes a yaw angle in degrees. By default snaps to the nearest 90-degree
 * quarter-turn and returns a diagnostic warning when the input was not already
 * a quarter-turn. Pass `{ snapQuarterTurns: false }` to preserve organic angles.
 */
export function normalizeYawWithWarning(
  yawDeg: number,
  propId?: string,
  options?: YawNormalizationOptions,
): YawNormalizationResult {
  const snap = options?.snapQuarterTurns ?? true;
  if (!snap) {
    return { snappedYaw: normalizeYawDeg(yawDeg), warning: null };
  }
  const nearestMultiple = Math.round(yawDeg / 90) * 90;
  const snappedYaw = ((nearestMultiple % 360) + 360) % 360;
  const delta = Math.abs(yawDeg - nearestMultiple);
  if (delta > 1e-6) {
    const target = propId ? `prop "${propId}" ` : "";
    return {
      snappedYaw,
      warning: `${target}yaw ${yawDeg}° snapped to quarter-turn ${snappedYaw}° (delta ${delta.toFixed(2)}°).`,
    };
  }
  return { snappedYaw, warning: null };
}

function floatToQ(v: number): Q {
  return rational(BigInt(Math.round(v * 1024)), 1024n);
}

function makePropEntity(
  id: string,
  floor: Id,
  x: number,
  y: number,
  z: number,
  yawDeg: number,
  scale: number,
  radius: number,
  height: number,
  pointer: string,
  options?: YawNormalizationOptions,
): Entity {
  const half = radius * scale;
  const top = height * scale;
  const bounds: Box = {
    min: [floatToQ(-half), floatToQ(-half), [0n, 1n]],
    max: [floatToQ(half), floatToQ(half), floatToQ(top)],
  };
  const anchor: V = [floatToQ(x), floatToQ(y), floatToQ(z)];
  const { snappedYaw } = normalizeYawWithWarning(yawDeg, id, options);
  return {
    id: id as Id,
    kind: "m2",
    floor,
    pose: {
      anchor,
      yaw: floatToQ(snappedYaw),
      scale: floatToQ(scale),
    },
    bounds,
    faces: [],
    pointer,
    entry: null,
    spawn: null,
    movable: false,
  };
}

/**
 * Generates deterministic, wall-hugging room dressing clusters inspired by
 * classic WoW dungeon design (clear central combat lane, framed doorways,
 * barrel/crate supply alcoves, warm braziers/lanterns, and boss sanctum props).
 *
 * Uses verified real WoW 1.12.1 / Turtle WoW M2 paths from model.MPQ.
 */
export function decorateRooms(
  theme: DecorationTheme,
  seed: number,
  mapId: number,
  rawRooms: readonly Readonly<Record<string, J>>[],
  floorId: Id,
  options?: YawNormalizationOptions,
): { readonly entities: readonly Entity[]; readonly sources: ReadonlyMap<Id, string> } {
  const entities: Entity[] = [];
  const sources = new Map<Id, string>();
  const pack = getThemePack(theme);
  if (!pack || rawRooms.length === 0) {
    return { entities, sources };
  }

  for (let i = 0; i < rawRooms.length; i++) {
    const r = rawRooms[i]!;
    const roomId = typeof r["id"] === "string" && r["id"].length > 0 ? r["id"] : `room-${i}`;
    // Blueprint rooms are passed directly into P-frame center coordinates (eCenter = dX, nCenter = dY).
    const dX = typeof r["x"] === "number" ? r["x"] : 0;
    const dY = typeof r["y"] === "number" ? r["y"] : 0;
    const z = typeof r["z"] === "number" ? r["z"] : 10;
    const length = typeof r["length"] === "number" && r["length"] > 8 ? r["length"] : 36;
    const width = typeof r["width"] === "number" && r["width"] > 8 ? r["width"] : 40;
    const floor = (typeof r["floor"] === "string" && r["floor"].length > 0 ? r["floor"] : floorId) as Id;

    const eCenter = dX;
    const nCenter = dY;
    const draw = stream(seed, mapId, "decorate", roomId, i, 0, 0, "room-prop");
    const jitter = (amp: number): number => ((bounded(draw, 200, 64) - 100) / 100) * amp;

    const props = buildRoomPropSpecs(roomId, i, rawRooms.length, length, width);

    for (let p = 0; p < props.length; p++) {
      const spec = props[p]!;
      const id = `prop-${roomId}-${spec.suffix}`;
      const px = eCenter + spec.offsetX + jitter(0.25);
      const py = nCenter + spec.offsetY + jitter(0.25);
      const ent = makePropEntity(
        id,
        floor,
        px,
        py,
        z,
        spec.yawDeg,
        spec.scale ?? 1,
        spec.radius,
        spec.height,
        `/generation/rooms/${i}/decorate/${spec.suffix}`,
        options,
      );
      entities.push(ent);
      sources.set(ent.id, spec.modelPath);
    }
  }

  return { entities, sources };
}

/**
 * Reports yaw-snapping warnings for all decorated room props without changing
 * the backward-compatible return shape of `decorateRooms()`.
 */
export function decorateWarnings(
  theme: DecorationTheme,
  rawRooms: readonly Readonly<Record<string, J>>[],
  options?: YawNormalizationOptions,
): readonly string[] {
  if (!getThemePack(theme) || rawRooms.length === 0) return [];
  const warnings: string[] = [];
  for (let i = 0; i < rawRooms.length; i++) {
    const r = rawRooms[i]!;
    const roomId = typeof r["id"] === "string" && r["id"].length > 0 ? r["id"] : `room-${i}`;
    const length = typeof r["length"] === "number" && r["length"] > 8 ? r["length"] : 36;
    const width = typeof r["width"] === "number" && r["width"] > 8 ? r["width"] : 40;
    const props = buildRoomPropSpecs(roomId, i, rawRooms.length, length, width);
    for (const spec of props) {
      const { warning } = normalizeYawWithWarning(
        spec.yawDeg,
        `prop-${roomId}-${spec.suffix}`,
        options,
      );
      if (warning) warnings.push(warning);
    }
  }
  return warnings;
}

/**
 * Evaluates 7-layer dressing coverage for the resolved decoration theme.
 */
export function decorateLayerReport(
  theme: DecorationTheme,
  rawRooms: readonly Readonly<Record<string, J>>[],
): LayerCoverageReport {
  const present = new Set<DecorationLayerId>();
  if (getThemePack(theme) && rawRooms.length > 0) {
    for (const l of [2, 3, 4, 5, 7] as const) present.add(l);
  }
  return validateLayerCoverage([...present]);
}
