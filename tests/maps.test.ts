import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { view } from "../src/core/binary.ts";
import { HmdError } from "../src/core/errors.ts";
import { member } from "../src/core/fs-safe.ts";
import { rational } from "../src/core/coords.ts";
import type {
  Bytes,
  Ctx,
  Limits,
  Model,
  RecordData,
  Scene,
  Spec,
  Terrain,
} from "../src/core/types.ts";
import * as wdl from "../src/formats/wdl/index.ts";
import * as wdlVerify from "../src/formats/wdl/verify.ts";
import * as wdt from "../src/formats/wdt/index.ts";
import * as wdtVerify from "../src/formats/wdt/verify.ts";

const DEFAULT_LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 64,
  tiles: 16,
  entities: 256,
  visits: 10000,
  states: 1000,
  files: 256,
  memberBytes: 16 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  pixels: 4096 * 4096,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 16 * 1024 * 1024,
};

function makeCtx(): Ctx {
  return {
    profile: {
      schemaVersion: 1,
      profileId: "test-profile",
      targetProfileId: "vanilla-1.12.1-5875",
      evidenceMode: "synthetic",
      transform: {
        id: "wow-canonical-v1",
        originTileYards: "51200/3",
        tileYards: "1600/3",
        chunkYards: "100/3",
        yawConvention: "ccw-z-up",
        status: "synthetic",
      },
      movement: {
        radiusYards: 0.6,
        sideMarginYards: 0.1,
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
      profileId: "vanilla-1.12.1-5875",
      evidenceMode: "synthetic",
      client: {
        family: "vanilla",
        version: "1.12.1",
        build: 5875,
        locale: "enUS",
      },
      evidenceSource: {
        evidenceId: "ev-syn",
        method: "synthetic",
      },
      capabilities: [],
      archivePrecedence: {
        status: "synthetic",
        evidenceId: "ev-syn",
      },
      dbcLayouts: [],
      serverDialect: {
        dialectId: "vmangos-1.12.1",
        status: "synthetic",
        evidenceId: "ev-syn",
      },
      limitations: [],
    },
    limits: DEFAULT_LIMITS,
    signal: new AbortController().signal,
  };
}

function makeSpec(): Spec {
  return { ctx: makeCtx(), table: null, siblings: [] };
}

function makeTerrainScene(tiles: readonly (readonly [number, number])[]): Scene {
  const ctx = makeCtx();
  const terrain: Terrain[] = tiles.map((tile) => ({
    tile,
    chunks: [],
    owned: [],
  }));
  return {
    terrain,
    input: {
      ctx,
      pack: {
        schemaVersion: 1,
        projectId: "proj",
        targetProfileId: "vanilla-1.12.1-5875",
        seed: 0,
        templateRevision: "rev-1",
        limits: DEFAULT_LIMITS,
        inputs: {},
      },
      source: { value: {}, decimal: new Map(), raw: "0".repeat(64) as never },
      blueprint: {
        schemaVersion: 2,
        projectId: "proj",
        targetProfileId: "vanilla-1.12.1-5875",
        map: { name: "TestMap" },
        units: "yards",
        tiles: [],
        placements: [],
        portals: [],
        encounters: [],
        chests: [],
        lootTables: [],
        validation: {},
        artifactRoles: ["client-wdt", "client-wdl"],
      },
      catalog: {
        document: {
          schemaVersion: 1,
          catalogId: "cat",
          targetProfileId: "vanilla-1.12.1-5875",
          evidenceMode: "synthetic",
          sources: [],
          entries: [],
        },
        files: [],
        models: new Map(),
      },
      ledger: {
        schemaVersion: 1,
        allocationId: "alloc",
        profileId: "test-profile",
        dialectId: "vmangos-1.12.1",
        evidenceMode: "synthetic",
        entries: [],
      },
      server: null,
      base: [],
      digests: new Map(),
    },
    allocation: {
      ledger: {
        schemaVersion: 1,
        allocationId: "alloc",
        profileId: "test-profile",
        dialectId: "vmangos-1.12.1",
        evidenceMode: "synthetic",
        entries: [],
      },
      delta: [],
      ids: new Map(),
    },
    entities: [],
    faces: [],
    routes: [],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
}

function makeGlobalWmoScene(
  rootAssetId: string,
  wmoPath: string,
  min: readonly [number, number, number],
  max: readonly [number, number, number],
): Scene {
  const base = makeTerrainScene([]);
  const wmoModel: Model = {
    family: "wmo",
    version: "17",
    records: [],
    spans: [],
    dependencies: [],
    bounds: {
      min: [
        rational(BigInt(min[0]), 1n),
        rational(BigInt(min[1]), 1n),
        rational(BigInt(min[2]), 1n),
      ],
      max: [
        rational(BigInt(max[0]), 1n),
        rational(BigInt(max[1]), 1n),
        rational(BigInt(max[2]), 1n),
      ],
    },
    faces: [],
    original: null,
  };
  const models = new Map<string, Model>([[`wmo/${rootAssetId}`, wmoModel]]);
  return {
    ...base,
    input: {
      ...base.input,
      blueprint: {
        schemaVersion: 2,
        projectId: "vault",
        targetProfileId: "vanilla-1.12.1-5875",
        map: { name: "Vault" },
        units: "yards",
        tiles: [],
        placements: [],
        portals: [],
        encounters: [],
        chests: [],
        lootTables: [],
        validation: {},
        artifactRoles: ["client-wdt"],
        generation: {
          revision: "gen-1",
          seed: 42,
          source: "global-wmo",
          globalWmo: {
            rootAssetId,
            groups: [0],
            floors: ["main"],
          },
          operations: [],
          scatter: [],
          budgets: {},
          rooms: [],
          edges: [],
          patrols: [],
          encounterStates: [],
        },
      },
      catalog: {
        ...base.input.catalog,
        document: {
          ...base.input.catalog.document,
          entries: [{ id: rootAssetId, path: wmoPath, kind: "wmo" }],
        },
        models,
      },
    },
  };
}

function makeSyntheticAdt(
  tileX: number,
  tileY: number,
  heightFn: (cx: number, cy: number, r: number, c: number, baseOrInner: boolean) => number,
  holeChunks: readonly (readonly [number, number])[] = [],
  baseZ = 0,
): Model {
  const holeSet = new Set(holeChunks.map(([cx, cy]) => `${cx},${cy}`));
  const records: RecordData[] = [];
  const mver = new Uint8Array(4);
  view(mver, 0, 4).setUint32(0, 18, true);
  records.push({
    tag: "MVER",
    key: "0",
    fields: { version: 18, tileX, tileY },
    payload: mver,
  });

  const ZEROPOINT = 32 * (1600 / 3);
  const TILE_SIZE = 1600 / 3;
  const CHUNK_SIZE = TILE_SIZE / 16;

  let ord = 1;
  for (let cy = 0; cy < 16; cy++) {
    for (let cx = 0; cx < 16; cx++) {
      const mcnkKey = String(ord++);
      const hdr = new Uint8Array(128);
      const hdv = view(hdr, 0, 128);
      hdv.setUint32(0x04, cx, true);
      hdv.setUint32(0x08, cy, true);
      hdv.setUint16(0x3c, holeSet.has(`${cx},${cy}`) ? 0x0001 : 0, true);
      hdv.setFloat32(0x68, ZEROPOINT - tileY * TILE_SIZE - cy * CHUNK_SIZE, true);
      hdv.setFloat32(0x6c, ZEROPOINT - tileX * TILE_SIZE - cx * CHUNK_SIZE, true);
      hdv.setFloat32(0x70, baseZ, true);
      records.push({
        tag: "MCNK",
        key: mcnkKey,
        fields: { indexX: cx, indexY: cy, tileX, tileY },
        payload: hdr,
      });

      const mcvt = new Uint8Array(145 * 4);
      const mdv = view(mcvt, 0, 145 * 4);
      for (let row = 0; row < 17; row++) {
        const isOuter = row % 2 === 0;
        const count = isOuter ? 9 : 8;
        const baseIdx = isOuter ? (row / 2) * 17 : ((row - 1) / 2) * 17 + 9;
        for (let col = 0; col < count; col++) {
          const h = heightFn(cx, cy, Math.floor(row / 2), col, isOuter);
          mdv.setFloat32((baseIdx + col) * 4, h, true);
        }
      }
      records.push({
        tag: "MCVT",
        key: `${mcnkKey}/0`,
        fields: {},
        payload: mcvt,
      });
    }
  }

  return {
    family: "adt",
    version: "18",
    records,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
}

describe("verify module isolation", () => {
  it("wdt/verify.ts and wdl/verify.ts never import index.ts", () => {
    const wdtV = readFileSync(new URL("../src/formats/wdt/verify.ts", import.meta.url), "utf8");
    const wdlV = readFileSync(new URL("../src/formats/wdl/verify.ts", import.meta.url), "utf8");
    assert.equal(wdtV.includes("index.ts"), false);
    assert.equal(wdlV.includes("index.ts"), false);
  });
});

describe("WDT format", () => {
  it("builds terrain WDT with MPHD flags = 0 (no OathForge defaults) and round-trips", () => {
    const spec = makeSpec();
    const scene = makeTerrainScene([
      [30, 31],
      [32, 33],
    ]);
    const model = wdt.fromScene(scene, spec);
    assert.deepEqual(wdt.validate(model, spec), []);

    const layout = wdt.planLayout(model, spec);
    const bytes = wdt.write(layout, spec);

    const parsed = wdt.read(bytes, spec);
    assert.equal(parsed.version, "18");
    const mphd = parsed.records.find((r) => r.tag === "MPHD")!;
    assert.equal(mphd.fields["flags"], 0);
    const main = parsed.records.find((r) => r.tag === "MAIN")!;
    assert.equal(main.fields["presentCount"], 2);
    assert.deepEqual(main.fields["presentTiles"], [31 * 64 + 30, 33 * 64 + 32]);

    const ins = wdtVerify.inspect(bytes, spec);
    assert.equal(ins.coverage, "complete");
    assert.deepEqual(ins.findings, []);
    assert.equal((ins.header as Record<string, unknown>)["mphdFlags"], 0);
    assert.equal((ins.header as Record<string, unknown>)["mode"], "terrain");

    const ver = wdtVerify.verify(bytes, model, spec);
    assert.equal(ver.coverage, "complete");
    assert.deepEqual(ver.findings, []);
  });

  it("builds global WMO dungeon WDT with MPHD 0x1, empty MAIN, single MWMO and MODF", () => {
    const spec = makeSpec();
    const wmoPath = "World\\wmo\\Dungeon\\SyntheticVault\\Vault.wmo";
    const scene = makeGlobalWmoScene(
      "vault-root",
      wmoPath,
      [-50, -40, -10],
      [50, 40, 25],
    );
    const model = wdt.fromScene(scene, spec);
    assert.deepEqual(wdt.validate(model, spec), []);

    const bytes = wdt.write(wdt.planLayout(model, spec), spec);
    const ins = wdtVerify.inspect(bytes, spec);
    assert.equal(ins.coverage, "complete");
    assert.deepEqual(ins.findings, []);
    assert.equal((ins.header as Record<string, unknown>)["mphdFlags"], 1);
    assert.equal((ins.header as Record<string, unknown>)["mode"], "global-wmo");
    assert.equal((ins.header as Record<string, unknown>)["presentTileCount"], 0);
    assert.equal((ins.header as Record<string, unknown>)["modfCount"], 1);
    assert.deepEqual(ins.dependencies, [member("World/wmo/Dungeon/SyntheticVault/Vault.wmo")]);
    assert.ok(ins.bounds !== null);

    const ver = wdtVerify.verify(bytes, model, spec);
    assert.equal(ver.coverage, "complete");
    assert.deepEqual(ver.findings, []);
  });

  it("rejects mixed-mode WDT (global flag with active MAIN tiles)", () => {
    const spec = makeSpec();
    const scene = makeGlobalWmoScene("vault-root", "World\\wmo\\v.wmo", [0, 0, 0], [10, 10, 10]);
    const model = wdt.fromScene(scene, spec);
    const bytes = wdt.write(wdt.planLayout(model, spec), spec);

    const mainRec = model.records.find((r) => r.tag === "MAIN")!;
    const badMain = new Uint8Array(mainRec.payload);
    view(badMain, 0, 4).setUint32(0, 1, true);
    const rebuilt = wdt.rebuild(
      bytes,
      [{ op: "replace", record: { ...mainRec, payload: badMain } }],
      spec,
    );

    const badModel = wdt.read(rebuilt, spec);
    const vFindings = wdt.validate(badModel, spec);
    assert.equal(vFindings.some((f) => f.code === "WDT_MIXED_MODE"), true);

    const ins = wdtVerify.inspect(rebuilt, spec);
    assert.equal(ins.coverage, "unverified");
    assert.equal(ins.findings.some((f) => f.code === "WDT_VERIFY_MIXED_MODE"), true);
  });

  it("detects terrain WDT with unexpected MODF and tampered MPHD", () => {
    const spec = makeSpec();
    const model = wdt.fromScene(makeTerrainScene([[10, 10]]), spec);
    const bytes = wdt.write(wdt.planLayout(model, spec), spec);

    const withModf = wdt.rebuild(
      bytes,
      [{ op: "insert", record: { tag: "MODF", key: "", fields: {}, payload: new Uint8Array(64) } }],
      spec,
    );
    const ins = wdtVerify.inspect(withModf, spec);
    assert.equal(ins.coverage, "unverified");
    assert.equal(ins.findings.some((f) => f.code === "WDT_VERIFY_MIXED_MODE"), true);

    // Tamper MPHD flags byte directly
    const tampered = new Uint8Array(bytes);
    const mphdSpan = ins.spans.find((sp) => sp.tag === "MPHD")!;
    view(tampered, mphdSpan.start + 8, 4).setUint32(0, 0x2, true);
    const ver = wdtVerify.verify(tampered, model, spec);
    assert.equal(ver.coverage, "unverified");
    assert.equal(ver.findings.some((f) => f.code === "WDT_VERIFY_MPHD_MISMATCH"), true);
  });

  it("reports truncated chunk in independent inspect", () => {
    const spec = makeSpec();
    const model = wdt.fromScene(makeTerrainScene([[1, 2]]), spec);
    const bytes = wdt.write(wdt.planLayout(model, spec), spec);
    const truncated = bytes.subarray(0, bytes.byteLength - 100);
    const ins = wdtVerify.inspect(truncated, spec);
    assert.equal(ins.coverage, "unverified");
    assert.equal(ins.findings.some((f) => f.code === "WDT_VERIFY_TRUNCATED_CHUNK"), true);
  });
});

describe("WDL format", () => {
  it("samples 545 i16 MARE heights with banker's rounding, asymmetric MAHO, and absolute MAOF offsets", () => {
    const spec = makeSpec();
    // Use exact tie values across chunks: 2.5 -> 2, 3.5 -> 4, -2.5 -> -2, -3.5 -> -4
    const tile = makeSyntheticAdt(
      30,
      31,
      (cx, cy, _r, _c, _isOuter) => {
        if (cy === 0 && cx === 0) return 2.5;
        if (cy === 0 && cx === 1) return 3.5;
        if (cy === 0 && cx === 2) return -2.5;
        if (cy === 0 && cx === 3) return -3.5;
        return 10;
      },
      [[3, 5]], // Single asymmetric hole at chunk (cx=3, cy=5)
    );

    const model = wdl.sample([tile], spec);
    assert.deepEqual(wdl.validate(model, spec), []);

    const bytes = wdl.write(wdl.planLayout(model, spec), spec);
    const ins = wdlVerify.inspect(bytes, spec);
    assert.equal(ins.coverage, "complete");
    assert.deepEqual(ins.findings, []);
    assert.equal((ins.header as Record<string, unknown>)["presentTileCount"], 1);
    assert.equal((ins.header as Record<string, unknown>)["mareCount"], 1);
    assert.equal((ins.header as Record<string, unknown>)["mahoCount"], 1);

    // Check MAOF absolute offset directly
    const maofSpan = ins.spans.find((sp) => sp.tag === "MAOF")!;
    const mareSpan = ins.spans.find((sp) => sp.tag === "MARE")!;
    const ti = 31 * 64 + 30;
    const maofOffset = view(bytes, maofSpan.start + 8 + ti * 4, 4).getUint32(0, true);
    assert.equal(maofOffset, mareSpan.start);
    // Absent tile (0, 0) must be 0
    assert.equal(view(bytes, maofSpan.start + 8, 4).getUint32(0, true), 0);

    // Verify 545 i16 MARE samples and banker's rounding
    const mareRec = wdl.read(bytes, spec).records.find((r) => r.tag === "MARE")!;
    assert.equal(mareRec.payload.byteLength, 545 * 2);
    const samples = mareRec.fields["samples"] as readonly number[];
    assert.equal(samples.length, 545);
    // Outer corners (row 0)
    assert.equal(samples[0], 2); // 2.5 -> 2 (even)
    assert.equal(samples[1], 4); // 3.5 -> 4 (even)
    assert.equal(samples[2], -2); // -2.5 -> -2 (even)
    assert.equal(samples[3], -4); // -3.5 -> -4 (even)
    // Inner centers start at index 289 (17*17)
    assert.equal(samples[289 + 0], 2);
    assert.equal(samples[289 + 1], 4);
    assert.equal(samples[289 + 2], -2);
    assert.equal(samples[289 + 3], -4);
    assert.equal(samples[289 + 4], 10);

    // Verify single asymmetric MAHO hole: only row 5 bit 3 (0x0008) is set
    const mahoRec = wdl.read(bytes, spec).records.find((r) => r.tag === "MAHO")!;
    const masks = mahoRec.fields["masks"] as readonly number[];
    assert.equal(masks.length, 16);
    for (let r = 0; r < 16; r++) {
      assert.equal(masks[r], r === 5 ? 0x0008 : 0);
    }

    const ver = wdlVerify.verify(bytes, model, spec);
    assert.equal(ver.coverage, "complete");
    assert.deepEqual(ver.findings, []);
  });

  it("rejects MARE height overflow outside signed 16-bit range", () => {
    const spec = makeSpec();
    const highTile = makeSyntheticAdt(10, 10, () => 40000);
    assert.throws(
      () => wdl.sample([highTile], spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "WDL_HEIGHT_OVERFLOW",
    );

    const lowTile = makeSyntheticAdt(10, 10, () => -32769);
    assert.throws(
      () => wdl.sample([lowTile], spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "WDL_HEIGHT_OVERFLOW",
    );
  });

  it("handles empty WDL (no tiles, all-zero MAOF) and multiple tiles", () => {
    const spec = makeSpec();
    const emptyModel = wdl.sample([], spec);
    const emptyBytes = wdl.write(wdl.planLayout(emptyModel, spec), spec);
    const emptyIns = wdlVerify.inspect(emptyBytes, spec);
    assert.equal(emptyIns.coverage, "complete");
    assert.equal((emptyIns.header as Record<string, unknown>)["presentTileCount"], 0);
    assert.equal(emptyIns.counts["MWMO"] ?? 0, 0);
    assert.equal(emptyIns.counts["MWID"] ?? 0, 0);
    assert.equal(emptyIns.counts["MODF"] ?? 0, 0);

    const t1 = makeSyntheticAdt(5, 6, () => 12);
    const t2 = makeSyntheticAdt(1, 2, () => -7);
    const multi = wdl.sample([t1, t2], spec);
    const multiBytes = wdl.write(wdl.planLayout(multi, spec), spec);
    const multiVer = wdlVerify.verify(multiBytes, multi, spec);
    assert.equal(multiVer.coverage, "complete");
    assert.equal((multiVer.header as Record<string, unknown>)["presentTileCount"], 2);
    assert.equal(multiVer.counts["MAHO"] ?? 0, 0);
    assert.equal(multiVer.counts["MWMO"] ?? 0, 0);
  });

  it("detects corrupted MAOF offset and tampered MARE sample in independent verify", () => {
    const spec = makeSpec();
    const tile = makeSyntheticAdt(4, 4, () => 5);
    const model = wdl.sample([tile], spec);
    const bytes = wdl.write(wdl.planLayout(model, spec), spec);

    const ins = wdlVerify.inspect(bytes, spec);
    const maofSpan = ins.spans.find((sp) => sp.tag === "MAOF")!;
    const mareSpan = ins.spans.find((sp) => sp.tag === "MARE")!;
    const ti = 4 * 64 + 4;

    // Tamper a MARE height sample
    const badSample = new Uint8Array(bytes);
    view(badSample, mareSpan.start + 8, 2).setInt16(0, 99, true);
    const verSample = wdlVerify.verify(badSample, model, spec);
    assert.equal(verSample.coverage, "unverified");
    assert.equal(verSample.findings.some((f) => f.code === "WDL_VERIFY_MARE_SAMPLE_MISMATCH"), true);

    // Duplicate MAOF offset onto tile 0
    const dupOffset = new Uint8Array(bytes);
    const offset = view(dupOffset, maofSpan.start + 8 + ti * 4, 4).getUint32(0, true);
    view(dupOffset, maofSpan.start + 8, 4).setUint32(0, offset, true);
    const dupIns = wdlVerify.inspect(dupOffset, spec);
    assert.equal(dupIns.coverage, "unverified");
    assert.equal(dupIns.findings.some((f) => f.code === "WDL_VERIFY_DUPLICATE_MAOF_OFFSET"), true);

    // Out-of-bounds MAOF offset
    const oobOffset = new Uint8Array(bytes);
    view(oobOffset, maofSpan.start + 8 + ti * 4, 4).setUint32(0, bytes.byteLength + 16, true);
    const oobIns = wdlVerify.inspect(oobOffset, spec);
    assert.equal(oobIns.coverage, "unverified");
    assert.equal(oobIns.findings.some((f) => f.code === "WDL_VERIFY_MAOF_OOB"), true);
  });

  it("rebuilds a WDL record and preserves valid MAOF addresses", () => {
    const spec = makeSpec();
    const tile = makeSyntheticAdt(2, 3, () => 1, [[0, 0]]);
    const model = wdl.sample([tile], spec);
    const bytes = wdl.write(wdl.planLayout(model, spec), spec);
    const parsed = wdl.read(bytes, spec);
    const maho = parsed.records.find((r) => r.tag === "MAHO")!;
    const newMaho = new Uint8Array(32);
    view(newMaho, 0, 2).setUint16(0, 0x8000, true);
    const rebuilt = wdl.rebuild(
      bytes,
      [{ op: "replace", record: { ...maho, payload: newMaho } }],
      spec,
    );
    const ins = wdlVerify.inspect(rebuilt, spec);
    assert.equal(ins.coverage, "complete");
    const after = wdl.read(rebuilt, spec);
    const afterMaho = after.records.find((r) => r.tag === "MAHO")!;
    assert.equal((afterMaho.fields["masks"] as readonly number[])[0], 0x8000);
  });
});
