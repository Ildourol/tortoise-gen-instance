import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildReconstructionPlan,
  diffSpatialGraphs,
  generateCreatureMovementSqlPair,
  generateVmangosBossAiCpp,
  inferEncounterFsm,
  validateSpatialGraph,
  type EncounterFsm,
  type PatrolGraph,
  type SpatialGraph,
} from "../src/reconstruction/index.ts";

function makeMinimalGraph(overrides: Partial<SpatialGraph> = {}): SpatialGraph {
  return {
    schemaVersion: 1,
    graphId: "g-sec-1",
    mapName: "Security Test Keep",
    floors: [
      {
        id: "f-0",
        index: 0,
        label: "Ground",
        elevationYards: 0,
        heightYards: { min: 6, max: 12 },
        origin: "observed",
        locked: false,
      },
    ],
    rooms: [
      {
        id: "r-ent",
        floorId: "f-0",
        label: "Entrance",
        kind: "entrance",
        bounds: {
          widthYards: { min: 10, max: 20 },
          lengthYards: { min: 10, max: 20 },
          heightYards: { min: 6, max: 12 },
        },
        transform: { origin: { x: 0, y: 0, z: 0 }, yawDeg: 0, scale: 1 },
        origin: "observed",
        confidence: 0.9,
        locked: false,
        sourceIds: ["ev-1"],
        tags: ["entrance"],
      },
      {
        id: "r-boss",
        floorId: "f-0",
        label: "Sanctum",
        kind: "boss-arena",
        bounds: {
          widthYards: { min: 20, max: 30 },
          lengthYards: { min: 20, max: 30 },
          heightYards: { min: 8, max: 14 },
        },
        transform: { origin: { x: 30, y: 0, z: 0 }, yawDeg: 0, scale: 1 },
        origin: "inferred",
        confidence: 0.8,
        locked: false,
        sourceIds: ["ev-1"],
        tags: ["boss"],
      },
    ],
    portals: [
      {
        id: "p-1",
        fromRoomId: "r-ent",
        toRoomId: "r-boss",
        direction: "east",
        widthYards: { min: 5, max: 8 },
        heightYards: { min: 6, max: 10 },
        bidirectional: true,
        origin: "observed",
        confidence: 0.9,
        locked: false,
        sourceIds: ["ev-1"],
      },
    ],
    verticalLinks: [],
    landmarks: [],
    encounters: [],
    routeObservations: [],
    ...overrides,
  };
}

describe("Wave 5-B security & correctness fixes", () => {
  it("neutralizes C++ block comment breakouts, line comment newlines, and NUL bytes", () => {
    const fsm: EncounterFsm = {
      ...inferEncounterFsm(
        [
          {
            id: "o-1",
            timestampMs: 0,
            kind: "pull",
            sourceId: "src-1",
          },
          {
            id: "o-2",
            timestampMs: 5000,
            kind: "cast",
            sourceId: "src-1",
            spellName: "BadSpell */ system(\"pwn\"); /*\0",
          },
          {
            id: "o-3",
            timestampMs: 10000,
            kind: "phase-change",
            sourceId: "src-1",
            phaseLabel: "Phase Two\n// injected();\0",
            notes: "hp drop\r\n} void evil() { //\0",
          },
        ],
        {
          encounterName: "Boss */ INJECT /*\0",
        },
      ),
      timerDisclaimer: "Disclaimer */ EVIL /*\0",
    };

    const cpp = generateVmangosBossAiCpp(fsm, {
      className: "boss_sec_test",
      scriptName: "boss_sec_test",
      sourceRevision: "rev */ BREAKOUT /*\0",
    });

    assert.equal(cpp.includes("\0"), false);
    assert.equal(cpp.includes("Boss */ INJECT"), false);
    assert.ok(cpp.includes("Boss * / INJECT"));
    assert.equal(cpp.includes("rev */ BREAKOUT"), false);
    assert.ok(cpp.includes("rev * / BREAKOUT"));
    assert.equal(cpp.includes("Disclaimer */ EVIL"), false);
    assert.ok(cpp.includes("Disclaimer * / EVIL"));
    assert.equal(cpp.includes("BadSpell */ system"), false);
    assert.ok(cpp.includes("BadSpell * / system"));
    assert.equal(cpp.includes("// Enter Phase Two\n// injected"), false);
    assert.ok(cpp.includes("// Enter Phase Two // injected();: hp drop } void evil() { //"));
  });

  it("rejects non-integer or negative spellId in generateVmangosBossAiCpp", () => {
    const base = inferEncounterFsm(
      [
        {
          id: "o-1",
          timestampMs: 0,
          kind: "cast",
          sourceId: "src-1",
          spellId: 1234,
          spellName: "ShadowBolt",
        },
      ],
      { encounterName: "SpellId Test" },
    );

    const badSpellIds = [-1, 12.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1];
    for (const badId of badSpellIds) {
      const fsm: EncounterFsm = {
        ...base,
        phases: base.phases.map((p) => ({
          ...p,
          spells: p.spells.map((s) => ({ ...s, spellId: badId })),
        })),
      };
      assert.throws(
        () =>
          generateVmangosBossAiCpp(fsm, {
            className: "boss_bad_spell",
            scriptName: "boss_bad_spell",
          }),
        /Invalid spellId/,
      );
    }
  });

  it("rejects invalid creatureGuid and waypoint point in generateCreatureMovementSqlPair", () => {
    const baseGraph: PatrolGraph = {
      schemaVersion: 1,
      patrolGraphId: "patrol-sec-1",
      groups: [
        {
          groupId: "g-1",
          creatureGuid: 1001,
          mode: "static",
          loopConfirmed: false,
          traversalCount: 1,
          waypoints: [
            {
              point: 1,
              position: { x: 1, y: 2, z: 3 },
              waitMs: 0,
              orientation: 0,
              speedYardsPerSec: 2.5,
              origin: "observed",
              floorId: "f-0",
              sourceIds: ["src-1"],
            },
          ],
          segments: [],
          formationOffsets: [{ x: 0, y: 0, z: 0 }],
          linkedAggroIds: [],
          leashRadiusYards: 30,
          respawnSeconds: 180,
          abilities: [],
          note: "test",
        },
      ],
    };

    for (const badGuid of [0, -5, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const bad: PatrolGraph = {
        ...baseGraph,
        groups: [{ ...baseGraph.groups[0]!, creatureGuid: badGuid }],
      };
      assert.throws(
        () =>
          generateCreatureMovementSqlPair(bad, {
            ownershipRef: "own-1",
            serverSchemaSha256: "abc",
          }),
        /Invalid creatureGuid/,
      );
    }

    for (const badPoint of [-1, 1.5, Number.NaN]) {
      const bad: PatrolGraph = {
        ...baseGraph,
        groups: [
          {
            ...baseGraph.groups[0]!,
            waypoints: [{ ...baseGraph.groups[0]!.waypoints[0]!, point: badPoint }],
          },
        ],
      };
      assert.throws(
        () =>
          generateCreatureMovementSqlPair(bad, {
            ownershipRef: "own-1",
            serverSchemaSha256: "abc",
          }),
        /Invalid waypoint point/,
      );
    }
  });

  it("diffSpatialGraphs compares entities canonically independent of object key order", () => {
    const base = makeMinimalGraph();
    const reordered: SpatialGraph = {
      ...base,
      rooms: base.rooms.map((r) => ({
        tags: r.tags,
        sourceIds: r.sourceIds,
        locked: r.locked,
        confidence: r.confidence,
        origin: r.origin,
        transform: { scale: r.transform.scale, yawDeg: r.transform.yawDeg, origin: { z: r.transform.origin.z, y: r.transform.origin.y, x: r.transform.origin.x } },
        bounds: {
          heightYards: { max: r.bounds.heightYards.max, min: r.bounds.heightYards.min },
          lengthYards: { max: r.bounds.lengthYards.max, min: r.bounds.lengthYards.min },
          widthYards: { max: r.bounds.widthYards.max, min: r.bounds.widthYards.min },
        },
        kind: r.kind,
        label: r.label,
        floorId: r.floorId,
        id: r.id,
      })),
    };

    const diff = diffSpatialGraphs(base, reordered);
    assert.equal(diff.rooms.modified.length, 0);
    assert.equal(diff.rooms.added.length, 0);
    assert.equal(diff.rooms.removed.length, 0);
    assert.deepEqual(diff.rooms.unchangedIds, ["r-boss", "r-ent"]);
  });

  it("validateSpatialGraph flags inverted min > max dimension ranges on portals and rooms", () => {
    const graph = makeMinimalGraph({
      portals: [
        {
          id: "p-bad",
          fromRoomId: "r-ent",
          toRoomId: "r-boss",
          direction: "east",
          widthYards: { min: 10, max: 5 },
          heightYards: { min: 9, max: 6 },
          bidirectional: true,
          origin: "observed",
          confidence: 0.9,
          locked: false,
          sourceIds: ["ev-1"],
        },
      ],
      rooms: [
        {
          ...makeMinimalGraph().rooms[0]!,
          bounds: {
            widthYards: { min: 25, max: 10 },
            lengthYards: { min: 30, max: 15 },
            heightYards: { min: 12, max: 8 },
          },
        },
        makeMinimalGraph().rooms[1]!,
      ],
    });

    const report = validateSpatialGraph(graph);
    assert.equal(report.valid, false);
    const rangeIssues = report.issues.filter((i) => i.code === "INVALID_DIMENSION_RANGE");
    assert.equal(rangeIssues.length, 5);
    assert.ok(rangeIssues.every((i) => i.severity === "error"));
  });

  it("buildReconstructionPlan produces distinct planIds for distinct transitions, baseGraph, coverage, and ambiguities", () => {
    const common = {
      projectId: "proj-sec",
      modes: {
        layout: "hybrid" as const,
        visual: "similar" as const,
        encounter: "faithful" as const,
        behavior: "faithful" as const,
      },
      evidence: [
        {
          id: "ev-1",
          kind: "description" as const,
          confidence: 0.8,
          summary: "Base evidence",
          roomIds: ["r-ent"],
          mechanicIds: [],
        },
      ],
    };

    const planBase = buildReconstructionPlan(common);
    const planWithGraph = buildReconstructionPlan({
      ...common,
      baseGraph: makeMinimalGraph({ graphId: "g-alpha" }),
    });
    const planWithOtherGraph = buildReconstructionPlan({
      ...common,
      baseGraph: makeMinimalGraph({ graphId: "g-beta" }),
    });
    const planWithTransition = buildReconstructionPlan({
      ...common,
      requestedTransitions: [
        { fromRoomId: "r-ent", toRoomId: "r-boss", reason: "Connect entrance to boss" },
      ],
    });
    const planWithCoverage = buildReconstructionPlan({
      ...common,
      observedCoverage: { topology: 0.5 },
    });
    const planWithAmbiguity = buildReconstructionPlan({
      ...common,
      ambiguities: [
        {
          id: "amb-1",
          topic: "Door width",
          chosenOption: "6y",
          alternativeOptions: ["4y"],
          sourceIds: ["ev-1"],
          confidenceGap: 0.2,
        },
      ],
    });

    const ids = new Set([
      planBase.planId,
      planWithGraph.planId,
      planWithOtherGraph.planId,
      planWithTransition.planId,
      planWithCoverage.planId,
      planWithAmbiguity.planId,
    ]);
    assert.equal(ids.size, 6);
  });

  it("buildReconstructionPlan returns score 0 when confidenceMean is 0 and no observedCoverage is supplied", () => {
    const plan = buildReconstructionPlan({
      projectId: "proj-zero",
      modes: {
        layout: "faithful",
        visual: "faithful",
        encounter: "faithful",
        behavior: "faithful",
      },
      evidence: [],
    });

    assert.equal(plan.fidelityReport.sourceConfidenceMean, 0);
    assert.equal(plan.fidelityReport.overallWeightedScore, 0);
    assert.ok(plan.fidelityReport.dimensions.every((d) => d.weightedScore === 0));
  });
});
