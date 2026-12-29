import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { canonical, sha256 } from "../src/core/hash.ts";
import { generateCppModule } from "../src/server-export/cpp-module.ts";
import {
  ID_REQUEST_KINDS,
  allocate,
  allocateRequests,
} from "../src/server-export/id-allocator.ts";
import { checkPairs, generate } from "../src/server-export/index.ts";
import {
  orderActionsKahn,
  renderForwardSql,
  sqlLiteral,
} from "../src/server-export/sql-forward.ts";
import { renderRollbackSql } from "../src/server-export/sql-rollback.ts";
import { buildSqlPlan } from "../src/server-export/sql-forward.ts";
import type {
  Allocation,
  BlueprintV1Doc,
  BundleManifestV2Doc,
  Ctx,
  Inputs,
  J,
  Ledger,
  Limits,
  Scene,
  ServerDoc,
  Sha,
  Verified,
} from "../src/core/types.ts";

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const utf8Encoder = new TextEncoder();

const LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 128,
  memberBytes: 1024 * 1024,
  expandedBytes: 4 * 1024 * 1024,
  pixels: 16384,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 0,
};

const ZERO_SHA = "0".repeat(64) as Sha;
const SCHEMA_SHA = "a".repeat(64) as Sha;
const FP_SHA = "b".repeat(64) as Sha;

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

function makeServer(overrides?: Partial<ServerDoc>): ServerDoc {
  return {
    schemaVersion: 1,
    serverId: "turtle-syn",
    profileId: "fixture-turtle-7272",
    dialectTag: "turtle-1.18.1",
    dialectId: "turtle-1-18-1",
    evidenceMode: "synthetic",
    serverSchemaSha256: SCHEMA_SHA,
    serverFingerprintSha256: FP_SHA,
    registryRevision: "rev-1",
    guardPolicyId: "strict-guard",
    grants: [],
    toolSlots: [],
    baselines: [],
    ...overrides,
  };
}

function makeLedger(entries?: Ledger["entries"], evidenceMode: "synthetic" | "observed" = "synthetic"): Ledger {
  return {
    schemaVersion: 1,
    allocationId: "alloc-vault",
    profileId: "fixture-turtle-7272",
    dialectId: "turtle-1-18-1",
    evidenceMode,
    entries: entries ?? [
      {
        namespace: "map",
        id: "existing-map",
        numericId: 60002,
        state: "synthetic",
        ownership: "existing-approved",
        scope: { physicalDomain: "map", dbcTable: "Map" },
        provenance: { evidenceId: "syn-base", method: "synthetic", collisionCheckStatus: "clear" },
      },
    ],
  };
}

function makeBlueprint(): BlueprintV1Doc {
  return {
    schemaVersion: 1,
    projectId: "sunvault",
    targetProfileId: "fixture-turtle-7272",
    operation: "create-map",
    map: {
      id: "sunvault-map",
      name: "O'Brien's Vault",
      parentMapId: 0,
      levelMin: 60,
      levelMax: 60,
      maxPlayers: 5,
      resetDelaySec: 0,
    },
    units: "yards",
    tiles: [],
    areas: [{ id: "sunvault-hall" }],
    placements: [],
    portals: [
      {
        id: "entrance-portal",
        name: "Vault Gate -- enter\nnow",
        requiredLevel: 60,
        destination: { x: 100, y: 200, z: 10, orientation: 1.5 },
      },
    ],
    encounters: [
      {
        id: "warden-kael",
        name: "Warden Kael'thas \\ Echo",
        title: "Vault Keeper",
        role: "boss",
        displayId: 12345,
        minLevel: 60,
        maxLevel: 62,
        faction: 14,
        lootTableId: "boss-loot",
        questId: "slay-warden",
        questTitle: "Defeat the Warden",
        spellId1: 2001,
        spellId2: 2002,
        addEntry: 61099,
        yellAggro: 'None shall pass "here"!\nPrepare yourselves.',
        yellPhase2: "Awaken, constructs!",
        yellPhase3: "The vault burns!",
        yellDeath: "Locked... forever.",
        position: { x: 120, y: 210, z: 12, orientation: 3.14 },
        waypoints: [
          { x: 120, y: 210, z: 12, waitMs: 2000, orientation: 3.14 },
          { x: 125, y: 215, z: 12, waitMs: 2000, orientation: 0 },
        ],
      },
    ],
    chests: [
      {
        id: "vault-chest",
        name: "Vault Reliquary",
        displayId: 222,
        lootTableId: "chest-loot",
        position: { x: 130, y: 220, z: 12, orientation: 0 },
      },
    ],
    lootTables: [
      {
        id: "boss-loot",
        targetTable: "creature_loot_template",
        entries: [
          {
            itemId: "sun-shard",
            itemName: "Sun Shard",
            chanceBps: 2500,
            groupId: 0,
            minCount: 1,
            maxCount: 2,
          },
        ],
      },
      {
        id: "chest-loot",
        targetTable: "gameobject_loot_template",
        entries: [
          {
            itemId: "vault-relic",
            itemName: "Vault Relic",
            chanceBps: 10000,
            groupId: 0,
            minCount: 1,
            maxCount: 1,
          },
        ],
      },
    ],
    validation: {},
    artifactRoles: ["server-forward-sql", "server-rollback-sql", "server-instance-module"],
  };
}

function makeInputs(overrides?: Partial<Inputs>): Inputs {
  const bp = overrides?.blueprint ?? makeBlueprint();
  const raw = sha256(canonical(bp as unknown as J));
  return {
    ctx: makeCtx(),
    pack: {
      schemaVersion: 1,
      projectId: bp.projectId,
      targetProfileId: bp.targetProfileId,
      seed: 0,
      templateRevision: "rev-1",
      limits: LIMITS,
      inputs: {},
    },
    source: {
      value: bp as unknown as J,
      decimal: new Map(),
      raw,
    },
    blueprint: bp,
    catalog: {
      document: {
        schemaVersion: 1,
        catalogId: "cat-1",
        targetProfileId: "fixture-turtle-7272",
        evidenceMode: "synthetic",
        sources: [],
        entries: [],
      },
      files: [],
      models: new Map(),
    },
    ledger: makeLedger(),
    server: makeServer(),
    base: [],
    digests: new Map(),
    ...overrides,
  };
}

function makeScene(inputs: Inputs, allocation: Allocation): Scene {
  return {
    terrain: [],
    input: inputs,
    allocation,
    entities: [],
    faces: [],
    routes: [],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
}

describe("IMPL-11 id-allocator", () => {
  it("supports all 11 ID request kinds deterministically", () => {
    assert.equal(ID_REQUEST_KINDS.length, 11);
    const inputs = makeInputs();
    const reqs = ID_REQUEST_KINDS.map((kind, idx) => ({
      kind,
      id: `sym-${idx}`,
      owner: "sunvault",
      originPointer: `/test/${idx}`,
    }));
    const alloc = allocateRequests(inputs, reqs);
    assert.equal(alloc.delta.length, 11);
    assert.equal(alloc.ids.get("map/sym-0"), 60001);
    assert.equal(alloc.ids.get("area/sym-1"), 66001);
    assert.equal(alloc.ids.get("creature-template/sym-2"), 61001);
    assert.equal(alloc.ids.get("creature-spawn/sym-3"), 71001);
    assert.equal(alloc.ids.get("gameobject/sym-4"), 62001);
    assert.equal(alloc.ids.get("gameobject-spawn/sym-5"), 72001);
    assert.equal(alloc.ids.get("item/sym-6"), 64001);
    assert.equal(alloc.ids.get("quest/sym-7"), 67001);
    assert.equal(alloc.ids.get("trigger/sym-8"), 65001);
    assert.equal(alloc.ids.get("loot/sym-9"), 63001);
    assert.equal(alloc.ids.get("creature-spawn/sym-10-wp"), 68001);
  });

  it("maps hyphenated and underscored grant domains without g-go hijacking gameobjectGuid", () => {
    const hyphenServer = makeServer({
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
    });
    const allocHyphen = allocate(makeInputs({ server: hyphenServer }));
    assert.equal(allocHyphen.ids.get("gameobject/vault-chest"), 70000);
    assert.equal(allocHyphen.ids.get("gameobject-spawn/vault-chest-spawn"), 71000);
    assert.equal(allocHyphen.ids.get("creature-template/warden-kael"), 68000);
    assert.equal(allocHyphen.ids.get("creature-spawn/warden-kael-spawn"), 69000);
    assert.equal(allocHyphen.ids.get("trigger/entrance-portal"), 67000);
    assert.equal(allocHyphen.ids.get("loot/boss-loot"), 72000);
    assert.equal(allocHyphen.ids.get("item/sun-shard"), 73000);
    assert.equal(allocHyphen.ids.get("quest/slay-warden"), 74000);

    const underServer = makeServer({
      grants: [
        { grantId: "u-go-tpl", physicalDomain: "gameobject_template", minId: 80000, maxId: 80099, owner: "hmd" },
        { grantId: "u-go", physicalDomain: "gameobject", minId: 81000, maxId: 81099, owner: "hmd" },
        { grantId: "u-trig", physicalDomain: "areatrigger", minId: 82000, maxId: 82099, owner: "hmd" },
        { grantId: "u-ctpl", physicalDomain: "creature_template", minId: 83000, maxId: 83099, owner: "hmd" },
        { grantId: "u-c", physicalDomain: "creature", minId: 84000, maxId: 84099, owner: "hmd" },
        { grantId: "u-loot", physicalDomain: "loot_template", minId: 85000, maxId: 85099, owner: "hmd" },
        { grantId: "u-item", physicalDomain: "item_template", minId: 86000, maxId: 86099, owner: "hmd" },
        { grantId: "u-quest", physicalDomain: "quest_template", minId: 87000, maxId: 87099, owner: "hmd" },
        { grantId: "u-wp", physicalDomain: "creature_movement", minId: 88000, maxId: 88099, owner: "hmd" },
      ],
    });
    const allocUnder = allocateRequests(makeInputs({ server: underServer }), [
      { kind: "gameobjectEntry", id: "chest-a", owner: "sunvault", originPointer: "/c1" },
      { kind: "gameobjectGuid", id: "chest-a-spawn", owner: "sunvault", originPointer: "/c2" },
      { kind: "areatriggerId", id: "trig-a", owner: "sunvault", originPointer: "/t" },
      { kind: "creatureEntry", id: "mob-a", owner: "sunvault", originPointer: "/m1" },
      { kind: "creatureGuid", id: "mob-a-spawn", owner: "sunvault", originPointer: "/m2" },
      { kind: "waypointPathId", id: "mob-a-spawn", owner: "sunvault", originPointer: "/wp" },
    ]);
    assert.equal(allocUnder.ids.get("gameobject/chest-a"), 80000);
    assert.equal(allocUnder.ids.get("gameobject-spawn/chest-a-spawn"), 81000);
    assert.equal(allocUnder.ids.get("trigger/trig-a"), 82000);
    assert.equal(allocUnder.ids.get("creature-template/mob-a"), 83000);
    assert.equal(allocUnder.ids.get("creature-spawn/mob-a-spawn"), 84000);
    assert.equal(allocUnder.ids.get("creature-spawn/mob-a-spawn-wp"), 88000);
  });

  it("checks fixedValue against grants and rejects colliding normalized blueprint IDs", () => {
    const serverWithGrant = makeServer({
      grants: [
        { grantId: "g-ct", physicalDomain: "creature_template", minId: 61000, maxId: 61010, owner: "hmd" },
      ],
    });
    assert.throws(
      () =>
        allocateRequests(makeInputs({ server: serverWithGrant }), [
          { kind: "creatureEntry", id: "boss-fixed", owner: "sunvault", fixedValue: 61999, originPointer: "/b" },
        ]),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_OUT_OF_RANGE",
    );

    const observedLedger = makeLedger([], "observed");
    assert.throws(
      () =>
        allocateRequests(makeInputs({ ledger: observedLedger }), [
          { kind: "creatureEntry", id: "boss-fixed", owner: "sunvault", fixedValue: 61005, originPointer: "/b" },
        ]),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_GRANT_MISSING",
    );

    const collidingBp = makeBlueprint();
    const bpWithCollision: BlueprintV1Doc = {
      ...collidingBp,
      encounters: [
        collidingBp.encounters[0]!,
        { id: "boss_1", name: "Boss One" },
        { id: "boss-1", name: "Boss Dash One" },
      ],
    };
    assert.throws(
      () => allocate(makeInputs({ blueprint: bpWithCollision })),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_DUPLICATE_SYMBOL",
    );
  });

  it("assigns b then a deterministically skipping occupied 61001", () => {
    const ledger = makeLedger([
      {
        namespace: "creature-template",
        id: "occupied-mob",
        numericId: 61001,
        state: "synthetic",
        ownership: "existing-approved",
        scope: { physicalDomain: "creature_template", targetTable: "creature_template" },
        provenance: { evidenceId: "syn", method: "synthetic", collisionCheckStatus: "clear" },
      },
    ]);
    const inputs = makeInputs({ ledger });
    const allocBA = allocateRequests(inputs, [
      { kind: "creatureEntry", id: "mob-b", owner: "sunvault", originPointer: "/b" },
      { kind: "creatureEntry", id: "mob-a", owner: "sunvault", originPointer: "/a" },
    ]);
    const allocAB = allocateRequests(inputs, [
      { kind: "creatureEntry", id: "mob-a", owner: "sunvault", originPointer: "/a" },
      { kind: "creatureEntry", id: "mob-b", owner: "sunvault", originPointer: "/b" },
    ]);
    assert.equal(allocBA.ids.get("creature-template/mob-a"), 61002);
    assert.equal(allocBA.ids.get("creature-template/mob-b"), 61003);
    assert.deepEqual(allocBA.ledger, allocAB.ledger);
  });

  it("rejects occupancy collisions in existing ledger and fixed requests", () => {
    const collidingLedger = makeLedger([
      {
        namespace: "creature-template",
        id: "mob-one",
        numericId: 61001,
        state: "synthetic",
        ownership: "fixture-only",
        scope: { physicalDomain: "creature_template" },
        provenance: { evidenceId: "syn", method: "synthetic" },
      },
      {
        namespace: "creature-template",
        id: "mob-two",
        numericId: 61001,
        state: "synthetic",
        ownership: "fixture-only",
        scope: { physicalDomain: "creature_template" },
        provenance: { evidenceId: "syn", method: "synthetic" },
      },
    ]);
    assert.throws(
      () => allocate(makeInputs({ ledger: collidingLedger })),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_OCCUPANCY_COLLISION",
    );

    const occupied = makeLedger([
      {
        namespace: "creature-template",
        id: "mob-one",
        numericId: 61001,
        state: "synthetic",
        ownership: "fixture-only",
        scope: { physicalDomain: "creature_template" },
        provenance: { evidenceId: "syn", method: "synthetic" },
      },
    ]);
    assert.throws(
      () =>
        allocateRequests(makeInputs({ ledger: occupied }), [
          {
            kind: "creatureEntry",
            id: "mob-new",
            owner: "sunvault",
            fixedValue: 61001,
            originPointer: "/mob",
          },
        ]),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_OCCUPANCY_COLLISION",
    );
  });

  it("rejects overlapping grants and observed allocations without grants", () => {
    const serverOverlap = makeServer({
      grants: [
        { grantId: "g1", physicalDomain: "map", minId: 60001, maxId: 60010, owner: "a" },
        { grantId: "g2", physicalDomain: "map", minId: 60010, maxId: 60020, owner: "b" },
      ],
    });
    assert.throws(
      () => allocate(makeInputs({ server: serverOverlap })),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_GRANT_OVERLAP",
    );

    const observedLedger = makeLedger([], "observed");
    assert.throws(
      () => allocate(makeInputs({ ledger: observedLedger })),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_GRANT_MISSING",
    );
  });
});

describe("IMPL-11 sql-forward, sql-rollback, and checkPairs", () => {
  it("escapes SQL strings safely and rejects NUL bytes and cycles", () => {
    assert.equal(sqlLiteral(null), "NULL");
    assert.equal(sqlLiteral(""), "''");
    assert.equal(sqlLiteral(-0), "0");
    assert.equal(sqlLiteral("O'Brien\\test\nline\tend"), "'O''Brien\\test\\nline\\tend'");
    assert.ok(!sqlLiteral("O'Brien").includes("\\'"));
    assert.throws(
      () => sqlLiteral("bad\0string"),
      (err: unknown) => err instanceof HmdError && err.problem.code === "SQL_NUL_BYTE",
    );
    assert.throws(
      () =>
        orderActionsKahn([
          {
            table: "creature_template",
            symbol: "a",
            ownershipClass: "bundle-owned-new",
            key: { entry: 1 },
            before: null,
            after: { entry: 1 },
            dependencies: ["creature_template:b"],
            originPointer: "/a",
          },
          {
            table: "creature_template",
            symbol: "b",
            ownershipClass: "bundle-owned-new",
            key: { entry: 2 },
            before: null,
            after: { entry: 2 },
            dependencies: ["creature_template:a"],
            originPointer: "/b",
          },
        ]),
      (err: unknown) => err instanceof HmdError && err.problem.code === "SQL_DEPENDENCY_CYCLE",
    );
  });

  it("emits paired forward and reverse-ordered rollback SQL across all 13 tables", () => {
    const inputs = makeInputs();
    const allocation = allocate(inputs);
    const scene = makeScene(inputs, allocation);
    const serverSet = generate(scene);

    assert.equal(serverSet.pairs.length, 1);
    const pair = serverSet.pairs[0]!;
    const fwdMember = serverSet.members.find((m) => m.path === pair.forwardPath)!;
    const revMember = serverSet.members.find((m) => m.path === pair.rollbackPath)!;
    const fwdSql = utf8Decoder.decode(fwdMember.bytes);
    const revSql = utf8Decoder.decode(revMember.bytes);

    const expectedTables = [
      "instance_template",
      "areatrigger_teleport",
      "game_tele",
      "creature_template",
      "creature",
      "creature_addon",
      "creature_movement",
      "creature_loot_template",
      "gameobject_template",
      "gameobject",
      "gameobject_loot_template",
      "item_template",
      "quest_template",
    ];
    for (const table of expectedTables) {
      assert.match(fwdSql, new RegExp(`INSERT INTO \`${table}\``), `missing forward ${table}`);
      assert.match(revSql, new RegExp(`DELETE FROM \`${table}\``), `missing rollback ${table}`);
    }

    // Paired header markers match
    for (const marker of [
      `-- pairId: ${pair.id}`,
      `-- serverSchemaSha256: ${SCHEMA_SHA}`,
      `-- ownershipRef: ${pair.ownershipRef}`,
      `-- dialectId: turtle-1-18-1`,
    ]) {
      assert.ok(fwdSql.includes(marker), `forward missing ${marker}`);
      assert.ok(revSql.includes(marker), `rollback missing ${marker}`);
    }

    // ANSI quote doubling & transaction isolation present, no backslash-escaped quotes
    assert.ok(fwdSql.includes("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;"));
    assert.ok(revSql.includes("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;"));
    assert.ok(fwdSql.includes("InnoDB"));
    assert.ok(fwdSql.includes("PK note: game_tele.id"));
    assert.ok(fwdSql.includes("Warden Kael''thas \\ Echo"));
    assert.ok(!fwdSql.includes("Warden Kael\\'thas"));
    assert.ok(fwdSql.includes("Vault Gate -- enter\\nnow"));
    // Non-zero coordinates and respawn timers emitted
    assert.ok(fwdSql.includes(", 120, 210, 12, 3.14, 86400, 86400,"));
    assert.ok(fwdSql.includes(", 130, 220, 12, 0, 0, 0, 0, 1, 86400, 86400, 1);"));

    // Verify checkPairs passes on clean ServerSet
    const manifest: BundleManifestV2Doc = {
      schemaVersion: 2,
      bundleId: "bundle-" + "1".repeat(56),
      subject: {
        projectId: "sunvault",
        blueprintSha256: inputs.source.raw,
        targetProfileId: "fixture-turtle-7272",
        targetProfileSha256: ZERO_SHA,
        build: 7272,
        locale: "enUS",
      },
      generator: { name: "hmd", version: "0.1.0" },
      status: "complete",
      evidenceMode: "synthetic",
      requestedRoles: ["server-forward-sql", "server-rollback-sql"],
      inputs: [],
      artifacts: [],
      rollbackPairs: serverSet.pairs as BundleManifestV2Doc["rollbackPairs"],
      reports: {},
    };
    const verified: Verified = {
      manifest,
      receipt: { bundleId: manifest.bundleId, manifestSha256: ZERO_SHA, manifestByteCount: 0 },
      members: serverSet.members,
    };

    const checked = checkPairs(verified, null);
    assert.equal(checked.length, 1);
    assert.equal(checked[0]!.id, pair.id);
    assert.equal(checked[0]!.markers, true);
    assert.equal(checked[0]!.inverseCount, serverSet.ownership.actions.length);
    assert.deepEqual(checked[0]!.prerequisites, []);

    // Tampered rollback header fails markers check
    const tamperedMembers = serverSet.members.map((m) =>
      m.path === pair.rollbackPath
        ? {
            ...m,
            bytes: utf8Encoder.encode(revSql.replace(pair.id, "pair-" + "f".repeat(56))),
          }
        : m,
    );
    const badCheck = checkPairs({ ...verified, members: tamperedMembers }, pair.id);
    assert.equal(badCheck[0]!.markers, false);
    assert.ok(badCheck[0]!.prerequisites.includes("header-marker-mismatch"));

    // Tampered SQL body: DROP TABLE, missing <=> on DELETE, extra DML statement
    const ddlMembers = serverSet.members.map((m) =>
      m.path === pair.forwardPath
        ? { ...m, bytes: utf8Encoder.encode(fwdSql.replace("COMMIT;", "DROP TABLE creature;\nCOMMIT;")) }
        : m,
    );
    const ddlCheck = checkPairs({ ...verified, members: ddlMembers }, pair.id);
    assert.ok(ddlCheck[0]!.prerequisites.includes("forbidden-ddl:forward"));

    const noNullSafeMembers = serverSet.members.map((m) =>
      m.path === pair.rollbackPath
        ? { ...m, bytes: utf8Encoder.encode(revSql.replaceAll("<=>", "=")) }
        : m,
    );
    const noNullSafeCheck = checkPairs({ ...verified, members: noNullSafeMembers }, pair.id);
    assert.ok(noNullSafeCheck[0]!.prerequisites.includes("rollback-delete-missing-null-safe-predicate"));

    const extraStmtMembers = serverSet.members.map((m) =>
      m.path === pair.forwardPath
        ? { ...m, bytes: utf8Encoder.encode(fwdSql.replace("COMMIT;", "DELETE FROM creature;\nCOMMIT;")) }
        : m,
    );
    const extraStmtCheck = checkPairs({ ...verified, members: extraStmtMembers }, pair.id);
    assert.ok(extraStmtCheck[0]!.prerequisites.includes("forward-statement-count-mismatch"));
  });

  it("handles exit portals, non-zero coords, inferred chest loot, trash respawn, missing ledger/before-image, and digit-prefixed script_name parity", () => {
    const base = makeBlueprint();
    const bp: BlueprintV1Doc = {
      ...base,
      portals: [
        {
          id: "entry-gate",
          destination: { position: { x: 10, y: 20, z: 30 }, yawDeg: 90 },
        },
        {
          id: "exit-portal",
          role: "exit",
          anchor: { x: 44, y: 55, z: 66, orientation: 1.0 },
        },
      ],
      encounters: [
        {
          id: "1-boss",
          name: "First Boss",
          role: "boss",
          location: { x: 200, y: 300, z: 40, orientation: 2.0 },
          yellAggro: "Null\x001check",
        },
        {
          id: "pull-1",
          name: "Trash Pack",
          role: "trash",
          position: { x: 150, y: 250, z: 35, orientation: 0.5 },
        },
      ],
      chests: [
        { id: "chest-1", name: "First Chest", lootTableId: "shared-chest-loot", position: { x: 10, y: 11, z: 12 } },
        { id: "chest-2", name: "Second Chest", lootTableId: "shared-chest-loot", position: { x: 20, y: 21, z: 22 } },
      ],
      lootTables: [
        {
          id: "shared-chest-loot",
          // intentionally omit targetTable to confirm chest reference emits gameobject_loot_template
          entries: [{ itemId: "gold-ring", itemName: "Gold Ring", chanceBps: 10000, minCount: 1, maxCount: 1 }],
        },
      ],
    };
    const inputs = makeInputs({ blueprint: bp });
    const alloc = allocate(inputs);
    const scene = makeScene(inputs, alloc);
    const serverSet = generate(scene);
    const fwdSql = utf8Decoder.decode(
      serverSet.members.find((m) => m.role === "server-forward-sql")!.bytes,
    );

    // Distinct exit portal label & coordinates, nested destination.position preserved
    assert.match(fwdSql, /'O''Brien''s Vault Entrance'.*?, 10, 20, 30,/);
    assert.match(fwdSql, /'O''Brien''s Vault Exit'.*?, 44, 55, 66, 1\);/);
    // Trash respawn = 7200, boss respawn = 86400
    assert.ok(fwdSql.includes(", 150, 250, 35, 0.5, 7200, 7200,"));
    assert.ok(fwdSql.includes(", 200, 300, 40, 2, 86400, 86400,"));
    // Chest loot FK resolved with gameobject_loot_template + item_template
    assert.match(fwdSql, /INSERT INTO `gameobject_loot_template`/);
    assert.match(fwdSql, /INSERT INTO `item_template`/);

    // Matching digit-prefixed script_name between SQL and C++
    const bossCpp = utf8Decoder.decode(
      serverSet.members.find((m) => m.path.endsWith("boss_sunvault.cpp"))!.bytes,
    );
    const instH = utf8Decoder.decode(
      serverSet.members.find((m) => m.path.endsWith("instance_sunvault.h"))!.bytes,
    );
    const entryCpp = utf8Decoder.decode(
      serverSet.members.find((m) => m.path.endsWith("module_entry.cpp"))!.bytes,
    );
    assert.ok(fwdSql.includes("'boss_b01boss'"));
    assert.ok(bossCpp.includes("CreateAI_boss_b01boss"));
    assert.ok(entryCpp.includes('"boss_b01boss"'));
    // Distinct TYPE_* per encounter so trash does not share boss enum
    assert.match(instH, /TYPE_B01BOSS = 0,/);
    assert.match(instH, /TYPE_PULL1 = 1,/);
    assert.ok(bossCpp.includes("ENCOUNTER_TYPE = TYPE_PULL1"));
    assert.ok(bossCpp.includes("IS_BOSS = false"));
    // Both chests present in header
    assert.match(instH, /GO_CHEST_CHEST1/);
    assert.match(instH, /GO_CHEST_CHEST2/);
    // Octal/hex-safe NUL escape
    assert.ok(bossCpp.includes('Null\\x00""1check'));

    // renderRollbackSql rejects non-insert with null before-image
    const plan = buildSqlPlan(scene);
    const badPlan = {
      ...plan,
      actions: [
        {
          ...plan.actions[0]!,
          ownershipClass: "owned-update" as const,
          before: null,
        },
      ],
    };
    assert.throws(
      () => renderRollbackSql(badPlan),
      (err: unknown) => err instanceof HmdError && err.problem.code === "SQL_MISSING_BEFORE_IMAGE",
    );

    // lookupId fails when ledger is missing required symbol
    const emptyIdsAlloc: Allocation = {
      ...alloc,
      ids: new Map([["map/sunvault-map", 60001]]),
    };
    assert.throws(
      () => generate(makeScene(inputs, emptyIdsAlloc)),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ID_LEDGER_MISSING_SYMBOL",
    );

    // Dangling loot reference fails loudly
    const danglingBp: BlueprintV1Doc = {
      ...base,
      chests: [{ id: "bad-chest", lootTableId: "nonexistent-loot" }],
    };
    const danglingInputs = makeInputs({ blueprint: danglingBp });
    const danglingAlloc = allocate(danglingInputs);
    assert.throws(
      () => generate(makeScene(danglingInputs, danglingAlloc)),
      (err: unknown) => err instanceof HmdError && err.problem.code === "SQL_DANGLING_LOOT_REF",
    );
  });

  it("rejects mismatched server dialectTag and dialectId", () => {
    const inputs = makeInputs({
      server: makeServer({ dialectTag: "vmangos-1.12.1", dialectId: "turtle-1-18-1" }),
    });
    const allocation = allocate(inputs);
    assert.throws(
      () => generate(makeScene(inputs, allocation)),
      (err: unknown) => err instanceof HmdError && err.problem.code === "SQL_DIALECT_MISMATCH",
    );
  });
});

describe("IMPL-11 cpp-module", () => {
  it("generates complete C++17 vMaNGOS module with boss AI, timers, adds, yells, and hooks", () => {
    const inputs = makeInputs();
    const allocation = allocate(inputs);
    const members = generateCppModule(makeScene(inputs, allocation));

    const byPath = new Map(members.map((m) => [m.path as string, utf8Decoder.decode(m.bytes)]));
    assert.deepEqual(
      [...byPath.keys()].sort(),
      [
        "server/module/CMakeLists.txt",
        "server/module/boss_sunvault.cpp",
        "server/module/instance_sunvault.cpp",
        "server/module/instance_sunvault.h",
        "server/module/module_entry.cpp",
      ],
    );

    const cmake = byPath.get("server/module/CMakeLists.txt")!;
    assert.match(cmake, /CMAKE_CXX_STANDARD 17/);
    assert.match(cmake, /CMAKE_CXX_EXTENSIONS OFF/);
    assert.match(cmake, /boss_sunvault\.cpp/);
    assert.match(cmake, /instance_sunvault\.cpp/);
    assert.match(cmake, /module_entry\.cpp/);

    const entry = byPath.get("server/module/module_entry.cpp")!;
    assert.match(entry, /extern "C" void AddSC_hmd_sunvault\(\)/);
    assert.match(entry, /GetInstanceData_instance_sunvault/);
    assert.match(entry, /GetAI_boss_wardenkael/);

    const header = byPath.get("server/module/instance_sunvault.h")!;
    assert.match(header, /ENC_IDLE/);
    assert.match(header, /ENC_ACTIVE/);
    assert.match(header, /ENC_DEFEATED/);
    assert.match(header, /GO_REWARD_CHEST/);

    const inst = byPath.get("server/module/instance_sunvault.cpp")!;
    assert.match(inst, /UpdateDoorAndChestStates/);
    assert.match(inst, /ResetEncounter/);
    assert.match(inst, /Save\(\)/);
    assert.match(inst, /Load\(const char\* in\)/);

    const boss = byPath.get("server/module/boss_sunvault.cpp")!;
    assert.match(boss, /PHASE2_THRESHOLD_BPS = 7000/);
    assert.match(boss, /PHASE3_THRESHOLD_BPS = 4000/);
    assert.match(boss, /primarySpellTimerMs/);
    assert.match(boss, /secondarySpellTimerMs/);
    assert.match(boss, /summonedAdds/);
    assert.match(boss, /EnterEvadeMode/);
    assert.match(boss, /JustDied/);
    assert.match(boss, /uint64 combatClockMs = 0;/);
    assert.match(boss, /AtOrBelowBps/);
    assert.match(boss, /None shall pass \\"here\\"!\\nPrepare yourselves\./);

    // Zero UB reinterpret_cast anywhere in generated C++
    for (const [p, content] of byPath.entries()) {
      assert.ok(!content.includes("reinterpret_cast"), `UB reinterpret_cast found in ${p}`);
    }
    assert.match(header, /#ifdef HMD_WITH_VMANGOS_HEADERS/);
    assert.match(header, /: public InstanceData/);
    assert.match(boss, /: public ScriptedAI/);
    assert.match(entry, /RegisterSelf\(\)/);
    assert.match(entry, /RegisterScript\(/);

    // Empty encounters produces no fabricated ghost boss
    const noEncInputs = makeInputs({
      blueprint: { ...makeBlueprint(), encounters: [] },
    });
    const noEncMembers = generateCppModule(makeScene(noEncInputs, allocate(noEncInputs)));
    const noEncBoss = utf8Decoder.decode(
      noEncMembers.find((m) => m.path.endsWith("boss_sunvault.cpp"))!.bytes,
    );
    assert.ok(!noEncBoss.includes("Guardian"));
    assert.match(noEncBoss, /No encounters defined/);
  });
});
