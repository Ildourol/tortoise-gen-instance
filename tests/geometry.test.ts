import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cmpQ, parseDecimalQ, rational, transform } from "../src/core/coords.ts";
import { canonical, sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import { validate } from "../src/core/registry.ts";
import type {
  Box,
  Ctx,
  Entity,
  Face,
  Finding,
  Id,
  Inputs,
  J,
  Limits,
  Pose,
  Q,
  Route,
  Scene,
  V,
} from "../src/core/types.ts";
import { diagnostics } from "../src/geometry/diagnostics.ts";
import {
  clearance,
  review,
  snap,
  transformBoxCorners,
} from "../src/geometry/index.ts";

const id = (s: string): Id => s as Id;
const q = (n: bigint, d = 1n): Q => rational(n, d);
const v = (x: string, y: string, z: string): V => [
  parseDecimalQ(x),
  parseDecimalQ(y),
  parseDecimalQ(z),
];

const LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 128,
  memberBytes: 1024 * 1024,
  expandedBytes: 4 * 1024 * 1024,
  pixels: 16384,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 0,
};

function makeCtx(): Ctx {
  return {
    profile: {
      schemaVersion: 1,
      profileId: "fixture-turtle-7272",
      targetProfileId: "fixture-turtle-7272",
      evidenceMode: "synthetic",
      transform: {
        id: "synthetic-v1",
        originTileYards: "51200/3",
        tileYards: "1600/3",
        chunkYards: "100/3",
        yawConvention: "ccw-z-up",
        status: "synthetic",
      },
      movement: {
        radiusYards: 0.4,
        sideMarginYards: 0.2,
        heightYards: 2.0,
        headMarginYards: 0.2,
        maxStepYards: 1.0,
        maxGrade: 1.0,
      },
      features: {},
      descriptors: {},
    },
    target: {
      schemaVersion: 1,
      profileId: "fixture-turtle-7272",
      evidenceMode: "synthetic",
      client: { family: "turtle", version: "1.18.1", build: 7272, locale: "enUS" },
      evidenceSource: { evidenceId: "synth", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "synth" },
      dbcLayouts: [],
      serverDialect: {
        dialectId: "vmangos-unverified",
        status: "synthetic",
        evidenceId: "synth",
      },
      limitations: [],
    },
    limits: LIMITS,
    signal: new AbortController().signal,
  };
}

function makeInputs(ctx: Ctx): Inputs {
  const rawSha = sha256(new TextEncoder().encode('{"projectId":"fixture-vault"}'));
  return {
    ctx,
    pack: {
      schemaVersion: 1,
      projectId: "fixture-vault",
      targetProfileId: "fixture-turtle-7272",
      seed: 0,
      templateRevision: "v1",
      limits: LIMITS,
      inputs: {},
    },
    source: { value: {}, decimal: new Map(), raw: rawSha },
    blueprint: {
      schemaVersion: 1,
      projectId: "fixture-vault",
      targetProfileId: "fixture-turtle-7272",
      map: { name: "Vault" },
      units: "yards",
      tiles: [],
      placements: [],
      portals: [],
      encounters: [],
      chests: [],
      lootTables: [],
      validation: {},
      artifactRoles: ["diagnostics"],
    },
    catalog: {
      document: {
        schemaVersion: 1,
        catalogId: "synth-cat",
        targetProfileId: "fixture-turtle-7272",
        evidenceMode: "synthetic",
        sources: [],
        entries: [],
      },
      files: [],
      models: new Map(),
    },
    ledger: {
      schemaVersion: 1,
      allocationId: "synth-alloc",
      profileId: "fixture-turtle-7272",
      dialectId: "vmangos-unverified",
      evidenceMode: "synthetic",
      entries: [],
    },
    server: null,
    base: [],
    digests: new Map([["blueprint", rawSha]]),
  };
}

function flatFloorFaces(
  floorName: string,
  minX: string,
  minY: string,
  maxX: string,
  maxY: string,
  z: string,
): readonly Face[] {
  const a = v(minX, minY, z);
  const b = v(maxX, minY, z);
  const c = v(maxX, maxY, z);
  const d = v(minX, maxY, z);
  return [
    { id: id(`${floorName}-tri-0`), floor: id(floorName), vertices: [a, b, c], support: true },
    { id: id(`${floorName}-tri-1`), floor: id(floorName), vertices: [a, c, d], support: true },
  ];
}

function makeScene(opts: {
  ctx?: Ctx;
  entities?: readonly Entity[];
  faces?: readonly Face[];
  routes?: readonly Route[];
}): Scene {
  const ctx = opts.ctx ?? makeCtx();
  const input = makeInputs(ctx);
  return {
    terrain: [],
    input,
    allocation: { ledger: input.ledger, delta: [], ids: new Map() },
    entities: opts.entities ?? [],
    faces: opts.faces ?? [],
    routes: opts.routes ?? [],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
}

function assertValidDiagnostics(report: unknown): void {
  const bytes = canonical(report as J);
  const parsed = parse(bytes, LIMITS);
  validate("v1/diagnostics", parsed);
}

describe("geometry COORD-04 contact & floating props", () => {
  it("transforms all 8 box corners accurately for COORD-04 placement", () => {
    const ctx = makeCtx();
    const anchorP = transform(v("100", "-200", "20"), "W", "P", {
      anchor: [q(0n), q(0n), q(0n)],
      yaw: q(0n),
      scale: q(1n),
    }, ctx);
    const pose: Pose = {
      anchor: transform(v("30", "10", "5"), "L", "P", {
        anchor: anchorP,
        yaw: q(90n),
        scale: q(1n),
      }, ctx),
      yaw: q(90n),
      scale: q(1n),
    };
    assert.equal(cmpQ(pose.anchor[0], q(190n)), 0);
    assert.equal(cmpQ(pose.anchor[1], q(130n)), 0);
    assert.equal(cmpQ(pose.anchor[2], q(25n)), 0);

    const box: Box = {
      min: v("0", "-2", "-1"),
      max: v("8", "3", "4"),
    };
    const corners = transformBoxCorners(box, pose, ctx);
    assert.equal(corners.length, 8);
    let minX = corners[0]![0];
    let maxX = corners[0]![0];
    let minY = corners[0]![1];
    let maxY = corners[0]![1];
    let minZ = corners[0]![2];
    let maxZ = corners[0]![2];
    for (const c of corners) {
      if (cmpQ(c[0], minX) < 0) minX = c[0];
      if (cmpQ(c[0], maxX) > 0) maxX = c[0];
      if (cmpQ(c[1], minY) < 0) minY = c[1];
      if (cmpQ(c[1], maxY) > 0) maxY = c[1];
      if (cmpQ(c[2], minZ) < 0) minZ = c[2];
      if (cmpQ(c[2], maxZ) > 0) maxZ = c[2];
    }
    assert.equal(cmpQ(minX, q(187n)), 0);
    assert.equal(cmpQ(maxX, q(192n)), 0);
    assert.equal(cmpQ(minY, q(130n)), 0);
    assert.equal(cmpQ(maxY, q(138n)), 0);
    assert.equal(cmpQ(minZ, q(24n)), 0);
    assert.equal(cmpQ(maxZ, q(29n)), 0);
  });

  it("detects COORD-04 floating gap 24 - 23.8 = 0.2 > 0.125 and snaps down by -1/5", () => {
    const entity: Entity = {
      id: id("vault-hall"),
      kind: "prop",
      floor: id("main"),
      pose: { anchor: v("190", "130", "25"), yaw: q(90n), scale: q(1n) },
      bounds: { min: v("0", "-2", "-1"), max: v("8", "3", "4") },
      faces: [],
      pointer: "/placements/0/position/z",
      entry: null,
      spawn: null,
      movable: true,
    };
    const scene = makeScene({
      entities: [entity],
      faces: flatFloorFaces("main", "180", "120", "200", "150", "23.8"),
    });

    const shift = snap(entity, scene);
    assert.ok(shift !== null);
    assert.equal(cmpQ(shift[0], q(0n)), 0);
    assert.equal(cmpQ(shift[1], q(0n)), 0);
    assert.equal(cmpQ(shift[2], q(-1n, 5n)), 0);

    const rev = review(scene);
    assertValidDiagnostics(rev.report);
    const floating = rev.witnesses.find((w) => w.finding.code === "PROP_FLOATING");
    assert.ok(floating !== undefined);
    assert.equal(cmpQ(floating.actual, q(1n, 5n)), 0);
    assert.equal(cmpQ(floating.limit, q(1n, 8n)), 0);
    assert.equal(cmpQ(floating.deficit, q(3n, 40n)), 0);
    assert.ok(floating.shift !== null);
    assert.equal(cmpQ(floating.shift[2], q(-1n, 5n)), 0);
    assert.ok(floating.finding.remediation?.suggestion.includes("0.2"));
  });

  it("allows exact +/-0.125 gap boundary and flags penetration < -0.125", () => {
    const faces = flatFloorFaces("main", "0", "0", "50", "50", "10");
    const makeProp = (name: string, z: string): Entity => ({
      id: id(name),
      kind: "prop",
      floor: id("main"),
      pose: { anchor: v("10", "10", z), yaw: q(0n), scale: q(1n) },
      bounds: { min: v("-1", "-1", "0"), max: v("1", "1", "2") },
      faces: [],
      pointer: `/placements/${name}`,
      entry: null,
      spawn: null,
      movable: true,
    });

    const passScene = makeScene({
      entities: [
        makeProp("prop-high-ok", "10.125"),
        makeProp("prop-low-ok", "9.875"),
      ],
      faces,
    });
    const passRev = review(passScene);
    assertValidDiagnostics(passRev.report);
    assert.equal(passRev.report.counts?.error, 0);

    const penEntity = makeProp("prop-sunk", "9.8");
    const penScene = makeScene({ entities: [penEntity], faces });
    const penShift = snap(penEntity, penScene);
    assert.ok(penShift !== null);
    assert.equal(cmpQ(penShift[2], q(1n, 5n)), 0);

    const penRev = review(penScene);
    assertValidDiagnostics(penRev.report);
    assert.ok(penRev.report.findings.some((f) => f.code === "PROP_PENETRATION"));
  });

  it("reports SUPPORT_UNRESOLVED and null snap when floor support is missing", () => {
    const entity: Entity = {
      id: id("floating-no-floor"),
      kind: "prop",
      floor: id("main"),
      pose: { anchor: v("10", "10", "10"), yaw: q(0n), scale: q(1n) },
      bounds: { min: v("-1", "-1", "0"), max: v("1", "1", "2") },
      faces: [],
      pointer: "/placements/0",
      entry: null,
      spawn: null,
      movable: true,
    };
    const scene = makeScene({ entities: [entity], faces: [] });
    assert.equal(snap(entity, scene), null);
    const rev = review(scene);
    assertValidDiagnostics(rev.report);
    assert.ok(rev.report.findings.some((f) => f.code === "SUPPORT_UNRESOLVED"));
  });
});

describe("geometry COORD-06 corridor width, clearance, slope, containment & gates", () => {
  function corridorScene(widthYards: string): Scene {
    const half = widthYards === "1.20" ? "0.60" : "0.595";
    const leftWall: Entity = {
      id: id("wall-left"),
      kind: "wall",
      floor: id("main"),
      pose: { anchor: v("0", "0", "0"), yaw: q(0n), scale: q(1n) },
      bounds: { min: v("-2", "0", "0"), max: v(`-${half}`, "10", "4") },
      faces: [],
      pointer: "/walls/0",
      entry: null,
      spawn: null,
      movable: false,
    };
    const rightWall: Entity = {
      id: id("wall-right"),
      kind: "wall",
      floor: id("main"),
      pose: { anchor: v("0", "0", "0"), yaw: q(0n), scale: q(1n) },
      bounds: { min: v(half, "0", "0"), max: v("2", "10", "4") },
      faces: [],
      pointer: "/walls/1",
      entry: null,
      spawn: null,
      movable: false,
    };
    const route: Route = {
      id: id("hall-route"),
      floor: id("main"),
      points: [v("0", "1", "0"), v("0", "9", "0")],
      members: [],
      radius: null,
      requires: [],
    };
    return makeScene({
      entities: [leftWall, rightWall],
      faces: flatFloorFaces("main", "-5", "-5", "5", "15", "0"),
      routes: [route],
    });
  }

  it("passes exact corridor width 1.20 and fails 1.19 at radius=0.4 margin=0.2", () => {
    const passScene = corridorScene("1.20");
    const passClear = clearance(passScene, v("0", "5", "0"), id("main"));
    assert.ok(passClear !== null);
    assert.equal(cmpQ(passClear, q(3n, 5n)), 0); // 0.60
    const passRev = review(passScene);
    assertValidDiagnostics(passRev.report);
    assert.equal(
      passRev.report.findings.some((f) => f.code === "CORRIDOR_NARROW"),
      false,
    );

    const failScene = corridorScene("1.19");
    const failClear = clearance(failScene, v("0", "5", "0"), id("main"));
    assert.ok(failClear !== null);
    assert.equal(cmpQ(failClear, q(119n, 200n)), 0); // 0.595
    const failRev = review(failScene);
    assertValidDiagnostics(failRev.report);
    const w = failRev.witnesses.find((item) => item.finding.code === "CORRIDOR_NARROW");
    assert.ok(w !== undefined);
    assert.equal(cmpQ(w.actual, q(119n, 100n)), 0);
    assert.equal(cmpQ(w.limit, q(6n, 5n)), 0);
    assert.equal(cmpQ(w.deficit, q(1n, 100n)), 0);
  });

  it("detects SLOPE_EXCEEDED on faces steeper than maxGrade", () => {
    const steepFaces: readonly Face[] = [
      {
        id: id("cliff-0"),
        floor: id("main"),
        vertices: [v("0", "0", "0"), v("1", "0", "0"), v("1", "1", "3")],
        support: true,
      },
      {
        id: id("cliff-1"),
        floor: id("main"),
        vertices: [v("0", "0", "0"), v("1", "1", "3"), v("0", "1", "3")],
        support: true,
      },
    ];
    const entity: Entity = {
      id: id("crate-slope"),
      kind: "prop",
      floor: id("main"),
      pose: { anchor: v("0.5", "0.5", "1.5"), yaw: q(0n), scale: q(1n) },
      bounds: { min: v("-0.1", "-0.1", "0"), max: v("0.1", "0.1", "0.2") },
      faces: [],
      pointer: "/placements/0",
      entry: null,
      spawn: null,
      movable: true,
    };
    const rev = review(makeScene({ entities: [entity], faces: steepFaces }));
    assertValidDiagnostics(rev.report);
    assert.ok(rev.report.findings.some((f) => f.code === "SLOPE_EXCEEDED"));
  });

  it("detects SPAWN_OUT_OF_BOUNDS outside [0, 64*T)", () => {
    const oobSpawn: Entity = {
      id: id("spawn-oob"),
      kind: "creature",
      floor: id("main"),
      pose: { anchor: v("20000", "0", "0"), yaw: q(0n), scale: q(1n) },
      bounds: { min: v("-0.5", "-0.5", "0"), max: v("0.5", "0.5", "2") },
      faces: [],
      pointer: "/encounters/0/spawns/0",
      entry: 1001,
      spawn: 1,
      movable: true,
    };
    const rev = review(makeScene({ entities: [oobSpawn], faces: [] }));
    assertValidDiagnostics(rev.report);
    assert.ok(rev.report.findings.some((f) => f.code === "SPAWN_OUT_OF_BOUNDS"));
  });

  it("detects ROUTE_LOCKED for missing and cyclic prerequisites", () => {
    const rA: Route = {
      id: id("route-a"),
      floor: id("main"),
      points: [v("0", "0", "0")],
      members: [],
      radius: null,
      requires: [id("route-b")],
    };
    const rB: Route = {
      id: id("route-b"),
      floor: id("main"),
      points: [v("5", "0", "0")],
      members: [],
      radius: null,
      requires: [id("route-a")],
    };
    const rMiss: Route = {
      id: id("route-missing"),
      floor: id("main"),
      points: [v("10", "0", "0")],
      members: [],
      radius: null,
      requires: [id("nonexistent-key")],
    };
    const rev = review(makeScene({ routes: [rA, rB, rMiss] }));
    assertValidDiagnostics(rev.report);
    const locked = rev.report.findings.filter((f) => f.code === "ROUTE_LOCKED");
    assert.equal(locked.length, 3);
  });

  it("detects HEADROOM_LOW when ceiling is below height + headMargin", () => {
    const lowCeil: Face[] = [
      {
        id: id("ceil-0"),
        floor: id("main"),
        vertices: [v("-5", "-5", "1.8"), v("5", "-5", "1.8"), v("5", "5", "1.8")],
        support: false,
      },
      {
        id: id("ceil-1"),
        floor: id("main"),
        vertices: [v("-5", "-5", "1.8"), v("5", "5", "1.8"), v("-5", "5", "1.8")],
        support: false,
      },
    ];
    const route: Route = {
      id: id("low-hall"),
      floor: id("main"),
      points: [v("0", "0", "0")],
      members: [],
      radius: null,
      requires: [],
    };
    const rev = review(makeScene({ faces: lowCeil, routes: [route] }));
    assertValidDiagnostics(rev.report);
    assert.ok(rev.report.findings.some((f) => f.code === "HEADROOM_LOW"));
  });
});

describe("geometry pull-radius overlap & diagnostics ordering", () => {
  it("flags unlisted mob at 28.0 yd vertically above and passes at 28.25 yd", () => {
    const faces = flatFloorFaces("main", "-50", "-50", "50", "50", "0");
    const makeMob = (name: string, z: string, spawnId: number): Entity => ({
      id: id(name),
      kind: "creature",
      floor: id("main"),
      pose: { anchor: v("0", "0", z), yaw: q(0n), scale: q(1n) },
      bounds: { min: v("-0.5", "-0.5", "0"), max: v("0.5", "0.5", "2") },
      faces: [],
      pointer: `/encounters/0/spawns/${spawnId}`,
      entry: 2000 + spawnId,
      spawn: spawnId,
      movable: true,
    });

    const route: Route = {
      id: id("pull-1"),
      floor: id("main"),
      points: [v("0", "0", "0")],
      members: [id("listed-mob")],
      radius: null, // default 25 + 3 = 28
      requires: [],
    };

    const scene = makeScene({
      entities: [
        makeMob("listed-mob", "0", 1),
        makeMob("extra-at-28", "28", 2),
        makeMob("safe-at-28-25", "28.25", 3),
      ],
      faces,
      routes: [route],
    });

    const rev = review(scene);
    assertValidDiagnostics(rev.report);
    const overlaps = rev.report.findings.filter((f) => f.code === "PULL_OVERLAP");
    assert.equal(overlaps.length, 1);
    assert.ok(overlaps[0]!.relatedObjectIds?.includes("extra-at-28"));
  });

  it("sorts findings deterministically, folds byte-identical duplicates, and validates schema", () => {
    const input = makeInputs(makeCtx());
    const f1: Finding = {
      code: "PROP_FLOATING",
      severity: "error",
      phase: "geometry",
      message: "Base is 0.2 yards above the floor.",
      instancePath: "/placements/0/position/z",
      objectId: "vault-hall",
      remediation: { suggestion: "Lower placement." },
    };
    const f2: Finding = {
      code: "ASSET_PATH_COLLISION",
      severity: "error",
      phase: "assets",
      message: "Duplicate path.",
      objectId: "dup-asset",
    };
    const f3: Finding = {
      code: "PREVIEW_APPROXIMATE",
      severity: "warning",
      phase: "verify",
      message: "Approximate bounds.",
    };

    const report = diagnostics(input, [f3, f1, f1, f2]);
    assertValidDiagnostics(report);
    assert.equal(report.phase, "verify");
    assert.deepEqual(report.counts, { error: 2, warning: 1, info: 0 });
    assert.deepEqual(
      report.findings.map((f) => f.code),
      ["ASSET_PATH_COLLISION", "PROP_FLOATING", "PREVIEW_APPROXIMATE"],
    );
  });
});
