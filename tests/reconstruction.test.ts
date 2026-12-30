import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  RECONSTRUCTION_MODES,
  THEME_IDS,
  buildReconstructionPlan,
  deduplicateLandmarks,
  diffSpatialGraphs,
  escapeSqlString,
  generateBspDungeon,
  generateCaveAutomata,
  generateCreatureMovementSqlPair,
  generateGraphDungeon,
  generateVmangosBossAiCpp,
  getTheme,
  inferEncounterFsm,
  inferPatrolGraph,
  linkMultiFloor,
  listThemes,
  mergePreservingLocked,
  resolveThemeAssets,
  validatePatrolGraph,
  validateSemanticTopology,
  validateSpatialGraph,
  type SpatialGraph,
  type SpatialRoom,
} from "../src/reconstruction/index.ts";
import { escapeHtml, renderInspectionHtml as renderHtmlDirect } from "../src/preview/html.ts";

function makeBaseGraph(): SpatialGraph {
  return {
    schemaVersion: 1,
    graphId: "g-1",
    mapName: "Test Keep",
    floors: [
      {
        id: "f-0",
        index: 0,
        label: "Ground",
        elevationYards: 0,
        heightYards: { min: 6, max: 12 },
        origin: "observed",
        locked: true,
      },
      {
        id: "f-1",
        index: 1,
        label: "Upper",
        elevationYards: 12,
        heightYards: { min: 6, max: 10 },
        origin: "inferred",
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
          widthYards: { min: 20, max: 20 },
          lengthYards: { min: 20, max: 20 },
          heightYards: { min: 8, max: 8 },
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
        label: "Hall",
        kind: "chamber",
        bounds: {
          widthYards: { min: 24, max: 24 },
          lengthYards: { min: 24, max: 24 },
          heightYards: { min: 10, max: 10 },
        },
        transform: { origin: { x: 32, y: 0, z: 0 }, yawDeg: 0, scale: 1 },
        origin: "inferred",
        confidence: 0.7,
        locked: false,
        sourceIds: ["ev-1"],
        tags: ["progression"],
      },
      {
        id: "r-boss",
        floorId: "f-1",
        label: "Sanctum",
        kind: "boss-arena",
        bounds: {
          widthYards: { min: 30, max: 30 },
          lengthYards: { min: 30, max: 30 },
          heightYards: { min: 12, max: 12 },
        },
        transform: { origin: { x: 64, y: 0, z: 12 }, yawDeg: 0, scale: 1 },
        origin: "invented",
        confidence: 0.5,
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
        widthYards: { min: 5, max: 5 },
        heightYards: { min: 6, max: 6 },
        bidirectional: true,
        origin: "observed",
        confidence: 0.9,
        locked: true,
        sourceIds: ["ev-1"],
      },
    ],
    verticalLinks: [
      {
        id: "vl-1",
        kind: "stairs",
        fromRoomId: "r-hall",
        toRoomId: "r-boss",
        fromFloorId: "f-0",
        toFloorId: "f-1",
        elevationDeltaYards: 12,
        widthYards: 5,
        heightYards: 6,
        runYards: 18,
        origin: "inferred",
        confidence: 0.75,
        locked: false,
        sourceIds: ["ev-1"],
      },
    ],
    landmarks: [
      {
        id: "lm-1",
        roomId: "r-hall",
        floorId: "f-0",
        kind: "statue",
        label: "Stone King",
        position: { x: 30, y: 0, z: 0 },
        origin: "observed",
        confidence: 0.9,
        locked: false,
        sourceIds: ["ev-1"],
      },
      {
        id: "lm-2",
        roomId: "r-hall",
        floorId: "f-0",
        kind: "statue",
        label: "stone  king ",
        position: { x: 31, y: 1, z: 0 },
        origin: "inferred",
        confidence: 0.6,
        locked: false,
        sourceIds: ["ev-2"],
      },
    ],
    encounters: [
      {
        id: "enc-ref-1",
        roomId: "r-boss",
        encounterId: "boss-warden",
        role: "boss",
        origin: "inferred",
        confidence: 0.8,
        locked: false,
        sourceIds: ["ev-2"],
      },
    ],
    routeObservations: [],
  };
}

describe("spatial-graph", () => {
  it("validates connectivity, reachability, vertical links, and duplicate landmarks", () => {
    const graph = makeBaseGraph();
    const report = validateSpatialGraph(graph);
    assert.equal(report.valid, true);
    assert.equal(report.unreachableRoomIds.length, 0);
    assert.equal(report.unreachableBossRoomIds.length, 0);
    assert.equal(report.duplicateLandmarkPairs.length, 1);

    const dedup = deduplicateLandmarks(graph, 5);
    assert.equal(dedup.mergedCount, 1);
    assert.equal(dedup.graph.landmarks.length, 1);
    assert.deepEqual(dedup.graph.landmarks[0]!.sourceIds, ["ev-1", "ev-2"]);
  });

  it("flags narrow doorways and unreachable boss rooms", () => {
    const base = makeBaseGraph();
    const broken: SpatialGraph = {
      ...base,
      portals: [
        {
          ...base.portals[0]!,
          widthYards: { min: 2.0, max: 2.5 },
        },
      ],
      verticalLinks: [],
    };
    const report = validateSpatialGraph(broken);
    assert.equal(report.valid, false);
    assert.ok(report.issues.some((i) => i.code === "DOORWAY_TOO_NARROW"));
    assert.ok(report.issues.some((i) => i.code === "UNREACHABLE_BOSS"));
  });

  it("diffs and selectively regenerates preserving locked rooms and portals verbatim", () => {
    const base = makeBaseGraph();
    const modifiedEnt: SpatialRoom = {
      ...base.rooms[0]!,
      label: "SHOULD NOT OVERWRITE",
      locked: false,
    };
    const modifiedHall: SpatialRoom = {
      ...base.rooms[1]!,
      label: "Expanded Hall",
    };
    const candidate: SpatialGraph = {
      ...base,
      rooms: [modifiedEnt, modifiedHall, base.rooms[2]!],
      portals: [],
    };

    const diff = diffSpatialGraphs(base, candidate);
    assert.ok(diff.rooms.lockedPreservedIds.includes("r-ent"));
    assert.ok(diff.portals.lockedPreservedIds.includes("p-1"));

    const merged = mergePreservingLocked(base, candidate);
    const mergedEnt = merged.graph.rooms.find((r) => r.id === "r-ent");
    const mergedHall = merged.graph.rooms.find((r) => r.id === "r-hall");
    assert.equal(mergedEnt?.label, "Entrance");
    assert.equal(mergedHall?.label, "Expanded Hall");
    assert.equal(merged.graph.portals.length, 1);
    assert.equal(merged.graph.portals[0]!.id, "p-1");
  });
});

describe("modes", () => {
  it("supports all 10 reconstruction modes without silent substitution", () => {
    assert.equal(RECONSTRUCTION_MODES.length, 10);
    for (const mode of RECONSTRUCTION_MODES) {
      const plan = buildReconstructionPlan({
        projectId: "proj-test",
        modes: { layout: mode, visual: mode, encounter: mode, behavior: mode },
        evidence: [
          {
            id: "ev-1",
            kind: "description",
            confidence: 0.8,
            summary: "Observed keep",
            roomIds: ["r-ent"],
            mechanicIds: ["m-1"],
          },
        ],
        requestedTransitions: [
          {
            fromRoomId: "r-ent",
            toRoomId: "r-hall",
            reason: "Missing hallway footage",
            origin: "inferred",
          },
        ],
        lockedIds: ["r-ent"],
        lockedPointers: ["/rooms/0"],
      });
      assert.equal(plan.substitutedModes, false);
      assert.equal(plan.requestedModes.layout, mode);
      assert.equal(plan.transitions[0]!.origin, "inferred");
      assert.notEqual(plan.transitions[0]!.origin, "observed");
      assert.ok(plan.preservedLocks.ids.includes("r-ent"));
      assert.equal(plan.fidelityReport.dimensions.length, 7);
      if (mode === "modify-existing") {
        assert.equal(plan.ready, false);
        assert.ok(plan.issues.some((i) => i.code === "MISSING_BASE_GRAPH"));
      } else {
        assert.equal(plan.ready, true);
      }
    }
  });
});

describe("encounter-infer", () => {
  it("infers multi-phase FSM, validates spell catalog honestly, and generates C++17 scaffold", () => {
    const fsm = inferEncounterFsm(
      [
        { id: "o1", timestampMs: 0, kind: "pull", sourceId: "log-1" },
        { id: "o2", timestampMs: 4000, kind: "cast", sourceId: "log-1", spellId: 1001, spellName: "Shadow Bolt" },
        { id: "o3", timestampMs: 12000, kind: "cast", sourceId: "log-1", spellId: 1001, spellName: "Shadow Bolt" },
        { id: "o4", timestampMs: 20000, kind: "cast", sourceId: "log-1", spellId: 1001, spellName: "Shadow Bolt" },
        { id: "o5", timestampMs: 25000, kind: "hp-threshold", sourceId: "log-1", hpPercent: 50, phaseLabel: "Shadow Storm" },
        { id: "o6", timestampMs: 28000, kind: "cast", sourceId: "log-1", spellId: 9999, spellName: "Mystery Curse" },
        { id: "o7", timestampMs: 30000, kind: "add-spawn", sourceId: "log-1", addEntry: 1234, addCount: 3 },
        { id: "o8", timestampMs: 120000, kind: "enrage", sourceId: "log-1" },
        { id: "o9", timestampMs: 125000, kind: "wipe", sourceId: "log-1" },
      ],
      {
        encounterName: "Warden Malakor",
        bossEntry: 55555,
        spellCatalog: [
          { spellId: 1001, name: "Shadow Bolt", status: "verified" },
          { spellId: 2002, name: "Alt Bolt", status: "equivalent", equivalentTo: 1001 },
        ],
      },
    );

    assert.equal(fsm.phases.length, 2);
    assert.equal(fsm.pullObserved, true);
    assert.equal(fsm.wipeObserved, true);
    assert.equal(fsm.enrageObservedMs, 120000);
    assert.equal(fsm.phases[0]!.spells[0]!.validationStatus, "verified");
    assert.equal(fsm.phases[0]!.spells[0]!.isApproximate, true);
    assert.equal(fsm.phases[1]!.spells[0]!.validationStatus, "custom-approval-required");

    const cpp = generateVmangosBossAiCpp(fsm, {
      className: "boss_warden_malakorAI",
      scriptName: "boss_warden_malakor",
      sourceRevision: "abc123",
    });
    assert.ok(cpp.includes("PROVENANCE HEADER"));
    assert.ok(cpp.includes("PHASE_1 = 1"));
    assert.ok(cpp.includes("PHASE_2 = 2"));
    assert.ok(cpp.includes("duplicate-event guard"));
    assert.ok(cpp.includes("EnterEvadeMode()"));
    assert.ok(cpp.includes("DespawnEncounterAdds()"));
  });
});

describe("patrol-infer", () => {
  it("never confirms a loop from a single path, validates avoid boxes/doorways, and emits paired SQL", () => {
    const patrol = inferPatrolGraph(
      [
        { id: "p1", groupId: "guard-a", sourceId: "vid-1", timestampMs: 0, position: { x: 0, y: 0, z: 0 }, floorId: "f-0" },
        { id: "p2", groupId: "guard-a", sourceId: "vid-1", timestampMs: 5000, position: { x: 10, y: 0, z: 0 }, floorId: "f-0" },
        { id: "p3", groupId: "guard-a", sourceId: "vid-1", timestampMs: 10000, position: { x: 10, y: 10, z: 0 }, floorId: "f-0" },
        { id: "p4", groupId: "guard-a", sourceId: "vid-1", timestampMs: 15000, position: { x: 0, y: 0, z: 0 }, floorId: "f-0" },
      ],
      {
        requestedMode: "loop",
        creatureGuidByGroup: { "guard-a": 70001 },
      },
    );

    const group = patrol.groups[0]!;
    assert.equal(group.loopConfirmed, false);
    assert.equal(group.segments[group.segments.length - 1]!.origin, "candidate");

    const val = validatePatrolGraph(patrol, {
      walkableBounds: { id: "walk", min: { x: -5, y: -5, z: -2 }, max: { x: 20, y: 20, z: 5 } },
      avoidBoxes: [{ id: "pillar-1", min: { x: 9, y: -1, z: -1 }, max: { x: 11, y: 1, z: 2 } }],
      doorways: [{ id: "door-1", position: { x: 10, y: 10, z: 0 }, widthYards: 3, requiredMinWidthYards: 4.5 }],
    });
    assert.equal(val.valid, false);
    assert.ok(val.issues.some((i) => i.code === "INSIDE_AVOID_BOX"));
    assert.ok(val.issues.some((i) => i.code === "DOORWAY_TOO_NARROW"));

    const sqlPair = generateCreatureMovementSqlPair(patrol, {
      ownershipRef: "own-1",
      serverSchemaSha256: "deadbeef",
      commentPrefix: "o'reilly",
    });
    assert.equal(sqlPair.rowCount, 4);
    assert.ok(sqlPair.forwardSql.includes("START TRANSACTION;"));
    assert.ok(sqlPair.forwardSql.includes("o''reilly"));
    assert.ok(sqlPair.rollbackSql.includes("<=>"));
    assert.ok(sqlPair.rollbackSql.includes(`pairId: ${sqlPair.pairId}`));
    assert.equal(escapeSqlString("a'b\\c"), "a''b\\\\c");
  });
});

describe("themes", () => {
  it("registers all 11 V4.2 themes and reports missing assets and substitutions", () => {
    assert.equal(THEME_IDS.length, 11);
    assert.equal(listThemes().length, 11);
    const scarlet = getTheme("scarlet");
    assert.equal(scarlet.id, "scarlet");

    const resolution = resolveThemeAssets("scarlet", [
      { role: "scarlet.wall", logicalPath: "synth/scarlet-wall", status: "synthetic", themeTags: ["sandstone"] },
      { role: "crypt.brazier", logicalPath: "synth/crypt-brazier", status: "unverified", themeTags: ["iron"] },
    ]);
    assert.equal(resolution.complete, false);
    assert.ok(resolution.missingRoles.includes("scarlet.brazier"));
    assert.ok(resolution.substitutions.some((s) => s.missingRole === "scarlet.brazier"));
  });
});

describe("procedural", () => {
  it("generates deterministic graph, BSP, cave automata, and multi-floor dungeons", () => {
    const g1 = generateGraphDungeon({ seed: 42 });
    const g2 = generateGraphDungeon({ seed: 42 });
    assert.deepEqual(g1, g2);
    assert.equal(validateSpatialGraph(g1).valid, true);
    assert.equal(validateSemanticTopology(g1).valid, true);

    const b1 = generateBspDungeon({ seed: 101 });
    const b2 = generateBspDungeon({ seed: 101 });
    assert.deepEqual(b1, b2);
    assert.equal(validateSpatialGraph(b1).valid, true);

    const c1 = generateCaveAutomata({ seed: 77, width: 32, height: 24 });
    const c2 = generateCaveAutomata({ seed: 77, width: 32, height: 24 });
    assert.deepEqual(c1, c2);
    assert.equal(c1.borderSealed, true);
    assert.ok(c1.largestRegionCells > 0);

    const f0 = generateGraphDungeon({ seed: 1, floorId: "fl-0", floorElevationYards: 0 });
    const f1 = generateGraphDungeon({ seed: 2, floorId: "fl-1", floorElevationYards: 12 });
    const linked = linkMultiFloor([f0, f1], { seed: 9, preferredLinkKind: "stairs" });
    assert.equal(linked.floors.length, 2);
    assert.equal(linked.verticalLinks.length, 1);
  });
});

describe("html preview", () => {
  it("renders deterministic self-contained HTML and escapes untrusted text against XSS", () => {
    const graph = makeBaseGraph();
    const html1 = renderHtmlDirect({
      title: `<script>alert("xss")</script> Keep`,
      graph,
      theme: getTheme("scarlet"),
      evidence: [
        {
          id: "ev-1",
          kind: "video",
          timestampMs: 65000,
          confidence: 0.9,
          summary: `<img src=x onerror=alert(1)> Hallway`,
          roomIds: ["r-ent"],
          mechanicIds: [],
        },
      ],
    });
    const html2 = renderHtmlDirect({
      title: `<script>alert("xss")</script> Keep`,
      graph,
      theme: getTheme("scarlet"),
      evidence: [
        {
          id: "ev-1",
          kind: "video",
          timestampMs: 65000,
          confidence: 0.9,
          summary: `<img src=x onerror=alert(1)> Hallway`,
          roomIds: ["r-ent"],
          mechanicIds: [],
        },
      ],
    });
    assert.equal(html1, html2);
    assert.equal(html1.includes("<script>"), false);
    assert.ok(html1.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
    assert.ok(html1.includes("01:05"));
    assert.equal(escapeHtml(`<b>"x"&'y'</b>`), `&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/b&gt;`);
    assert.equal(html1.includes("https://"), false);
    assert.equal(html1.includes("http://"), false);
  });
});
