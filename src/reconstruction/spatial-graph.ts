import { canonical, sha256 } from "../core/hash.ts";
import type { J } from "../core/types.ts";

export type SpatialOrigin = "observed" | "inferred" | "invented" | "unknown";

export type RoomKind =
  | "entrance"
  | "exit"
  | "corridor"
  | "chamber"
  | "boss-arena"
  | "safe-area"
  | "secret"
  | "transition"
  | "wing-hub"
  | "cave";

export type VerticalLinkKind = "stairs" | "ramp" | "bridge" | "elevator";

export type CardinalDirection =
  | "north"
  | "south"
  | "east"
  | "west"
  | "up"
  | "down"
  | "unknown";

export interface DimensionRange {
  readonly min: number;
  readonly max: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Transform3D {
  readonly origin: Vec3;
  readonly yawDeg: number;
  readonly scale: number;
}

export interface SpatialFloor {
  readonly id: string;
  readonly index: number;
  readonly label: string;
  readonly elevationYards: number;
  readonly heightYards: DimensionRange;
  readonly origin: SpatialOrigin;
  readonly locked: boolean;
}

export interface SpatialRoom {
  readonly id: string;
  readonly floorId: string;
  readonly label: string;
  readonly kind: RoomKind;
  readonly bounds: {
    readonly widthYards: DimensionRange;
    readonly lengthYards: DimensionRange;
    readonly heightYards: DimensionRange;
  };
  readonly transform: Transform3D;
  readonly origin: SpatialOrigin;
  readonly confidence: number;
  readonly locked: boolean;
  readonly sourceIds: readonly string[];
  readonly tags: readonly string[];
}

export interface SpatialPortal {
  readonly id: string;
  readonly fromRoomId: string;
  readonly toRoomId: string;
  readonly direction: CardinalDirection;
  readonly widthYards: DimensionRange;
  readonly heightYards: DimensionRange;
  readonly bidirectional: boolean;
  readonly origin: SpatialOrigin;
  readonly confidence: number;
  readonly locked: boolean;
  readonly sourceIds: readonly string[];
}

export interface VerticalLink {
  readonly id: string;
  readonly kind: VerticalLinkKind;
  readonly fromRoomId: string;
  readonly toRoomId: string;
  readonly fromFloorId: string;
  readonly toFloorId: string;
  readonly elevationDeltaYards: number;
  readonly widthYards: number;
  readonly heightYards: number;
  readonly runYards: number;
  readonly origin: SpatialOrigin;
  readonly confidence: number;
  readonly locked: boolean;
  readonly sourceIds: readonly string[];
}

export interface SpatialLandmark {
  readonly id: string;
  readonly roomId: string;
  readonly floorId: string;
  readonly kind: string;
  readonly label: string;
  readonly position: Vec3;
  readonly origin: SpatialOrigin;
  readonly confidence: number;
  readonly locked: boolean;
  readonly sourceIds: readonly string[];
}

export interface SpatialEncounterRef {
  readonly id: string;
  readonly roomId: string;
  readonly encounterId: string;
  readonly role: "boss" | "mini-boss" | "event" | "trash-pack" | "hazard";
  readonly origin: SpatialOrigin;
  readonly confidence: number;
  readonly locked: boolean;
  readonly sourceIds: readonly string[];
}

export interface RouteObservation {
  readonly id: string;
  readonly sourceId: string;
  readonly orderedRoomIds: readonly string[];
  readonly timestampStartMs?: number;
  readonly timestampEndMs?: number;
  readonly confidence: number;
  readonly notes?: string;
}

export interface SpatialGraph {
  readonly schemaVersion: 1;
  readonly graphId: string;
  readonly mapName: string;
  readonly floors: readonly SpatialFloor[];
  readonly rooms: readonly SpatialRoom[];
  readonly portals: readonly SpatialPortal[];
  readonly verticalLinks: readonly VerticalLink[];
  readonly landmarks: readonly SpatialLandmark[];
  readonly encounters: readonly SpatialEncounterRef[];
  readonly routeObservations: readonly RouteObservation[];
}

export interface SpatialGraphIssue {
  readonly code:
    | "MISSING_ENTRANCE"
    | "DISCONNECTED_ROOM"
    | "UNREACHABLE_BOSS"
    | "UNREACHABLE_EXIT"
    | "DANGLING_PORTAL"
    | "DOORWAY_TOO_NARROW"
    | "DOORWAY_TOO_LOW"
    | "INVALID_DIMENSION_RANGE"
    | "INVALID_VERTICAL_LINK"
    | "DUPLICATE_LANDMARK"
    | "CYCLE_DETECTED";
  readonly severity: "error" | "warning" | "info";
  readonly message: string;
  readonly targetIds: readonly string[];
}

export interface SpatialValidationOptions {
  readonly minDoorwayWidthYards?: number;
  readonly minDoorwayHeightYards?: number;
  readonly maxStairSlope?: number;
  readonly maxRampSlope?: number;
  readonly landmarkMergeDistanceYards?: number;
}

export interface SpatialValidationReport {
  readonly valid: boolean;
  readonly issues: readonly SpatialGraphIssue[];
  readonly reachableRoomIds: readonly string[];
  readonly unreachableRoomIds: readonly string[];
  readonly unreachableBossRoomIds: readonly string[];
  readonly exitReachable: boolean;
  readonly cycles: readonly (readonly string[])[];
  readonly duplicateLandmarkPairs: readonly (readonly [string, string])[];
}

export interface EntityDiff<T> {
  readonly added: readonly T[];
  readonly removed: readonly T[];
  readonly modified: readonly { readonly before: T; readonly after: T }[];
  readonly unchangedIds: readonly string[];
  readonly lockedPreservedIds: readonly string[];
}

export interface SpatialGraphDiff {
  readonly floors: EntityDiff<SpatialFloor>;
  readonly rooms: EntityDiff<SpatialRoom>;
  readonly portals: EntityDiff<SpatialPortal>;
  readonly verticalLinks: EntityDiff<VerticalLink>;
  readonly landmarks: EntityDiff<SpatialLandmark>;
  readonly encounters: EntityDiff<SpatialEncounterRef>;
}

export interface MergeResult {
  readonly graph: SpatialGraph;
  readonly diff: SpatialGraphDiff;
  readonly preservedLockedIds: readonly string[];
}

export function stableSpatialId(prefix: string, key: string): string {
  const digest = sha256(canonical([prefix, key]));
  return `${prefix}-${digest.slice(0, 12)}`;
}

export function buildAdjacencyMap(graph: SpatialGraph): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const room of graph.rooms) {
    adj.set(room.id, new Set<string>());
  }
  for (const portal of graph.portals) {
    const fromSet = adj.get(portal.fromRoomId);
    const toSet = adj.get(portal.toRoomId);
    if (fromSet !== undefined && toSet !== undefined) {
      fromSet.add(portal.toRoomId);
      if (portal.bidirectional) {
        toSet.add(portal.fromRoomId);
      }
    }
  }
  for (const link of graph.verticalLinks) {
    const fromSet = adj.get(link.fromRoomId);
    const toSet = adj.get(link.toRoomId);
    if (fromSet !== undefined && toSet !== undefined) {
      fromSet.add(link.toRoomId);
      toSet.add(link.fromRoomId);
    }
  }
  return adj;
}

function bfsReachable(
  startIds: readonly string[],
  adj: ReadonlyMap<string, ReadonlySet<string>>,
): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const id of startIds) {
    if (!visited.has(id) && adj.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = adj.get(current);
    if (neighbors === undefined) continue;
    const sorted = [...neighbors].sort();
    for (const next of sorted) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

function detectCycles(
  adj: ReadonlyMap<string, ReadonlySet<string>>,
): string[][] {
  const visited = new Set<string>();
  const stack: string[] = [];
  const inStack = new Set<string>();
  const seenKeys = new Set<string>();
  const cycles: string[][] = [];

  const roomIds = [...adj.keys()].sort();

  const dfs = (node: string, parent: string | null): void => {
    visited.add(node);
    inStack.add(node);
    stack.push(node);

    const neighbors = [...(adj.get(node) ?? [])].sort();
    for (const next of neighbors) {
      if (next === parent) continue;
      if (!visited.has(next)) {
        dfs(next, node);
      } else if (inStack.has(next)) {
        const idx = stack.indexOf(next);
        if (idx !== -1) {
          const cycle = stack.slice(idx);
          const key = [...cycle].sort().join("|");
          if (!seenKeys.has(key) && cycle.length >= 3) {
            seenKeys.add(key);
            cycles.push(cycle);
          }
        }
      }
    }

    stack.pop();
    inStack.delete(node);
  };

  for (const id of roomIds) {
    if (!visited.has(id)) {
      dfs(id, null);
    }
  }
  return cycles;
}

function dist3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replaceAll(/\s+/g, " ");
}

export function validateSpatialGraph(
  graph: SpatialGraph,
  options: SpatialValidationOptions = {},
): SpatialValidationReport {
  const minDoorWidth = options.minDoorwayWidthYards ?? 4.0;
  const minDoorHeight = options.minDoorwayHeightYards ?? 4.5;
  const maxStairSlope = options.maxStairSlope ?? 1.25;
  const maxRampSlope = options.maxRampSlope ?? 0.75;
  const mergeDist = options.landmarkMergeDistanceYards ?? 5.0;

  const issues: SpatialGraphIssue[] = [];
  const roomIds = new Set(graph.rooms.map((r) => r.id));
  const floorIds = new Set(graph.floors.map((f) => f.id));

  for (const portal of graph.portals) {
    if (!roomIds.has(portal.fromRoomId) || !roomIds.has(portal.toRoomId)) {
      issues.push({
        code: "DANGLING_PORTAL",
        severity: "error",
        message: `Portal ${portal.id} references missing room endpoint.`,
        targetIds: [portal.id, portal.fromRoomId, portal.toRoomId],
      });
    }
    if (portal.widthYards.min > portal.widthYards.max) {
      issues.push({
        code: "INVALID_DIMENSION_RANGE",
        severity: "error",
        message: `Portal ${portal.id} widthYards range is inverted (${portal.widthYards.min} > ${portal.widthYards.max}).`,
        targetIds: [portal.id],
      });
    }
    if (portal.heightYards.min > portal.heightYards.max) {
      issues.push({
        code: "INVALID_DIMENSION_RANGE",
        severity: "error",
        message: `Portal ${portal.id} heightYards range is inverted (${portal.heightYards.min} > ${portal.heightYards.max}).`,
        targetIds: [portal.id],
      });
    }
    if (portal.widthYards.min < minDoorWidth) {
      issues.push({
        code: "DOORWAY_TOO_NARROW",
        severity: "error",
        message: `Portal ${portal.id} min width ${portal.widthYards.min}y is below required ${minDoorWidth}y.`,
        targetIds: [portal.id],
      });
    }
    if (portal.heightYards.min < minDoorHeight) {
      issues.push({
        code: "DOORWAY_TOO_LOW",
        severity: "error",
        message: `Portal ${portal.id} min height ${portal.heightYards.min}y is below required ${minDoorHeight}y.`,
        targetIds: [portal.id],
      });
    }
  }

  for (const room of graph.rooms) {
    const dimEntries: readonly [string, DimensionRange][] = [
      ["widthYards", room.bounds.widthYards],
      ["lengthYards", room.bounds.lengthYards],
      ["heightYards", room.bounds.heightYards],
    ];
    for (const [field, range] of dimEntries) {
      if (range.min > range.max) {
        issues.push({
          code: "INVALID_DIMENSION_RANGE",
          severity: "error",
          message: `Room ${room.id} ${field} range is inverted (${range.min} > ${range.max}).`,
          targetIds: [room.id],
        });
      }
    }
  }

  for (const link of graph.verticalLinks) {
    if (
      !roomIds.has(link.fromRoomId) ||
      !roomIds.has(link.toRoomId) ||
      !floorIds.has(link.fromFloorId) ||
      !floorIds.has(link.toFloorId)
    ) {
      issues.push({
        code: "INVALID_VERTICAL_LINK",
        severity: "error",
        message: `Vertical link ${link.id} references a missing room or floor.`,
        targetIds: [link.id],
      });
      continue;
    }
    if (link.widthYards < minDoorWidth || link.heightYards < minDoorHeight) {
      issues.push({
        code: "INVALID_VERTICAL_LINK",
        severity: "error",
        message: `Vertical link ${link.id} clearance (${link.widthYards}x${link.heightYards}y) is below minimum (${minDoorWidth}x${minDoorHeight}y).`,
        targetIds: [link.id],
      });
    }
    const absDelta = Math.abs(link.elevationDeltaYards);
    if (link.kind === "elevator" && absDelta === 0) {
      issues.push({
        code: "INVALID_VERTICAL_LINK",
        severity: "warning",
        message: `Elevator ${link.id} has zero elevation delta.`,
        targetIds: [link.id],
      });
    }
    if ((link.kind === "stairs" || link.kind === "ramp") && link.runYards <= 0) {
      issues.push({
        code: "INVALID_VERTICAL_LINK",
        severity: "error",
        message: `${link.kind} link ${link.id} must have positive horizontal run.`,
        targetIds: [link.id],
      });
    } else if (link.kind === "stairs" && absDelta / link.runYards > maxStairSlope) {
      issues.push({
        code: "INVALID_VERTICAL_LINK",
        severity: "warning",
        message: `Stairs ${link.id} slope ${(absDelta / link.runYards).toFixed(2)} exceeds ${maxStairSlope}.`,
        targetIds: [link.id],
      });
    } else if (link.kind === "ramp" && absDelta / link.runYards > maxRampSlope) {
      issues.push({
        code: "INVALID_VERTICAL_LINK",
        severity: "warning",
        message: `Ramp ${link.id} slope ${(absDelta / link.runYards).toFixed(2)} exceeds ${maxRampSlope}.`,
        targetIds: [link.id],
      });
    }
  }

  const entranceIds = graph.rooms
    .filter((r) => r.kind === "entrance")
    .map((r) => r.id)
    .sort();
  if (entranceIds.length === 0) {
    issues.push({
      code: "MISSING_ENTRANCE",
      severity: "error",
      message: "Spatial graph has no entrance room.",
      targetIds: [],
    });
  }

  const adj = buildAdjacencyMap(graph);
  const reachable = bfsReachable(entranceIds, adj);
  const reachableRoomIds = [...reachable].sort();
  const unreachableRoomIds = graph.rooms
    .map((r) => r.id)
    .filter((id) => !reachable.has(id))
    .sort();

  for (const roomId of unreachableRoomIds) {
    issues.push({
      code: "DISCONNECTED_ROOM",
      severity: "error",
      message: `Room ${roomId} is not reachable from any entrance.`,
      targetIds: [roomId],
    });
  }

  const bossRoomIds = new Set<string>();
  for (const room of graph.rooms) {
    if (room.kind === "boss-arena") bossRoomIds.add(room.id);
  }
  for (const enc of graph.encounters) {
    if (enc.role === "boss") bossRoomIds.add(enc.roomId);
  }
  const unreachableBossRoomIds = [...bossRoomIds]
    .filter((id) => !reachable.has(id))
    .sort();
  for (const roomId of unreachableBossRoomIds) {
    issues.push({
      code: "UNREACHABLE_BOSS",
      severity: "error",
      message: `Boss room ${roomId} is not reachable from any entrance.`,
      targetIds: [roomId],
    });
  }

  const exitRooms = graph.rooms.filter((r) => r.kind === "exit");
  const exitReachable =
    exitRooms.length === 0
      ? reachableRoomIds.length > 0
      : exitRooms.some((r) => reachable.has(r.id));
  if (exitRooms.length > 0 && !exitReachable) {
    issues.push({
      code: "UNREACHABLE_EXIT",
      severity: "error",
      message: "No exit room is reachable from any entrance.",
      targetIds: exitRooms.map((r) => r.id),
    });
  }

  const cycles = detectCycles(adj);
  for (const cycle of cycles) {
    issues.push({
      code: "CYCLE_DETECTED",
      severity: "info",
      message: `Loop detected involving rooms: ${cycle.join(" -> ")}.`,
      targetIds: cycle,
    });
  }

  const duplicateLandmarkPairs: [string, string][] = [];
  const sortedLandmarks = [...graph.landmarks].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  for (let i = 0; i < sortedLandmarks.length; i++) {
    const a = sortedLandmarks[i]!;
    for (let j = i + 1; j < sortedLandmarks.length; j++) {
      const b = sortedLandmarks[j]!;
      if (
        a.floorId === b.floorId &&
        normalizeLabel(a.kind) === normalizeLabel(b.kind) &&
        normalizeLabel(a.label) === normalizeLabel(b.label) &&
        dist3(a.position, b.position) <= mergeDist
      ) {
        duplicateLandmarkPairs.push([a.id, b.id]);
        issues.push({
          code: "DUPLICATE_LANDMARK",
          severity: "warning",
          message: `Duplicate landmarks ${a.id} and ${b.id} (${a.label}) within ${mergeDist}y on floor ${a.floorId}.`,
          targetIds: [a.id, b.id],
        });
      }
    }
  }

  const hasError = issues.some((i) => i.severity === "error");
  return {
    valid: !hasError,
    issues,
    reachableRoomIds,
    unreachableRoomIds,
    unreachableBossRoomIds,
    exitReachable,
    cycles,
    duplicateLandmarkPairs,
  };
}

export function deduplicateLandmarks(
  graph: SpatialGraph,
  distanceThresholdYards = 5.0,
): { readonly graph: SpatialGraph; readonly mergedCount: number } {
  const sorted = [...graph.landmarks].sort((a, b) => {
    if (a.locked !== b.locked) return a.locked ? -1 : 1;
    if (a.confidence !== b.confidence) return b.confidence - a.confidence;
    return a.id.localeCompare(b.id);
  });

  const kept: SpatialLandmark[] = [];
  let mergedCount = 0;

  for (const lm of sorted) {
    const dupIdx = kept.findIndex(
      (k) =>
        k.floorId === lm.floorId &&
        normalizeLabel(k.kind) === normalizeLabel(lm.kind) &&
        normalizeLabel(k.label) === normalizeLabel(lm.label) &&
        dist3(k.position, lm.position) <= distanceThresholdYards,
    );
    if (dupIdx === -1) {
      kept.push(lm);
    } else if (lm.locked) {
      kept.push(lm);
    } else {
      const existing = kept[dupIdx]!;
      const mergedSources = [
        ...new Set([...existing.sourceIds, ...lm.sourceIds]),
      ].sort();
      kept[dupIdx] = {
        ...existing,
        sourceIds: mergedSources,
      };
      mergedCount++;
    }
  }

  kept.sort((a, b) => a.id.localeCompare(b.id));
  return {
    graph: {
      ...graph,
      landmarks: kept,
    },
    mergedCount,
  };
}

function canonicalJsonEqual(a: unknown, b: unknown): boolean {
  const bytesA = canonical(a as J);
  const bytesB = canonical(b as J);
  if (bytesA.byteLength !== bytesB.byteLength) return false;
  for (let i = 0; i < bytesA.byteLength; i++) {
    if (bytesA[i] !== bytesB[i]) return false;
  }
  return true;
}

function diffEntityList<T extends { readonly id: string; readonly locked: boolean }>(
  base: readonly T[],
  candidate: readonly T[],
): EntityDiff<T> {
  const baseMap = new Map(base.map((item) => [item.id, item]));
  const candMap = new Map(candidate.map((item) => [item.id, item]));

  const added: T[] = [];
  const removed: T[] = [];
  const modified: { readonly before: T; readonly after: T }[] = [];
  const unchangedIds: string[] = [];
  const lockedPreservedIds: string[] = [];

  for (const [id, b] of [...baseMap.entries()].sort((x, y) => x[0].localeCompare(y[0]))) {
    const c = candMap.get(id);
    if (c === undefined) {
      if (b.locked) {
        lockedPreservedIds.push(id);
      } else {
        removed.push(b);
      }
    } else if (canonicalJsonEqual(b, c)) {
      unchangedIds.push(id);
      if (b.locked) lockedPreservedIds.push(id);
    } else if (b.locked) {
      lockedPreservedIds.push(id);
    } else {
      modified.push({ before: b, after: c });
    }
  }

  for (const [id, c] of [...candMap.entries()].sort((x, y) => x[0].localeCompare(y[0]))) {
    if (!baseMap.has(id)) {
      added.push(c);
    }
  }

  return { added, removed, modified, unchangedIds, lockedPreservedIds };
}

function mergeEntityList<T extends { readonly id: string; readonly locked: boolean }>(
  base: readonly T[],
  candidate: readonly T[],
): { readonly merged: T[]; readonly preservedLockedIds: string[] } {
  const out = new Map<string, T>();
  const preservedLockedIds: string[] = [];

  for (const c of candidate) {
    out.set(c.id, c);
  }
  for (const b of base) {
    if (b.locked) {
      out.set(b.id, b);
      preservedLockedIds.push(b.id);
    }
  }

  const merged = [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
  preservedLockedIds.sort();
  return { merged, preservedLockedIds };
}

export function diffSpatialGraphs(
  base: SpatialGraph,
  candidate: SpatialGraph,
): SpatialGraphDiff {
  return {
    floors: diffEntityList(base.floors, candidate.floors),
    rooms: diffEntityList(base.rooms, candidate.rooms),
    portals: diffEntityList(base.portals, candidate.portals),
    verticalLinks: diffEntityList(base.verticalLinks, candidate.verticalLinks),
    landmarks: diffEntityList(base.landmarks, candidate.landmarks),
    encounters: diffEntityList(base.encounters, candidate.encounters),
  };
}

export function mergePreservingLocked(
  base: SpatialGraph,
  candidate: SpatialGraph,
): MergeResult {
  const floors = mergeEntityList(base.floors, candidate.floors);
  const rooms = mergeEntityList(base.rooms, candidate.rooms);
  const portals = mergeEntityList(base.portals, candidate.portals);
  const verticalLinks = mergeEntityList(base.verticalLinks, candidate.verticalLinks);
  const landmarks = mergeEntityList(base.landmarks, candidate.landmarks);
  const encounters = mergeEntityList(base.encounters, candidate.encounters);

  const mergedGraph: SpatialGraph = {
    schemaVersion: 1,
    graphId: candidate.graphId,
    mapName: candidate.mapName,
    floors: floors.merged,
    rooms: rooms.merged,
    portals: portals.merged,
    verticalLinks: verticalLinks.merged,
    landmarks: landmarks.merged,
    encounters: encounters.merged,
    routeObservations: candidate.routeObservations,
  };

  const preservedLockedIds = [
    ...new Set([
      ...floors.preservedLockedIds,
      ...rooms.preservedLockedIds,
      ...portals.preservedLockedIds,
      ...verticalLinks.preservedLockedIds,
      ...landmarks.preservedLockedIds,
      ...encounters.preservedLockedIds,
    ]),
  ].sort();

  return {
    graph: mergedGraph,
    diff: diffSpatialGraphs(base, candidate),
    preservedLockedIds,
  };
}
