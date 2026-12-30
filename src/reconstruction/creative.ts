import { canonical, sha256 } from "../core/hash.ts";
import { bounded, stream } from "../core/prng.ts";
import type { J } from "../core/types.ts";
import {
  buildAdjacencyMap,
  stableSpatialId,
  type SpatialGraph,
  type SpatialLandmark,
  type SpatialPortal,
  type SpatialRoom,
} from "./spatial-graph.ts";
import {
  THEME_IDS,
  getTheme,
  type ThemeDefinition,
  type ThemeId,
} from "./themes.ts";

export const CREATIVITY_LEVELS = [
  "conservative",
  "balanced",
  "imaginative",
] as const;

export type CreativityLevel = (typeof CREATIVITY_LEVELS)[number];

export type CreativeAdditionKind =
  | "room"
  | "portal"
  | "prop-cluster"
  | "lighting-accent"
  | "pacing-pack"
  | "story-beat";

export interface CreativeAddition {
  readonly id: string;
  readonly passId: string;
  readonly kind: CreativeAdditionKind;
  readonly origin: "invented";
  readonly roomId: string;
  readonly creativityLevel: CreativityLevel;
  readonly rationale: string;
  readonly metadata: Readonly<Record<string, J>>;
}

export interface CreativePassContext {
  readonly graph: SpatialGraph;
  readonly baseGraph: SpatialGraph;
  readonly theme: ThemeDefinition;
  readonly themeId: ThemeId;
  readonly seed: number;
  readonly creativityLevel: CreativityLevel;
  readonly lockedRoomIds: ReadonlySet<string>;
  readonly baseRoomIds: ReadonlySet<string>;
  readonly nextDraw: (rule: string, ordinal: number, purpose: string) => () => number;
  readonly pickInt: (
    rule: string,
    ordinal: number,
    purpose: string,
    n: number,
  ) => number;
}

export interface CreativePassResult {
  readonly rooms?: readonly SpatialRoom[];
  readonly portals?: readonly SpatialPortal[];
  readonly landmarks?: readonly SpatialLandmark[];
  readonly additions: readonly CreativeAddition[];
  readonly warnings?: readonly string[];
}

export interface CreativeEnhancementPass {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly defaultEnabled: boolean;
  readonly sourceInspiration: string;
  apply(ctx: CreativePassContext): CreativePassResult;
}

export interface CreativePassRegistry {
  register(pass: CreativeEnhancementPass): void;
  list(): readonly CreativeEnhancementPass[];
  get(id: string): CreativeEnhancementPass | undefined;
}

export interface CreativeEnhancementInput {
  readonly baseGraph: SpatialGraph;
  readonly themeId: ThemeId;
  readonly seed: number;
  readonly creativityLevel: CreativityLevel;
  readonly lockedRoomIds?: readonly string[];
  readonly enabledPasses?: readonly string[];
  readonly disabledPasses?: readonly string[];
  readonly registry?: CreativePassRegistry;
}

export interface CreativeEnhancementReport {
  readonly baseGraphDigest: string;
  readonly enhancedGraphDigest: string;
  readonly themeId: ThemeId;
  readonly seed: number;
  readonly creativityLevel: CreativityLevel;
  readonly passesApplied: readonly string[];
  readonly lockedRoomIdsPreserved: readonly string[];
  readonly enhancedGraph: SpatialGraph;
  readonly additions: readonly CreativeAddition[];
  readonly inventedCount: number;
  readonly warnings: readonly string[];
}

function cloneGraph(graph: SpatialGraph): SpatialGraph {
  return structuredClone(graph);
}

function graphDigest(graph: SpatialGraph): string {
  return sha256(canonical(graph as unknown as J));
}

function roomMidpoint(room: SpatialRoom): { x: number; y: number; z: number } {
  return {
    x: room.transform.origin.x,
    y: room.transform.origin.y,
    z: room.transform.origin.z,
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function bfsReachableOrder(graph: SpatialGraph): string[] {
  const adj = buildAdjacencyMap(graph);
  const entrances = graph.rooms
    .filter((r) => r.kind === "entrance")
    .map((r) => r.id)
    .sort();
  const seeds =
    entrances.length > 0
      ? entrances
      : graph.rooms.length > 0
        ? [graph.rooms[0]!.id]
        : [];
  const visited = new Set<string>();
  const order: string[] = [];
  const queue: string[] = [];
  for (const id of seeds) {
    if (!visited.has(id) && adj.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    const neighbors = [...(adj.get(current) ?? [])].sort();
    for (const next of neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return order;
}

function makeRoomPairDigest(a: string, b: string): string {
  return a.localeCompare(b) <= 0 ? `${a}::${b}` : `${b}::${a}`;
}

export function createCreativePassRegistry(): CreativePassRegistry {
  const passes = new Map<string, CreativeEnhancementPass>();
  return {
    register(pass: CreativeEnhancementPass): void {
      if (pass.id.trim().length === 0) {
        throw new Error("Creative enhancement pass id must be a non-empty string.");
      }
      if (passes.has(pass.id)) {
        throw new Error(
          `Duplicate creative enhancement pass id '${pass.id}'. Each pass id must be unique.`,
        );
      }
      passes.set(pass.id, pass);
    },
    list(): readonly CreativeEnhancementPass[] {
      return [...passes.values()];
    },
    get(id: string): CreativeEnhancementPass | undefined {
      return passes.get(id);
    },
  };
}

const transitionCorridorsPass: CreativeEnhancementPass = {
  id: "transition-corridors",
  label: "Transition Corridors",
  description:
    "Bridges disconnected rooms with invented connector corridors sized to theme clearances; on imaginative mode, can add an optional flank loop.",
  defaultEnabled: true,
  sourceInspiration: "Clean-room graph connectivity & dungeon sightline pacing",
  apply(ctx): CreativePassResult {
    const rooms: SpatialRoom[] = [];
    const portals: SpatialPortal[] = [];
    const additions: CreativeAddition[] = [];
    const warnings: string[] = [];

    if (ctx.graph.rooms.length < 2) {
      return { rooms, portals, additions, warnings };
    }

    const reachableOrder = bfsReachableOrder(ctx.graph);
    const reachableSet = new Set(reachableOrder);
    const unreachable = ctx.graph.rooms
      .filter((r) => !reachableSet.has(r.id))
      .sort((a, b) => a.id.localeCompare(b.id));

    const clearances = ctx.theme.collisionClearances;
    const anchorPool = ctx.graph.rooms.filter((r) => reachableSet.has(r.id));

    let bridgeIndex = 0;
    for (const target of unreachable) {
      if (anchorPool.length === 0) break;
      const anchorIdx = ctx.pickInt(
        "transition-anchor",
        bridgeIndex,
        target.id,
        anchorPool.length,
      );
      const anchor = anchorPool[anchorIdx]!;
      const aPos = roomMidpoint(anchor);
      const tPos = roomMidpoint(target);
      const midX = round2((aPos.x + tPos.x) / 2);
      const midY = round2((aPos.y + tPos.y) / 2);
      const midZ = round2((aPos.z + tPos.z) / 2);
      const corridorWidth = round2(Math.max(clearances.minWalkwayYards + 1, 5.5));
      const corridorLength = round2(
        Math.max(8, Math.hypot(tPos.x - aPos.x, tPos.y - aPos.y) * 0.5),
      );
      const corridorHeight = round2(Math.max(clearances.minHeadroomYards, 5.5));
      const corridorId = stableSpatialId(
        "room-creative-bridge",
        `${ctx.seed}:${anchor.id}:${target.id}:${bridgeIndex}`,
      );
      const corridorRoom: SpatialRoom = {
        id: corridorId,
        floorId: anchor.floorId,
        label: `${ctx.theme.displayName} Connector`,
        kind: "transition",
        bounds: {
          widthYards: { min: corridorWidth, max: corridorWidth },
          lengthYards: { min: corridorLength, max: corridorLength },
          heightYards: { min: corridorHeight, max: corridorHeight },
        },
        transform: {
          origin: { x: midX, y: midY, z: midZ },
          yawDeg: 0,
          scale: 1,
        },
        origin: "invented",
        confidence: 0.35,
        locked: false,
        sourceIds: ["creative:transition-corridors"],
        tags: ["creative", "transition", ctx.themeId],
      };
      rooms.push(corridorRoom);

      const portalA: SpatialPortal = {
        id: stableSpatialId(
          "portal-creative",
          `${ctx.seed}:bridge-a:${anchor.id}:${corridorId}`,
        ),
        fromRoomId: anchor.id,
        toRoomId: corridorId,
        direction: "east",
        widthYards: {
          min: round2(Math.max(clearances.minDoorwayYards, 4.0)),
          max: round2(Math.max(clearances.minDoorwayYards, 4.0) + 1.0),
        },
        heightYards: {
          min: round2(Math.max(clearances.minHeadroomYards, 5.0)),
          max: round2(Math.max(clearances.minHeadroomYards, 5.0) + 1.0),
        },
        bidirectional: true,
        origin: "invented",
        confidence: 0.35,
        locked: false,
        sourceIds: ["creative:transition-corridors"],
      };
      const portalB: SpatialPortal = {
        id: stableSpatialId(
          "portal-creative",
          `${ctx.seed}:bridge-b:${corridorId}:${target.id}`,
        ),
        fromRoomId: corridorId,
        toRoomId: target.id,
        direction: "east",
        widthYards: {
          min: round2(Math.max(clearances.minDoorwayYards, 4.0)),
          max: round2(Math.max(clearances.minDoorwayYards, 4.0) + 1.0),
        },
        heightYards: {
          min: round2(Math.max(clearances.minHeadroomYards, 5.0)),
          max: round2(Math.max(clearances.minHeadroomYards, 5.0) + 1.0),
        },
        bidirectional: true,
        origin: "invented",
        confidence: 0.35,
        locked: false,
        sourceIds: ["creative:transition-corridors"],
      };
      portals.push(portalA, portalB);

      additions.push({
        id: stableSpatialId("add-bridge", `${corridorId}:room`),
        passId: "transition-corridors",
        kind: "room",
        origin: "invented",
        roomId: corridorId,
        creativityLevel: ctx.creativityLevel,
        rationale: `Bridged disconnected room '${target.label}' (${target.id}) to reachable anchor '${anchor.label}' (${anchor.id}) with a cohesive ${ctx.theme.displayName} transition corridor.`,
        metadata: {
          fromRoomId: anchor.id,
          toRoomId: target.id,
          corridorWidthYards: corridorWidth,
          corridorLengthYards: corridorLength,
          corridorHeightYards: corridorHeight,
        },
      });
      additions.push({
        id: stableSpatialId("add-bridge-portal", `${portalA.id}`),
        passId: "transition-corridors",
        kind: "portal",
        origin: "invented",
        roomId: corridorId,
        creativityLevel: ctx.creativityLevel,
        rationale: `Connected anchor room '${anchor.id}' into invented transition corridor '${corridorId}'.`,
        metadata: {
          portalId: portalA.id,
          fromRoomId: portalA.fromRoomId,
          toRoomId: portalA.toRoomId,
        },
      });
      additions.push({
        id: stableSpatialId("add-bridge-portal", `${portalB.id}`),
        passId: "transition-corridors",
        kind: "portal",
        origin: "invented",
        roomId: corridorId,
        creativityLevel: ctx.creativityLevel,
        rationale: `Connected invented transition corridor '${corridorId}' into previously unreachable room '${target.id}'.`,
        metadata: {
          portalId: portalB.id,
          fromRoomId: portalB.fromRoomId,
          toRoomId: portalB.toRoomId,
        },
      });

      anchorPool.push(target);
      reachableSet.add(target.id);
      bridgeIndex++;
    }

    if (
      ctx.creativityLevel === "imaginative" &&
      unreachable.length === 0 &&
      ctx.graph.rooms.length >= 3
    ) {
      const existingPairs = new Set(
        ctx.graph.portals.map((p) => makeRoomPairDigest(p.fromRoomId, p.toRoomId)),
      );
      const first = reachableOrder[0];
      const last = reachableOrder[reachableOrder.length - 1];
      if (
        first !== undefined &&
        last !== undefined &&
        first !== last &&
        !existingPairs.has(makeRoomPairDigest(first, last))
      ) {
        const firstRoom = ctx.graph.rooms.find((r) => r.id === first)!;
        const lastRoom = ctx.graph.rooms.find((r) => r.id === last)!;
        const loopId = stableSpatialId(
          "room-creative-loop",
          `${ctx.seed}:${first}:${last}`,
        );
        const fPos = roomMidpoint(firstRoom);
        const lPos = roomMidpoint(lastRoom);
        const width = round2(Math.max(clearances.minWalkwayYards + 0.5, 5.0));
        const height = round2(Math.max(clearances.minHeadroomYards, 5.0));
        const loopRoom: SpatialRoom = {
          id: loopId,
          floorId: firstRoom.floorId,
          label: `${ctx.theme.displayName} Flank Passage`,
          kind: "transition",
          bounds: {
            widthYards: { min: width, max: width },
            lengthYards: { min: 14, max: 18 },
            heightYards: { min: height, max: height },
          },
          transform: {
            origin: {
              x: round2((fPos.x + lPos.x) / 2),
              y: round2((fPos.y + lPos.y) / 2 + 18),
              z: round2(fPos.z),
            },
            yawDeg: 0,
            scale: 1,
          },
          origin: "invented",
          confidence: 0.25,
          locked: false,
          sourceIds: ["creative:transition-corridors"],
          tags: ["creative", "shortcut", "loop", ctx.themeId],
        };
        const p1: SpatialPortal = {
          id: stableSpatialId("portal-creative", `${ctx.seed}:loop-a:${first}:${loopId}`),
          fromRoomId: first,
          toRoomId: loopId,
          direction: "north",
          widthYards: {
            min: round2(clearances.minDoorwayYards),
            max: round2(clearances.minDoorwayYards + 0.5),
          },
          heightYards: { min: height, max: round2(height + 1) },
          bidirectional: true,
          origin: "invented",
          confidence: 0.25,
          locked: false,
          sourceIds: ["creative:transition-corridors"],
        };
        const p2: SpatialPortal = {
          id: stableSpatialId("portal-creative", `${ctx.seed}:loop-b:${loopId}:${last}`),
          fromRoomId: loopId,
          toRoomId: last,
          direction: "south",
          widthYards: {
            min: round2(clearances.minDoorwayYards),
            max: round2(clearances.minDoorwayYards + 0.5),
          },
          heightYards: { min: height, max: round2(height + 1) },
          bidirectional: true,
          origin: "invented",
          confidence: 0.25,
          locked: false,
          sourceIds: ["creative:transition-corridors"],
        };
        rooms.push(loopRoom);
        portals.push(p1, p2);
        additions.push({
          id: stableSpatialId("add-loop", `${loopId}:room`),
          passId: "transition-corridors",
          kind: "room",
          origin: "invented",
          roomId: loopId,
          creativityLevel: ctx.creativityLevel,
          rationale: `Added an imaginative return/flank passage linking '${firstRoom.label}' and '${lastRoom.label}' for wipe-run convenience and non-linear pacing.`,
          metadata: {
            fromRoomId: first,
            toRoomId: last,
            shortcut: true,
          },
        });
      }
    }

    return { rooms, portals, additions, warnings };
  },
};

const sideAlcovesPass: CreativeEnhancementPass = {
  id: "side-alcoves",
  label: "Side Alcoves",
  description:
    "Adds optional side alcoves or secret treasure pockets scaled by creativity level (0 conservative, up to 1 balanced, up to 3 imaginative).",
  defaultEnabled: true,
  sourceInspiration: "Clean-room exploration reward & side-pocket rhythm",
  apply(ctx): CreativePassResult {
    const rooms: SpatialRoom[] = [];
    const portals: SpatialPortal[] = [];
    const additions: CreativeAddition[] = [];
    const warnings: string[] = [];

    const maxAlcoves =
      ctx.creativityLevel === "conservative"
        ? 0
        : ctx.creativityLevel === "balanced"
          ? 1
          : 3;

    if (maxAlcoves === 0 || ctx.graph.rooms.length === 0) {
      return { rooms, portals, additions, warnings };
    }

    const candidates = [...ctx.graph.rooms]
      .filter((r) => r.kind !== "secret" && r.kind !== "transition")
      .sort((a, b) => a.id.localeCompare(b.id));
    const hostPool =
      candidates.length > 0
        ? candidates
        : [...ctx.graph.rooms].sort((a, b) => a.id.localeCompare(b.id));

    const clearances = ctx.theme.collisionClearances;
    const directions = ["north", "south", "west", "east"] as const;
    const offsets = [
      { dx: 0, dy: 16 },
      { dx: 0, dy: -16 },
      { dx: -16, dy: 0 },
      { dx: 16, dy: 0 },
    ] as const;

    for (let i = 0; i < maxAlcoves; i++) {
      const host = hostPool[i % hostPool.length]!;
      const dirIdx = ctx.pickInt("alcove-dir", i, host.id, directions.length);
      const direction = directions[dirIdx]!;
      const offset = offsets[dirIdx]!;
      const isSecret = i === maxAlcoves - 1 && ctx.creativityLevel === "imaginative";
      const width = round2(
        Math.max(clearances.minWalkwayYards + 2, 7 + ctx.pickInt("alcove-w", i, host.id, 5)),
      );
      const length = round2(
        Math.max(clearances.minWalkwayYards + 2, 7 + ctx.pickInt("alcove-l", i, host.id, 5)),
      );
      const height = round2(Math.max(clearances.minHeadroomYards, 5.0));
      const hostPos = roomMidpoint(host);
      const alcoveId = stableSpatialId(
        "room-creative-alcove",
        `${ctx.seed}:${host.id}:${i}:${direction}`,
      );
      const alcoveRoom: SpatialRoom = {
        id: alcoveId,
        floorId: host.floorId,
        label: isSecret
          ? `${ctx.theme.displayName} Hidden Vault`
          : `${ctx.theme.displayName} Side Alcove ${i + 1}`,
        kind: isSecret ? "secret" : "chamber",
        bounds: {
          widthYards: { min: width, max: width },
          lengthYards: { min: length, max: length },
          heightYards: { min: height, max: height },
        },
        transform: {
          origin: {
            x: round2(hostPos.x + offset.dx),
            y: round2(hostPos.y + offset.dy),
            z: round2(hostPos.z),
          },
          yawDeg: 0,
          scale: 1,
        },
        origin: "invented",
        confidence: 0.3,
        locked: false,
        sourceIds: ["creative:side-alcoves"],
        tags: ["creative", "alcove", isSecret ? "secret" : "optional", ctx.themeId],
      };

      const portal: SpatialPortal = {
        id: stableSpatialId("portal-creative", `${ctx.seed}:alcove:${host.id}:${alcoveId}`),
        fromRoomId: host.id,
        toRoomId: alcoveId,
        direction,
        widthYards: {
          min: round2(Math.max(clearances.minDoorwayYards, 4.0)),
          max: round2(Math.max(clearances.minDoorwayYards, 4.0) + 0.5),
        },
        heightYards: { min: height, max: round2(height + 0.5) },
        bidirectional: true,
        origin: "invented",
        confidence: 0.3,
        locked: false,
        sourceIds: ["creative:side-alcoves"],
      };

      rooms.push(alcoveRoom);
      portals.push(portal);

      additions.push({
        id: stableSpatialId("add-alcove", `${alcoveId}:room`),
        passId: "side-alcoves",
        kind: "room",
        origin: "invented",
        roomId: alcoveId,
        creativityLevel: ctx.creativityLevel,
        rationale: `Added optional ${isSecret ? "secret treasure alcove" : "side alcove"} off '${host.label}' (${host.id}) facing ${direction} to reward exploration without altering main-path topology.`,
        metadata: {
          hostRoomId: host.id,
          direction,
          isSecret,
          widthYards: width,
          lengthYards: length,
        },
      });
      additions.push({
        id: stableSpatialId("add-alcove-portal", `${portal.id}`),
        passId: "side-alcoves",
        kind: "portal",
        origin: "invented",
        roomId: host.id,
        creativityLevel: ctx.creativityLevel,
        rationale: `Opened bidirectional doorway connecting '${host.label}' to invented alcove '${alcoveRoom.label}'.`,
        metadata: {
          portalId: portal.id,
          toRoomId: alcoveId,
          minWidthYards: portal.widthYards.min,
        },
      });
    }

    return { rooms, portals, additions, warnings };
  },
};

const themePropClustersPass: CreativeEnhancementPass = {
  id: "theme-prop-clusters",
  label: "Theme Prop Clusters",
  description:
    "Emits theme-aware prop scatter clusters derived from getTheme(themeId) respecting minWalkwayYards and wallBufferYards.",
  defaultEnabled: true,
  sourceInspiration: "Clean-room parametric prop dressing with walkway safety margins",
  apply(ctx): CreativePassResult {
    const additions: CreativeAddition[] = [];
    const warnings: string[] = [];
    const categories = ctx.theme.propCategories;
    if (categories.length === 0) {
      return { additions, warnings };
    }

    const { minWalkwayYards, wallBufferYards } = ctx.theme.collisionClearances;
    const { yawJitterDeg, scaleMin, scaleMax } = ctx.theme.variationRules;
    const rooms = [...ctx.graph.rooms].sort((a, b) => a.id.localeCompare(b.id));

    const clustersPerRoom =
      ctx.creativityLevel === "conservative"
        ? 1
        : ctx.creativityLevel === "balanced"
          ? 2
          : 3;

    for (let rIdx = 0; rIdx < rooms.length; rIdx++) {
      const room = rooms[rIdx]!;
      const roomW = room.bounds.widthYards.min;
      const roomL = room.bounds.lengthYards.min;
      const usableW = round2(Math.max(0, roomW - wallBufferYards * 2));
      const usableL = round2(Math.max(0, roomL - wallBufferYards * 2));
      const walkwayPreserved = usableW >= minWalkwayYards && usableL >= minWalkwayYards;

      const countForRoom =
        ctx.creativityLevel === "conservative" && rIdx > Math.floor(rooms.length / 2)
          ? 0
          : clustersPerRoom;

      for (let cIdx = 0; cIdx < countForRoom; cIdx++) {
        const catIdx = ctx.pickInt("prop-cat", rIdx * 10 + cIdx, room.id, categories.length);
        const category = categories[catIdx]!;
        const draw = ctx.nextDraw("prop-scale", rIdx * 10 + cIdx, room.id);
        const yawOffset = yawJitterDeg > 0 ? (draw() % (yawJitterDeg * 2 + 1)) - yawJitterDeg : 0;
        const scaleT = (draw() % 1000) / 1000;
        const scale = round2(scaleMin + scaleT * (scaleMax - scaleMin));
        const clusterArea = Math.max(12, Math.round((roomW * roomL) / 4));
        const suggestedProps = Math.max(
          1,
          Math.min(
            8,
            Math.round(
              (ctx.theme.densityDefaults.propsPer100SqYards * clusterArea) / 100 *
                Math.max(0.4, category.defaultDensity),
            ),
          ),
        );

        const id = stableSpatialId(
          "add-prop-cluster",
          `${ctx.seed}:${room.id}:${category.role}:${cIdx}`,
        );
        additions.push({
          id,
          passId: "theme-prop-clusters",
          kind: "prop-cluster",
          origin: "invented",
          roomId: room.id,
          creativityLevel: ctx.creativityLevel,
          rationale: `Placed ${suggestedProps}x '${category.label}' (${category.role}) perimeter cluster in '${room.label}' respecting ${wallBufferYards}y wall buffer and ${minWalkwayYards}y minimum walkway.`,
          metadata: {
            themeId: ctx.themeId,
            propRole: category.role,
            propLabel: category.label,
            suggestedCount: suggestedProps,
            clearanceRadiusYards: category.clearanceRadiusYards,
            allowOverlap: category.allowOverlap,
            wallBufferYards,
            minWalkwayYards,
            walkwayPreserved,
            yawJitterAppliedDeg: yawOffset,
            scale,
          },
        });
      }
    }

    return { additions, warnings };
  },
};

const atmosphereLightingPass: CreativeEnhancementPass = {
  id: "atmosphere-lighting",
  label: "Atmosphere & Lighting",
  description:
    "Emits room atmosphere & key-light accent records derived from ThemeAtmosphere.",
  defaultEnabled: true,
  sourceInspiration: "Clean-room figure-ground lighting contrast & fog layering",
  apply(ctx): CreativePassResult {
    const additions: CreativeAddition[] = [];
    const atm = ctx.theme.atmosphere;
    const rooms = [...ctx.graph.rooms].sort((a, b) => a.id.localeCompare(b.id));

    const accentsPerRoom =
      ctx.creativityLevel === "conservative"
        ? 1
        : ctx.creativityLevel === "balanced"
          ? Math.max(2, Math.min(3, ctx.theme.densityDefaults.lightsPerRoom))
          : Math.max(3, ctx.theme.densityDefaults.lightsPerRoom + 1);

    const lightRoles = ["key", "fill", "rim", "practical", "volumetric"] as const;

    for (let rIdx = 0; rIdx < rooms.length; rIdx++) {
      const room = rooms[rIdx]!;
      const count =
        ctx.creativityLevel === "conservative" && room.kind === "transition"
          ? 0
          : accentsPerRoom;
      for (let i = 0; i < count; i++) {
        const role = lightRoles[i % lightRoles.length]!;
        const intensityJitter =
          (ctx.pickInt("light-intensity", rIdx * 10 + i, room.id, 17) - 8) / 100;
        const intensity = round2(Math.max(0.1, Math.min(1.5, atm.lightIntensity + intensityJitter)));
        additions.push({
          id: stableSpatialId(
            "add-lighting",
            `${ctx.seed}:${room.id}:${role}:${i}`,
          ),
          passId: "atmosphere-lighting",
          kind: "lighting-accent",
          origin: "invented",
          roomId: room.id,
          creativityLevel: ctx.creativityLevel,
          rationale: `Applied '${atm.mood}' ${role}-light accent in '${room.label}' using theme sun ${atm.sunHex}, ambient ${atm.ambientHex}, and fog ${atm.fogStartYards}-${atm.fogEndYards}y.`,
          metadata: {
            mood: atm.mood,
            lightRole: role,
            ambientHex: atm.ambientHex,
            fogHex: atm.fogHex,
            sunHex: atm.sunHex,
            fogStartYards: atm.fogStartYards,
            fogEndYards: atm.fogEndYards,
            lightIntensity: intensity,
          },
        });
      }
    }

    return { additions };
  },
};

const encounterPacingPass: CreativeEnhancementPass = {
  id: "encounter-pacing",
  label: "Encounter Pacing",
  description:
    "Emits optional trash/pull pacing packs and wipe-recovery checkpoints between entrance and boss room.",
  defaultEnabled: true,
  sourceInspiration: "Clean-room classic dungeon pull-rest-boss pacing curve",
  apply(ctx): CreativePassResult {
    const additions: CreativeAddition[] = [];
    const order = bfsReachableOrder(ctx.graph);
    const roomMap = new Map(ctx.graph.rooms.map((r) => [r.id, r]));

    const intermediate = order
      .map((id) => roomMap.get(id))
      .filter(
        (r): r is SpatialRoom =>
          r !== undefined &&
          r.kind !== "entrance" &&
          r.kind !== "boss-arena" &&
          r.kind !== "secret",
      );

    const maxPacks =
      ctx.creativityLevel === "conservative"
        ? Math.min(1, intermediate.length)
        : ctx.creativityLevel === "balanced"
          ? Math.max(intermediate.length, Math.min(2, ctx.graph.rooms.length))
          : Math.max(intermediate.length * 2, 3);

    const pool =
      intermediate.length > 0
        ? intermediate
        : [...ctx.graph.rooms].sort((a, b) => a.id.localeCompare(b.id));

    for (let i = 0; i < maxPacks && pool.length > 0; i++) {
      const room = pool[i % pool.length]!;
      const isCheckpoint =
        i === 0 || (ctx.creativityLevel === "imaginative" && i === Math.floor(maxPacks / 2));
      const packType = isCheckpoint
        ? "wipe-recovery-checkpoint"
        : i % 2 === 1
          ? "patrol-trash-pack"
          : "anchor-trash-pack";
      const pullRadius = 18 + ctx.pickInt("pull-radius", i, room.id, 12);

      additions.push({
        id: stableSpatialId(
          "add-pacing",
          `${ctx.seed}:${room.id}:${packType}:${i}`,
        ),
        passId: "encounter-pacing",
        kind: "pacing-pack",
        origin: "invented",
        roomId: room.id,
        creativityLevel: ctx.creativityLevel,
        rationale: isCheckpoint
          ? `Added optional wipe-recovery safe checkpoint in '${room.label}' to break up progression between entrance and boss arena.`
          : `Added optional ${packType.replaceAll("-", " ")} pacing beat in '${room.label}' with ${pullRadius}y pull spacing.`,
        metadata: {
          packType,
          isCheckpoint,
          suggestedMobCount: isCheckpoint
            ? 0
            : 2 + ctx.pickInt("mob-count", i, room.id, 3),
          pullRadiusYards: pullRadius,
        },
      });
    }

    return { additions };
  },
};

const environmentalStorytellingPass: CreativeEnhancementPass = {
  id: "environmental-storytelling",
  label: "Environmental Storytelling",
  description:
    "Emits focal landmark & boss-arena framing notes with invented SpatialLandmark anchors.",
  defaultEnabled: true,
  sourceInspiration: "Clean-room sightline landmarks & environmental narrative cues",
  apply(ctx): CreativePassResult {
    const landmarks: SpatialLandmark[] = [];
    const additions: CreativeAddition[] = [];

    const rooms = [...ctx.graph.rooms].sort((a, b) => a.id.localeCompare(b.id));
    const maxBeats =
      ctx.creativityLevel === "conservative"
        ? Math.min(1, rooms.length)
        : ctx.creativityLevel === "balanced"
          ? Math.min(3, rooms.length)
          : rooms.length;

    const prioritized = [...rooms].sort((a, b) => {
      const rank = (k: SpatialRoom["kind"]): number => {
        if (k === "boss-arena") return 0;
        if (k === "entrance") return 1;
        if (k === "wing-hub" || k === "chamber") return 2;
        return 3;
      };
      const diff = rank(a.kind) - rank(b.kind);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });

    const materials = ctx.theme.materialTags;

    for (let i = 0; i < maxBeats; i++) {
      const room = prioritized[i]!;
      const mat = materials[ctx.pickInt("story-mat", i, room.id, materials.length)] ?? "stone";
      const framing =
        room.kind === "boss-arena"
          ? "boss-arena-framing"
          : room.kind === "entrance"
            ? "threshold-establishing-shot"
            : "focal-landmark";
      const lmId = stableSpatialId(
        "lm-creative",
        `${ctx.seed}:${room.id}:${framing}:${i}`,
      );
      const pos = roomMidpoint(room);
      const label =
        room.kind === "boss-arena"
          ? `${ctx.theme.displayName} Boss Dais (${mat})`
          : room.kind === "entrance"
            ? `${ctx.theme.displayName} Threshold Marker (${mat})`
            : `${ctx.theme.displayName} Focal Relic (${mat})`;

      landmarks.push({
        id: lmId,
        roomId: room.id,
        floorId: room.floorId,
        kind: framing,
        label,
        position: { x: pos.x, y: pos.y, z: pos.z },
        origin: "invented",
        confidence: 0.3,
        locked: false,
        sourceIds: ["creative:environmental-storytelling"],
      });

      additions.push({
        id: stableSpatialId("add-story", `${lmId}`),
        passId: "environmental-storytelling",
        kind: "story-beat",
        origin: "invented",
        roomId: room.id,
        creativityLevel: ctx.creativityLevel,
        rationale: `Framed '${room.label}' with invented ${framing} landmark crafted in theme material '${mat}'.`,
        metadata: {
          landmarkId: lmId,
          framing,
          materialTag: mat,
          label,
        },
      });
    }

    return { landmarks, additions };
  },
};

export function createDefaultCreativePassRegistry(): CreativePassRegistry {
  const registry = createCreativePassRegistry();
  registry.register(transitionCorridorsPass);
  registry.register(sideAlcovesPass);
  registry.register(themePropClustersPass);
  registry.register(atmosphereLightingPass);
  registry.register(encounterPacingPass);
  registry.register(environmentalStorytellingPass);
  return registry;
}

export function enhanceDungeonCreatively(
  input: CreativeEnhancementInput,
): CreativeEnhancementReport {
  if (!THEME_IDS.includes(input.themeId)) {
    throw new Error(`Unknown themeId '${String(input.themeId)}'.`);
  }
  if (!CREATIVITY_LEVELS.includes(input.creativityLevel)) {
    throw new Error(`Unknown creativityLevel '${String(input.creativityLevel)}'.`);
  }
  if (!Number.isFinite(input.seed)) {
    throw new Error(`Creative enhancement seed must be a finite number.`);
  }

  const theme = getTheme(input.themeId);
  const registry = input.registry ?? createDefaultCreativePassRegistry();
  const baseSnapshot = cloneGraph(input.baseGraph);
  const baseGraphDigest = graphDigest(baseSnapshot);

  const baseRoomIds = new Set(baseSnapshot.rooms.map((r) => r.id));
  const basePortalIds = new Set(baseSnapshot.portals.map((p) => p.id));
  const baseLandmarkIds = new Set(baseSnapshot.landmarks.map((l) => l.id));

  const explicitLocks = new Set(input.lockedRoomIds ?? []);
  const lockedRoomIds = new Set<string>();
  for (const room of baseSnapshot.rooms) {
    if (room.locked || explicitLocks.has(room.id)) {
      lockedRoomIds.add(room.id);
    }
  }
  const lockedRoomIdsPreserved = [...lockedRoomIds].sort();

  const warnings: string[] = [];
  const registeredPasses = registry.list();
  const registeredIds = new Set(registeredPasses.map((p) => p.id));

  let enabledSet: Set<string> | undefined;
  if (input.enabledPasses !== undefined) {
    enabledSet = new Set<string>();
    for (const id of input.enabledPasses) {
      if (!registeredIds.has(id)) {
        warnings.push(`Unknown pass id '${id}' in enabledPasses was ignored.`);
      } else {
        enabledSet.add(id);
      }
    }
  }

  const disabledSet = new Set<string>();
  if (input.disabledPasses !== undefined) {
    for (const id of input.disabledPasses) {
      if (!registeredIds.has(id)) {
        warnings.push(`Unknown pass id '${id}' in disabledPasses was ignored.`);
      } else {
        disabledSet.add(id);
      }
    }
  }

  const workingRooms: SpatialRoom[] = [...baseSnapshot.rooms];
  const workingPortals: SpatialPortal[] = [...baseSnapshot.portals];
  const workingLandmarks: SpatialLandmark[] = [...baseSnapshot.landmarks];
  const seenRoomIds = new Set(baseRoomIds);
  const seenPortalIds = new Set(basePortalIds);
  const seenLandmarkIds = new Set(baseLandmarkIds);

  const additions: CreativeAddition[] = [];
  const passesApplied: string[] = [];

  for (const pass of registeredPasses) {
    const shouldRun =
      enabledSet !== undefined ? enabledSet.has(pass.id) : pass.defaultEnabled;
    if (!shouldRun || disabledSet.has(pass.id)) {
      continue;
    }

    const currentGraph: SpatialGraph = {
      ...cloneGraph(baseSnapshot),
      rooms: structuredClone(workingRooms),
      portals: structuredClone(workingPortals),
      landmarks: structuredClone(workingLandmarks),
    };

    const nextDraw = (rule: string, ordinal: number, purpose: string): (() => number) =>
      stream(input.seed, 0, `creative:${pass.id}`, rule, 0, 0, ordinal, purpose);

    const pickInt = (
      rule: string,
      ordinal: number,
      purpose: string,
      n: number,
    ): number => bounded(nextDraw(rule, ordinal, purpose), n, 64);

    const result = pass.apply({
      graph: currentGraph,
      baseGraph: cloneGraph(baseSnapshot),
      theme,
      themeId: input.themeId,
      seed: input.seed,
      creativityLevel: input.creativityLevel,
      lockedRoomIds,
      baseRoomIds,
      nextDraw,
      pickInt,
    });

    if (result.warnings !== undefined) {
      warnings.push(...result.warnings);
    }

    if (result.rooms !== undefined) {
      for (const room of result.rooms) {
        if (baseRoomIds.has(room.id) || seenRoomIds.has(room.id)) {
          throw new Error(
            `Creative pass '${pass.id}' attempted to overwrite existing room '${room.id}'.`,
          );
        }
        if (room.origin !== "invented") {
          throw new Error(
            `Creative pass '${pass.id}' emitted room '${room.id}' with origin '${room.origin}'; all creative additions must be 'invented'.`,
          );
        }
        workingRooms.push(structuredClone({ ...room, origin: "invented", locked: false }));
        seenRoomIds.add(room.id);
      }
    }

    if (result.portals !== undefined) {
      for (const portal of result.portals) {
        if (basePortalIds.has(portal.id) || seenPortalIds.has(portal.id)) {
          throw new Error(
            `Creative pass '${pass.id}' attempted to overwrite existing portal '${portal.id}'.`,
          );
        }
        if (portal.origin !== "invented") {
          throw new Error(
            `Creative pass '${pass.id}' emitted portal '${portal.id}' with origin '${portal.origin}'; all creative additions must be 'invented'.`,
          );
        }
        workingPortals.push(
          structuredClone({ ...portal, origin: "invented", locked: false }),
        );
        seenPortalIds.add(portal.id);
      }
    }

    if (result.landmarks !== undefined) {
      for (const lm of result.landmarks) {
        if (baseLandmarkIds.has(lm.id) || seenLandmarkIds.has(lm.id)) {
          throw new Error(
            `Creative pass '${pass.id}' attempted to overwrite existing landmark '${lm.id}'.`,
          );
        }
        if (lm.origin !== "invented") {
          throw new Error(
            `Creative pass '${pass.id}' emitted landmark '${lm.id}' with origin '${lm.origin}'; all creative additions must be 'invented'.`,
          );
        }
        workingLandmarks.push(
          structuredClone({ ...lm, origin: "invented", locked: false }),
        );
        seenLandmarkIds.add(lm.id);
      }
    }

    for (const addition of result.additions) {
      if (addition.origin !== "invented") {
        throw new Error(
          `Creative pass '${pass.id}' emitted addition '${addition.id}' with origin '${addition.origin}'; must be 'invented'.`,
        );
      }
      if (addition.rationale.trim().length === 0) {
        throw new Error(
          `Creative pass '${pass.id}' emitted addition '${addition.id}' without a rationale.`,
        );
      }
      additions.push(structuredClone(addition));
    }

    passesApplied.push(pass.id);
  }

  const enhancedGraph: SpatialGraph = {
    ...baseSnapshot,
    rooms: workingRooms,
    portals: workingPortals,
    landmarks: workingLandmarks,
  };

  return {
    baseGraphDigest,
    enhancedGraphDigest: graphDigest(enhancedGraph),
    themeId: input.themeId,
    seed: input.seed,
    creativityLevel: input.creativityLevel,
    passesApplied,
    lockedRoomIdsPreserved,
    enhancedGraph,
    additions,
    inventedCount: additions.length,
    warnings,
  };
}
