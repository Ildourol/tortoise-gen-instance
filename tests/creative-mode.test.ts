import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canonical, sha256 } from "../src/core/hash.ts";
import type { J } from "../src/core/types.ts";
import {
  CREATIVITY_LEVELS,
  RECONSTRUCTION_MODES,
  buildReconstructionPlan,
  createDefaultCreativePassRegistry,
  enhanceDungeonCreatively,
  validateSpatialGraph,
  type CreativeEnhancementPass,
  type SpatialGraph,
} from "../src/reconstruction/index.ts";

function makeSampleDungeon(): SpatialGraph {
  return {
    schemaVersion: 1,
    graphId: "g-creative-test",
    mapName: "Creative Test Vault",
    floors: [
      {
        id: "f-0",
        index: 0,
        label: "Main Floor",
        elevationYards: 0,
        heightYards: { min: 6, max: 12 },
        origin: "observed",
        locked: true,
      },
    ],
    rooms: [
      {
        id: "r-ent",
        floorId: "f-0",
        label: "Observed Entry",
        kind: "entrance",
        bounds: {
          widthYards: { min: 18, max: 20 },
          lengthYards: { min: 18, max: 20 },
          heightYards: { min: 8, max: 10 },
        },
        transform: { origin: { x: 0, y: 0, z: 0 }, yawDeg: 0, scale: 1 },
        origin: "observed",
        confidence: 0.95,
        locked: true,
        sourceIds: ["ev-1"],
        tags: ["entrance"],
      },
      {
        id: "r-hall",
        floorId: "f-0",
        label: "Main Nave",
        kind: "chamber",
        bounds: {
          widthYards: { min: 22, max: 24 },
          lengthYards: { min: 24, max: 26 },
          heightYards: { min: 10, max: 12 },
        },
        transform: { origin: { x: 32, y: 0, z: 0 }, yawDeg: 0, scale: 1 },
        origin: "inferred",
        confidence: 0.75,
        locked: false,
        sourceIds: ["ev-1"],
        tags: ["nave"],
      },
      {
        id: "r-boss",
        floorId: "f-0",
        label: "Boss Sanctum",
        kind: "boss-arena",
        bounds: {
          widthYards: { min: 30, max: 32 },
          lengthYards: { min: 30, max: 32 },
          heightYards: { min: 12, max: 14 },
        },
        transform: { origin: { x: 70, y: 0, z: 0 }, yawDeg: 0, scale: 1 },
        origin: "observed",
        confidence: 0.9,
        locked: false,
        sourceIds: ["ev-2"],
        tags: ["boss"],
      },
    ],
    portals: [
      {
        id: "p-1",
        fromRoomId: "r-ent",
        toRoomId: "r-hall",
        direction: "east",
        widthYards: { min: 5, max: 6 },
        heightYards: { min: 6, max: 7 },
        bidirectional: true,
        origin: "observed",
        confidence: 0.9,
        locked: true,
        sourceIds: ["ev-1"],
      },
      {
        id: "p-2",
        fromRoomId: "r-hall",
        toRoomId: "r-boss",
        direction: "east",
        widthYards: { min: 5, max: 6 },
        heightYards: { min: 6, max: 7 },
        bidirectional: true,
        origin: "observed",
        confidence: 0.9,
        locked: false,
        sourceIds: ["ev-2"],
      },
    ],
    verticalLinks: [],
    landmarks: [
      {
        id: "lm-ent",
        roomId: "r-ent",
        floorId: "f-0",
        kind: "arch",
        label: "Entry Arch",
        position: { x: 0, y: 0, z: 0 },
        origin: "observed",
        confidence: 0.95,
        locked: true,
        sourceIds: ["ev-1"],
      },
    ],
    encounters: [
      {
        id: "enc-boss",
        roomId: "r-boss",
        encounterId: "boss-1",
        role: "boss",
        origin: "observed",
        confidence: 0.9,
        locked: false,
        sourceIds: ["ev-2"],
      },
    ],
    routeObservations: [],
  };
}

describe("creative reconstruction mode", () => {
  it("registers 'creative' in RECONSTRUCTION_MODES and works with buildReconstructionPlan", () => {
    assert.ok(RECONSTRUCTION_MODES.includes("creative"));
    const plan = buildReconstructionPlan({
      projectId: "proj-creative",
      modes: {
        layout: "creative",
        visual: "creative",
        encounter: "creative",
        behavior: "creative",
      },
      evidence: [
        {
          id: "ev-1",
          kind: "description",
          confidence: 0.8,
          summary: "Creative wing request",
          roomIds: ["r-ent"],
          mechanicIds: [],
        },
      ],
    });
    assert.equal(plan.ready, true);
    assert.equal(plan.substitutedModes, false);
    assert.equal(plan.requestedModes.layout, "creative");
    assert.equal(plan.fidelityReport.dimensions.length, 7);
  });

  it("is 100% deterministic for identical inputs", () => {
    const base = makeSampleDungeon();
    const r1 = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "scarlet",
      seed: 1337,
      creativityLevel: "balanced",
      lockedRoomIds: ["r-boss"],
    });
    const r2 = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "scarlet",
      seed: 1337,
      creativityLevel: "balanced",
      lockedRoomIds: ["r-boss"],
    });
    assert.equal(r1.baseGraphDigest, r2.baseGraphDigest);
    assert.equal(r1.enhancedGraphDigest, r2.enhancedGraphDigest);
    assert.deepEqual(r1.additions, r2.additions);
    assert.deepEqual(r1.passesApplied, r2.passesApplied);
    assert.equal(r1.inventedCount, r1.additions.length);
  });

  it("scales additions monotonically across conservative, balanced, and imaginative", () => {
    const base = makeSampleDungeon();
    assert.deepEqual(CREATIVITY_LEVELS, ["conservative", "balanced", "imaginative"]);
    const counts = CREATIVITY_LEVELS.map(
      (level) =>
        enhanceDungeonCreatively({
          baseGraph: base,
          themeId: "undead-crypt",
          seed: 42,
          creativityLevel: level,
        }).inventedCount,
    );
    assert.ok(counts[0]! > 0);
    assert.ok(counts[0]! < counts[1]!, `expected ${counts[0]} < ${counts[1]}`);
    assert.ok(counts[1]! < counts[2]!, `expected ${counts[1]} < ${counts[2]}`);

    const conservativeRooms = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "undead-crypt",
      seed: 42,
      creativityLevel: "conservative",
      enabledPasses: ["side-alcoves"],
    }).enhancedGraph.rooms.length;
    const balancedRooms = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "undead-crypt",
      seed: 42,
      creativityLevel: "balanced",
      enabledPasses: ["side-alcoves"],
    }).enhancedGraph.rooms.length;
    const imaginativeRooms = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "undead-crypt",
      seed: 42,
      creativityLevel: "imaginative",
      enabledPasses: ["side-alcoves"],
    }).enhancedGraph.rooms.length;

    assert.equal(conservativeRooms - base.rooms.length, 0);
    assert.equal(balancedRooms - base.rooms.length, 1);
    assert.ok(imaginativeRooms - base.rooms.length >= 2);
  });

  it("preserves baseGraph immutably and keeps locked & observed rooms byte-identical", () => {
    const base = makeSampleDungeon();
    const beforeBytes = sha256(canonical(base as unknown as J));
    const report = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "blackrock",
      seed: 99,
      creativityLevel: "imaginative",
      lockedRoomIds: ["r-boss"],
    });
    const afterBaseBytes = sha256(canonical(base as unknown as J));
    assert.equal(beforeBytes, afterBaseBytes);
    assert.deepEqual(report.lockedRoomIdsPreserved, ["r-boss", "r-ent"]);

    for (const origRoom of base.rooms) {
      const preserved = report.enhancedGraph.rooms.find((r) => r.id === origRoom.id);
      assert.ok(preserved, `base room ${origRoom.id} must exist`);
      assert.equal(
        sha256(canonical(preserved as unknown as J)),
        sha256(canonical(origRoom as unknown as J)),
      );
    }
    for (const origPortal of base.portals) {
      const preserved = report.enhancedGraph.portals.find((p) => p.id === origPortal.id);
      assert.ok(preserved, `base portal ${origPortal.id} must exist`);
      assert.deepEqual(preserved, origPortal);
    }
    for (const origLm of base.landmarks) {
      const preserved = report.enhancedGraph.landmarks.find((l) => l.id === origLm.id);
      assert.ok(preserved, `base landmark ${origLm.id} must exist`);
      assert.deepEqual(preserved, origLm);
    }
  });

  it("tags every invented entity and addition with origin 'invented' and non-empty rationale", () => {
    const base = makeSampleDungeon();
    const baseRoomIds = new Set(base.rooms.map((r) => r.id));
    const basePortalIds = new Set(base.portals.map((p) => p.id));
    const baseLandmarkIds = new Set(base.landmarks.map((l) => l.id));

    const report = enhanceDungeonCreatively({
      baseGraph: base,
      themeId: "volcanic",
      seed: 7,
      creativityLevel: "imaginative",
    });

    assert.ok(report.additions.length > 0);
    for (const add of report.additions) {
      assert.equal(add.origin, "invented");
      assert.ok(add.rationale.trim().length > 0);
    }
    for (const room of report.enhancedGraph.rooms) {
      if (!baseRoomIds.has(room.id)) {
        assert.equal(room.origin, "invented");
      }
    }
    for (const portal of report.enhancedGraph.portals) {
      if (!basePortalIds.has(portal.id)) {
        assert.equal(portal.origin, "invented");
      }
    }
    for (const lm of report.enhancedGraph.landmarks) {
      if (!baseLandmarkIds.has(lm.id)) {
        assert.equal(lm.origin, "invented");
      }
    }
  });

  it("bridges disconnected rooms into a valid connected spatial graph", () => {
    const base = makeSampleDungeon();
    const disconnected: SpatialGraph = {
      ...base,
      portals: [base.portals[0]!],
    };
    assert.equal(validateSpatialGraph(disconnected).valid, false);
    const report = enhanceDungeonCreatively({
      baseGraph: disconnected,
      themeId: "dwarven-excavation",
      seed: 21,
      creativityLevel: "conservative",
      enabledPasses: ["transition-corridors"],
    });
    assert.equal(validateSpatialGraph(report.enhancedGraph).valid, true);
    assert.ok(report.enhancedGraph.rooms.length > disconnected.rooms.length);
  });

  it("supports custom pluggable pass registration and rejects duplicate pass ids", () => {
    const registry = createDefaultCreativePassRegistry();
    const customPass: CreativeEnhancementPass = {
      id: "custom-banner-beat",
      label: "Custom Banner Beat",
      description: "Adds a single synthetic banner story beat to the entrance room.",
      defaultEnabled: true,
      sourceInspiration: "Unit test pluggable pass",
      apply(ctx) {
        return {
          additions: [
            {
              id: `custom-${ctx.seed}`,
              passId: "custom-banner-beat",
              kind: "story-beat",
              origin: "invented",
              roomId: ctx.graph.rooms[0]!.id,
              creativityLevel: ctx.creativityLevel,
              rationale: "Custom test pass beat.",
              metadata: { theme: ctx.themeId },
            },
          ],
        };
      },
    };
    registry.register(customPass);
    assert.equal(registry.get("custom-banner-beat")?.id, "custom-banner-beat");
    assert.throws(() => registry.register(customPass), /Duplicate creative enhancement pass id/);

    const report = enhanceDungeonCreatively({
      baseGraph: makeSampleDungeon(),
      themeId: "pirate",
      seed: 55,
      creativityLevel: "balanced",
      enabledPasses: ["custom-banner-beat"],
      registry,
    });
    assert.deepEqual(report.passesApplied, ["custom-banner-beat"]);
    assert.equal(report.inventedCount, 1);
    assert.equal(report.additions[0]!.id, "custom-55");
  });

  it("filters with enabledPasses/disabledPasses and emits explicit warnings for unknown pass ids", () => {
    const report = enhanceDungeonCreatively({
      baseGraph: makeSampleDungeon(),
      themeId: "forest",
      seed: 12,
      creativityLevel: "balanced",
      enabledPasses: ["side-alcoves", "atmosphere-lighting", "ghost-pass"],
      disabledPasses: ["atmosphere-lighting", "missing-disabled"],
    });
    assert.deepEqual(report.passesApplied, ["side-alcoves"]);
    assert.ok(report.warnings.some((w) => w.includes("ghost-pass")));
    assert.ok(report.warnings.some((w) => w.includes("missing-disabled")));
  });
});
