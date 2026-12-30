import { bounded, stream } from "../core/prng.ts";
import {
  stableSpatialId,
  type RoomKind,
  type SpatialFloor,
  type SpatialGraph,
  type SpatialLandmark,
  type SpatialPortal,
  type SpatialRoom,
  type VerticalLink,
  type VerticalLinkKind,
} from "./spatial-graph.ts";

export interface GraphDungeonOptions {
  readonly seed: number;
  readonly mapId?: number;
  readonly mapName?: string;
  readonly floorId?: string;
  readonly floorElevationYards?: number;
  readonly mainPathLength?: number;
  readonly branchingWings?: number;
  readonly wingLength?: number;
  readonly includeLoops?: boolean;
  readonly includeSecrets?: boolean;
  readonly includeBossWing?: boolean;
  readonly includeSafeArea?: boolean;
  readonly lockedRooms?: readonly SpatialRoom[];
}

export interface BspDungeonOptions {
  readonly seed: number;
  readonly mapId?: number;
  readonly mapName?: string;
  readonly floorId?: string;
  readonly floorElevationYards?: number;
  readonly widthYards?: number;
  readonly lengthYards?: number;
  readonly minLeafSizeYards?: number;
  readonly maxDepth?: number;
  readonly doorwayWidthYards?: number;
  readonly doorwayHeightYards?: number;
  readonly lockedRooms?: readonly SpatialRoom[];
}

export interface BspRoomRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly kind: RoomKind;
}

export interface CaveAutomataOptions {
  readonly seed: number;
  readonly mapId?: number;
  readonly width: number;
  readonly height: number;
  readonly fillProbabilityPercent?: number;
  readonly steps?: number;
  readonly birthLimit?: number;
  readonly survivalLimit?: number;
}

export interface CaveGridResult {
  readonly width: number;
  readonly height: number;
  readonly grid: readonly (readonly boolean[])[];
  readonly walkableCells: number;
  readonly largestRegionCells: number;
  readonly borderSealed: boolean;
}

export interface MultiFloorLinkOptions {
  readonly seed: number;
  readonly mapId?: number;
  readonly preferredLinkKind?: VerticalLinkKind;
  readonly includeShortcut?: boolean;
  readonly minWidthYards?: number;
  readonly minHeightYards?: number;
}

export interface SemanticTopologyReport {
  readonly valid: boolean;
  readonly hasEntrance: boolean;
  readonly hasProgression: boolean;
  readonly hasBoss: boolean;
  readonly hasChest: boolean;
  readonly hasHazard: boolean;
  readonly missing: readonly string[];
}

function makeRoom(
  id: string,
  floorId: string,
  label: string,
  kind: RoomKind,
  x: number,
  y: number,
  z: number,
  width: number,
  length: number,
  height: number,
  tags: readonly string[] = [],
): SpatialRoom {
  return {
    id,
    floorId,
    label,
    kind,
    bounds: {
      widthYards: { min: width, max: width },
      lengthYards: { min: length, max: length },
      heightYards: { min: height, max: height },
    },
    transform: { origin: { x, y, z }, yawDeg: 0, scale: 1 },
    origin: "invented",
    confidence: 0.7,
    locked: false,
    sourceIds: ["procedural-generator"],
    tags,
  };
}

function makePortal(
  id: string,
  fromRoomId: string,
  toRoomId: string,
  width = 5,
  height = 6,
): SpatialPortal {
  return {
    id,
    fromRoomId,
    toRoomId,
    direction: "east",
    widthYards: { min: width, max: width },
    heightYards: { min: height, max: height },
    bidirectional: true,
    origin: "invented",
    confidence: 0.7,
    locked: false,
    sourceIds: ["procedural-generator"],
  };
}

export function generateGraphDungeon(options: GraphDungeonOptions): SpatialGraph {
  const mapId = options.mapId ?? 9001;
  const floorId = options.floorId ?? "floor-0";
  const z = options.floorElevationYards ?? 0;
  const mainLen = Math.max(3, options.mainPathLength ?? 5);
  const wings = Math.max(0, options.branchingWings ?? 2);
  const wingLen = Math.max(1, options.wingLength ?? 2);
  const draw = stream(options.seed, mapId, "procedural", "graph-dungeon", 0, 0, 0, "layout");

  const floor: SpatialFloor = {
    id: floorId,
    index: 0,
    label: "Ground Floor",
    elevationYards: z,
    heightYards: { min: 6, max: 12 },
    origin: "invented",
    locked: false,
  };

  const rooms: SpatialRoom[] = [];
  const portals: SpatialPortal[] = [];
  const landmarks: SpatialLandmark[] = [];

  for (const locked of options.lockedRooms ?? []) {
    rooms.push(locked);
  }
  const lockedIds = new Set((options.lockedRooms ?? []).map((r) => r.id));

  const mainIds: string[] = [];
  for (let i = 0; i < mainLen; i++) {
    const isEntrance = i === 0;
    const isExit = i === mainLen - 1 && !(options.includeBossWing ?? true);
    const isSafe = (options.includeSafeArea ?? true) && i === 1;
    const isBoss = (options.includeBossWing ?? true) && i === mainLen - 1;
    const kind: RoomKind = isEntrance
      ? "entrance"
      : isBoss
        ? "boss-arena"
        : isExit
          ? "exit"
          : isSafe
            ? "safe-area"
            : i % 2 === 0
              ? "wing-hub"
              : "chamber";
    const id = `main-${i}`;
    mainIds.push(id);
    if (!lockedIds.has(id)) {
      const w = isBoss ? 36 : 16 + bounded(draw, 10, 64);
      const l = isBoss ? 36 : 16 + bounded(draw, 10, 64);
      rooms.push(
        makeRoom(
          id,
          floorId,
          isEntrance ? "Entrance" : isBoss ? "Boss Sanctum" : isSafe ? "Safe Camp" : `Hall ${i}`,
          kind,
          i * 42,
          0,
          z,
          w,
          l,
          isBoss ? 14 : 8,
          isBoss ? ["boss"] : isSafe ? ["safe-area"] : ["progression"],
        ),
      );
    }
    if (i > 0) {
      const prev = mainIds[i - 1]!;
      portals.push(makePortal(stableSpatialId("portal", `${prev}-${id}`), prev, id));
    }
  }

  for (let w = 0; w < wings; w++) {
    const anchorIdx = Math.min(mainIds.length - 2, 1 + bounded(draw, Math.max(1, mainIds.length - 2), 64));
    let prevId = mainIds[anchorIdx]!;
    const side = w % 2 === 0 ? 1 : -1;
    for (let s = 0; s < wingLen; s++) {
      const id = `wing-${w}-${s}`;
      const isLast = s === wingLen - 1;
      if (!lockedIds.has(id)) {
        rooms.push(
          makeRoom(
            id,
            floorId,
            `Wing ${w + 1} Room ${s + 1}`,
            isLast ? "chamber" : "corridor",
            anchorIdx * 42 + s * 28,
            side * (34 + s * 28),
            z,
            14 + bounded(draw, 8, 64),
            14 + bounded(draw, 8, 64),
            8,
            isLast ? ["chest", "hazard"] : ["wing"],
          ),
        );
      }
      portals.push(makePortal(stableSpatialId("portal", `${prevId}-${id}`), prevId, id));
      if (isLast) {
        landmarks.push({
          id: stableSpatialId("lm", `chest-${id}`),
          roomId: id,
          floorId,
          kind: "chest",
          label: `Wing ${w + 1} Chest`,
          position: { x: anchorIdx * 42 + s * 28, y: side * (34 + s * 28), z },
          origin: "invented",
          confidence: 0.7,
          locked: false,
          sourceIds: ["procedural-generator"],
        });
      }
      prevId = id;
    }

    if ((options.includeLoops ?? true) && mainIds.length >= 3) {
      const loopTargetIdx = Math.min(mainIds.length - 1, anchorIdx + 1);
      const targetId = mainIds[loopTargetIdx]!;
      if (targetId !== prevId) {
        portals.push(makePortal(stableSpatialId("portal", `loop-${prevId}-${targetId}`), prevId, targetId));
      }
    }
  }

  if ((options.includeSecrets ?? true) && mainIds.length >= 2) {
    const anchor = mainIds[1]!;
    const secretId = "secret-0";
    if (!lockedIds.has(secretId)) {
      rooms.push(
        makeRoom(secretId, floorId, "Hidden Alcove", "secret", 42, -52, z, 12, 12, 6, ["secret", "chest"]),
      );
    }
    portals.push(makePortal(stableSpatialId("portal", `${anchor}-${secretId}`), anchor, secretId, 4, 5));
  }

  return {
    schemaVersion: 1,
    graphId: stableSpatialId("graph", `proc-graph-${options.seed}`),
    mapName: options.mapName ?? `Procedural Dungeon ${options.seed}`,
    floors: [floor],
    rooms,
    portals,
    verticalLinks: [],
    landmarks,
    encounters: [],
    routeObservations: [],
  };
}

interface BspNode {
  x: number;
  y: number;
  w: number;
  h: number;
  left: BspNode | null;
  right: BspNode | null;
  room: BspRoomRect | null;
}

export function generateBspDungeon(options: BspDungeonOptions): SpatialGraph {
  const mapId = options.mapId ?? 9002;
  const floorId = options.floorId ?? "floor-0";
  const z = options.floorElevationYards ?? 0;
  const totalW = Math.max(40, options.widthYards ?? 160);
  const totalH = Math.max(40, options.lengthYards ?? 160);
  const minLeaf = Math.max(18, options.minLeafSizeYards ?? 32);
  const maxDepth = Math.max(1, options.maxDepth ?? 4);
  const doorW = Math.max(4, options.doorwayWidthYards ?? 5);
  const doorH = Math.max(4.5, options.doorwayHeightYards ?? 6);
  const draw = stream(options.seed, mapId, "procedural", "bsp", 0, 0, 0, "split");

  const split = (node: BspNode, depth: number): void => {
    if (depth >= maxDepth) return;
    const canH = node.h >= minLeaf * 2;
    const canW = node.w >= minLeaf * 2;
    if (!canH && !canW) return;
    const splitHoriz = canH && (!canW || bounded(draw, 2, 64) === 0);
    if (splitHoriz) {
      const span = node.h - minLeaf * 2;
      const cut = minLeaf + (span > 0 ? bounded(draw, span + 1, 64) : 0);
      node.left = { x: node.x, y: node.y, w: node.w, h: cut, left: null, right: null, room: null };
      node.right = { x: node.x, y: node.y + cut, w: node.w, h: node.h - cut, left: null, right: null, room: null };
    } else {
      const span = node.w - minLeaf * 2;
      const cut = minLeaf + (span > 0 ? bounded(draw, span + 1, 64) : 0);
      node.left = { x: node.x, y: node.y, w: cut, h: node.h, left: null, right: null, room: null };
      node.right = { x: node.x + cut, y: node.y, w: node.w - cut, h: node.h, left: null, right: null, room: null };
    }
    split(node.left, depth + 1);
    split(node.right, depth + 1);
  };

  const root: BspNode = { x: 0, y: 0, w: totalW, h: totalH, left: null, right: null, room: null };
  split(root, 0);

  const leaves: BspRoomRect[] = [];
  const collectLeaves = (node: BspNode): void => {
    if (node.left === null && node.right === null) {
      const pad = 2;
      const rw = Math.max(8, node.w - pad * 2 - bounded(draw, Math.max(1, Math.floor(node.w / 4)), 64));
      const rh = Math.max(8, node.h - pad * 2 - bounded(draw, Math.max(1, Math.floor(node.h / 4)), 64));
      const rx = node.x + pad;
      const ry = node.y + pad;
      const id = `bsp-room-${leaves.length}`;
      const rect: BspRoomRect = { id, x: rx, y: ry, w: rw, h: rh, kind: "chamber" };
      node.room = rect;
      leaves.push(rect);
      return;
    }
    if (node.left !== null) collectLeaves(node.left);
    if (node.right !== null) collectLeaves(node.right);
  };
  collectLeaves(root);

  const portals: SpatialPortal[] = [];
  const getAnyRoom = (node: BspNode): BspRoomRect => {
    if (node.room !== null) return node.room;
    if (node.left !== null) return getAnyRoom(node.left);
    return getAnyRoom(node.right!);
  };
  const connectTree = (node: BspNode): void => {
    if (node.left === null || node.right === null) return;
    connectTree(node.left);
    connectTree(node.right);
    const a = getAnyRoom(node.left);
    const b = getAnyRoom(node.right);
    portals.push(makePortal(stableSpatialId("portal", `${a.id}-${b.id}`), a.id, b.id, doorW, doorH));
  };
  connectTree(root);

  const lockedIds = new Set((options.lockedRooms ?? []).map((r) => r.id));
  const rooms: SpatialRoom[] = [...(options.lockedRooms ?? [])];
  for (let i = 0; i < leaves.length; i++) {
    const leaf = leaves[i]!;
    if (lockedIds.has(leaf.id)) continue;
    const isEntrance = i === 0;
    const isBoss = i === leaves.length - 1 && leaves.length >= 2;
    const kind: RoomKind = isEntrance ? "entrance" : isBoss ? "boss-arena" : "chamber";
    rooms.push(
      makeRoom(
        leaf.id,
        floorId,
        isEntrance ? "BSP Entrance" : isBoss ? "BSP Boss Arena" : `BSP Room ${i}`,
        kind,
        leaf.x + leaf.w / 2,
        leaf.y + leaf.h / 2,
        z,
        leaf.w,
        leaf.h,
        isBoss ? 12 : 8,
        isBoss ? ["boss"] : i === 1 ? ["chest"] : ["progression"],
      ),
    );
  }

  return {
    schemaVersion: 1,
    graphId: stableSpatialId("graph", `bsp-${options.seed}`),
    mapName: options.mapName ?? `BSP Dungeon ${options.seed}`,
    floors: [
      {
        id: floorId,
        index: 0,
        label: "BSP Floor 0",
        elevationYards: z,
        heightYards: { min: 6, max: 12 },
        origin: "invented",
        locked: false,
      },
    ],
    rooms,
    portals,
    verticalLinks: [],
    landmarks: [],
    encounters: [],
    routeObservations: [],
  };
}

export function generateCaveAutomata(options: CaveAutomataOptions): CaveGridResult {
  const mapId = options.mapId ?? 9003;
  const w = Math.max(8, options.width);
  const h = Math.max(8, options.height);
  const fillPct = Math.min(90, Math.max(10, options.fillProbabilityPercent ?? 45));
  const steps = Math.max(0, options.steps ?? 4);
  const birthLimit = options.birthLimit ?? 5;
  const survivalLimit = options.survivalLimit ?? 4;
  const draw = stream(options.seed, mapId, "procedural", "ca-cave", 0, 0, 0, "cells");

  // true = solid wall, false = walkable cave floor
  let grid: boolean[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return true;
      return bounded(draw, 100, 64) < fillPct;
    }),
  );

  for (let s = 0; s < steps; s++) {
    const next: boolean[][] = Array.from({ length: h }, () =>
      Array.from({ length: w }, () => true),
    );
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let solidNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (grid[y + dy]![x + dx]!) solidNeighbors++;
          }
        }
        next[y]![x] = grid[y]![x]!
          ? solidNeighbors >= survivalLimit
          : solidNeighbors >= birthLimit;
      }
    }
    grid = next;
  }

  // Flood-fill to extract largest connected walkable region
  const visited: boolean[][] = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => false),
  );
  let bestRegion: [number, number][] = [];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[y]![x]! || visited[y]![x]!) continue;
      const region: [number, number][] = [];
      const queue: [number, number][] = [[x, y]];
      visited[y]![x] = true;
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        region.push([cx, cy]);
        const dirs: readonly [number, number][] = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (
            nx > 0 &&
            ny > 0 &&
            nx < w - 1 &&
            ny < h - 1 &&
            !grid[ny]![nx]! &&
            !visited[ny]![nx]!
          ) {
            visited[ny]![nx] = true;
            queue.push([nx, ny]);
          }
        }
      }
      if (region.length > bestRegion.length) {
        bestRegion = region;
      }
    }
  }

  const finalGrid: boolean[][] = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => true),
  );
  for (const [rx, ry] of bestRegion) {
    finalGrid[ry]![rx] = false;
  }

  let borderSealed = true;
  for (let x = 0; x < w; x++) {
    if (!finalGrid[0]![x]! || !finalGrid[h - 1]![x]!) borderSealed = false;
  }
  for (let y = 0; y < h; y++) {
    if (!finalGrid[y]![0]! || !finalGrid[y]![w - 1]!) borderSealed = false;
  }

  return {
    width: w,
    height: h,
    grid: finalGrid,
    walkableCells: bestRegion.length,
    largestRegionCells: bestRegion.length,
    borderSealed,
  };
}

export function linkMultiFloor(
  floorGraphs: readonly SpatialGraph[],
  options: MultiFloorLinkOptions,
): SpatialGraph {
  const linkKind = options.preferredLinkKind ?? "stairs";
  const minW = Math.max(4, options.minWidthYards ?? 5);
  const minH = Math.max(4.5, options.minHeightYards ?? 6);
  const sorted = [...floorGraphs].sort((a, b) => {
    const ae = a.floors[0]?.elevationYards ?? 0;
    const be = b.floors[0]?.elevationYards ?? 0;
    return ae - be;
  });

  const floors: SpatialFloor[] = [];
  const rooms: SpatialRoom[] = [];
  const portals: SpatialPortal[] = [];
  const verticalLinks: VerticalLink[] = [];
  const landmarks: SpatialLandmark[] = [];
  const encounters = sorted.flatMap((g) => g.encounters);
  const routeObservations = sorted.flatMap((g) => g.routeObservations);

  for (const g of sorted) {
    floors.push(...g.floors);
    rooms.push(...g.rooms);
    portals.push(...g.portals);
    verticalLinks.push(...g.verticalLinks);
    landmarks.push(...g.landmarks);
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const lower = sorted[i]!;
    const upper = sorted[i + 1]!;
    const lowerFloor = lower.floors[0];
    const upperFloor = upper.floors[0];
    const fromRoom = lower.rooms[lower.rooms.length - 1];
    const toRoom = upper.rooms[0];
    if (
      lowerFloor === undefined ||
      upperFloor === undefined ||
      fromRoom === undefined ||
      toRoom === undefined
    ) {
      continue;
    }
    const delta = upperFloor.elevationYards - lowerFloor.elevationYards;
    const run = linkKind === "elevator" ? 4 : Math.max(10, Math.abs(delta) * 2);
    verticalLinks.push({
      id: stableSpatialId("vlink", `${fromRoom.id}-${toRoom.id}`),
      kind: linkKind,
      fromRoomId: fromRoom.id,
      toRoomId: toRoom.id,
      fromFloorId: lowerFloor.id,
      toFloorId: upperFloor.id,
      elevationDeltaYards: delta,
      widthYards: minW,
      heightYards: minH,
      runYards: run,
      origin: "invented",
      confidence: 0.75,
      locked: false,
      sourceIds: ["multi-floor-linker"],
    });
  }

  if ((options.includeShortcut ?? false) && sorted.length >= 3) {
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const firstFloor = first.floors[0];
    const lastFloor = last.floors[0];
    const fromRoom = first.rooms[0];
    const toRoom = last.rooms[last.rooms.length - 1];
    if (
      firstFloor !== undefined &&
      lastFloor !== undefined &&
      fromRoom !== undefined &&
      toRoom !== undefined
    ) {
      verticalLinks.push({
        id: stableSpatialId("vlink", `shortcut-${fromRoom.id}-${toRoom.id}`),
        kind: "elevator",
        fromRoomId: fromRoom.id,
        toRoomId: toRoom.id,
        fromFloorId: firstFloor.id,
        toFloorId: lastFloor.id,
        elevationDeltaYards: lastFloor.elevationYards - firstFloor.elevationYards,
        widthYards: minW,
        heightYards: minH,
        runYards: 4,
        origin: "invented",
        confidence: 0.65,
        locked: false,
        sourceIds: ["multi-floor-linker-shortcut"],
      });
    }
  }

  return {
    schemaVersion: 1,
    graphId: stableSpatialId("graph", `multifloor-${options.seed}-${sorted.length}`),
    mapName: `Multi-Floor Dungeon (${sorted.length} floors)`,
    floors,
    rooms,
    portals,
    verticalLinks,
    landmarks,
    encounters,
    routeObservations,
  };
}

export function validateSemanticTopology(graph: SpatialGraph): SemanticTopologyReport {
  const hasEntrance = graph.rooms.some((r) => r.kind === "entrance");
  const hasProgression = graph.rooms.some(
    (r) => r.tags.includes("progression") || r.kind === "chamber" || r.kind === "corridor",
  );
  const hasBoss =
    graph.rooms.some((r) => r.kind === "boss-arena" || r.tags.includes("boss")) ||
    graph.encounters.some((e) => e.role === "boss");
  const hasChest =
    graph.rooms.some((r) => r.tags.includes("chest")) ||
    graph.landmarks.some((l) => l.kind === "chest");
  const hasHazard =
    graph.rooms.some((r) => r.tags.includes("hazard")) ||
    graph.encounters.some((e) => e.role === "hazard");

  const missing: string[] = [];
  if (!hasEntrance) missing.push("entrance");
  if (!hasProgression) missing.push("progression");
  if (!hasBoss) missing.push("boss");
  if (!hasChest) missing.push("chest");
  if (!hasHazard) missing.push("hazard");

  return {
    valid: missing.length === 0,
    hasEntrance,
    hasProgression,
    hasBoss,
    hasChest,
    hasHazard,
    missing,
  };
}
