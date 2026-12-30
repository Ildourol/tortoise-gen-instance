import { canonical, sha256 } from "../core/hash.ts";

export type PatrolMode = "loop" | "ping-pong" | "random" | "static" | "wave";

export type SegmentOrigin = "observed" | "inferred" | "candidate";

export interface PatrolPoint3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PatrolObservation {
  readonly id: string;
  readonly groupId: string;
  readonly sourceId: string;
  readonly timestampMs: number;
  readonly position: PatrolPoint3D;
  readonly waitMs?: number;
  readonly speedYardsPerSec?: number;
  readonly orientation?: number;
  readonly floorId?: string;
}

export interface PatrolWaypoint {
  readonly point: number;
  readonly position: PatrolPoint3D;
  readonly waitMs: number;
  readonly orientation: number;
  readonly speedYardsPerSec: number;
  readonly origin: SegmentOrigin;
  readonly floorId: string | null;
  readonly sourceIds: readonly string[];
}

export interface PatrolSegment {
  readonly fromPoint: number;
  readonly toPoint: number;
  readonly origin: SegmentOrigin;
  readonly confirmedByRepetitions: number;
}

export interface PatrolGroup {
  readonly groupId: string;
  readonly creatureGuid: number | null;
  readonly mode: PatrolMode;
  readonly loopConfirmed: boolean;
  readonly traversalCount: number;
  readonly waypoints: readonly PatrolWaypoint[];
  readonly segments: readonly PatrolSegment[];
  readonly formationOffsets: readonly PatrolPoint3D[];
  readonly linkedAggroIds: readonly string[];
  readonly leashRadiusYards: number;
  readonly respawnSeconds: number;
  readonly abilities: readonly number[];
  readonly note: string;
}

export interface PatrolGraph {
  readonly schemaVersion: 1;
  readonly patrolGraphId: string;
  readonly groups: readonly PatrolGroup[];
}

export interface Aabb3D {
  readonly id: string;
  readonly min: PatrolPoint3D;
  readonly max: PatrolPoint3D;
}

export interface DoorwayConstraint {
  readonly id: string;
  readonly position: PatrolPoint3D;
  readonly widthYards: number;
  readonly requiredMinWidthYards: number;
}

export interface PatrolValidationConstraints {
  readonly walkableBounds?: Aabb3D;
  readonly avoidBoxes?: readonly Aabb3D[];
  readonly doorways?: readonly DoorwayConstraint[];
  readonly allowedFloorIds?: readonly string[];
  readonly minSpawnSeparationYards?: number;
  readonly spawnPositions?: readonly { readonly id: string; readonly position: PatrolPoint3D }[];
}

export interface PatrolValidationIssue {
  readonly code:
    | "OUT_OF_BOUNDS"
    | "INSIDE_AVOID_BOX"
    | "DOORWAY_TOO_NARROW"
    | "INVALID_FLOOR_TRANSITION"
    | "SPAWN_OVERLAP";
  readonly severity: "error" | "warning";
  readonly groupId: string;
  readonly point?: number;
  readonly message: string;
}

export interface PatrolValidationReport {
  readonly valid: boolean;
  readonly issues: readonly PatrolValidationIssue[];
}

export interface SqlPairResult {
  readonly pairId: string;
  readonly forwardSql: string;
  readonly rollbackSql: string;
  readonly rowCount: number;
}

function dist3(a: PatrolPoint3D, b: PatrolPoint3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function insideAabb(p: PatrolPoint3D, box: Aabb3D): boolean {
  return (
    p.x >= box.min.x &&
    p.x <= box.max.x &&
    p.y >= box.min.y &&
    p.y <= box.max.y &&
    p.z >= box.min.z &&
    p.z <= box.max.z
  );
}

export interface InferPatrolOptions {
  readonly requestedMode?: PatrolMode;
  readonly defaultLeashYards?: number;
  readonly defaultRespawnSeconds?: number;
  readonly loopClosureDistanceYards?: number;
  readonly creatureGuidByGroup?: Readonly<Record<string, number>>;
  readonly linkedAggroByGroup?: Readonly<Record<string, readonly string[]>>;
  readonly abilitiesByGroup?: Readonly<Record<string, readonly number[]>>;
}

export function inferPatrolGraph(
  observations: readonly PatrolObservation[],
  options: InferPatrolOptions = {},
): PatrolGraph {
  const closureDist = options.loopClosureDistanceYards ?? 4.0;
  const byGroup = new Map<string, PatrolObservation[]>();
  for (const obs of observations) {
    const arr = byGroup.get(obs.groupId) ?? [];
    arr.push(obs);
    byGroup.set(obs.groupId, arr);
  }

  const groups: PatrolGroup[] = [];
  for (const [groupId, rawList] of [...byGroup.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const list = [...rawList].sort((a, b) => {
      if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
      return a.id.localeCompare(b.id);
    });

    const first = list[0]!;
    let returnCount = 0;
    for (let i = 1; i < list.length; i++) {
      if (dist3(first.position, list[i]!.position) <= closureDist) {
        returnCount++;
      }
    }

    const waypoints: PatrolWaypoint[] = list.map((obs, idx) => ({
      point: idx + 1,
      position: obs.position,
      waitMs: obs.waitMs ?? 0,
      orientation: obs.orientation ?? 0,
      speedYardsPerSec: obs.speedYardsPerSec ?? 2.5,
      origin: "observed",
      floorId: obs.floorId ?? null,
      sourceIds: [obs.sourceId],
    }));

    const segments: PatrolSegment[] = [];
    for (let i = 0; i < waypoints.length - 1; i++) {
      segments.push({
        fromPoint: waypoints[i]!.point,
        toPoint: waypoints[i + 1]!.point,
        origin: "observed",
        confirmedByRepetitions: 1,
      });
    }

    // A single observed traversal NEVER proves a complete loop.
    const loopConfirmed = returnCount >= 2;
    let mode: PatrolMode = options.requestedMode ?? "static";
    if (options.requestedMode === undefined) {
      if (waypoints.length <= 1) mode = "static";
      else if (returnCount >= 1) mode = "loop";
      else mode = "ping-pong";
    }

    if (mode === "loop" && waypoints.length >= 2) {
      segments.push({
        fromPoint: waypoints[waypoints.length - 1]!.point,
        toPoint: waypoints[0]!.point,
        origin: loopConfirmed ? "observed" : "candidate",
        confirmedByRepetitions: returnCount,
      });
    }

    const note =
      mode === "loop" && !loopConfirmed
        ? "Single traversal or incomplete return observed; closing segment is marked 'candidate' and does not prove a complete loop."
        : `Patrol inferred with ${waypoints.length} observed waypoints and mode '${mode}'.`;

    groups.push({
      groupId,
      creatureGuid: options.creatureGuidByGroup?.[groupId] ?? null,
      mode,
      loopConfirmed,
      traversalCount: Math.max(1, returnCount + 1),
      waypoints,
      segments,
      formationOffsets: [{ x: 0, y: 0, z: 0 }],
      linkedAggroIds: [...(options.linkedAggroByGroup?.[groupId] ?? [])],
      leashRadiusYards: options.defaultLeashYards ?? 45,
      respawnSeconds: options.defaultRespawnSeconds ?? 180,
      abilities: [...(options.abilitiesByGroup?.[groupId] ?? [])],
      note,
    });
  }

  const patrolGraphId = `patrol-${sha256(
    canonical(groups.map((g) => [g.groupId, g.mode, g.waypoints.length])),
  ).slice(0, 12)}`;

  return {
    schemaVersion: 1,
    patrolGraphId,
    groups,
  };
}

export function validatePatrolGraph(
  graph: PatrolGraph,
  constraints: PatrolValidationConstraints,
): PatrolValidationReport {
  const issues: PatrolValidationIssue[] = [];
  const allowedFloors =
    constraints.allowedFloorIds !== undefined
      ? new Set(constraints.allowedFloorIds)
      : null;
  const minSep = constraints.minSpawnSeparationYards ?? 1.5;

  for (const group of graph.groups) {
    let prevFloor: string | null = null;
    for (const wp of group.waypoints) {
      if (
        constraints.walkableBounds !== undefined &&
        !insideAabb(wp.position, constraints.walkableBounds)
      ) {
        issues.push({
          code: "OUT_OF_BOUNDS",
          severity: "error",
          groupId: group.groupId,
          point: wp.point,
          message: `Waypoint ${wp.point} in ${group.groupId} lies outside walkable bounds.`,
        });
      }

      for (const avoid of constraints.avoidBoxes ?? []) {
        if (insideAabb(wp.position, avoid)) {
          issues.push({
            code: "INSIDE_AVOID_BOX",
            severity: "error",
            groupId: group.groupId,
            point: wp.point,
            message: `Waypoint ${wp.point} in ${group.groupId} enters avoid box '${avoid.id}'.`,
          });
        }
      }

      for (const door of constraints.doorways ?? []) {
        if (
          dist3(wp.position, door.position) <= 4.0 &&
          door.widthYards < door.requiredMinWidthYards
        ) {
          issues.push({
            code: "DOORWAY_TOO_NARROW",
            severity: "error",
            groupId: group.groupId,
            point: wp.point,
            message: `Waypoint ${wp.point} crosses doorway '${door.id}' (${door.widthYards}y < ${door.requiredMinWidthYards}y).`,
          });
        }
      }

      if (allowedFloors !== null && wp.floorId !== null && !allowedFloors.has(wp.floorId)) {
        issues.push({
          code: "INVALID_FLOOR_TRANSITION",
          severity: "error",
          groupId: group.groupId,
          point: wp.point,
          message: `Waypoint ${wp.point} references disallowed floor '${wp.floorId}'.`,
        });
      }
      if (prevFloor !== null && wp.floorId !== null && prevFloor !== wp.floorId) {
        const dz = Math.abs(
          wp.position.z - (group.waypoints[wp.point - 2]?.position.z ?? wp.position.z),
        );
        if (dz < 0.5) {
          issues.push({
            code: "INVALID_FLOOR_TRANSITION",
            severity: "warning",
            groupId: group.groupId,
            point: wp.point,
            message: `Floor changed from '${prevFloor}' to '${wp.floorId}' with minimal elevation delta (${dz.toFixed(2)}y).`,
          });
        }
      }
      prevFloor = wp.floorId;
    }

    const first = group.waypoints[0];
    if (first !== undefined) {
      for (const spawn of constraints.spawnPositions ?? []) {
        if (spawn.id === group.groupId) continue;
        if (dist3(first.position, spawn.position) < minSep) {
          issues.push({
            code: "SPAWN_OVERLAP",
            severity: "warning",
            groupId: group.groupId,
            point: first.point,
            message: `Group '${group.groupId}' start overlaps spawn '${spawn.id}' (< ${minSep}y).`,
          });
        }
      }
    }
  }

  return {
    valid: !issues.some((i) => i.severity === "error"),
    issues,
  };
}

export function escapeSqlString(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("'", "''")
    .replaceAll("\0", "\\0")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r");
}

function sqlNum(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return Number(n.toFixed(4)).toString();
}

export interface SqlPairOptions {
  readonly ownershipRef: string;
  readonly serverSchemaSha256: string;
  readonly commentPrefix?: string;
}

export function generateCreatureMovementSqlPair(
  graph: PatrolGraph,
  options: SqlPairOptions,
): SqlPairResult {
  const rows: {
    guid: number;
    point: number;
    x: number;
    y: number;
    z: number;
    waitMs: number;
    orientation: number;
    comment: string;
  }[] = [];

  for (const group of graph.groups) {
    if (group.creatureGuid === null) continue;
    if (!Number.isSafeInteger(group.creatureGuid) || group.creatureGuid <= 0) {
      throw new Error(
        `Invalid creatureGuid ${String(group.creatureGuid)} in patrol group '${group.groupId}': must be a positive safe integer.`,
      );
    }
    for (const wp of group.waypoints) {
      if (!Number.isSafeInteger(wp.point) || wp.point < 0) {
        throw new Error(
          `Invalid waypoint point ${String(wp.point)} in patrol group '${group.groupId}': must be a non-negative safe integer.`,
        );
      }
      const comment = `${options.commentPrefix ?? "hmd"}:${group.groupId}:${wp.origin}`;
      rows.push({
        guid: group.creatureGuid,
        point: wp.point,
        x: wp.position.x,
        y: wp.position.y,
        z: wp.position.z,
        waitMs: wp.waitMs,
        orientation: wp.orientation,
        comment,
      });
    }
  }

  const pairId = `pair-${sha256(
    canonical([
      graph.patrolGraphId,
      options.ownershipRef,
      options.serverSchemaSha256,
      rows.map((r) => [r.guid, r.point, r.x, r.y, r.z, r.waitMs]),
    ]),
  ).slice(0, 12)}`;

  const forwardLines: string[] = [
    `-- pairId: ${pairId}`,
    `-- ownershipRef: ${escapeSqlString(options.ownershipRef)}`,
    `-- serverSchemaSha256: ${escapeSqlString(options.serverSchemaSha256)}`,
    `START TRANSACTION;`,
  ];

  for (const r of rows) {
    forwardLines.push(
      `INSERT INTO \`creature_movement\` (\`id\`, \`point\`, \`position_x\`, \`position_y\`, \`position_z\`, \`waittime\`, \`orientation\`, \`wander_distance\`, \`comment\`) VALUES (${r.guid}, ${r.point}, ${sqlNum(r.x)}, ${sqlNum(r.y)}, ${sqlNum(r.z)}, ${Math.round(r.waitMs)}, ${sqlNum(r.orientation)}, 0, '${escapeSqlString(r.comment)}');`,
    );
  }
  forwardLines.push(`COMMIT;`);

  const rollbackLines: string[] = [
    `-- ROLLBACK pairId: ${pairId}`,
    `-- ownershipRef: ${escapeSqlString(options.ownershipRef)}`,
    `-- serverSchemaSha256: ${escapeSqlString(options.serverSchemaSha256)}`,
    `START TRANSACTION;`,
  ];

  // Reverse-ordered DELETE with NULL-safe <=> predicates
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]!;
    rollbackLines.push(
      `DELETE FROM \`creature_movement\` WHERE \`id\` <=> ${r.guid} AND \`point\` <=> ${r.point} AND \`position_x\` <=> ${sqlNum(r.x)} AND \`position_y\` <=> ${sqlNum(r.y)} AND \`position_z\` <=> ${sqlNum(r.z)} AND \`waittime\` <=> ${Math.round(r.waitMs)} AND \`orientation\` <=> ${sqlNum(r.orientation)} AND \`comment\` <=> '${escapeSqlString(r.comment)}' LIMIT 1;`,
    );
  }
  rollbackLines.push(`COMMIT;`);

  return {
    pairId,
    forwardSql: forwardLines.join("\n") + "\n",
    rollbackSql: rollbackLines.join("\n") + "\n",
    rowCount: rows.length,
  };
}
