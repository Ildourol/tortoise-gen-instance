import { rational } from "../core/coords.ts";
import { bounded, stream } from "../core/prng.ts";
import type { Box, Entity, Id, J, Q, Route, Terrain, V } from "../core/types.ts";
import { TILE_DIM } from "./partition.ts";

export type ScatterRule = {
  readonly id: string;
  readonly assetId: string;
  readonly kind: string;
  readonly count: number;
  readonly maxSlope: number;
  readonly avoidWater: boolean;
  readonly clearanceYards: number;
  readonly radiusYards: number;
  readonly heightYards: number;
};

function floatToQ(v: number): Q {
  return rational(BigInt(Math.round(v * 1024)), 1024n);
}

function qToFloat(q: Q): number {
  return Number(q[0]) / Number(q[1]);
}

function parseScatterRule(raw: Readonly<Record<string, J>>, idx: number): ScatterRule {
  const num = (k: string, fallback: number): number =>
    typeof raw[k] === "number" && Number.isFinite(raw[k]) ? raw[k]! : fallback;
  const str = (k: string, fallback: string): string =>
    typeof raw[k] === "string" && raw[k]!.length > 0 ? raw[k]! : fallback;

  return {
    id: str("id", `scatter-${idx}`),
    assetId: str("assetId", str("asset", "prop-rock")),
    kind: str("kind", "m2"),
    count: Math.max(0, Math.min(256, Math.floor(num("count", 4)))),
    maxSlope: Math.max(0, Math.min(1, num("maxSlope", 0.35))),
    avoidWater: typeof raw["avoidWater"] === "boolean" ? raw["avoidWater"] : true,
    clearanceYards: Math.max(0, num("clearanceYards", 3)),
    radiusYards: Math.max(0.25, num("radiusYards", 1)),
    heightYards: Math.max(0.5, num("heightYards", 2)),
  };
}

function distToRouteSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-12) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function hasCorridorConflict(
  x: number,
  y: number,
  clearance: number,
  routes: readonly Route[],
  entities: readonly Entity[],
): boolean {
  for (const r of routes) {
    const rad = r.radius ? qToFloat(r.radius) : 2;
    const minDist = clearance + rad;
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i]!;
      const b = r.points[i + 1]!;
      if (
        distToRouteSegment(x, y, qToFloat(a[0]), qToFloat(a[1]), qToFloat(b[0]), qToFloat(b[1])) <
        minDist
      ) {
        return true;
      }
    }
  }
  for (const e of entities) {
    const ex = qToFloat(e.pose.anchor[0]);
    const ey = qToFloat(e.pose.anchor[1]);
    if (Math.hypot(x - ex, y - ey) < clearance) {
      return true;
    }
  }
  return false;
}

export function scatterProps(
  seed: number,
  mapId: number,
  rules: readonly Readonly<Record<string, J>>[],
  terrains: readonly Terrain[],
  routes: readonly Route[],
  existingEntities: readonly Entity[],
  floorId: Id,
): readonly Entity[] {
  if (rules.length === 0 || terrains.length === 0) return [];
  const TILE_YARDS = 1600 / 3;
  const CHUNK_YARDS = 100 / 3;
  const placed: Entity[] = [];
  const allObstacles: Entity[] = [...existingEntities];

  for (let rIdx = 0; rIdx < rules.length; rIdx++) {
    const rule = parseScatterRule(rules[rIdx]!, rIdx);
    if (rule.count === 0) continue;

    for (const terrain of terrains) {
      if (terrain.owned.length === 0) continue;
      const [tx, ty] = terrain.tile;
      const tileMinE = (tx - 32) * TILE_YARDS;
      const tileMaxE = tileMinE + TILE_YARDS;
      const tileMaxN = (32 - ty) * TILE_YARDS;
      const tileMinN = tileMaxN - TILE_YARDS;
      const draw = stream(seed, mapId, "scatter", rule.id, tx, ty, rIdx, "placement");

      let emitted = 0;
      const maxAttempts = rule.count * 24;
      for (let attempt = 0; attempt < maxAttempts && emitted < rule.count; attempt++) {
        const ownedPick = bounded(draw, terrain.owned.length, 64);
        const chunkIdx = terrain.owned[ownedPick]!;
        const ground = terrain.chunks[chunkIdx]!;
        const cx = chunkIdx % TILE_DIM;
        const cy = Math.floor(chunkIdx / TILE_DIM);

        const lx = bounded(draw, 8, 64);
        const ly = bounded(draw, 8, 64);

        // MCLQ water mask rejection: low nibble 0x0f means dry / no liquid in WoW 1.12.1.
        if (
          rule.avoidWater &&
          ground.fluids.some((f) => ((f.cells[ly * 8 + lx] ?? 0x0f) & 0x0f) !== 0x0f)
        ) {
          continue;
        }

        // Slope rejection from MCVT outer grid normal
        const sampleIdx = ly * 17 + lx;
        const norm = ground.normals[sampleIdx];
        const nz = norm ? qToFloat(norm[2]) : 1;
        if (1 - nz > rule.maxSlope) {
          continue;
        }

        // P-frame coordinates matching coords.ts: E = (tx-32)*T + cx*C + ..., N = (32-ty)*T - cy*C - ...
        const worldE = tileMinE + cx * CHUNK_YARDS + ((lx + 0.5) / 8) * CHUNK_YARDS;
        const worldN = tileMaxN - cy * CHUNK_YARDS - ((ly + 0.5) / 8) * CHUNK_YARDS;

        // Keep entire prop footprint inside tile bounds.
        if (
          worldE - rule.radiusYards < tileMinE ||
          worldE + rule.radiusYards > tileMaxE ||
          worldN - rule.radiusYards < tileMinN ||
          worldN + rule.radiusYards > tileMaxN
        ) {
          continue;
        }

        if (hasCorridorConflict(worldE, worldN, rule.clearanceYards, routes, allObstacles)) {
          continue;
        }

        // Ensure prop footprint rests within contact tolerance (+/-0.125 yd) of cell terrain corners.
        const h00 = qToFloat(ground.heights[ly * 17 + lx] ?? [0n, 1n]);
        const h10 = qToFloat(ground.heights[ly * 17 + (lx + 1)] ?? [0n, 1n]);
        const h01 = qToFloat(ground.heights[(ly + 1) * 17 + lx] ?? [0n, 1n]);
        const h11 = qToFloat(ground.heights[(ly + 1) * 17 + (lx + 1)] ?? [0n, 1n]);
        const minH = Math.min(h00, h10, h01, h11);
        const maxH = Math.max(h00, h10, h01, h11);
        if (maxH - minH > 0.24) {
          continue;
        }

        // Bilinear height interpolation across the 4 cell corners at cell center (u=0.5, v=0.5).
        const u = 0.5;
        const v = 0.5;
        const interpH =
          (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
        const heightQ = floatToQ(interpH);
        const yawDeg = bounded(draw, 4, 64) * 90;
        const pos: V = [floatToQ(worldE), floatToQ(worldN), heightQ];
        const r = floatToQ(rule.radiusYards);
        const h = floatToQ(rule.heightYards);
        // LOCAL-space (L) bounds
        const bounds: Box = {
          min: [rational(-r[0], r[1]), rational(-r[0], r[1]), [0n, 1n]],
          max: [r, r, h],
        };

        const id = `${rule.id}-t${tx}-${ty}-${emitted}` as Id;
        const ent: Entity = {
          id,
          kind: rule.kind,
          floor: floorId,
          pose: { anchor: pos, yaw: rational(BigInt(yawDeg), 1n), scale: [1n, 1n] },
          bounds,
          faces: [],
          pointer: `/generation/scatter/${rIdx}`,
          entry: null,
          spawn: null,
          movable: true,
        };
        placed.push(ent);
        allObstacles.push(ent);
        emitted++;
      }
    }
  }

  return placed;
}
