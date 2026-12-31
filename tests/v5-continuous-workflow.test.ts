import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CAPABILITY_REGISTRY,
  WORKFLOW_STAGES,
  buildUniversalWorkflowPlan,
  selectCapabilities,
} from "../src/workflow/index.ts";
import {
  promoteKnowledgeRecord,
  retireKnowledgeRecord,
  retrieveKnowledge,
  type KnowledgeRecord,
} from "../src/learning/index.ts";

describe("V5 Continuous Improvement & Universal Dungeon Workflow", () => {
  it("exposes 12 canonical workflow stages and 27 capabilities", () => {
    assert.equal(WORKFLOW_STAGES.length, 12);
    assert.equal(CAPABILITY_REGISTRY.length, 27);
  });

  it("plans contrasting inputs (video desert city vs prompt cavern/fortress) deterministically", () => {
    const videoPlanA = buildUniversalWorkflowPlan({
      runId: "run-desert-1",
      inputKind: "video",
      seed: "desert-city-seed",
      includeExternalPlaytest: false,
    });
    const videoPlanB = buildUniversalWorkflowPlan({
      runId: "run-desert-1",
      inputKind: "video",
      seed: "desert-city-seed",
      includeExternalPlaytest: false,
    });
    assert.deepEqual(videoPlanA.runManifest, videoPlanB.runManifest);
    assert.ok(videoPlanA.runManifest.selectedCapabilities.includes("multimodal-ingest"));
    assert.ok(
      videoPlanA.runManifest.skippedCapabilities.some((s) => s.id === "turtle-agent-playtest"),
    );

    const promptPlan = buildUniversalWorkflowPlan({
      runId: "run-keep-1",
      inputKind: "prompt",
      seed: "haunted-keep-seed",
      includeExternalPlaytest: false,
    });
    assert.ok(promptPlan.runManifest.skippedCapabilities.some((s) => s.id === "multimodal-ingest"));

    const sel = selectCapabilities({ runId: "run-hybrid-1", inputKind: "hybrid", seed: "hybrid-1" });
    assert.ok(sel.selected.includes("multimodal-ingest"));
  });

  it("retrieves knowledge deterministically and enforces promotion/rejection/retirement", () => {
    const records: KnowledgeRecord[] = [
      {
        id: "k-mcal-transpose",
        version: "1.0.0",
        title: "MCAL row/col transpose",
        kind: "rule",
        status: "validated",
        source: "ref-desert-v1",
        date: "2026-12-30",
        clientCompatibility: ["tw11817979"],
        tags: ["mcal", "terrain"],
        themes: ["desert-ancient-city"],
        evidence: ["V9 screenshot confirmed clean blending"],
        confidence: 0.95,
        transferTested: false,
      },
      {
        id: "k-old-wall-stub",
        version: "1.0.0",
        title: "Old stub wall path",
        kind: "failure",
        status: "deprecated",
        source: "ref-desert-legacy",
        date: "2026-12-30",
        clientCompatibility: ["tw11817979"],
        tags: ["mcal", "walls"],
        themes: ["desert-ancient-city"],
        evidence: ["MISS in model.MPQ"],
        confidence: 1.0,
        transferTested: false,
      },
    ];

    const filtered = retrieveKnowledge(records, { tags: ["mcal"] });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]?.id, "k-mcal-transpose");

    const promoted = promoteKnowledgeRecord(records[0]!, true);
    assert.equal(promoted.record.status, "promoted");

    const rejected = promoteKnowledgeRecord(records[0]!, false);
    assert.equal(rejected.record.status, "rejected");

    const retired = retireKnowledgeRecord(records[0]!, "Superseded by v2 rule");
    assert.equal(retired.record.status, "deprecated");
  });
});
