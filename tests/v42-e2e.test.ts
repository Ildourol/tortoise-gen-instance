import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runBenchmarks } from "../src/v42/benchmark.ts";
import { runSyntheticDemo } from "../src/v42/demo.ts";

describe("V4.2 End-to-End Synthetic Demo", () => {
  it("runs complete offline pipeline with security, honesty, synthesis, loopback playtest, and schema checks", async () => {
    const res = await runSyntheticDemo({ seed: 42001 });

    // Ingestion & no-bypass honesty
    assert.equal(res.ingestion.youtubeStatus, "blocked");
    assert.equal(res.ingestion.youtubeBlockedHonestly, true);
    assert.equal(res.ingestion.totalSources, 5);
    assert.ok(res.ingestion.accessibleCount >= 4);
    assert.ok(res.ingestion.flaggedCount >= 1);

    // Cache warm hits
    assert.equal(res.cache.coldHits, 0);
    assert.equal(res.cache.coldMisses, 2);
    assert.equal(res.cache.warmHits, 2);
    assert.equal(res.cache.warmMisses, 0);
    assert.equal(res.cache.warmHitRate, 1);

    // Media scene changes & coverage ledger honesty
    assert.equal(res.media.frameCount, 6);
    assert.ok(res.media.sceneChangeCount >= 2);
    assert.equal(res.media.partialLedger.status, "partial");
    assert.ok(res.media.partialLedger.missingIntervals.length > 0);
    assert.equal(res.media.fullLedger.status, "full");
    assert.equal(res.media.fullLedger.coverageRatio, 1);

    // Parsing & prompt injection neutralization
    assert.ok(res.parsing.hardConstraintCount >= 2);
    assert.ok(res.parsing.preferenceConstraintCount >= 1);
    assert.equal(res.parsing.injectionFlagged, true);
    assert.equal(res.parsing.injectionNeutralized, true);
    assert.equal(res.parsing.catalogMatchedId, "cat-dwarf-wall-01");
    assert.equal(res.parsing.inventedAssets, false);

    // Cross-source conflict produces explicit open question
    assert.ok(res.reconciliation.conflictCount >= 1);
    assert.ok(res.reconciliation.openQuestionCount >= 1);
    assert.ok(res.reconciliation.openQuestionFields.includes("room-count"));

    // Locked entrance room preserved & hybrid transitions labeled non-observed
    assert.equal(res.reconstruction.graphValid, true);
    assert.equal(res.reconstruction.lockedRoomPreserved, true);
    assert.ok(res.reconstruction.transitionOrigins.length === 2);
    assert.ok(
      res.reconstruction.transitionOrigins.every(
        (o) => o === "inferred" || o === "invented",
      ),
    );

    // C++17 scaffold, paired SQL, theme assets, XSS-safe HTML
    assert.match(res.synthesis.bossCpp, /ScriptedAI/);
    assert.match(res.synthesis.bossCpp, /UpdateAI/);
    assert.equal(res.synthesis.patrolValid, true);
    assert.ok(res.synthesis.sqlRowCount > 0);
    assert.match(res.synthesis.forwardSql, /START TRANSACTION;/);
    assert.match(res.synthesis.rollbackSql, /DELETE FROM `creature_movement`/);
    assert.equal(res.synthesis.themeReport.themeId, "dwarven-excavation");
    assert.equal(res.synthesis.themeReport.complete, true);
    assert.equal(res.synthesis.htmlHasEscapedXss, true);
    assert.equal(res.synthesis.htmlHasRawScriptTag, false);

    // Real 127.0.0.1 loopback mock server: baseline defect detected & candidate wins
    assert.ok(res.playtest.scenarioCount >= 7);
    assert.equal(res.playtest.baselineReport.completed, false);
    assert.ok(res.playtest.baselineReport.defects.length >= 1);
    assert.equal(res.playtest.classifiedDefectCategory, "extraction");
    assert.equal(res.playtest.candidateReport.completed, true);
    assert.equal(res.playtest.comparison.verdict, "improved");
    assert.equal(res.playtest.lockedProposalBlocked, true);

    // All V4.2 schema validations passed
    for (const key of [
      "reference-manifest",
      "video-coverage",
      "spatial-graph",
      "encounter-fsm",
      "patrol-graph",
      "fidelity-report",
    ]) {
      assert.equal(res.schemaValidations[key], true, `Expected schema ${key} valid`);
    }
  });

  it("is deterministic across repeated calls with the same seed", async () => {
    const a = await runSyntheticDemo({ seed: 77777 });
    const b = await runSyntheticDemo({ seed: 77777 });
    assert.equal(a.demoDigestSha256, b.demoDigestSha256);
    assert.equal(a.ingestion.batchSha256, b.ingestion.batchSha256);
    assert.equal(a.synthesis.patrolSqlPairId, b.synthesis.patrolSqlPairId);
    assert.equal(a.reconstruction.plan.planId, b.reconstruction.plan.planId);
  });
});

describe("V4.2 Reproducible Benchmarks", () => {
  it("completes small/medium/large dungeons and short/medium/long media with 100% warm cache hits and deterministic hashes", () => {
    const report = runBenchmarks();
    assert.equal(report.allDeterministic, true);
    assert.equal(report.dungeons.length, 3);
    assert.equal(report.media.length, 3);

    for (const d of report.dungeons) {
      assert.equal(d.sameSha256, true);
      assert.equal(d.graphValid, true);
      assert.ok(d.durationMs >= 0);
      assert.ok(d.bspRooms > 0);
      assert.ok(d.graphRooms > 0);
      assert.ok(d.htmlBytes > 0);
    }

    for (const m of report.media) {
      assert.equal(m.sameSha256, true);
      assert.equal(m.coldHits, 0);
      assert.equal(m.coldMisses, 1);
      assert.equal(m.warmHits, 1);
      assert.equal(m.warmMisses, 0);
      assert.equal(m.warmHitRate, 1);
      assert.ok(m.coldDurationMs >= 0);
      assert.ok(m.warmDurationMs >= 0);
    }
  });
});
