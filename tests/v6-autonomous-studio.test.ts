import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateCompetingConcepts } from "../src/design/concept-studio.ts";
import {
  NATIVE_PATTERNS,
  findNativePatterns,
  getNativePattern,
} from "../src/design/native-patterns.ts";
import { runIterativeRepairLoop } from "../src/workflow/iterative-repair.ts";

describe("V6 Autonomous Dungeon Design Studio", () => {
  it("generates 3 distinct competing concepts deterministically from seed", () => {
    const a = generateCompetingConcepts({
      brief: "multi-level desert temple city with oasis canal and elevated sanctum",
      seed: 60002,
      themeId: "desert-ancient-city",
      mode: "auto",
    });
    const b = generateCompetingConcepts({
      brief: "multi-level desert temple city with oasis canal and elevated sanctum",
      seed: 60002,
      themeId: "desert-ancient-city",
      mode: "auto",
    });
    assert.equal(a.concepts.length, 3);
    const topos = new Set(a.concepts.map((c) => c.topology));
    assert.equal(topos.size, 3);
    assert.deepEqual(a.concepts, b.concepts);
    assert.ok(a.winner !== null);

    const preview = generateCompetingConcepts({
      brief: "haunted gothic fortress",
      seed: 42,
      mode: "preview-only",
    });
    assert.equal(preview.winner, null);
    assert.equal(preview.selectedConceptId, null);
  });

  it("exposes 10 searchable native dungeon patterns", () => {
    assert.equal(Object.keys(NATIVE_PATTERNS).length, 10);
    const looping = getNativePattern("looping-city");
    assert.ok(looping !== undefined);
    assert.ok(findNativePatterns({ theme: looping.suitableThemes[0]! }).length >= 1);
  });

  it("bounds iterative repair to 3 rounds, stops early on pass, rejects regressions, and preserves locked regions", () => {
    const early = runIterativeRepairLoop({
      initialCandidate: {
        candidateId: "cand-0",
        round: 0,
        score: 85,
        technicalGatePassed: true,
        lockedRegions: ["room_01"],
        issues: [],
      },
      proposeCandidate: () => {
        throw new Error("should not be called when initial candidate already passes");
      },
    });
    assert.equal(early.stoppedEarly, true);
    assert.equal(early.acceptedCandidate.candidateId, "cand-0");

    const repaired = runIterativeRepairLoop({
      initialCandidate: {
        candidateId: "cand-0",
        round: 0,
        score: 60,
        technicalGatePassed: true,
        lockedRegions: ["room_01"],
        issues: [{ severity: "high", confidence: 0.9, region: "room_02", repairCost: 1 }],
      },
      maxRounds: 3,
      targetScore: 80,
      proposeCandidate: (ctx) => {
        if (ctx.round === 1) {
          // Regression: score drops
          return {
            candidateId: "cand-1-bad",
            round: 1,
            score: 50,
            technicalGatePassed: true,
            lockedRegions: ["room_01"],
            changedRegion: "room_02",
            issues: [],
          };
        }
        if (ctx.round === 2) {
          // Locked region violation
          return {
            candidateId: "cand-2-locked",
            round: 2,
            score: 95,
            technicalGatePassed: true,
            lockedRegions: ["room_01"],
            changedRegion: "room_01",
            issues: [],
          };
        }
        return {
          candidateId: "cand-3-good",
          round: 3,
          score: 82,
          technicalGatePassed: true,
          lockedRegions: ["room_01"],
          changedRegion: "room_02",
          issues: [],
        };
      },
    });
    assert.equal(repaired.acceptedCandidate.candidateId, "cand-3-good");
    assert.equal(repaired.rejectedCount, 2);
    assert.deepEqual(repaired.untouchedLockedRegions, ["room_01"]);
  });
});
