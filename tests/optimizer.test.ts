import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { synthetic } from "../src/assets/synthetic.ts";
import { starter } from "../src/compiler/index.ts";
import { rational } from "../src/core/coords.ts";
import { HmdError } from "../src/core/errors.ts";
import { canonical, sha256 } from "../src/core/hash.ts";
import {
  DEFAULT_WEIGHTS,
  OPERATOR_RANK,
  TERM_ORDER,
  applyPatchToBlueprint,
  bandFitQ,
  buildTrace,
  clampQ,
  classifyOperator,
  compareScores,
  defaultPolicy,
  enumerateGridOffsets,
  isPointerEditable,
  makeCandidateInputs,
  mutations,
  optimize,
  replayTrace,
  roundHalfToEvenHundredths,
  runSearch,
  score,
  scoreFromTerms,
  toScoreRecord,
  traceDigest,
  validatePolicy,
  validateTrace,
} from "../src/optimizer/index.ts";
import type {
  Blueprint,
  Build,
  Ctx,
  Entity,
  Finding,
  Id,
  Inputs,
  J,
  Ledger,
  Limits,
  Policy,
  Q,
  Scene,
  ServerDoc,
  Sha,
  Witness,
} from "../src/core/types.ts";

const SCHEMA_SHA = "a".repeat(64) as Sha;
const FP_SHA = "b".repeat(64) as Sha;

const LIMITS: Limits = {
  jsonBytes: 4 * 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 256,
  memberBytes: 8 * 1024 * 1024,
  expandedBytes: 32 * 1024 * 1024,
  pixels: 262144,
  envelopeBytes: 4 * 1024 * 1024,
  workers: 1,
  cacheBytes: 16 * 1024 * 1024,
};

function makeCtx(signal?: AbortSignal): Ctx {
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
        maxStepYards: 0.5,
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
      evidenceSource: { evidenceId: "syn-1", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "syn-1" },
      dbcLayouts: [],
      serverDialect: {
        dialectId: "turtle-1-18-1",
        status: "synthetic",
        serverSchemaSha256: SCHEMA_SHA,
        evidenceId: "syn-1",
      },
      limitations: [],
    },
    limits: LIMITS,
    signal: signal ?? new AbortController().signal,
  };
}

function makeServer(profileId: string): ServerDoc {
  return {
    schemaVersion: 1,
    serverId: "srv-test",
    profileId,
    dialectTag: "turtle-1.18.1",
    dialectId: "turtle-1-18-1",
    evidenceMode: "synthetic",
    serverSchemaSha256: SCHEMA_SHA,
    serverFingerprintSha256: FP_SHA,
    registryRevision: "reg-1",
    guardPolicyId: "guard-1",
    grants: [
      { grantId: "g-map", physicalDomain: "map", minId: 60000, maxId: 60999, owner: "hmd" },
      { grantId: "g-area", physicalDomain: "area", minId: 66000, maxId: 66999, owner: "hmd" },
      { grantId: "g-creature", physicalDomain: "creature", minId: 70000, maxId: 70999, owner: "hmd" },
      { grantId: "g-go", physicalDomain: "gameobject", minId: 80000, maxId: 80999, owner: "hmd" },
      { grantId: "g-loot", physicalDomain: "loot", minId: 90000, maxId: 90999, owner: "hmd" },
    ],
    toolSlots: [
      { slot: "ad", descriptorRevision: "r1", executableSha256: SCHEMA_SHA, status: "synthetic" },
    ],
    baselines: [],
  };
}

function makeLedger(profileId: string): Ledger {
  return {
    schemaVersion: 1,
    allocationId: "alloc-opt-test",
    profileId,
    dialectId: "turtle-1-18-1",
    evidenceMode: "synthetic",
    entries: [],
  };
}

function makeInputs(blueprintOverride?: Blueprint, signal?: AbortSignal): Inputs {
  const ctx = makeCtx(signal);
  const catalog = synthetic(ctx);
  const seedBp: Blueprint = blueprintOverride ?? {
    schemaVersion: 2,
    projectId: "opt-test",
    targetProfileId: ctx.target.profileId,
    operation: "create-map",
    map: {
      id: "opt-test",
      name: "Opt Test",
      directory: "opt_test",
      instanceType: 1,
      minLevel: 1,
      maxLevel: 60,
      maxPlayers: 5,
    },
    units: "yards",
    tiles: [{ tileX: 32, tileY: 32 }],
    placements: [
      { id: "prop-a", kind: "prop", floor: "floor-main", x: 17100, y: 17100, z: 12, radius: 1, height: 2 },
      { id: "wall-a", kind: "blocker", floor: "floor-main", x: 17110, y: 17100, z: 10, radius: 1, height: 4 },
    ],
    portals: [{ id: "entry", role: "entrance", floor: "floor-main", x: 17096, y: 17100, z: 10 }],
    encounters: [
      { id: "pull-1", role: "pull", floor: "floor-main", x: 17120, y: 17100, z: 10 },
      { id: "pull-2", role: "pull", floor: "floor-main", x: 17124, y: 17100, z: 10 },
      { id: "boss-1", role: "boss", isBoss: true, floor: "floor-main", x: 17160, y: 17100, z: 10 },
    ],
    chests: [{ id: "chest-1", floor: "floor-main", x: 17170, y: 17100, z: 10, lootTableId: "loot-1" }],
    lootTables: [{ id: "loot-1", items: [{ itemId: 1001, chance: 1.0 }] }],
    validation: { tier: "preflight" },
    artifactRoles: ["client-adt", "diagnostics", "validation-report"],
    generation: {
      revision: "hmd-gen-1",
      seed: 0,
      source: "procedural",
      operations: [{ kind: "fbm", amplitude: 2, frequency: 0.04, octaves: 2 }],
      scatter: [],
      budgets: { maxEntities: 64, maxScatter: 16 },
      rooms: [],
      edges: [],
      patrols: [],
      encounterStates: [],
    },
  };

  const baseInputs: Inputs = {
    ctx,
    pack: {
      schemaVersion: 1,
      projectId: seedBp.projectId,
      targetProfileId: ctx.target.profileId,
      seed: 0,
      templateRevision: "tpl-1",
      limits: LIMITS,
      inputs: {},
    },
    source: {
      value: seedBp as unknown as J,
      decimal: new Map(),
      raw: sha256(canonical(seedBp as unknown as J)),
    },
    blueprint: seedBp,
    catalog,
    ledger: makeLedger(ctx.target.profileId),
    server: makeServer(ctx.target.profileId),
    base: [],
    digests: new Map([
      ["profile", sha256(canonical(ctx.profile as unknown as J))],
      ["catalog", sha256(canonical(catalog.document as unknown as J))],
    ]),
  };

  return baseInputs;
}

function makeEntity(id: string, kind: string, pointer: string, movable = true): Entity {
  return {
    id: id as Id,
    kind,
    floor: "floor-main" as Id,
    pose: { anchor: [[0n, 1n], [0n, 1n], [0n, 1n]], yaw: [0n, 1n], scale: [1n, 1n] },
    bounds: {
      min: [[0n, 1n], [0n, 1n], [0n, 1n]],
      max: [[1n, 1n], [1n, 1n], [1n, 1n]],
    },
    faces: [],
    pointer,
    entry: null,
    spawn: null,
    movable,
  };
}

function makeMockBuild(
  inputs: Inputs,
  entities: readonly Entity[],
  witnesses: readonly Witness[],
): Build {
  const findings: readonly Finding[] = witnesses.map((w) => w.finding);
  const scene: Scene = {
    terrain: [],
    input: inputs,
    allocation: { ledger: inputs.ledger, delta: [], ids: new Map() },
    entities,
    faces: [],
    routes: [],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
  return {
    scene,
    plan: {
      schemaVersion: 2,
      planId: "plan-1",
      subject: {
        projectId: inputs.blueprint.projectId,
        blueprintSha256: inputs.source.raw,
        targetProfileId: inputs.ctx.target.profileId,
        targetProfileSha256: SCHEMA_SHA,
        build: 7272,
        locale: "enUS",
      },
      inputs: [],
      operation: "create-map",
      requestedRoles: ["client-adt"],
      steps: [],
      changes: [],
      blockers: [],
      ready: true,
    },
    review: {
      report: {
        schemaVersion: 1,
        reportId: "rep-1",
        subject: {
          kind: "normalized",
          canonicalSha256: inputs.source.raw,
          projectId: inputs.blueprint.projectId,
          targetProfileId: inputs.ctx.target.profileId,
        },
        evidenceMode: "synthetic",
        phase: "geometry",
        findings,
      },
      check: {
        schemaVersion: 1,
        reportId: "chk-1",
        subject: {
          projectId: inputs.blueprint.projectId,
          targetProfileId: inputs.ctx.target.profileId,
          subjectSha256: inputs.source.raw,
        },
        tier: "preflight",
        evidenceMode: "synthetic",
        validator: { name: "hmd-test", version: "1" },
        checks: [],
      },
      witnesses,
    },
    members: [],
    preview: null,
    server: null,
    dungeon: null,
  };
}

function makeWitness(
  code: string,
  entity: string,
  actual: Q,
  limit: Q,
  deficit: Q,
  shift: readonly [Q, Q, Q] | null = null,
): Witness {
  return {
    finding: {
      code,
      severity: "error",
      phase: "geometry",
      message: `${code} on ${entity}`,
      objectId: entity,
    },
    entity: entity as Id,
    actual,
    limit,
    deficit,
    shift,
  };
}

describe("IMPL-14 optimizer policy", () => {
  it("freezes exact revision-1 weights 25/15/10/12/10/10/8/10 summing to 100", () => {
    const p = defaultPolicy();
    assert.equal(p.objectiveRevision, 1);
    assert.deepEqual(
      TERM_ORDER.map((k) => DEFAULT_WEIGHTS[k]),
      [25, 15, 10, 12, 10, 10, 8, 10],
    );
    const sum = TERM_ORDER.reduce((acc, k) => acc + p.weights[k], 0);
    assert.equal(sum, 100);
    assert.doesNotThrow(() => validatePolicy(p));
  });

  it("rejects policies whose full weights do not sum to 100", () => {
    const bad: Policy = {
      ...defaultPolicy(),
      weights: { ...DEFAULT_WEIGHTS, validation: 24 },
    };
    assert.throws(() => validatePolicy(bad), (err: unknown) => {
      return err instanceof HmdError && err.problem.code === "POLICY_WEIGHT_SUM";
    });
  });

  it("enforces protectedPointers deny-wins over editablePointers", () => {
    const p = defaultPolicy({
      editablePointers: ["/placements", "/tiles"],
      protectedPointers: ["/tiles/0/owned"],
    });
    assert.equal(isPointerEditable("/placements/0", p), true);
    assert.equal(isPointerEditable("/tiles/0/owned", p), false);
    assert.equal(isPointerEditable("/tiles/0/owned/0", p), false);
    assert.equal(isPointerEditable("/map/id", p), false);
  });
});

describe("IMPL-14 exact rational scoring", () => {
  it("reproduces the 85.50 arithmetic witness exactly", () => {
    const p = defaultPolicy();
    const fractions: readonly Q[] = [
      rational(1n, 1n),
      rational(1n, 2n),
      rational(1n, 1n),
      rational(1n, 1n),
      rational(1n, 2n),
      rational(1n, 1n),
      rational(3n, 4n),
      rational(1n, 1n),
    ];
    const s = scoreFromTerms(fractions, [], [0n, 1n], p);
    assert.equal(s.exact[0], 171n);
    assert.equal(s.exact[1], 2n);
    assert.equal(s.hundredths, 8550);
  });

  it("rounds exact half-hundredths using ties-to-even", () => {
    // 10.005 -> 1000.5 hundredths -> rounds to even 1000
    assert.equal(roundHalfToEvenHundredths(rational(2001n, 200n)), 1000);
    // 10.015 -> 1001.5 hundredths -> rounds to even 1002
    assert.equal(roundHalfToEvenHundredths(rational(2003n, 200n)), 1002);
  });

  it("computes clampQ and bandFitQ accurately", () => {
    assert.deepEqual(clampQ(rational(-1n, 2n)), [0n, 1n]);
    assert.deepEqual(clampQ(rational(3n, 2n)), [1n, 1n]);
    assert.deepEqual(
      bandFitQ(rational(10n, 1n), rational(10n, 1n), rational(20n, 1n), rational(5n, 1n)),
      [1n, 1n],
    );
    assert.deepEqual(
      bandFitQ(rational(22n, 1n), rational(10n, 1n), rational(20n, 1n), rational(4n, 1n)),
      [1n, 2n],
    );
  });

  it("ranks by hard errors, then normalized deficit, then exact score", () => {
    const p = defaultPolicy();
    const ones = TERM_ORDER.map(() => rational(1n, 1n));
    const oneErr = scoreFromTerms(ones, ["E1"], rational(1n, 1n), p);
    const noErrHighDef = scoreFromTerms(ones, [], rational(2n, 1n), p);
    const noErrLowDef = scoreFromTerms(ones, [], rational(1n, 2n), p);
    const noErrLowerScore = scoreFromTerms(
      [rational(1n, 2n), ...ones.slice(1)],
      [],
      rational(1n, 2n),
      p,
    );

    assert.ok(compareScores(noErrHighDef, oneErr) < 0);
    assert.ok(compareScores(noErrLowDef, noErrHighDef) < 0);
    assert.ok(compareScores(noErrLowDef, noErrLowerScore) < 0);
  });
});

describe("IMPL-14 deterministic mutations and locked seams", () => {
  it("classifies operators in canonical rank order", () => {
    assert.equal(classifyOperator("PROP_FLOATING"), "snap");
    assert.equal(classifyOperator("CORRIDOR_NARROW"), "widen");
    assert.equal(classifyOperator("PULL_OVERLAP"), "split");
    assert.equal(classifyOperator("SLOPE_EXCEEDED"), "smooth");
    assert.equal(classifyOperator("SPAWN_OUT_OF_BOUNDS"), "adjust");
    assert.ok(OPERATOR_RANK.snap < OPERATOR_RANK.widen);
    assert.ok(OPERATOR_RANK.widen < OPERATOR_RANK.split);
    assert.ok(OPERATOR_RANK.split < OPERATOR_RANK.smooth);
    assert.ok(OPERATOR_RANK.smooth < OPERATOR_RANK.adjust);
  });

  it("enumerates grid offsets ordered by distance2, dx, dy", () => {
    const offsets = enumerateGridOffsets(0.25, 1.0, 8);
    assert.equal(offsets.length, 8);
    assert.deepEqual(
      offsets.slice(0, 4).map((o) => [o.dx, o.dy]),
      [
        [-0.25, 0],
        [0, -0.25],
        [0, 0.25],
        [0.25, 0],
      ],
    );
  });

  it("generates ordered snap/widen/split/smooth/adjust trials and skips locked seams", () => {
    const inputs = makeInputs();
    const policy = defaultPolicy();
    const entities: readonly Entity[] = [
      makeEntity("prop-a", "prop", "/placements/0", true),
      makeEntity("wall-a", "blocker", "/placements/1", true),
      makeEntity("pull-1", "spawn", "/encounters/0", true),
      makeEntity("terrain-op", "terrain", "/generation/operations/0", true),
      makeEntity("boss-1", "boss", "/encounters/2", true),
      makeEntity("locked-tile", "terrain", "/tiles/0", false),
    ];
    const witnesses: readonly Witness[] = [
      makeWitness("SPAWN_OUT_OF_BOUNDS", "boss-1", rational(1n, 1n), rational(0n, 1n), rational(1n, 1n)),
      makeWitness("SLOPE_EXCEEDED", "terrain-op", rational(2n, 1n), rational(1n, 1n), rational(1n, 1n)),
      makeWitness("PULL_OVERLAP", "pull-1", rational(24n, 1n), rational(28n, 1n), rational(4n, 1n)),
      makeWitness(
        "CORRIDOR_NARROW",
        "wall-a",
        rational(1n, 1n),
        rational(5n, 4n),
        rational(1n, 4n),
        [rational(1n, 2n), [0n, 1n], [0n, 1n]],
      ),
      makeWitness(
        "PROP_FLOATING",
        "prop-a",
        rational(2n, 1n),
        rational(1n, 8n),
        rational(15n, 8n),
        [[0n, 1n], [0n, 1n], rational(-2n, 1n)],
      ),
      makeWitness("SLOPE_EXCEEDED", "locked-tile", rational(2n, 1n), rational(1n, 1n), rational(1n, 1n)),
    ];

    const build = makeMockBuild(inputs, entities, witnesses);
    const trials = mutations(build, policy);
    const opsSeen = [...new Set(trials.map((t) => t.operator))];
    assert.deepEqual(opsSeen, ["snap", "widen", "split", "smooth", "adjust"]);

    // Verify locked tile generated zero trials.
    assert.equal(
      trials.some((t) => t.patch.patches.some((pp) => pp.objectId === "locked-tile")),
      false,
    );

    // Verify snap patch applies cleanly and does not mutate input blueprint.
    const snapTrial = trials.find((t) => t.operator === "snap")!;
    const applied = applyPatchToBlueprint(inputs.blueprint, snapTrial.patch);
    assert.equal(applied.ok, true);
    if (applied.ok) {
      assert.equal(applied.blueprint.placements[0]!["z"], 10);
      assert.equal(inputs.blueprint.placements[0]!["z"], 12);
    }
  });

  it("rejects edit-area terrain operations as locked seams", () => {
    const base = makeInputs();
    const areaBp: Blueprint = {
      ...base.blueprint,
      operation: "edit-area",
    };
    const areaInputs = makeCandidateInputs(base, areaBp);
    const entities = [makeEntity("terrain-op", "terrain", "/generation/operations/0", true)];
    const witnesses = [
      makeWitness("SLOPE_EXCEEDED", "terrain-op", rational(2n, 1n), rational(1n, 1n), rational(1n, 1n)),
    ];
    const trials = mutations(makeMockBuild(areaInputs, entities, witnesses), defaultPolicy());
    assert.equal(trials.length, 0);
  });
});

describe("IMPL-14 search stop reasons, cancellation, and replay", () => {
  it("stops with 'perfect' when baseline has zero errors and score 100.00", async () => {
    const inputs = makeInputs();
    const policy = defaultPolicy({ targetMpqBytes: 1024 });
    const perfectBuild: Build = {
      ...makeMockBuild(inputs, [], []),
      members: [
        {
          path: "client/patch/patch-x.mpq" as never,
          bytes: new Uint8Array(0),
          sha256: SCHEMA_SHA,
          byteCount: 1024,
          role: "client-mpq",
          logicalPath: null,
          pairId: null,
        },
      ],
    };
    const out = await runSearch(inputs, policy, 10, 50, null, async () => perfectBuild);
    assert.equal(out.stopReason, "perfect");
    assert.equal(out.evaluationsUsed, 0);
    assert.equal(out.bestScore.hundredths, 10000);
  });

  it("stops with 'exhausted-frontier' when no repairable witnesses exist", async () => {
    const inputs = makeInputs();
    const policy = defaultPolicy({ targetMpqBytes: 1024 });
    const buildWithUnrepairable = makeMockBuild(
      inputs,
      [],
      [makeWitness("PROP_FLOATING", "missing-id", rational(2n, 1n), rational(0n, 1n), rational(2n, 1n))],
    );
    const out = await runSearch(inputs, policy, 10, 50, null, async () => buildWithUnrepairable);
    assert.equal(out.stopReason, "exhausted-frontier");
    assert.equal(out.evaluationsUsed, 0);
  });

  it("stops with 'evaluation-limit' when evaluation budget is exhausted", async () => {
    const inputs = makeInputs();
    const policy = defaultPolicy({ maxVariantsPerWitness: 8 });
    const entities = [makeEntity("boss-1", "boss", "/encounters/2", true)];
    const witness = makeWitness(
      "SPAWN_OUT_OF_BOUNDS",
      "boss-1",
      rational(1n, 1n),
      rational(0n, 1n),
      rational(1n, 1n),
    );
    const out = await runSearch(
      inputs,
      policy,
      10,
      2,
      null,
      async (candInputs) => makeMockBuild(candInputs, entities, [witness]),
    );
    assert.equal(out.stopReason, "evaluation-limit");
    assert.equal(out.evaluationsUsed, 2);
  });

  it("stops with 'iteration-limit' when improving each iteration hits the cap", async () => {
    const inputs = makeInputs();
    const policy = defaultPolicy();
    const entities = [makeEntity("prop-a", "prop", "/placements/0", true)];
    const out = await runSearch(inputs, policy, 2, 50, null, async (candInputs) => {
      const z = Number(candInputs.blueprint.placements[0]!["z"] ?? 12);
      const remaining = Math.max(0, z - 10);
      const w = makeWitness(
        "PROP_FLOATING",
        "prop-a",
        rational(BigInt(Math.round(remaining * 4)), 4n),
        [0n, 1n],
        rational(BigInt(Math.round(remaining * 4)), 4n),
        [[0n, 1n], [0n, 1n], rational(-1n, 4n)],
      );
      return makeMockBuild(candInputs, entities, [w]);
    });
    assert.equal(out.stopReason, "iteration-limit");
    assert.equal(out.iterations.length, 2);
  });

  it("stops with 'plateau' after two consecutive accepted gains below 0.01 points with unchanged safety rank", async () => {
    const inputs = makeInputs();
    const policy = defaultPolicy({
      // Choose targetMpqBytes < actualBytes < 2 * targetMpqBytes so archiveSizeTerm is strictly in (0, 1)
      // and a 10-byte reduction yields an exact gain well below 0.01 points.
      targetMpqBytes: 1_000_000,
    });
    const entities = [makeEntity("prop-a", "prop", "/placements/0", true)];
    let evalCall = 0;
    const out = await runSearch(inputs, policy, 10, 50, null, async (candInputs) => {
      // Keep exact same error/deficit rank across iterations while slightly reducing MPQ bytes.
      const baseBytes = 1_500_000 - evalCall * 10;
      evalCall++;
      const b = makeMockBuild(candInputs, entities, [
        makeWitness(
          "PROP_FLOATING",
          "prop-a",
          rational(2n, 1n),
          [0n, 1n],
          rational(2n, 1n),
          [[0n, 1n], [0n, 1n], rational(-1n, 4n)],
        ),
      ]);
      return {
        ...b,
        members: [
          {
            path: "client/patch/patch-x.mpq" as never,
            bytes: new Uint8Array(0),
            sha256: SCHEMA_SHA,
            byteCount: baseBytes,
            role: "client-mpq",
            logicalPath: null,
            pairId: null,
          },
        ],
      };
    });
    assert.equal(out.stopReason, "plateau");
    assert.equal(out.iterations.length, 2);
  });

  it("cancels cleanly via AbortSignal", async () => {
    const controller = new AbortController();
    controller.abort();
    const inputs = makeInputs(undefined, controller.signal);
    await assert.rejects(
      () => optimize(inputs, defaultPolicy(), 5, 20, null),
      (err: unknown) => err instanceof HmdError && err.problem.code === "OPTIMIZE_ABORTED",
    );
  });

  it("replays selected patches from trace and reproduces exact best digest", async () => {
    const inputs = makeInputs();
    const policy = defaultPolicy();
    const entities = [makeEntity("prop-a", "prop", "/placements/0", true)];
    const out = await runSearch(inputs, policy, 5, 20, null, async (candInputs) => {
      const z = Number(candInputs.blueprint.placements[0]!["z"] ?? 12);
      if (z <= 10) {
        return makeMockBuild(candInputs, entities, []);
      }
      return makeMockBuild(candInputs, entities, [
        makeWitness(
          "PROP_FLOATING",
          "prop-a",
          rational(BigInt(Math.round((z - 10) * 4)), 4n),
          [0n, 1n],
          rational(BigInt(Math.round((z - 10) * 4)), 4n),
          [[0n, 1n], [0n, 1n], rational(-BigInt(Math.round((z - 10) * 4)), 4n)],
        ),
      ]);
    });

    const trace = buildTrace({
      inputSha256: inputs.source.raw,
      profileSha256: SCHEMA_SHA,
      policySha256: sha256(canonical(policy as unknown as J)),
      dependencyDigests: {},
      seed: 0,
      budgets: { iterations: 5, evaluations: 20 },
      baseline: toScoreRecord(inputs.source.raw, out.baselineScore, policy),
      best: toScoreRecord(out.bestInputs.source.raw, out.bestScore, policy),
      iterations: out.iterations,
      evaluationsUsed: out.evaluationsUsed,
      eligible: out.bestScore.errors.length === 0,
      stopReason: out.stopReason,
    });

    assert.doesNotThrow(() => validateTrace(trace));
    const replayed = replayTrace(inputs.blueprint, trace, out.patchByCandidateSha);
    assert.equal(sha256(canonical(replayed as unknown as J)), trace.best.subjectSha256);
    assert.equal(replayed.placements[0]!["z"], 10);
  });
});

describe("IMPL-14 optimize() end-to-end with compiler.evaluate", () => {
  it("produces schema-valid deterministic traces across repeated runs", async () => {
    const base = makeInputs();
    const bp = starter("instance", "opt-vault", 0, base);
    const inputs = makeCandidateInputs(base, bp);
    const policy = defaultPolicy({ maxIterations: 3, maxEvaluations: 16 });

    const r1 = await optimize(inputs, policy, 3, 16, null);
    const r2 = await optimize(inputs, policy, 3, 16, null);

    assert.doesNotThrow(() => validateTrace(r1.trace));
    assert.equal(traceDigest(r1.trace), traceDigest(r2.trace));
    assert.equal(r1.trace.inputSha256, inputs.source.raw);
    assert.equal(r1.trace.objectiveRevision, 1);
    assert.equal(r1.trace.schemaVersion, 1);
    // Trace is returned regardless of eligibility.
    assert.ok(["perfect", "exhausted-frontier", "plateau", "iteration-limit", "evaluation-limit"].includes(r1.trace.stopReason));
    assert.ok(r1.patchByCandidateSha instanceof Map);
    const replayed = replayTrace(inputs.blueprint, r1.trace, r1.patchByCandidateSha);
    assert.equal(sha256(canonical(replayed as unknown as J)), r1.trace.best.subjectSha256);
  });
});

describe("Audit 5 optimizer regressions", () => {
  it("rejects duplicate activeTerms at policy validation and deduplicates in scoreFromTerms", () => {
    assert.throws(
      () =>
        defaultPolicy({
          activeTerms: ["validation", "validation", "clearance"],
        }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "SCHEMA_VALIDATION_FAILED",
    );
    const dupPolicy: Policy = {
      ...defaultPolicy(),
      activeTerms: ["validation", "validation", "clearance"],
    };
    const scores = scoreFromTerms(
      [rational(1n, 1n), rational(0n, 1n), null, null, null, null, null, null],
      [],
      [0n, 1n],
      dupPolicy,
    );
    // validation=25, clearance=15 -> 25/40 * 100 = 62.50 (NOT 50/65)
    assert.equal(scores.exact[0], 125n);
    assert.equal(scores.exact[1], 2n);
    assert.equal(scores.hundredths, 6250);
  });

  it("always counts witness-less errors in normalizedDeficit and returns 0 archiveSizeTerm for empty members", () => {
    const inputs = makeInputs();
    const policy = defaultPolicy({ targetMpqBytes: 1024 });
    const build = makeMockBuild(
      inputs,
      [makeEntity("prop-a", "prop", "/placements/0", true)],
      [makeWitness("PROP_FLOATING", "prop-a", rational(1n, 2n), [0n, 1n], rational(1n, 2n))],
    );
    const buildWithExtraErr: Build = {
      ...build,
      review: {
        ...build.review,
        report: {
          ...build.review.report,
          findings: [
            ...build.review.report.findings,
            {
              code: "MISSING_LOOT_TABLE",
              severity: "error",
              phase: "geometry",
              message: "no witness for this error",
              objectId: "chest-1",
            },
          ],
        },
      },
    };
    const s = score(buildWithExtraErr, policy);
    // 0.5 from PROP_FLOATING witness + 1.0 from witness-less MISSING_LOOT_TABLE = 1.5 (3/2)
    assert.deepEqual(s.deficit, [3n, 2n]);
    // archiveSizeTerm (index 6) is 0 when members is empty
    assert.deepEqual(s.terms[6], [0n, 1n]);
  });

  it("handles edge widen, plateau smooth, split maxOffset, adjust shift/skip, and patch validation bounds", () => {
    const base = makeInputs();
    const genBp: Blueprint = {
      ...(base.blueprint as Extract<Blueprint, { schemaVersion: 2 }>),
      schemaVersion: 2,
      generation: {
        revision: "hmd-gen-1",
        seed: 0,
        source: "procedural",
        operations: [{ kind: "plateau", cx: 4160, cy: 4160, radius: 48, height: 10, blend: 4 }],
        scatter: [],
        budgets: { maxEntities: 64, maxScatter: 16 },
        rooms: [],
        edges: [{ id: "e-1", from: "pull-1", to: "pull-2", width: 4 }],
        patrols: [],
        encounterStates: [],
      },
    };
    const inputs = makeCandidateInputs(base, genBp);
    const policy = defaultPolicy({
      editablePointers: [
        "/placements",
        "/encounters",
        "/chests",
        "/portals",
        "/generation/operations",
        "/generation/edges",
      ],
      maxHorizontalOffsetYards: 1,
    });
    const entities = [
      makeEntity("edge-1", "corridor", "/generation/edges/0", true),
      makeEntity("plat-0", "terrain", "/generation/operations/0", true),
      makeEntity("pull-1", "spawn", "/encounters/0", true),
      makeEntity("boss-1", "boss", "/encounters/2", true),
    ];
    const witnesses = [
      makeWitness("CORRIDOR_NARROW", "edge-1", rational(4n, 1n), rational(6n, 1n), rational(2n, 1n)),
      makeWitness("SLOPE_EXCEEDED", "plat-0", rational(2n, 1n), rational(1n, 1n), rational(1n, 1n)),
      makeWitness("PULL_OVERLAP", "pull-1", rational(2n, 1n), rational(10n, 1n), rational(8n, 1n)),
      makeWitness("HEADROOM_LOW", "boss-1", rational(1n, 1n), rational(2n, 1n), rational(1n, 1n)),
      makeWitness("ROUTE_LOCKED", "boss-1", rational(1n, 1n), rational(0n, 1n), rational(1n, 1n)),
      makeWitness(
        "SPAWN_OUT_OF_BOUNDS",
        "boss-1",
        rational(1n, 1n),
        rational(0n, 1n),
        rational(1n, 1n),
        [rational(1n, 2n), [0n, 1n], [0n, 1n]],
      ),
    ];
    const trials = mutations(makeMockBuild(inputs, entities, witnesses), policy);

    const widenTrial = trials.find((t) => t.operator === "widen")!;
    assert.ok(widenTrial);
    assert.equal(widenTrial.patch.patches[0]!.operations[1]!.path, "/generation/edges/0/width");
    const widened = applyPatchToBlueprint(genBp, widenTrial.patch, policy);
    assert.equal(widened.ok, true);

    const smoothTrials = trials.filter((t) => t.operator === "smooth");
    const smoothPaths = smoothTrials.map((t) => t.patch.patches[0]!.operations[1]!.path);
    assert.ok(smoothPaths.includes("/generation/operations/0/blend"));
    assert.ok(smoothPaths.includes("/generation/operations/0/height"));

    const splitTrial = trials.find((t) => t.operator === "split")!;
    assert.ok(splitTrial);
    const sx = Number(splitTrial.patch.patches[0]!.operations[2]!.value) - Number(genBp.encounters[0]!["x"]);
    assert.ok(Math.abs(sx) <= policy.maxHorizontalOffsetYards + 1e-9);

    // HEADROOM_LOW and ROUTE_LOCKED produce zero adjust trials
    assert.equal(
      trials.some((t) =>
        t.patch.patches.some((pp) =>
          pp.evidenceIds.some((e) => e.startsWith("HEADROOM_LOW:") || e.startsWith("ROUTE_LOCKED:")),
        ),
      ),
      false,
    );

    // First adjust trial honors w.shift (+0.5, 0)
    const adjustTrial = trials.find((t) => t.operator === "adjust")!;
    assert.ok(adjustTrial);
    assert.equal(adjustTrial.patch.patches[0]!.operations[2]!.value, 17160.5);

    // applyPatchToBlueprint rejects non-finite, out-of-bounds, and protected pointers
    assert.deepEqual(
      applyPatchToBlueprint(
        genBp,
        {
          schemaVersion: 1,
          subjectSha256: inputs.source.raw,
          patches: [
            {
              patchId: "p-nan",
              objectId: "boss-1",
              evidenceIds: ["e"],
              recheckIds: ["r"],
              operations: [{ op: "replace", path: "/encounters/2/x", value: Number.NaN }],
            },
          ],
        },
        policy,
      ),
      { ok: false, code: "PATCH_NONFINITE_VALUE" },
    );
    assert.deepEqual(
      applyPatchToBlueprint(
        genBp,
        {
          schemaVersion: 1,
          subjectSha256: inputs.source.raw,
          patches: [
            {
              patchId: "p-oob",
              objectId: "boss-1",
              evidenceIds: ["e"],
              recheckIds: ["r"],
              operations: [{ op: "replace", path: "/encounters/2/x", value: 99999 }],
            },
          ],
        },
        policy,
      ),
      { ok: false, code: "PATCH_OUT_OF_BOUNDS" },
    );
    assert.deepEqual(
      applyPatchToBlueprint(
        genBp,
        {
          schemaVersion: 1,
          subjectSha256: inputs.source.raw,
          patches: [
            {
              patchId: "p-prot",
              objectId: "map",
              evidenceIds: ["e"],
              recheckIds: ["r"],
              operations: [{ op: "replace", path: "/map/name", value: "hacked" }],
            },
          ],
        },
        policy,
      ),
      { ok: false, code: "PATCH_LOCKED_POINTER" },
    );
  });
});
