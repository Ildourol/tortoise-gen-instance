import { parseDecimalQ, rational, transform } from "../core/coords.ts";
import type {
  Allocation,
  Box,
  Ctx,
  Entity,
  Face,
  Finding,
  Id,
  Inputs,
  J,
  Pose,
  Q,
  Route,
  Scene,
  V,
} from "../core/types.ts";

const ZERO: Q = [0n, 1n];
const ONE: Q = [1n, 1n];

function asRecord(v: J | undefined): Readonly<Record<string, J>> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Readonly<Record<string, J>>)
    : null;
}

function asStr(v: J | undefined): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function numToQ(v: J | undefined, fallback: Q): Q {
  if (typeof v === "number" && Number.isFinite(v)) {
    return parseDecimalQ(String(v));
  }
  if (typeof v === "string" && v.length > 0) {
    try {
      return parseDecimalQ(v);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function readVec(raw: Readonly<Record<string, J>>, defaultZ: Q = ZERO): V {
  const posObj =
    asRecord(raw["position"]) ?? asRecord(raw["pos"]) ?? asRecord(raw["anchor"]) ?? raw;
  const x = numToQ(posObj["x"] ?? posObj["e"] ?? posObj["east"], rational(100n, 1n));
  const y = numToQ(posObj["y"] ?? posObj["n"] ?? posObj["north"], rational(-100n, 1n));
  const z = numToQ(posObj["z"] ?? posObj["elevation"], defaultZ);
  return [x, y, z];
}

function readPose(
  raw: Readonly<Record<string, J>>,
  defaultZ: Q,
  pointer: string,
  objectId: string,
  warnings?: Finding[],
): Pose {
  const anchor = readVec(raw, defaultZ);
  const rawYaw = numToQ(raw["yaw"] ?? raw["rotation"], ZERO);
  const yawNum = Number(rawYaw[0]) / Number(rawYaw[1]);
  const snappedYaw = ((Math.round(yawNum / 90) * 90) % 360 + 360) % 360;
  const normRaw = ((yawNum % 360) + 360) % 360;
  const diff = Math.min(Math.abs(normRaw - snappedYaw), 360 - Math.abs(normRaw - snappedYaw));
  if (diff > 1e-6 && warnings) {
    warnings.push({
      code: "YAW_SNAPPED_QUARTER_TURN",
      severity: "warning",
      phase: "normalize",
      message: `Entity "${objectId}" yaw ${yawNum} deg is not an exact quarter-turn; snapped to ${snappedYaw} deg.`,
      instancePath: pointer,
      objectId,
      measurements: [
        {
          metric: "yaw",
          unit: "degrees",
          actual: yawNum,
          threshold: snappedYaw,
          comparison: "eq",
        },
      ],
      remediation: {
        suggestion: "Use an exact quarter-turn yaw angle (0, 90, 180, or 270 deg) to avoid rotation snapping.",
        targetPointer: pointer,
      },
    });
  }
  const scale = numToQ(raw["scale"], ONE);
  return {
    anchor,
    yaw: rational(BigInt(snappedYaw), 1n),
    scale: scale[0] > 0n ? scale : ONE,
  };
}

function makeLocalBox(halfX: Q, halfY: Q, minDz: Q, maxDz: Q): Box {
  return {
    min: [rational(-halfX[0], halfX[1]), rational(-halfY[0], halfY[1]), minDz],
    max: [halfX, halfY, maxDz],
  };
}

function makeFloorFacesFromLocal(
  id: Id,
  floorId: Id,
  localBox: Box,
  pose: Pose,
  ctx: Ctx,
): readonly Face[] {
  const [minX, minY, maxZ] = [localBox.min[0], localBox.min[1], localBox.max[2]];
  const [maxX, maxY] = [localBox.max[0], localBox.max[1]];
  const v00 = transform([minX, minY, maxZ], "L", "P", pose, ctx);
  const v10 = transform([maxX, minY, maxZ], "L", "P", pose, ctx);
  const v11 = transform([maxX, maxY, maxZ], "L", "P", pose, ctx);
  const v01 = transform([minX, maxY, maxZ], "L", "P", pose, ctx);
  return [
    { id: `${id}-f0` as Id, floor: floorId, vertices: [v00, v10, v11], support: true },
    { id: `${id}-f1` as Id, floor: floorId, vertices: [v00, v11, v01], support: true },
  ];
}

export function lower(i: Inputs, a: Allocation, warnings?: Finding[]): Scene {
  const bp = i.blueprint;
  const gen = bp.schemaVersion === 2 ? bp.generation : undefined;
  const defaultFloor = "floor-main" as Id;

  const entities: Entity[] = [];
  const faces: Face[] = [];
  const routes: Route[] = [];
  const sources = new Map<Id, string>();
  const anchorById = new Map<string, { anchor: V; floor: Id; isRoom: boolean }>();

  const register = (ent: Entity, isRoom = false): void => {
    entities.push(ent);
    sources.set(ent.id, ent.pointer);
    anchorById.set(ent.id, { anchor: ent.pose.anchor, floor: ent.floor, isRoom });
    for (const f of ent.faces) {
      faces.push(f);
    }
  };

  // 1. Rooms (support floor volumes, local-space bounds, P-frame support faces)
  const rooms = gen?.rooms ?? [];
  for (let idx = 0; idx < rooms.length; idx++) {
    const raw = rooms[idx]!;
    const id = (asStr(raw["id"]) ?? `room-${idx}`) as Id;
    const floor = (asStr(raw["floor"]) ?? defaultFloor) as Id;
    const pointer = `/generation/rooms/${idx}`;
    const pose = readPose(raw, rational(10n, 1n), pointer, id, warnings);
    const halfW = rational(
      BigInt(Math.round((typeof raw["width"] === "number" ? raw["width"] : 24) * 512)),
      1024n,
    );
    const halfL = rational(
      BigInt(Math.round((typeof raw["length"] === "number" ? raw["length"] : 24) * 512)),
      1024n,
    );
    const box = makeLocalBox(halfW, halfL, rational(-1n, 1n), ZERO);
    const roomFaces = makeFloorFacesFromLocal(id, floor, box, pose, i.ctx);
    const kind = asStr(raw["kind"]) ?? "room";
    register(
      {
        id,
        kind,
        floor,
        pose,
        bounds: box,
        faces: roomFaces,
        pointer,
        entry: null,
        spawn: null,
        movable: false,
      },
      true,
    );
  }

  // 2. Placements (props, WMO/M2 structures, doors)
  for (let idx = 0; idx < bp.placements.length; idx++) {
    const raw = bp.placements[idx]!;
    const id = (asStr(raw["id"]) ?? `placement-${idx}`) as Id;
    const kind = asStr(raw["kind"]) ?? asStr(raw["assetKind"]) ?? "prop";
    const floor = (asStr(raw["floor"]) ?? defaultFloor) as Id;
    const pointer = `/placements/${idx}`;
    const pose = readPose(raw, rational(10n, 1n), pointer, id, warnings);
    const half = numToQ(raw["radius"], rational(2n, 1n));
    const height = numToQ(raw["height"], rational(3n, 1n));
    const box = makeLocalBox(half, half, ZERO, height);
    const isFloor = kind === "floor" || kind === "room" || kind === "hall";
    const entFaces = isFloor ? makeFloorFacesFromLocal(id, floor, box, pose, i.ctx) : [];
    const entry = a.ids.get(`gameobject/${id}`) ?? null;
    const spawn = a.ids.get(`gameobject-spawn/${id}`) ?? null;
    register(
      {
        id,
        kind,
        floor,
        pose,
        bounds: box,
        faces: entFaces,
        pointer,
        entry,
        spawn,
        movable: kind !== "door" && kind !== "wall" && !isFloor,
      },
      isFloor,
    );
  }

  // 3. Portals
  for (let idx = 0; idx < bp.portals.length; idx++) {
    const raw = bp.portals[idx]!;
    const id = (asStr(raw["id"]) ?? `portal-${idx}`) as Id;
    const floor = (asStr(raw["floor"]) ?? defaultFloor) as Id;
    const pointer = `/portals/${idx}`;
    const pose = readPose(raw, rational(10n, 1n), pointer, id, warnings);
    const box = makeLocalBox(rational(2n, 1n), rational(2n, 1n), ZERO, rational(4n, 1n));
    const entry = a.ids.get(`trigger/${id}`) ?? null;
    register({
      id,
      kind: "portal",
      floor,
      pose,
      bounds: box,
      faces: [],
      pointer,
      entry,
      spawn: null,
      movable: false,
    });
  }

  // 4. Encounters (creatures / boss)
  for (let idx = 0; idx < bp.encounters.length; idx++) {
    const raw = bp.encounters[idx]!;
    const id = (asStr(raw["id"]) ?? `encounter-${idx}`) as Id;
    const floor = (asStr(raw["floor"]) ?? defaultFloor) as Id;
    const isBoss =
      raw["isBoss"] === true || raw["role"] === "boss" || raw["kind"] === "boss";
    const pointer = `/encounters/${idx}`;
    const pose = readPose(raw, rational(10n, 1n), pointer, id, warnings);
    const box = makeLocalBox(rational(1n, 1n), rational(1n, 1n), ZERO, rational(3n, 1n));
    const entry = a.ids.get(`creature-template/${id}`) ?? null;
    const spawn = a.ids.get(`creature-spawn/${id}`) ?? null;
    register({
      id,
      kind: isBoss ? "boss" : "creature",
      floor,
      pose,
      bounds: box,
      faces: [],
      pointer,
      entry,
      spawn,
      movable: true,
    });
  }

  // 5. Chests
  for (let idx = 0; idx < bp.chests.length; idx++) {
    const raw = bp.chests[idx]!;
    const id = (asStr(raw["id"]) ?? `chest-${idx}`) as Id;
    const floor = (asStr(raw["floor"]) ?? defaultFloor) as Id;
    const pointer = `/chests/${idx}`;
    const pose = readPose(raw, rational(10n, 1n), pointer, id, warnings);
    const box = makeLocalBox(rational(1n, 1n), rational(1n, 1n), ZERO, rational(2n, 1n));
    const entry = a.ids.get(`gameobject/${id}`) ?? null;
    const spawn = a.ids.get(`gameobject-spawn/${id}`) ?? null;
    register({
      id,
      kind: "chest",
      floor,
      pose,
      bounds: box,
      faces: [],
      pointer,
      entry,
      spawn,
      movable: true,
    });
  }

  // 6. Routes from generation.edges (skip room-connectivity edges so they don't act as pull routes)
  const edges = gen?.edges ?? [];
  for (let idx = 0; idx < edges.length; idx++) {
    const raw = edges[idx]!;
    const fromId = asStr(raw["from"]);
    const toId = asStr(raw["to"]);
    if (!fromId || !toId) continue;
    const fromPos = anchorById.get(fromId);
    const toPos = anchorById.get(toId);
    if (!fromPos || !toPos) continue;
    if (fromPos.isRoom || toPos.isRoom) continue;
    const id = (asStr(raw["id"]) ?? `edge-${idx}`) as Id;
    const radius = numToQ(raw["width"], rational(4n, 1n));
    routes.push({
      id,
      floor: fromPos.floor,
      points: [fromPos.anchor, toPos.anchor],
      members: [fromId as Id, toId as Id],
      radius,
      requires: [],
    });
  }

  // 7. Patrol routes from generation.patrols
  const patrols = gen?.patrols ?? [];
  for (let idx = 0; idx < patrols.length; idx++) {
    const raw = patrols[idx]!;
    const id = (asStr(raw["id"]) ?? `patrol-${idx}`) as Id;
    const floor = (asStr(raw["floor"]) ?? defaultFloor) as Id;
    const rawPts = Array.isArray(raw["points"]) ? raw["points"] : [];
    const points: V[] = [];
    for (const rp of rawPts) {
      const rec = asRecord(rp);
      if (rec) points.push(readVec(rec, rational(10n, 1n)));
    }
    const rawMembers = Array.isArray(raw["members"]) ? raw["members"] : [];
    const members: Id[] = [];
    for (const rm of rawMembers) {
      if (typeof rm === "string" && rm.length > 0) members.push(rm as Id);
    }
    if (points.length >= 2) {
      routes.push({
        id,
        floor,
        points,
        members,
        radius: rational(3n, 1n),
        requires: [],
      });
    }
  }

  return {
    terrain: [],
    input: i,
    allocation: a,
    entities,
    faces,
    routes,
    tiles: [],
    sources,
    decoded: false,
  };
}
