import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ADT_TILE_SIZE,
  computeTileShift,
  relocatePlacementCoords,
} from "../src/formats/adt/relocate.ts";
import {
  MCVT_VERTEX_COUNT,
  mirrorChunkHeightsX,
  rotateChunkHeights90,
} from "../src/geometry/chunk-transform.ts";
import {
  AGENT_ROLE_SKILLS,
  buildMultiAgentDungeonPlan,
  verifySkillConnections,
} from "../src/workflow/multi-agent-orchestrator.ts";

describe("Multi-Agent Dungeon Orchestrator & Skills Library", () => {
  it("verifies every role SKILL.md referenced by AGENT_ROLE_SKILLS exists on disk", () => {
    const report = verifySkillConnections(process.cwd());
    assert.equal(report.passed, true);
    assert.equal(report.missingSkillPaths.length, 0);
    assert.equal(report.existingSkills, Object.keys(AGENT_ROLE_SKILLS).length);
    assert.equal(report.totalSkills, Object.keys(AGENT_ROLE_SKILLS).length);
  });

  it("builds a deterministic 4-wave plan with disjoint write allowlists", () => {
    const plan = buildMultiAgentDungeonPlan({
      dungeonId: "sample-desert-dungeon",
      theme: "desert-ancient-city",
      targetClient: "1.12",
    });
    assert.equal(plan.waves.length, 4);
    assert.equal(plan.hasDisjointWriteAllowlists, true);
    assert.ok(plan.allConnectedCapabilities.includes("multi-agent-orchestrator"));
    assert.equal(plan.waves[0]?.waveNumber, 1);
    assert.equal(plan.waves[3]?.waveNumber, 4);
    assert.ok(plan.waves.flatMap((w) => w.tasks).length >= 6);
  });
});

describe("Clean-Room Upstream Utilities (relocate & chunk-transform)", () => {
  it("computes exact ADT tile shifts and relocates placements", () => {
    const shift = computeTileShift(32, 32, 33, 31);
    assert.equal(shift.dx, -ADT_TILE_SIZE);
    assert.equal(shift.dy, ADT_TILE_SIZE);

    const moved = relocatePlacementCoords(
      { x: 100, y: 200, z: 12 },
      { x: 32, y: 32 },
      { x: 33, y: 31 },
    );
    assert.equal(moved.x, 100 - ADT_TILE_SIZE);
    assert.equal(moved.y, 200 + ADT_TILE_SIZE);
    assert.equal(moved.z, 12);
  });

  it("rotates 145-vertex MCVT chunk heights 4x90° back to identity", () => {
    const heights = new Float32Array(MCVT_VERTEX_COUNT);
    for (let i = 0; i < MCVT_VERTEX_COUNT; i++) {
      heights[i] = i * 0.5;
    }
    const r4 = rotateChunkHeights90(
      rotateChunkHeights90(rotateChunkHeights90(rotateChunkHeights90(heights))),
    );
    assert.deepEqual(Array.from(r4), Array.from(heights));
  });

  it("mirrors 145-vertex MCVT chunk heights 2xX back to identity", () => {
    const heights = new Float32Array(MCVT_VERTEX_COUNT);
    for (let i = 0; i < MCVT_VERTEX_COUNT; i++) {
      heights[i] = i * 0.25 + 1;
    }
    const m2 = mirrorChunkHeightsX(mirrorChunkHeightsX(heights));
    assert.deepEqual(Array.from(m2), Array.from(heights));
  });
});
