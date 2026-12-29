import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { synthetic } from "../src/assets/synthetic.ts";
import {
  CHUNK_COUNT,
  DEFAULT_AREA_EDIT_CHUNKS,
  TILE_DIM,
  analyzeInstanceGraph,
  atomDigest,
  compile,
  computeOnce,
  configFromGeneration,
  createFlatTerrain,
  evaluate,
  generateTileTerrain,
  invalidate,
  load,
  lookup,
  mergeTerrainChunks,
  partitionTile,
  plan,
  putVerified,
  scatterProps,
  starter,
} from "../src/compiler/index.ts";
import { rational } from "../src/core/coords.ts";
import { resolveRoot } from "../src/core/fs-safe.ts";
import { canonical, sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import { assemble } from "../src/packaging/index.ts";
import type {
  Atom,
  Blueprint,
  Cache,
  Ctx,
  Id,
  Inputs,
  J,
  Ledger,
  Limits,
  Member,
  Path,
  ServerDoc,
  Sha,
  Value,
} from "../src/core/types.ts";

const SCHEMA_SHA = "a".repeat(64) as Sha;
const FP_SHA = "b".repeat(64) as Sha;
const ZERO_SHA = "0".repeat(64) as Sha;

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

function makeCtx(): Ctx {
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
    signal: new AbortController().signal,
  };
}

function makeServer(profileId: string): ServerDoc {
  return {
    schemaVersion: 1,
    serverId: "syn-server",
    profileId,
    dialectTag: "turtle-1.18.1",
    dialectId: "turtle-1-18-1",
    evidenceMode: "synthetic",
    serverSchemaSha256: SCHEMA_SHA,
    serverFingerprintSha256: FP_SHA,
    registryRevision: "rev-1",
    guardPolicyId: "guard-1",
    grants: [
      { grantId: "g-map", physicalDomain: "map", minId: 60000, maxId: 60999, owner: "hmd" },
      { grantId: "g-area", physicalDomain: "area", minId: 66000, maxId: 66999, owner: "hmd" },
      { grantId: "g-trigger", physicalDomain: "trigger", minId: 67000, maxId: 67999, owner: "hmd" },
      { grantId: "g-creature", physicalDomain: "creature-template", minId: 68000, maxId: 68999, owner: "hmd" },
      { grantId: "g-cspawn", physicalDomain: "creature-spawn", minId: 69000, maxId: 69999, owner: "hmd" },
      { grantId: "g-go", physicalDomain: "gameobject", minId: 70000, maxId: 70999, owner: "hmd" },
      { grantId: "g-gospawn", physicalDomain: "gameobject-spawn", minId: 71000, maxId: 71999, owner: "hmd" },
      { grantId: "g-loot", physicalDomain: "loot", minId: 72000, maxId: 72999, owner: "hmd" },
      { grantId: "g-item", physicalDomain: "item", minId: 73000, maxId: 73999, owner: "hmd" },
      { grantId: "g-quest", physicalDomain: "quest", minId: 74000, maxId: 74999, owner: "hmd" },
    ],
    toolSlots: [
      { slot: "ad", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
      { slot: "vmap_extractor", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
      { slot: "vmap_assembler", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
      { slot: "mmap_generator", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
    ],
    baselines: [],
  };
}

function makeBaseInputs(ctx: Ctx = makeCtx()): Inputs {
  const catalog = synthetic(ctx);
  const ledger: Ledger = {
    schemaVersion: 1,
    allocationId: "alloc-compiler-test",
    profileId: ctx.target.profileId,
    dialectId: ctx.target.serverDialect.dialectId,
    evidenceMode: "synthetic",
    entries: [],
  };
  const server = makeServer(ctx.target.profileId);
  const placeholderBp: Blueprint = {
    schemaVersion: 2,
    projectId: "base-template",
    targetProfileId: ctx.target.profileId,
    operation: "create-map",
    map: { id: "base-template", name: "Base", directory: "base_template" },
    units: "yards",
    tiles: [{ tileX: 32, tileY: 32 }],
    placements: [],
    portals: [],
    encounters: [],
    chests: [],
    lootTables: [],
    validation: { tier: "preflight" },
    artifactRoles: ["client-adt"],
  };
  const source = parse(canonical(placeholderBp as unknown as J), LIMITS);
  const digests = new Map<string, Sha>([
    ["target", sha256(canonical(ctx.target as unknown as J))],
    ["profile", sha256(canonical(ctx.profile as unknown as J))],
    ["catalog", sha256(canonical(catalog.document as unknown as J))],
    ["ledger", sha256(canonical(ledger as unknown as J))],
    ["server", sha256(canonical(server as unknown as J))],
  ]);
  return {
    ctx,
    pack: {
      schemaVersion: 1,
      projectId: "base-template",
      targetProfileId: ctx.target.profileId,
      seed: 42,
      templateRevision: "rev-1",
      limits: LIMITS,
      inputs: {},
    },
    source,
    blueprint: placeholderBp,
    catalog,
    ledger,
    server,
    base: [],
    digests,
  };
}

function withBlueprint(base: Inputs, bp: Blueprint): Inputs {
  const source = parse(canonical(bp as unknown as J), LIMITS);
  return {
    ...base,
    source,
    blueprint: bp,
    pack: {
      ...base.pack,
      projectId: bp.projectId,
    },
  };
}

describe("IMPL-10 · starter() and load()", () => {
  it("generates schema-valid v2 starter blueprints for world, area, and instance", () => {
    const base = makeBaseInputs();
    for (const mode of ["world", "area", "instance"] as const) {
      const bp = starter(mode, `${mode}-demo`, 1337, base);
      const parsed = parse(canonical(bp as unknown as J), LIMITS);
      const loaded = load(parsed, base.ctx);
      assert.equal(loaded.schemaVersion, 2);
      assert.equal(loaded.projectId, `${mode}-demo`);
      assert.equal(loaded.targetProfileId, base.ctx.target.profileId);
    }
    const worldBp = starter("world", "world-demo", 1337, base);
    assert.equal(worldBp.tiles.length, 4);
    const areaBp = starter("area", "area-demo", 1337, base);
    assert.equal(areaBp.operation, "edit-area");
    assert.equal(areaBp.tiles.length, 1);
    const instBp = starter("instance", "inst-demo", 1337, base);
    assert.equal(instBp.portals.length, 2);
    assert.equal(instBp.encounters.length, 3);
    assert.equal(instBp.chests.length, 1);
  });
});

describe("IMPL-10 · partition() 4-chunk area ownership", () => {
  it("modifies ONLY chunks 66/67/82/83 and preserves the exact other 252 chunks", () => {
    const part = partitionTile([32, 32], DEFAULT_AREA_EDIT_CHUNKS);
    assert.deepEqual(part.owned, [66, 67, 82, 83]);
    assert.equal(part.preserved.length, 252);
    assert.equal(part.fullTile, false);
    // 4x4 halo around 2x2 interior block => 12 locked border chunks (including diagonals)
    assert.equal(part.lockedHalo.length, 12);
    for (const ownedIdx of part.owned) {
      assert.equal(part.lockedHalo.includes(ownedIdx), false);
    }

    const baseTerrain = createFlatTerrain([32, 32], 100, 10, part.preserved);
    const genCfg = configFromGeneration(77, 60001, 200, [
      { kind: "fbm", amplitude: 8, frequency: 0.08, octaves: 3 },
    ]);
    const genTerrain = generateTileTerrain([32, 32], genCfg, part.owned);
    const merged = mergeTerrainChunks(baseTerrain.chunks, genTerrain.chunks, part.owned);

    assert.equal(merged.length, CHUNK_COUNT);
    const ownedSet = new Set(part.owned);
    let preservedIdentical = 0;
    let ownedModified = 0;
    for (let i = 0; i < CHUNK_COUNT; i++) {
      if (ownedSet.has(i)) {
        assert.equal(merged[i], genTerrain.chunks[i]);
        ownedModified++;
      } else {
        assert.equal(merged[i], baseTerrain.chunks[i]);
        preservedIdentical++;
      }
    }
    assert.equal(ownedModified, 4);
    assert.equal(preservedIdentical, 252);
  });
});

describe("IMPL-10 · instance() encounter reachability", () => {
  it("proves portal -> pulls -> boss -> chest -> exit reachability and wipe/reset metadata", () => {
    const base = makeBaseInputs();
    const instBp = starter("instance", "vault-graph", 99, base);
    const res = analyzeInstanceGraph(instBp);
    assert.equal(res.reachable, true);
    assert.deepEqual(res.missingStages, []);
    assert.deepEqual(res.unreachable, []);
    assert.equal(res.wipeReset.respawnAtPortal, "vault-entry");
    assert.equal(res.wipeReset.chestLockedUntilBossDefeated, true);
    assert.ok(res.wipeReset.resetEncounterIds.includes("pull-1"));
    assert.ok(res.wipeReset.resetEncounterIds.includes("vault-boss"));
    assert.equal(res.findings.length, 0);
  });

  it("detects unreachable boss/chest when edges are broken", () => {
    const base = makeBaseInputs();
    const instBp = starter("instance", "vault-broken", 99, base);
    const broken: Blueprint =
      instBp.schemaVersion === 2 && instBp.generation
        ? {
            ...instBp,
            generation: {
              ...instBp.generation,
              edges: [{ id: "e-only", from: "vault-entry", to: "pull-1" }],
              encounterStates: [],
            },
          }
        : instBp;
    const res = analyzeInstanceGraph(broken);
    assert.equal(res.reachable, false);
    assert.ok(res.unreachable.includes("vault-boss"));
    assert.ok(res.unreachable.includes("vault-chest"));
    assert.ok(res.findings.length > 0);
  });
});

describe("IMPL-10 · terrain() seamless tile seams and scatter()", () => {
  it("produces bit-for-bit identical heights across X and Y tile borders", () => {
    const cfg = configFromGeneration(2026, 60001, 66001, [
      { kind: "fbm", amplitude: 10, frequency: 0.05, octaves: 4 },
      { kind: "ridge", amplitude: 5, frequency: 0.03, octaves: 3 },
      { kind: "water", level: 9, fluid: "water" },
    ]);
    const allChunks = Array.from({ length: CHUNK_COUNT }, (_, i) => i);
    const t00 = generateTileTerrain([32, 32], cfg, allChunks);
    const t10 = generateTileTerrain([33, 32], cfg, allChunks);
    const t01 = generateTileTerrain([32, 33], cfg, allChunks);

    // Check East-West seam: t00 chunk (15, cy) right col (col=8) === t10 chunk (0, cy) left col (col=0)
    for (let cy = 0; cy < TILE_DIM; cy++) {
      const leftChunk = t00.chunks[cy * TILE_DIM + 15]!;
      const rightChunk = t10.chunks[cy * TILE_DIM + 0]!;
      for (let row = 0; row < 9; row++) {
        assert.deepEqual(
          leftChunk.heights[row * 17 + 8],
          rightChunk.heights[row * 17 + 0],
          `X seam mismatch at cy=${cy} row=${row}`,
        );
      }
    }

    // Check North-South seam: t00 chunk (cx, 15) bottom row (row=8) === t01 chunk (cx, 0) top row (row=0)
    for (let cx = 0; cx < TILE_DIM; cx++) {
      const topChunk = t00.chunks[15 * TILE_DIM + cx]!;
      const botChunk = t01.chunks[0 * TILE_DIM + cx]!;
      for (let col = 0; col < 9; col++) {
        assert.deepEqual(
          topChunk.heights[8 * 17 + col],
          botChunk.heights[0 * 17 + col],
          `Y seam mismatch at cx=${cx} col=${col}`,
        );
      }
    }
  });

  it("scatters props deterministically while respecting water masks and clearances", () => {
    const cfg = configFromGeneration(55, 60001, 66001, [
      { kind: "fbm", amplitude: 6, frequency: 0.05, octaves: 3 },
      { kind: "water", level: 10, fluid: "water" },
    ]);
    const allChunks = Array.from({ length: CHUNK_COUNT }, (_, i) => i);
    const tile = generateTileTerrain([32, 32], cfg, allChunks);
    const rules = [
      { id: "trees", assetId: "prop-tree", kind: "prop", count: 10, maxSlope: 0.4, avoidWater: true, clearanceYards: 6 },
    ];
    const route = {
      id: "main-road" as Id,
      floor: "floor-main" as Id,
      points: [
        [rational(17100n, 1n), rational(17100n, 1n), rational(10n, 1n)] as const,
        [rational(17300n, 1n), rational(17300n, 1n), rational(10n, 1n)] as const,
      ],
      members: [],
      radius: rational(4n, 1n),
      requires: [],
    };
    const run1 = scatterProps(55, 60001, rules, [tile], [route], [], "floor-main" as Id);
    const run2 = scatterProps(55, 60001, rules, [tile], [route], [], "floor-main" as Id);
    assert.ok(run1.length > 0);
    assert.deepEqual(run1, run2);
  });
});

describe("IMPL-10 · compile(), evaluate(), plan(), and cache()", () => {
  it("compiles an instance starter into a complete byte-valid Build with MPQ, SQL, C++, playtest, preview, and extractors", async () => {
    const base = makeBaseInputs();
    const bp = starter("instance", "vault-compile", 42, base);
    const inputs = withBlueprint(base, bp);

    const buildPlan = await plan(inputs);
    assert.equal(buildPlan.ready, true);
    const planSha = sha256(canonical(buildPlan as unknown as J));

    // Reject wrong expected plan SHA
    await assert.rejects(
      () => compile(inputs, ZERO_SHA, null),
      /plan SHA-256/i,
    );

    const build = await compile(inputs, planSha, null);
    assert.equal(build.scene.decoded, true);
    assert.ok(build.preview !== null);
    assert.ok(build.preview!.png.byteLength > 8);
    assert.ok(build.server !== null);
    assert.ok(build.server!.members.length >= 4);
    assert.ok(build.dungeon !== null);

    // Confirm loose client members include ADT, WDT, WDL, DBC, BLP, TRS
    const roles = new Set(build.members.map((m) => m.role));
    for (const r of [
      "client-adt",
      "client-wdt",
      "client-wdl",
      "client-dbc",
      "client-blp",
      "client-minimap-index",
    ]) {
      assert.ok(roles.has(r), `Missing role ${r}`);
    }

    // Confirm packaging.assemble produces MPQ, archive-index, install-notes, SQL pair, C++ module, extractors
    const assembled = assemble(build);
    const allRoles = new Set(assembled.map((m) => m.role));
    for (const r of [
      "client-mpq",
      "client-archive-index",
      "client-install-notes",
      "preview-png",
      "id-allocation",
      "server-ownership",
      "server-forward-sql",
      "server-rollback-sql",
      "server-instance-module",
      "server-extractor-script",
      "server-extractor-checklist",
      "turtle-agent-plan",
      "diagnostics",
      "validation-report",
    ]) {
      assert.ok(allRoles.has(r), `Missing assembled role ${r}`);
    }

    // evaluate() succeeds without requiring expected plan SHA
    const evalBuild = await evaluate(inputs, null);
    assert.equal(evalBuild.scene.decoded, true);
  });

  it("matches cold vs warm cache byte-identically and recovers from corrupt cache entries", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "hmd-compiler-cache-"));
    try {
      const root = await resolveRoot(tmpDir, [tmpDir]);
      const base = makeBaseInputs();
      const cache: Cache = { root, ctx: base.ctx };
      const bp = starter("instance", "vault-cache", 7, base);
      const inputs = withBlueprint(base, bp);
      const buildPlan = await plan(inputs);
      const planSha = sha256(canonical(buildPlan as unknown as J));

      // Cold compile populates cache
      const cold = await compile(inputs, planSha, cache);
      // Warm compile reads cache
      const warm = await compile(inputs, planSha, cache);

      assert.equal(cold.members.length, warm.members.length);
      for (let i = 0; i < cold.members.length; i++) {
        assert.equal(cold.members[i]!.path, warm.members[i]!.path);
        assert.equal(cold.members[i]!.sha256, warm.members[i]!.sha256);
        assert.deepEqual(cold.members[i]!.bytes, warm.members[i]!.bytes);
      }

      // Direct cache API: putVerified, lookup, corruption recovery, coalescing, invalidate
      const atom: Atom = [
        "hmd-cache-1",
        "test-stage",
        "proj",
        "prof",
        SCHEMA_SHA,
        FP_SHA,
        ZERO_SHA,
        { k: 1 },
        [],
      ];
      const payload = new Uint8Array([1, 2, 3, 4, 5]);
      const memberEntry: Member = {
        path: "client/loose/test.bin" as Path,
        bytes: payload,
        sha256: sha256(payload),
        byteCount: payload.byteLength,
        role: "client-adt",
        logicalPath: "test.bin",
        pairId: null,
      };
      const value: Value = {
        members: [memberEntry],
        findings: [],
        sourceMapSha256: SCHEMA_SHA,
      };

      await putVerified(cache, atom, value);
      const hit = await lookup(cache, atom);
      assert.ok(hit !== null);
      assert.deepEqual(hit!.members[0]!.bytes, payload);

      // Corrupt the stored blob on disk and verify lookup() returns null instead of corrupt bytes
      const digest = atomDigest(atom);
      const blobFullPath = path.join(
        tmpDir,
        "cache",
        digest.slice(0, 2),
        digest,
        "blobs",
        memberEntry.sha256,
      );
      const orig = await readFile(blobFullPath);
      orig[0] = (orig[0]! ^ 0xff) & 0xff;
      await writeFile(blobFullPath, orig);
      const corruptHit = await lookup(cache, atom);
      assert.equal(corruptHit, null);

      // Coalescing: concurrent computeOnce() calls invoke fn() only once
      await invalidate(cache, atom);
      let calls = 0;
      const fn = async (): Promise<Value> => {
        calls++;
        await new Promise((r) => setTimeout(r, 15));
        return value;
      };
      const [r1, r2, r3] = await Promise.all([
        computeOnce(cache, atom, fn),
        computeOnce(cache, atom, fn),
        computeOnce(cache, atom, fn),
      ]);
      assert.equal(calls, 1);
      assert.equal(r1.members[0]!.sha256, r2.members[0]!.sha256);
      assert.equal(r2.members[0]!.sha256, r3.members[0]!.sha256);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
