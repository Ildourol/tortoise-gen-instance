import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  planMultiAgentDungeonWorkflow,
  validateWorkPacketOwnership,
  type MultiAgentWorkflowInput,
  type WorkPacket,
} from "../src/v42/multi-agent.ts";

function baseInput(overrides: Partial<MultiAgentWorkflowInput> = {}): MultiAgentWorkflowInput {
  return {
    projectId: "sunken-crypt",
    title: "Sunken Crypt",
    themeId: "undead-crypt",
    mode: "reconstruct",
    sources: [
      { id: "vid-1", kind: "video", ref: "media/walkthrough.mp4" },
      { id: "img-1", kind: "image", ref: "media/boss-room.png" },
    ],
    ...overrides,
  };
}

describe("v42 multi-agent orchestration planner", () => {
  it("produces deterministic planId and deterministicDigest across repeated calls and source orderings", () => {
    const a = planMultiAgentDungeonWorkflow(baseInput());
    const b = planMultiAgentDungeonWorkflow(
      baseInput({
        sources: [
          { id: "img-1", kind: "image", ref: "media/boss-room.png" },
          { id: "vid-1", kind: "video", ref: "media/walkthrough.mp4" },
        ],
      }),
    );

    assert.equal(a.version, 1);
    assert.equal(a.planId, b.planId);
    assert.equal(a.deterministicDigest, b.deterministicDigest);
    assert.deepEqual(a.packets, b.packets);
    assert.match(a.planId, /^map-[0-9a-f]{16}$/);
    assert.match(a.deterministicDigest, /^[0-9a-f]{64}$/);
  });

  it("produces zero intra-wave ownership conflicts and achieves Wave 2 maxParallelism === 4", () => {
    const plan = planMultiAgentDungeonWorkflow(baseInput());

    assert.deepEqual(plan.ownershipConflicts, []);
    assert.equal(plan.totalWaves, 5);
    assert.equal(plan.maxParallelism, 4);

    const wave2 = plan.packets.filter((p) => p.wave === 2);
    assert.deepEqual(
      wave2.map((p) => p.packetId),
      ["layout-creative", "visual-atmosphere", "encounter-fsm", "patrol-graph"],
    );

    const review = plan.packets.find((p) => p.packetId === "independent-review");
    assert.ok(review);
    assert.equal(review.wave, 4);
    assert.deepEqual(review.exclusiveWritePaths, []);
    assert.match(review.t3DelegatePayload.task, /fact\/inferred\/invented/i);
    assert.match(review.t3DelegatePayload.task, /references\//);
    assert.match(review.t3DelegatePayload.task, /docs\/prompts\//);
    assert.match(review.t3DelegatePayload.task, /Projects Twow/);

    const playtest = plan.packets.find((p) => p.packetId === "playtest-rehearse");
    assert.ok(playtest);
    assert.equal(playtest.wave, 5);
    assert.equal(playtest.status, "pending");
    assert.deepEqual(playtest.blockers, []);
    assert.match(playtest.t3DelegatePayload.task, /offline-mock/);
  });

  it("includes creativityLevel and pluggable pass instructions in layout-creative when mode is creative", () => {
    const plan = planMultiAgentDungeonWorkflow(
      baseInput({
        mode: "creative",
        creativityLevel: "imaginative",
      }),
    );

    assert.equal(plan.creativityLevel, "imaginative");
    const layout = plan.packets.find((p) => p.packetId === "layout-creative");
    assert.ok(layout);
    assert.match(layout.t3DelegatePayload.task, /imaginative/);
    assert.match(layout.t3DelegatePayload.task, /pluggable creative layout passes/i);
  });

  it("catches deliberate exact and parent/child prefix overlaps in validateWorkPacketOwnership", () => {
    const makePacket = (packetId: string, wave: number, exclusiveWritePaths: string[]): WorkPacket => ({
      packetId,
      wave,
      role: "layout-designer",
      dependsOn: [],
      exclusiveWritePaths,
      readOnlyPaths: [],
      expectedOutputs: [],
      verificationCommand: "npm run check",
      status: "pending",
      blockers: [],
      t3DelegatePayload: {
        role: "implementation",
        title: packetId,
        mode: "async",
        task: "test",
      },
    });

    const conflicts = validateWorkPacketOwnership([
      makePacket("alpha", 2, ["artifacts/out/layout/"]),
      makePacket("beta", 2, ["artifacts/out/layout/rooms/"]),
      makePacket("gamma", 2, ["artifacts/out/layout"]),
      makePacket("delta", 3, ["artifacts/out/layout/"]),
    ]);

    assert.ok(conflicts.length >= 2);
    assert.ok(
      conflicts.some(
        (c) =>
          c.wave === 2 &&
          c.packetIds[0] === "alpha" &&
          c.packetIds[1] === "beta",
      ),
    );
    assert.ok(
      conflicts.some(
        (c) =>
          c.wave === 2 &&
          c.packetIds[0] === "alpha" &&
          c.packetIds[1] === "gamma",
      ),
    );
    assert.equal(
      conflicts.some((c) => c.wave === 3),
      false,
    );
  });

  it("rejects traversal and absolute outDir values", () => {
    for (const badOutDir of ["../escape", "artifacts/../../escape", "/abs/path", "C:\\temp\\bad", ""]) {
      assert.throws(
        () => planMultiAgentDungeonWorkflow(baseInput({ outDir: badOutDir })),
        /outDir/i,
      );
    }
  });

  it("skips Wave 1 cleanly when sources is empty and omits Wave 5 when includePlaytest is false", () => {
    const plan = planMultiAgentDungeonWorkflow(
      baseInput({
        sources: [],
        includePlaytest: false,
      }),
    );

    assert.equal(plan.packets.some((p) => p.wave === 1), false);
    assert.equal(plan.packets.some((p) => p.wave === 5), false);
    assert.equal(plan.totalWaves, 3);
    assert.equal(plan.maxParallelism, 4);

    const wave2 = plan.packets.filter((p) => p.wave === 2);
    for (const pkt of wave2) {
      assert.deepEqual(pkt.dependsOn, []);
    }
  });

  it("assigns suggestedProvider round-robin across preferredProviders", () => {
    const plan = planMultiAgentDungeonWorkflow(
      baseInput({
        preferredProviders: ["codex", "gemini", "claude"],
      }),
    );

    const assigned = plan.packets.map((p) => p.t3DelegatePayload.suggestedProvider);
    assert.deepEqual(assigned, [
      "codex",
      "gemini",
      "claude",
      "codex",
      "gemini",
      "claude",
      "codex",
      "gemini",
    ]);
  });

  it("omits suggestedProvider when preferredProviders is not set", () => {
    const plan = planMultiAgentDungeonWorkflow(baseInput());
    for (const pkt of plan.packets) {
      assert.equal("suggestedProvider" in pkt.t3DelegatePayload, false);
    }
  });

  it("blocks playtest packet with AUTH-05 when live realm is unapproved", () => {
    const plan = planMultiAgentDungeonWorkflow(
      baseInput({
        liveRealmApproved: false,
      }),
    );

    const playtest = plan.packets.find((p) => p.packetId === "playtest-rehearse");
    assert.ok(playtest);
    assert.equal(playtest.status, "blocked");
    assert.ok(playtest.blockers.some((b) => b.includes("AUTH-05")));
  });
});
