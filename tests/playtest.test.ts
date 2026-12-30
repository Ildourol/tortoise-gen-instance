import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rational } from "../src/core/coords.ts";
import { HmdError } from "../src/core/errors.ts";
import { member } from "../src/core/fs-safe.ts";
import { sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import type {
  Ctx,
  Doc,
  Entity,
  Id,
  Inputs,
  Limits,
  ProfileId,
  Route,
  Run,
  Scene,
  Sha,
  Telemetry,
  V,
  Verified,
} from "../src/core/types.ts";
import { analyze, check, emit, rehearse, verifyTelemetryBytes } from "../src/playtest/index.ts";
import { validatePlanDocument } from "../src/playtest/plan-emitter.ts";
import { applyPatchToBlueprint } from "../src/optimizer/mutations.ts";
import { attach } from "../operator/slot.ts";

const SHA_A = "a".repeat(64) as Sha;
const SHA_B = "b".repeat(64) as Sha;
const SHA_C = "c".repeat(64) as Sha;

const DEFAULT_LIMITS: Limits = {
  jsonBytes: 16 * 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1024,
  visits: 4096,
  states: 4096,
  files: 1024,
  memberBytes: 16 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  pixels: 1024 * 1024,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 16 * 1024 * 1024,
};

function makeCtx(): Ctx {
  return {
    profile: {
      schemaVersion: 1,
      profileId: "fixture-turtle-7272",
      targetProfileId: "turtle-7272",
      evidenceMode: "synthetic",
      transform: {
        id: "t-canon-v1",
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
      profileId: "turtle-7272",
      evidenceMode: "synthetic",
      client: { family: "turtle", version: "1.18.1", build: 7272, locale: "enUS" },
      evidenceSource: { evidenceId: "ev-syn-1", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "ev-syn-1" },
      dbcLayouts: [],
      serverDialect: { dialectId: "turtle-1.18.1", status: "synthetic", evidenceId: "ev-syn-1" },
      limitations: [],
    },
    limits: DEFAULT_LIMITS,
    signal: new AbortController().signal,
  };
}

function vP(e: number, n: number, z: number): V {
  return [rational(BigInt(e), 1n), rational(BigInt(n), 1n), rational(BigInt(z), 1n)];
}

function makeEntity(
  id: string,
  kind: string,
  pPos: V,
  pointer: string,
  entry: number | null,
  spawn: number | null,
): Entity {
  return {
    id: id as Id,
    kind,
    floor: "floor-main" as Id,
    pose: { anchor: pPos, yaw: [0n, 1n], scale: [1n, 1n] },
    bounds: {
      min: [pPos[0], pPos[1], pPos[2]],
      max: [
        [pPos[0][0] + 4n * pPos[0][1], pPos[0][1]],
        [pPos[1][0] + 4n * pPos[1][1], pPos[1][1]],
        [pPos[2][0] + 2n * pPos[2][1], pPos[2][1]],
      ],
    },
    faces: [],
    pointer,
    entry,
    spawn,
    movable: kind !== "portal",
  };
}

function makeSyntheticScene(): Scene {
  const ctx = makeCtx();
  const portalEnt = makeEntity("portal-in", "portal", vP(198, 104, 25), "/portals/0", null, null);
  const trashEnt = makeEntity("mob-1", "creature", vP(194, 116, 25), "/encounters/0", 61002, 71002);
  const bossEnt = makeEntity("boss-1", "boss", vP(190, 130, 25), "/encounters/1", 61001, 71001);
  const chestEnt = makeEntity("chest-1", "chest", vP(187, 136, 25), "/chests/0", 62001, 72001);
  const hazardEnt = makeEntity("haz-lava", "hazard", vP(181, 142, 24), "/playtest/hazards/0", null, null);

  const route: Route = {
    id: "vault-route" as Id,
    floor: "floor-main" as Id,
    points: [vP(196, 106, 25), vP(194, 116, 25), vP(192, 122, 25)],
    members: ["mob-1" as Id, "boss-1" as Id, "chest-1" as Id],
    radius: rational(15n, 1n),
    requires: [],
  };

  const blueprintObj = {
    schemaVersion: 1,
    projectId: "minimal-flat",
    targetProfileId: "turtle-7272",
    map: { id: "vault-map", numericId: 60001 },
    units: "yards",
    tiles: [],
    placements: [],
    portals: [{ id: "portal-in", exterior: { map: 60002, x: 500, y: -700, z: 12 } }],
    encounters: [
      { id: "mob-1", floor: "floor-main", x: 194, y: 116, z: 25, radius: 6 },
      { id: "boss-1", isBoss: true, floor: "floor-main", x: 190, y: 130, z: 25 },
    ],
    chests: [{ id: "chest-1", floor: "floor-main", x: 187, y: 136, z: 25, lootTableId: "loot-1" }],
    lootTables: [{ id: "loot-1", items: [] }],
    validation: {},
    playtest: {
      planName: "minimal-flat",
      level_band: [13, 18],
      hire_composition: ["warrior:tank", "priest:healer", "mage:dps"],
      hazards: [
        {
          id: "haz-lava",
          min: { x: 181, y: 142, z: 24 },
          max: { x: 185, y: 146, z: 26 },
        },
      ],
    },
    routes: {
      "vault-route": { id: "vault-route", to: { x: 192, y: 122, z: 25 }, via: [] },
    },
    legs: [
      { id: "vault-route", to: { x: 192, y: 122, z: 25 }, via: [] },
    ],
    artifactRoles: ["turtle-agent-plan"],
  };
  const inputs: Inputs = {
    ctx,
    pack: {
      schemaVersion: 1,
      projectId: "minimal-flat",
      targetProfileId: "turtle-7272",
      seed: 0,
      templateRevision: "rev-1",
      limits: DEFAULT_LIMITS,
      inputs: {},
    },
    source: parse(new TextEncoder().encode(JSON.stringify(blueprintObj)), DEFAULT_LIMITS),
    blueprint: blueprintObj as unknown as Inputs["blueprint"],
    catalog: {
      document: {
        schemaVersion: 1,
        catalogId: "cat-1",
        targetProfileId: "turtle-7272",
        evidenceMode: "synthetic",
        sources: [],
        entries: [],
      },
      files: [],
      models: new Map(),
    },
    ledger: {
      schemaVersion: 1,
      allocationId: "alloc-1",
      profileId: "turtle-7272" as ProfileId,
      dialectId: "turtle-1.18.1",
      evidenceMode: "synthetic",
      entries: [
        {
          namespace: "map",
          id: "vault-map",
          numericId: 60001,
          state: "synthetic",
          ownership: "fixture-only",
          provenance: { evidenceId: "ev-syn-1", method: "synthetic" },
        },
        {
          namespace: "trigger",
          id: "portal-in",
          numericId: 65001,
          state: "synthetic",
          ownership: "fixture-only",
          provenance: { evidenceId: "ev-syn-1", method: "synthetic" },
        },
      ],
    },
    server: null,
    base: [],
    digests: new Map(),
  };

  return {
    terrain: [],
    input: inputs,
    allocation: {
      ledger: inputs.ledger,
      delta: inputs.ledger.entries,
      ids: new Map([
        ["map/vault-map", 60001],
        ["trigger/portal-in", 65001],
      ]),
    },
    entities: [portalEnt, trashEnt, bossEnt, chestEnt, hazardEnt],
    faces: [],
    routes: [route],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
}

function makeVerifiedFromScene(scene: Scene, evidenceMode: "synthetic" | "observed" = "synthetic"): Verified {
  const dungeon = emit(scene);
  const manifestBytes = new TextEncoder().encode('{"placeholder":true}\n');
  const manifestSha = sha256(manifestBytes);
  return {
    manifest: {
      schemaVersion: 1,
      bundleId: "bundle-minimal-flat",
      subject: {
        projectId: "minimal-flat",
        blueprintSha256: scene.input.source.raw,
        targetProfileId: "turtle-7272",
        targetProfileSha256: SHA_B,
        build: 7272,
        locale: "enUS",
      },
      generator: { name: "hmd", version: "0.1.0" },
      status: "complete",
      evidenceMode,
      requestedRoles: ["turtle-agent-plan"],
      inputs: [],
      artifacts: [
        {
          path: dungeon.member.path,
          role: "turtle-agent-plan",
          byteCount: dungeon.member.byteCount,
          sha256: dungeon.member.sha256,
        },
      ],
      rollbackPairs: [],
      playtest: dungeon.binding,
      reports: {},
    },
    receipt: {
      bundleId: "bundle-minimal-flat",
      manifestSha256: manifestSha,
      manifestByteCount: manifestBytes.byteLength,
    },
    members: [dungeon.member],
  };
}

function makeRunnerConfig(overrides: Record<string, unknown> = {}): Doc<"v1/attached-runner-config"> {
  return {
    schemaVersion: 1,
    configId: "cfg-test",
    evidenceMode: "synthetic",
    enabled: false,
    targetProfileId: "turtle-7272",
    serverAlias: "isolated-test-1",
    testEnvironment: "isolated-test",
    agentRevision: "b52ca58c297e00ecfc3ca741b9412360f5195e7d",
    binaryRef: "bin-turtle-agent",
    slotRef: "slot-0",
    rpc: {
      host: "127.0.0.1",
      port: 18080,
      auth: "required",
      transport: "upstream-slot-cli",
    },
    planPath: "playtest/dungeons/minimal-flat.json",
    navigationRef: "nav-mmap-0",
    settingsRef: "settings-0",
    approvalRef: "approval-g5-0",
    secretRefs: [{ name: "rpc-token", providerAlias: "operator-vault" }],
    mode: "leader",
    budgets: {
      rpcTimeoutMs: 5000,
      navTimeoutMs: 60000,
      combatTimeoutMs: 180000,
      runTimeoutMs: 900000,
      maxEventPages: 128,
    },
    ...overrides,
  } as Doc<"v1/attached-runner-config">;
}

function makeRunAndTelemetry(
  verified: Verified,
  events: readonly Record<string, unknown>[],
  coverageOverrides: Record<string, unknown> = {},
): { run: Run; telemetry: Telemetry } {
  const planMember = verified.members[0]!;
  const subject = {
    bundleId: verified.manifest.bundleId,
    bundleManifestSha256: verified.receipt.manifestSha256,
    blueprintSha256: verified.manifest.subject.blueprintSha256,
    targetProfileId: verified.manifest.subject.targetProfileId,
    targetProfileSha256: verified.manifest.subject.targetProfileSha256,
    planPath: verified.manifest.playtest!.planPath,
    planName: verified.manifest.playtest!.planName,
    planVersion: 1,
    planSha256: planMember.sha256,
  };
  const telemetry: Telemetry = {
    schemaVersion: 1,
    reportId: "tel-1",
    runId: "run-1",
    subject,
    mode: "leader",
    evidenceMode: "synthetic",
    coverage: {
      pollIntervalMs: 500,
      firstSeq: 0,
      lastSeq: events.length,
      sequenceGaps: 0,
      resets: 0,
      stalePartyView: false,
      droppedObservations: false,
      mapsCovered: [60001],
      floorsCovered: ["floor-main"],
      actorsCovered: ["lead-bot"],
      ...coverageOverrides,
    },
    events,
    checks: [{ checkId: "PT-01", status: "passed" }],
  } as unknown as Telemetry;

  const telSha = sha256(new TextEncoder().encode(JSON.stringify(telemetry)));
  const run: Run = {
    schemaVersion: 1,
    runId: "run-1",
    evidenceMode: "synthetic",
    subject,
    runner: {
      agentRevision: "b52ca58c297e00ecfc3ca741b9412360f5195e7d",
      binarySha256: SHA_C,
      loginBuild: 7272,
      worldBuild: 7272,
      slotAlias: "slot-0",
      leaseAlias: "lease-0",
      processRef: "proc-0",
      mode: "leader",
      cgoNavmesh: false,
      features: [],
    },
    target: {
      serverAlias: "isolated-test-1",
      coreRevisionSha256: SHA_C,
      serverSchemaSha256: SHA_C,
      mapId: 60001,
      navigationSha256: SHA_C,
      instanceAlias: "inst-0",
    },
    approval: {
      approvalId: "approval-g5-0",
      scopeRef: "scope-0",
      status: "pending",
      expiresAt: null,
    },
    budgets: {
      rpcTimeoutMs: 5000,
      navTimeoutMs: 60000,
      combatTimeoutMs: 180000,
      runTimeoutMs: 900000,
      maxEventPages: 128,
    },
    checkpoints: {
      offlineCheck: { status: "passed", timestamp: "2026-12-29T00:00:00Z" },
      staged: { status: "pending", timestamp: null },
      attached: { status: "pending", timestamp: null },
      ready: { status: "pending", timestamp: null },
      mapped: { status: "pending", timestamp: null },
      combat: { status: "pending", timestamp: null },
      terminal: { status: "pending", timestamp: null },
      cleanup: { status: "pending", timestamp: null },
    },
    outcome: "failed",
    cleanup: "verified",
    reports: { telemetrySha256: telSha },
  };
  return { run, telemetry };
}

describe("IMPL-13 playtest", () => {
  it("emits canonical schema-valid turtle-agent plan with W-frame coords and sorted bindings", () => {
    const scene = makeSyntheticScene();
    const dungeon = emit(scene);

    assert.equal(dungeon.member.path, "playtest/dungeons/minimal-flat.json");
    assert.equal(dungeon.member.role, "turtle-agent-plan");
    assert.equal(dungeon.member.bytes[dungeon.member.bytes.byteLength - 1], 0x0a);
    assert.equal(dungeon.member.sha256, sha256(dungeon.member.bytes));
    assert.equal(dungeon.member.byteCount, dungeon.member.bytes.byteLength);

    // Validates against closed v1/turtle-agent-plan schema
    validatePlanDocument(parse(dungeon.member.bytes, DEFAULT_LIMITS).value);

    const doc = dungeon.document;
    assert.equal(doc["version"], 1);
    assert.equal(doc["kind"], "dungeon");
    assert.equal(doc["status"], "draft");
    assert.equal(doc["map"], 60001);
    assert.equal(doc["entrance_trigger"], 65001);
    assert.deepEqual(doc["level_band"], [13, 18]);
    assert.deepEqual(doc["hire_composition"], ["warrior:tank", "priest:healer", "mage:dps"]);
    // W = (N, -E, Z): portal P=(198, 104, 25) -> W=(104, -198, 25)
    assert.deepEqual(JSON.parse(JSON.stringify(doc["entrance"])), { x: 104, y: -198, z: 25 });
    assert.deepEqual(JSON.parse(JSON.stringify(doc["portal"])), { map: 60002, x: 500, y: -700, z: 12 });

    const legs = doc["legs"] as readonly Record<string, unknown>[];
    assert.equal(legs.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(legs[0]!["boss"])), {
      entry: 61001,
      position: { x: 130, y: -190, z: 25 },
    });
    assert.ok(Array.isArray(legs[0]!["pull_groups"]));
    assert.ok(Array.isArray(legs[0]!["after_boss"]));
    assert.ok(Array.isArray(doc["avoid"]));

    // Bindings must be sorted by planPointer
    const ptrs = dungeon.binding.bindings.map((b) => b.planPointer);
    assert.deepEqual(ptrs, [...ptrs].sort());
    assert.ok(ptrs.includes("/entrance"));
    assert.ok(ptrs.includes("/legs/0/boss"));
    assert.ok(ptrs.includes("/legs/0/pull_groups/0"));
    assert.ok(ptrs.includes("/legs/0/after_boss/0/loot_object"));
  });

  it("check() passes for valid bundle and catches digest drift and dangling bindings", () => {
    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);
    assert.deepEqual(check(verified, scene.input.ctx), []);

    // Tampered digest
    const badDigest: Verified = {
      ...verified,
      members: [{ ...verified.members[0]!, sha256: SHA_A }],
    };
    const driftFindings = check(badDigest, scene.input.ctx);
    assert.equal(driftFindings[0]?.code, "PLAYTEST_PLAN_DIGEST_DRIFT");

    // Dangling binding
    const badBinding: Verified = {
      ...verified,
      manifest: {
        ...verified.manifest,
        playtest: {
          ...verified.manifest.playtest!,
          bindings: [
            ...verified.manifest.playtest!.bindings,
            {
              planPointer: "/legs/99/boss",
              blueprintPointer: "/encounters/99",
              objectId: "missing-boss",
            },
          ],
        },
      },
    };
    const bindingFindings = check(badBinding, scene.input.ctx);
    assert.equal(bindingFindings.some((f) => f.code === "PLAYTEST_BINDING_DANGLING"), true);
  });

  it("rehearse() returns dry-run playtest_review without opening sockets or executing", () => {
    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);
    const cfg = makeRunnerConfig();
    const reply = rehearse(verified, cfg, scene.input.ctx);

    assert.equal(reply.kind, "playtest_review");
    assert.ok(Array.isArray(reply.data["phases"]));
    assert.ok((reply.data["phases"] as readonly string[]).includes("cleanup"));
    assert.ok(Array.isArray(reply.data["missingApprovals"]));
    assert.ok((reply.data["missingApprovals"] as readonly string[]).includes("G4-observed-bundle-evidence"));
    assert.equal(reply.data["cleanupOwner"], "playtest-runner");
    assert.deepEqual(reply.warnings, []);
  });

  it("analyze() maps ALL 5 feedback codes to concrete findings and RFC 6902 patch proposals", () => {
    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);

    const events = [
      {
        eventId: "ev-nav",
        elapsedMs: 100,
        kind: "navigation",
        source: "walk_path",
        evidenceId: "evi-1",
        legIndex: 0,
        planPointer: "/legs/0/to",
        payload: { goal: { x: 122, y: -192, z: 25 }, result: "no_path", remainingYards: 12.5, replans: 3 },
      },
      {
        eventId: "ev-haz",
        elapsedMs: 200,
        kind: "hazard",
        source: "sensor",
        evidenceId: "evi-2",
        legIndex: 0,
        planPointer: "/avoid/0",
        payload: { hazardBinding: "haz-lava", witnessedPosition: { x: 143, y: -183, z: 25 }, durationMs: 500 },
      },
      {
        eventId: "ev-aggro",
        elapsedMs: 300,
        kind: "combat",
        source: "combat-log",
        evidenceId: "evi-3",
        legIndex: 0,
        planPointer: "/legs/0/pull_groups/0",
        payload: { spawnAlias: "mob-1", templateEntry: 61002, pulls: 2, kills: 1, deaths: 0, unexpected: true },
      },
      {
        eventId: "ev-boss",
        elapsedMs: 400,
        kind: "navigation",
        source: "walk_path",
        evidenceId: "evi-4",
        legIndex: 0,
        planPointer: "/legs/0/boss",
        payload: { goal: { x: 130, y: -190, z: 25 }, result: "partial", remainingYards: 8, replans: 2 },
      },
      {
        eventId: "ev-door",
        elapsedMs: 500,
        kind: "object",
        source: "world-state",
        evidenceId: "evi-5",
        legIndex: 0,
        planPointer: "/legs/0/after_boss/0/loot_object",
        payload: { objectEntry: 62001, spawnId: 72001, state: "ready", locked: true },
      },
    ];

    const { run, telemetry } = makeRunAndTelemetry(verified, events);
    const { feedback, patches } = analyze(verified, scene.input, run, telemetry);

    const findings = feedback["findings"] as readonly Record<string, unknown>[];
    const codes = new Set(findings.map((f) => f["code"]));
    assert.deepEqual(codes, new Set([
      "PLAYTEST_NAVMESH_FAILURE",
      "PLAYTEST_HAZARD_BOX_HIT",
      "PLAYTEST_UNPLANNED_AGGRO",
      "PLAYTEST_BOSS_UNREACHABLE",
      "PLAYTEST_DOOR_BLOCK",
    ]));
    assert.equal(patches.patches.length, 5);
    for (const p of patches.patches) {
      assert.equal(p.operations[0]?.op, "test");
      assert.ok(p.operations.length >= 2);
      // Every single emitted RFC 6902 patch MUST apply cleanly to the real blueprint!
      const applied = applyPatchToBlueprint(scene.input.blueprint, {
        schemaVersion: 1,
        subjectSha256: patches.subjectSha256,
        patches: [p],
      });
      assert.equal(applied.ok, true, `Patch ${p.patchId} failed to apply: ${JSON.stringify(applied)}`);
    }
    // Unplanned aggro must strictly reduce current radius (6 -> < 6, never hardcoded 15)
    const aggroPatch = patches.patches.find((p) => p.patchId.includes("unplanned-aggro"))!;
    const newRadius = Number(aggroPatch.operations[1]!.value);
    assert.ok(newRadius > 0 && newRadius < 6, `Expected radius < 6, got ${newRadius}`);
    // Boss approachStand must be inverse-transformed from W(130,-190,25) to P(190,130,25)
    const bossPatch = patches.patches.find((p) => p.patchId.includes("boss-unreachable"))!;
    assert.deepEqual(bossPatch.operations[1]!.value, { x: 190, y: 130, z: 25 });
    // Hazard stand must be pushed away from center (183, 144) toward witnessed P(183, 143) -> y < 143
    const hazardPatch = patches.patches.find((p) => p.patchId.includes("hazard-box-hit"))!;
    const hazStand = hazardPatch.operations[1]!.value as { x: number; y: number; z: number };
    assert.ok(hazStand.y < 143, `Expected hazard push away from center (y < 143), got ${JSON.stringify(hazStand)}`);
  });

  it("analyze() does NOT treat unknown object state as PLAYTEST_DOOR_BLOCK", () => {
    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);
    const { run, telemetry } = makeRunAndTelemetry(verified, [
      {
        eventId: "ev-unk",
        elapsedMs: 100,
        kind: "object",
        source: "world-state",
        evidenceId: "evi-u",
        legIndex: 0,
        planPointer: "/legs/0/after_boss/0/loot_object",
        payload: { objectEntry: 62001, spawnId: 72001, state: "unknown", locked: true },
      },
    ]);
    const { feedback, patches } = analyze(verified, scene.input, run, telemetry);
    assert.equal((feedback["findings"] as readonly unknown[]).length, 0);
    assert.equal(patches.patches.length, 0);
  });

  it("analyze() marks findings unresolved with zero executable patches when telemetry has gaps", () => {
    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);
    const { run, telemetry } = makeRunAndTelemetry(
      verified,
      [
        {
          eventId: "ev-1",
          elapsedMs: 100,
          kind: "navigation",
          source: "walk_path",
          evidenceId: "evi-1",
          legIndex: 0,
          planPointer: "/legs/0/to",
          payload: { goal: { x: 122, y: -192, z: 25 }, result: "no_path", remainingYards: 5, replans: 1 },
        },
      ],
      { sequenceGaps: 2 },
    );
    const { feedback, patches } = analyze(verified, scene.input, run, telemetry);
    const findings = feedback["findings"] as readonly Record<string, unknown>[];
    assert.equal(findings.length, 1);
    assert.equal(findings[0]!["status"], "unresolved");
    assert.equal(findings[0]!["attribution"], "unresolved");
    assert.equal(patches.patches.length, 0);
  });

  it("rejects stale telemetry bytes and mismatched run/subject digests", () => {
    const raw = new TextEncoder().encode('{"stale":true}');
    assert.throws(
      () => verifyTelemetryBytes(raw, SHA_A),
      (err: unknown) => err instanceof HmdError && err.problem.code === "TELEMETRY_STALE_DIGEST",
    );

    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);
    const { run, telemetry } = makeRunAndTelemetry(verified, []);
    const mismatchedTelemetry = { ...telemetry, runId: "run-other" } as unknown as Telemetry;
    assert.throws(
      () => analyze(verified, scene.input, run, mismatchedTelemetry),
      (err: unknown) => err instanceof HmdError && err.problem.code === "TELEMETRY_RUN_ID_MISMATCH",
    );
  });

  it("operator/slot.ts attach() refuses disabled, synthetic, and unconsented runs", async () => {
    const scene = makeSyntheticScene();
    const verifiedSyn = makeVerifiedFromScene(scene, "synthetic");
    const verifiedObs = makeVerifiedFromScene(scene, "observed");

    await assert.rejects(
      () => attach(verifiedObs, makeRunnerConfig({ enabled: false }), "approval-g5-0", scene.input.ctx),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ATTACH_DISABLED",
    );

    await assert.rejects(
      () =>
        attach(
          verifiedSyn,
          makeRunnerConfig({ evidenceMode: "observed", enabled: true }),
          "approval-g5-0",
          scene.input.ctx,
        ),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ATTACH_SYNTHETIC_REFUSED",
    );

    await assert.rejects(
      () =>
        attach(
          verifiedObs,
          makeRunnerConfig({ evidenceMode: "observed", enabled: true }),
          "",
          scene.input.ctx,
        ),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ATTACH_CONSENT_MISSING",
    );

    // Ensure synthetic plan member name still passes schema
    assert.equal(member("playtest/dungeons/minimal-flat.json"), "playtest/dungeons/minimal-flat.json");
  });

  it("deduplicates bosses, pull groups, and chests across legs and includes unemitted chests in after_boss", () => {
    const base = makeSyntheticScene();
    const pull1 = makeEntity("pull-1", "creature", vP(194, 110, 25), "/encounters/0", 61011, 71011);
    const pull2 = makeEntity("pull-2", "creature", vP(194, 118, 25), "/encounters/1", 61012, 71012);
    const boss = makeEntity("vault-boss", "boss", vP(190, 130, 25), "/encounters/2", 61001, 71001);
    const chest = makeEntity("vault-chest", "chest", vP(187, 136, 25), "/chests/0", 62001, 72001);
    const portal = makeEntity("vault-entry", "portal", vP(198, 104, 25), "/portals/0", null, null);
    const exit = makeEntity("vault-exit", "portal", vP(185, 140, 25), "/portals/1", null, null);
    const scene: Scene = {
      ...base,
      entities: [portal, pull1, pull2, boss, chest, exit],
      routes: [
        { id: "e-1" as Id, floor: "floor-main" as Id, points: [vP(198, 104, 25), vP(194, 110, 25)], members: ["vault-entry" as Id, "pull-1" as Id], radius: rational(6n, 1n), requires: [] },
        { id: "e-2" as Id, floor: "floor-main" as Id, points: [vP(194, 110, 25), vP(194, 118, 25)], members: ["pull-1" as Id, "pull-2" as Id], radius: rational(6n, 1n), requires: [] },
        { id: "e-3" as Id, floor: "floor-main" as Id, points: [vP(194, 118, 25), vP(190, 130, 25)], members: ["pull-2" as Id, "vault-boss" as Id], radius: rational(6n, 1n), requires: [] },
        { id: "e-4" as Id, floor: "floor-main" as Id, points: [vP(190, 130, 25), vP(187, 136, 25)], members: ["vault-boss" as Id, "vault-chest" as Id], radius: rational(6n, 1n), requires: [] },
        { id: "e-5" as Id, floor: "floor-main" as Id, points: [vP(187, 136, 25), vP(185, 140, 25)], members: ["vault-chest" as Id, "vault-exit" as Id], radius: rational(6n, 1n), requires: [] },
        { id: "corridor-patrol" as Id, floor: "floor-main" as Id, points: [vP(194, 108, 25), vP(194, 114, 25)], members: ["pull-1" as Id], radius: rational(3n, 1n), requires: [] },
      ],
    };
    const dungeon = emit(scene);
    const legs = dungeon.document["legs"] as readonly Record<string, unknown>[];
    const allPullEntries: number[] = [];
    const allBossEntries: number[] = [];
    const allChestEntries: number[] = [];
    for (const leg of legs) {
      if (Array.isArray(leg["pull_groups"])) {
        for (const pg of leg["pull_groups"] as readonly { entries: number[] }[]) {
          allPullEntries.push(...pg.entries);
        }
      }
      if (leg["boss"]) {
        allBossEntries.push((leg["boss"] as { entry: number }).entry);
      }
      if (Array.isArray(leg["after_boss"])) {
        for (const st of leg["after_boss"] as readonly { loot_object: { entry: number } }[]) {
          allChestEntries.push(st.loot_object.entry);
        }
      }
    }
    assert.deepEqual(allPullEntries, [61011, 61012]);
    assert.deepEqual(allBossEntries, [61001]);
    assert.deepEqual(allChestEntries, [62001]);
    assert.equal(legs.length, 4);
  });

  it("strips leading underscores and dashes in sanitizePlanName()", () => {
    const base = makeSyntheticScene();
    const scene: Scene = {
      ...base,
      input: {
        ...base.input,
        blueprint: {
          ...base.input.blueprint,
          playtest: {
            ...(base.input.blueprint.playtest as Record<string, unknown>),
            planName: "__-My_Plan-Name__",
          },
        },
      },
    };
    const dungeon = emit(scene);
    assert.equal(dungeon.document["name"], "my_plan-name");
    assert.match(String(dungeon.document["name"]), /^[a-z0-9][a-z0-9_-]{0,39}$/);
  });

  it("enforces strict hire_composition rules matching turtle-agent hire.go", () => {
    const makeWithComp = (comp: readonly string[]): Scene => {
      const base = makeSyntheticScene();
      return {
        ...base,
        input: {
          ...base.input,
          blueprint: {
            ...base.input.blueprint,
            playtest: {
              ...(base.input.blueprint.playtest as Record<string, unknown>),
              hire_composition: comp,
            },
          },
        },
      };
    };
    // Invalid class/role combo
    assert.throws(
      () => emit(makeWithComp(["mage:tank", "priest:healer"])),
      (err: unknown) => err instanceof HmdError && err.problem.code === "PLAN_INVALID_HIRE_TOKEN",
    );
    // Bare hybrid requires explicit role
    assert.throws(
      () => emit(makeWithComp(["warrior:tank", "priest:healer", "paladin"])),
      (err: unknown) => err instanceof HmdError && err.problem.code === "PLAN_INVALID_HIRE_TOKEN",
    );
    // Exactly one tank and one healer
    assert.throws(
      () => emit(makeWithComp(["warrior:tank", "paladin:tank", "priest:healer"])),
      (err: unknown) => err instanceof HmdError && err.problem.code === "PLAN_MISSING_PARTY_ROLES",
    );
  });

  it("rejects plan points lying inside an avoid box (offAvoid)", () => {
    const base = makeSyntheticScene();
    // Entrance W-point is (104, -198, 25)
    const scene: Scene = {
      ...base,
      input: {
        ...base.input,
        blueprint: {
          ...base.input.blueprint,
          playtest: {
            ...(base.input.blueprint.playtest as Record<string, unknown>),
            avoid: [
              {
                name: "entrance-lava",
                min: { x: 100, y: -202, z: 24 },
                max: { x: 108, y: -194, z: 26 },
              },
            ],
          },
        },
      },
    };
    assert.throws(
      () => emit(scene),
      (err: unknown) => err instanceof HmdError && err.problem.code === "PLAN_POINT_IN_AVOID",
    );
  });

  it("analyze() verifies raw telemetry bytes and subject alignment", () => {
    const scene = makeSyntheticScene();
    const verified = makeVerifiedFromScene(scene);
    const { run, telemetry } = makeRunAndTelemetry(verified, []);
    const badRaw = new TextEncoder().encode('{"tampered":true}');
    assert.throws(
      () => analyze(verified, scene.input, run, telemetry, badRaw),
      (err: unknown) => err instanceof HmdError && err.problem.code === "TELEMETRY_STALE_DIGEST",
    );
    const badSubjectRun: Run = {
      ...run,
      subject: { ...(run["subject"] as Record<string, unknown>), planSha256: SHA_A },
    };
    assert.throws(
      () => analyze(verified, scene.input, badSubjectRun, telemetry),
      (err: unknown) => err instanceof HmdError && err.problem.code === "TELEMETRY_SUBJECT_MISMATCH",
    );
  });

  it("operator/slot.ts refuses unsupported platforms and non-absolute binary paths (allowing win32 and linux)", async () => {
    const scene = makeSyntheticScene();
    const verifiedObs = makeVerifiedFromScene(scene, "observed");
    const cfg = makeRunnerConfig({ evidenceMode: "observed", enabled: true });

    await assert.rejects(
      () => attach(verifiedObs, cfg, "approval-g5-0", scene.input.ctx, { platform: "darwin" }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ATTACH_UNSUPPORTED_PLATFORM",
    );

    await assert.rejects(
      () =>
        attach(verifiedObs, cfg, "approval-g5-0", scene.input.ctx, {
          platform: "win32",
          binaryPath: "turtle-agent.exe",
          slotDir: "C:\\tmp\\slot-0",
        }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "AGENT_BINARY_NOT_ABSOLUTE",
    );

    await assert.rejects(
      () =>
        attach(verifiedObs, cfg, "approval-g5-0", scene.input.ctx, {
          platform: "linux",
          binaryPath: "turtle-agent",
          slotDir: "/tmp/slot-0",
        }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "AGENT_BINARY_NOT_ABSOLUTE",
    );
  });
});
