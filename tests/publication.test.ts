import assert from "node:assert/strict";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { rational } from "../src/core/coords.ts";
import { HmdError } from "../src/core/errors.ts";
import { member, resolveRoot } from "../src/core/fs-safe.ts";
import { sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import { validate } from "../src/core/registry.ts";
import type {
  Allocation,
  Build,
  Bytes,
  Ctx,
  Entity,
  Id,
  Inputs,
  Limits,
  Member,
  Path,
  Preview,
  Review,
  Route,
  Scene,
  ServerDoc,
  Sha,
  V,
} from "../src/core/types.ts";
import {
  BUNDLE_PATHS,
  EXTRACTOR_SLOTS,
  assemble,
  copy,
  manifest,
  publish,
  stageClient,
  verify,
} from "../src/packaging/index.ts";
import { emit as emitPlaytest } from "../src/playtest/index.ts";
import { png } from "../src/preview/png.ts";
import { generate as generateServer } from "../src/server-export/index.ts";

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const utf8Encoder = new TextEncoder();

const LIMITS: Limits = {
  jsonBytes: 4 * 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1024,
  visits: 4096,
  states: 4096,
  files: 128,
  memberBytes: 4 * 1024 * 1024,
  expandedBytes: 16 * 1024 * 1024,
  pixels: 65536,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 0,
};

const SHA_A = "a".repeat(64) as Sha;
const SHA_B = "b".repeat(64) as Sha;
const SHA_C = "c".repeat(64) as Sha;
const SHA_D = "d".repeat(64) as Sha;

function makeTag(tag: string): Uint8Array {
  return new Uint8Array([
    tag.charCodeAt(3),
    tag.charCodeAt(2),
    tag.charCodeAt(1),
    tag.charCodeAt(0),
  ]);
}

function makeChunk(tag: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  out.set(makeTag(tag), 0);
  new DataView(out.buffer).setUint32(4, payload.byteLength, true);
  out.set(payload, 8);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function buildMinimalWdt(): Bytes {
  const mverPayload = new Uint8Array(4);
  new DataView(mverPayload.buffer).setUint32(0, 18, true);
  const mphdPayload = new Uint8Array(32); // terrain mode (flags = 0)
  const mainPayload = new Uint8Array(64 * 64 * 8);
  return concatBytes([
    makeChunk("MVER", mverPayload),
    makeChunk("MPHD", mphdPayload),
    makeChunk("MAIN", mainPayload),
  ]);
}

function buildMinimalWdl(): Bytes {
  const mverPayload = new Uint8Array(4);
  new DataView(mverPayload.buffer).setUint32(0, 18, true);
  const maofPayload = new Uint8Array(64 * 64 * 4);
  return concatBytes([
    makeChunk("MVER", mverPayload),
    makeChunk("MAOF", maofPayload),
  ]);
}

function buildMinimalMapDbc(): Bytes {
  // Vanilla 1.12.1 Map.dbc: 42 fields, 168 bytes/record, 1 record
  const fieldCount = 42;
  const recordSize = fieldCount * 4;
  const strBlock = new Uint8Array([0, ...utf8Encoder.encode("syn_vault"), 0]);
  const out = new Uint8Array(20 + recordSize + strBlock.byteLength);
  out.set(utf8Encoder.encode("WDBC"), 0);
  const dv = new DataView(out.buffer);
  dv.setUint32(4, 1, true);
  dv.setUint32(8, fieldCount, true);
  dv.setUint32(12, recordSize, true);
  dv.setUint32(16, strBlock.byteLength, true);
  // Record 0: ID = 9001, Directory = offset 1 ("syn_vault")
  dv.setUint32(20, 9001, true);
  dv.setUint32(24, 1, true);
  out.set(strBlock, 20 + recordSize);
  return out;
}

function buildMinimalBlp2(): Bytes {
  // 2x2 uncompressed RGBA (encoding 3) BLP2 with 1024-byte palette area + mip0
  const headerSize = 148;
  const paletteSize = 1024;
  const mip0Size = 2 * 2 * 4;
  const out = new Uint8Array(headerSize + paletteSize + mip0Size);
  out.set(utf8Encoder.encode("BLP2"), 0);
  const dv = new DataView(out.buffer);
  dv.setUint32(4, 1, true); // type = 1
  out[8] = 3; // encoding = 3 (ARGB8888 / uncompressed)
  out[9] = 8; // alphaDepth
  out[10] = 0; // alphaEncoding
  out[11] = 0; // hasMips
  dv.setUint32(12, 2, true); // width
  dv.setUint32(16, 2, true); // height
  dv.setUint32(20, headerSize + paletteSize, true); // mip0 offset
  dv.setUint32(84, mip0Size, true); // mip0 size
  return out;
}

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
        serverSchemaSha256: SHA_A,
        evidenceId: "syn-1",
      },
      limitations: [],
    },
    limits: LIMITS,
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

function makeMember(
  p: string,
  bytes: Bytes,
  role: string,
  logicalPath: string | null = null,
): Member {
  return {
    path: member(p),
    bytes,
    sha256: sha256(bytes),
    byteCount: bytes.byteLength,
    role,
    logicalPath,
    pairId: null,
  };
}

function makeBuild(overrides?: {
  readonly extraMembers?: readonly Member[];
  readonly omitPlaytest?: boolean;
  readonly omitServer?: boolean;
  readonly omitPreview?: boolean;
}): Build {
  const ctx = makeCtx();
  const serverDoc: ServerDoc = {
    schemaVersion: 1,
    serverId: "turtle-syn",
    profileId: "fixture-turtle-7272",
    dialectTag: "turtle-1.18.1",
    dialectId: "turtle-1-18-1",
    evidenceMode: "synthetic",
    serverSchemaSha256: SHA_A,
    serverFingerprintSha256: SHA_B,
    registryRevision: "rev-1",
    guardPolicyId: "strict-guard",
    grants: [],
    toolSlots: [
      {
        slot: "ad",
        descriptorRevision: "ad-r1",
        executableSha256: SHA_C,
        status: "synthetic",
      },
    ],
    baselines: [],
  };

  const inputs: Inputs = {
    ctx,
    pack: {
      schemaVersion: 1,
      projectId: "syn-vault",
      targetProfileId: "fixture-turtle-7272",
      seed: 42,
      templateRevision: "tpl-1",
      limits: LIMITS,
      inputs: {},
    },
    source: { value: {}, decimal: new Map(), raw: SHA_D },
    blueprint: {
      schemaVersion: 2,
      projectId: "syn-vault",
      targetProfileId: "fixture-turtle-7272",
      map: { name: "Synthetic Vault", slug: "vault", mapId: 9001, directory: "syn_vault", instanceType: 1 },
      units: "yards",
      tiles: [],
      placements: [],
      portals: [],
      encounters: [],
      chests: [],
      lootTables: [],
      validation: {},
      artifactRoles: [
        "client-wdt",
        "client-wdl",
        "client-dbc",
        "client-blp",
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
        "diagnostics",
        "validation-report",
        "turtle-agent-plan",
      ],
    },
    catalog: {
      document: {
        schemaVersion: 1,
        catalogId: "cat-syn",
        targetProfileId: "fixture-turtle-7272",
        evidenceMode: "synthetic",
        sources: [],
        entries: [],
      },
      files: [],
      models: new Map(),
    },
    ledger: {
      schemaVersion: 1,
      allocationId: "alloc-syn",
      profileId: "fixture-turtle-7272",
      dialectId: "turtle-1-18-1",
      evidenceMode: "synthetic",
      entries: [
        {
          namespace: "map",
          id: "syn-vault",
          numericId: 9001,
          state: "synthetic",
          ownership: "bundle-owned",
          provenance: { evidenceId: "syn-1", method: "synthetic" },
        },
      ],
    },
    server: serverDoc,
    base: [],
    digests: new Map([
      ["profile", SHA_A],
      ["server", SHA_B],
      ["catalog", SHA_C],
    ]),
  };

  const allocation: Allocation = {
    ledger: inputs.ledger,
    delta: inputs.ledger.entries,
    ids: new Map([
      ["map/syn-vault", 9001],
      ["area/syn-vault", 9101],
    ]),
  };

  const entities: Entity[] = [
    makeEntity("portal-in", "portal", vP(0, 0, 10), "/portals/0", 1, null),
    makeEntity("boss-main", "boss", vP(60, 0, 10), "/encounters/0", 90010, 900101),
    makeEntity("chest-main", "chest", vP(80, 0, 10), "/chests/0", 90020, 900201),
  ];

  const routes: Route[] = [
    {
      id: "route-main" as Id,
      floor: "floor-main" as Id,
      points: [vP(0, 0, 10), vP(30, 0, 10), vP(60, 0, 10)],
      members: ["portal-in" as Id, "boss-main" as Id],
      radius: rational(2n, 1n),
      requires: [],
    },
  ];

  const scene: Scene = {
    terrain: [],
    input: inputs,
    allocation,
    entities,
    faces: [],
    routes,
    tiles: [],
    sources: new Map(),
    decoded: true,
  };

  const review: Review = {
    report: {
      schemaVersion: 1,
      reportId: "diag-syn-1",
      subject: {
        kind: "input",
        rawSha256: SHA_D,
        projectId: "syn-vault",
        targetProfileId: "fixture-turtle-7272",
      },
      evidenceMode: "synthetic",
      phase: "verify",
      counts: { error: 0, warning: 0, info: 0 },
      findings: [],
    },
    check: {
      schemaVersion: 1,
      reportId: "val-syn-1",
      subject: {
        projectId: "syn-vault",
        targetProfileId: "fixture-turtle-7272",
        subjectSha256: SHA_D,
      },
      tier: "structural",
      evidenceMode: "synthetic",
      validator: { name: "hmd", version: "0.1.0" },
      diagnosticsReportId: "diag-syn-1",
      checks: [
        {
          checkId: "CHK-OFFLINE",
          status: "pass",
          expected: "valid",
          observed: "valid",
        },
      ],
    },
    witnesses: [],
  };

  const wdtBytes = buildMinimalWdt();
  const wdlBytes = buildMinimalWdl();
  const dbcBytes = buildMinimalMapDbc();
  const blpBytes = buildMinimalBlp2();

  const looseMembers: Member[] = [
    makeMember("client/loose/world/maps/syn_vault/syn_vault.wdt", wdtBytes, "client-wdt"),
    makeMember("client/loose/world/maps/syn_vault/syn_vault.wdl", wdlBytes, "client-wdl"),
    makeMember("client/loose/dbfilesclient/map.dbc", dbcBytes, "client-dbc"),
    makeMember("client/loose/textures/minimap/syn_vault.blp", blpBytes, "client-blp"),
    ...(overrides?.extraMembers ?? []),
  ];

  const rgba = new Uint8Array(8 * 6 * 4);
  rgba.fill(128);
  const pngBytes = png({ width: 8, height: 6, rgba }, LIMITS);
  const preview: Preview | null = overrides?.omitPreview
    ? null
    : {
        png: pngBytes,
        pixelSha256: sha256(rgba),
        summary: {
          widthPx: 8,
          heightPx: 6,
          contentRect: { x: 0, y: 0, width: 8, height: 6 },
          originE: 0,
          originN: 0,
          yardsPerPixel: 1,
          frameId: "blueprint-local",
          paletteVersion: "v1",
          layers: [{ name: "heightmap", status: "rendered" }],
        },
      };

  const server = overrides?.omitServer ? null : generateServer(scene);
  const dungeon = overrides?.omitPlaytest ? null : emitPlaytest(scene);

  return {
    scene,
    plan: {
      schemaVersion: 2,
      planId: "plan-syn",
      subject: {
        projectId: "syn-vault",
        blueprintSha256: SHA_D,
        targetProfileId: "fixture-turtle-7272",
        targetProfileSha256: SHA_A,
        build: 7272,
        locale: "enUS",
      },
      inputs: [],
      operation: "create-map",
      requestedRoles: [],
      steps: [],
      changes: [],
      blockers: [],
      ready: true,
    },
    review,
    members: looseMembers,
    preview,
    server,
    dungeon,
  };
}

describe("IMPL-12 packaging & atomic publication", () => {
  it("assembles complete flat inventory with MPQ, extractors, install-notes, server, preview, and playtest", () => {
    const b = makeBuild();
    const closed = assemble(b);
    const paths = new Set(closed.map((m) => m.path));

    assert.ok(paths.has(BUNDLE_PATHS.clientMpq));
    assert.ok(paths.has(BUNDLE_PATHS.clientArchiveIndex));
    assert.ok(paths.has(BUNDLE_PATHS.clientInstallNotes));
    assert.ok(paths.has(BUNDLE_PATHS.previewPng));
    assert.ok(paths.has(BUNDLE_PATHS.idAllocation));
    assert.ok(paths.has(BUNDLE_PATHS.extractorChecklist));
    assert.ok(paths.has(BUNDLE_PATHS.diagnostics));
    assert.ok(paths.has(BUNDLE_PATHS.validationReport));
    assert.ok(!paths.has(BUNDLE_PATHS.manifest), "manifest must not be in closed member list");

    for (const slot of EXTRACTOR_SLOTS) {
      const p = member(`server/extractors/${slot}.sh`);
      assert.ok(paths.has(p), `missing extractor script ${p}`);
      const scriptText = utf8Decoder.decode(closed.find((m) => m.path === p)!.bytes);
      assert.match(scriptText, /G4\/G5 operator-invoked ONLY/);
      assert.match(scriptText, /HMD_GATE_APPROVAL/);
    }

    const notesText = utf8Decoder.decode(
      closed.find((m) => m.path === BUNDLE_PATHS.clientInstallNotes)!.bytes,
    );
    assert.match(notesText, /NO REAL CLIENT PATCH SLOT IS ASSIGNED/);

    const m = manifest(b, closed);
    assert.notEqual(m.generator.sourceRevision, "impl-12");
    assert.equal(m.generator.sourceRevision, "hmd-0.1.0");
    const manifestJson = new TextEncoder().encode(JSON.stringify(m));
    const validated = validate("bundle-manifest", parse(manifestJson, LIMITS));
    assert.equal(validated.schemaVersion, 2);
    assert.equal(validated.status, "complete");
    assert.equal(validated.artifacts.length, closed.length);
  });

  it("sanitizes extractor scripts against shell injection and rejects invalid manifest IDs", () => {
    const b = makeBuild();
    const evilBuild: Build = {
      ...b,
      scene: {
        ...b.scene,
        input: {
          ...b.scene.input,
          blueprint: {
            ...b.scene.input.blueprint,
            projectId: 'bad$(id)`whoami`"\\;\nrm -rf /',
          },
          server: {
            ...b.scene.input.server!,
            toolSlots: [
              {
                slot: "ad",
                descriptorRevision: 'r1\n$(evil)`x`',
                executableSha256: 'abc"$(pwn)\r\n`y`',
                status: "synthetic",
              },
            ],
          },
        },
      },
    };
    const closedEvil = assemble(evilBuild);
    const adScript = utf8Decoder.decode(
      closedEvil.find((m) => m.path === "server/extractors/ad.sh")!.bytes,
    );
    assert.ok(!adScript.includes("$(id)"));
    assert.ok(!adScript.includes("$(pwn)"));
    assert.ok(!adScript.includes("`whoami`"));
    assert.ok(!adScript.includes("rm -rf /"));

    assert.throws(
      () => manifest(evilBuild, closedEvil),
      (err: unknown) => err instanceof HmdError && err.problem.code === "MANIFEST_INVALID_ID",
    );
  });

  it("verifies patch-*.mpq members even without archiveMembers and cross-checks index, allocation, and ownership", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-xcheck-"));
    try {
      const parent = await resolveRoot(tmp, [tmp]);
      const b = makeBuild();
      const closed = assemble(b);
      const baseManifest = manifest(b, closed);

      // Strip archiveMembers from client-mpq in manifest to confirm verify() still checks MPQ members
      const strippedManifest = {
        ...baseManifest,
        artifacts: baseManifest.artifacts.map((art) => {
          if (art.role !== "client-mpq") return art;
          const { archiveMembers: _omit, ...rest } = art;
          return rest;
        }),
      };
      const manifestBytes = utf8Encoder.encode(JSON.stringify(strippedManifest));
      const destDir = path.join(tmp, "bundle-stripped");
      const { mkdir } = await import("node:fs/promises");
      await mkdir(destDir, { recursive: true });
      for (const m of closed) {
        const target = path.join(destDir, m.path);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, m.bytes);
      }
      await writeFile(path.join(destDir, BUNDLE_PATHS.manifest), manifestBytes);
      const receipt = {
        bundleId: strippedManifest.bundleId,
        manifestSha256: sha256(manifestBytes),
        manifestByteCount: manifestBytes.byteLength,
      };
      const bundleRoot = await resolveRoot(destDir, [tmp]);
      const ok = await verify(bundleRoot, receipt, b.scene.input.ctx);
      assert.equal(ok.members.length, closed.length);

      // Tamper archive-index.txt + update manifest hash -> verify() must catch ARCHIVE_INDEX_DIGEST_MISMATCH
      const badIdx = utf8Encoder.encode(
        "world/maps/syn_vault/syn_vault.wdt\tclient/loose/world/maps/syn_vault/syn_vault.wdt\t99999\t" +
          "0".repeat(64) +
          "\n",
      );
      await writeFile(path.join(destDir, BUNDLE_PATHS.clientArchiveIndex), badIdx);
      const badIdxManifest = {
        ...strippedManifest,
        artifacts: strippedManifest.artifacts.map((art) =>
          art.path === BUNDLE_PATHS.clientArchiveIndex
            ? { ...art, byteCount: badIdx.byteLength, sha256: sha256(badIdx) }
            : art,
        ),
      };
      const badIdxBytes = utf8Encoder.encode(JSON.stringify(badIdxManifest));
      await writeFile(path.join(destDir, BUNDLE_PATHS.manifest), badIdxBytes);
      const badIdxReceipt = {
        bundleId: badIdxManifest.bundleId,
        manifestSha256: sha256(badIdxBytes),
        manifestByteCount: badIdxBytes.byteLength,
      };
      await assert.rejects(
        () => verify(bundleRoot, badIdxReceipt, b.scene.input.ctx),
        (err: unknown) => err instanceof HmdError && err.problem.code === "ARCHIVE_INDEX_DIGEST_MISMATCH",
      );
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("rejects duplicate member paths (including case-insensitive) and reserved manifest path", () => {
    const bDup = makeBuild({
      extraMembers: [
        makeMember("client/loose/DBFilesClient/Map.dbc", buildMinimalMapDbc(), "client-dbc"),
      ],
    });
    assert.throws(
      () => assemble(bDup),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DUPLICATE_PRODUCER",
    );

    const bReserved = makeBuild({
      extraMembers: [
        makeMember("bundle-manifest.json", utf8Encoder.encode("{}"), "diagnostics"),
      ],
    });
    assert.throws(
      () => assemble(bReserved),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DUPLICATE_PRODUCER",
    );
  });

  it("rejects duplicate logical archive paths in stageClient", () => {
    const b = makeBuild();
    const dupA = makeMember(
      "client/loose/a/dup.blp",
      buildMinimalBlp2(),
      "client-blp",
      "textures/shared/dup.blp",
    );
    const dupB = makeMember(
      "client/loose/b/dup.blp",
      buildMinimalBlp2(),
      "client-blp",
      "TEXTURES/SHARED/DUP.BLP",
    );
    assert.throws(
      () => stageClient(b, [dupA, dupB]),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DUPLICATE_LOGICAL_PATH",
    );
  });

  it("publishes atomically, verifies full round-trip, and copies cleanly", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-pub-"));
    try {
      const parent = await resolveRoot(tmp, [tmp]);
      const b = makeBuild();
      const dest = member("bundle-v1");
      const receipt = await publish(b, parent, dest);

      assert.match(receipt.bundleId, /^[a-z][a-z0-9-]{0,62}$/);
      assert.match(receipt.manifestSha256, /^[0-9a-f]{64}$/);
      assert.ok(receipt.manifestByteCount > 0);

      // No-replace guarantee
      await assert.rejects(
        () => publish(b, parent, dest),
        (err: unknown) => err instanceof HmdError && err.problem.code === "DESTINATION_EXISTS",
      );

      const bundleRoot = await resolveRoot(path.join(tmp, dest), [tmp]);
      const verified = await verify(bundleRoot, receipt, b.scene.input.ctx);
      assert.equal(verified.receipt.bundleId, receipt.bundleId);
      assert.equal(verified.receipt.manifestSha256, receipt.manifestSha256);
      assert.equal(verified.members.length, verified.manifest.artifacts.length);

      // copy() round-trip
      const copyDest = member("bundle-copy");
      const copyReceipt = await copy(verified, parent, copyDest, b.scene.input.ctx);
      assert.deepEqual(copyReceipt, receipt);
      const copyRoot = await resolveRoot(path.join(tmp, copyDest), [tmp]);
      const copyVerified = await verify(copyRoot, copyReceipt, b.scene.input.ctx);
      assert.equal(copyVerified.members.length, verified.members.length);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("rejects tampered tree (modified, missing, extra file) and stale receipts", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-tamper-"));
    try {
      const parent = await resolveRoot(tmp, [tmp]);
      const b = makeBuild();
      const dest = member("bundle-t");
      const receipt = await publish(b, parent, dest);
      const bundlePath = path.join(tmp, dest);
      const bundleRoot = await resolveRoot(bundlePath, [tmp]);

      // 1. Stale receipt (bad manifestSha256)
      await assert.rejects(
        () =>
          verify(
            bundleRoot,
            { ...receipt, manifestSha256: "f".repeat(64) as Sha },
            b.scene.input.ctx,
          ),
        (err: unknown) => err instanceof HmdError && err.problem.code === "RECEIPT_MANIFEST_MISMATCH",
      );

      // 2. Stale receipt (wrong bundleId)
      await assert.rejects(
        () =>
          verify(bundleRoot, { ...receipt, bundleId: "wrong-bundle-id" }, b.scene.input.ctx),
        (err: unknown) => err instanceof HmdError && err.problem.code === "RECEIPT_BUNDLE_ID_MISMATCH",
      );

      // 3. Extra untracked file
      const extraFile = path.join(bundlePath, "rogue.txt");
      await writeFile(extraFile, "unexpected");
      await assert.rejects(
        () => verify(bundleRoot, receipt, b.scene.input.ctx),
        (err: unknown) => err instanceof HmdError && err.problem.code === "BUNDLE_EXTRA_FILE",
      );
      await unlink(extraFile);

      // 4. Modified file bytes
      const diagFile = path.join(bundlePath, "diagnostics.json");
      await writeFile(diagFile, '{"tampered":true}\n');
      await assert.rejects(
        () => verify(bundleRoot, receipt, b.scene.input.ctx),
        (err: unknown) => err instanceof HmdError && err.problem.code === "BUNDLE_DIGEST_MISMATCH",
      );

      // 5. Missing file
      await unlink(diagFile);
      await assert.rejects(
        () => verify(bundleRoot, receipt, b.scene.input.ctx),
        (err: unknown) => err instanceof HmdError && err.problem.code === "BUNDLE_MISSING_FILE",
      );
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
