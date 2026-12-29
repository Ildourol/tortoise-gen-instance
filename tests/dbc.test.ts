import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { view } from "../src/core/binary.ts";
import { HmdError } from "../src/core/errors.ts";
import { member } from "../src/core/fs-safe.ts";
import {
  descriptor,
  fromScene,
  planLayout,
  read,
  rebuild,
  validate,
  write,
} from "../src/formats/dbc/index.ts";
import { inspect, verify } from "../src/formats/dbc/verify.ts";
import type {
  Bytes,
  Ctx,
  Limits,
  Model,
  RecordData,
  Scene,
  Spec,
} from "../src/core/types.ts";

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

const CTX: Ctx = {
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
      maxStepYards: 1.0,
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
    evidenceSource: { evidenceId: "synth", method: "synthetic" },
    capabilities: [],
    archivePrecedence: { status: "synthetic", evidenceId: "synth" },
    dbcLayouts: [],
    serverDialect: { dialectId: "vmangos-unverified", status: "synthetic", evidenceId: "synth" },
    limitations: [],
  },
  limits: LIMITS,
  signal: new AbortController().signal,
};

function makeSpec(table: string | null, siblings: Spec["siblings"] = []): Spec {
  return { ctx: CTX, table, siblings };
}

function makeModel(records: readonly RecordData[]): Model {
  return {
    family: "dbc",
    version: "WDBC",
    records,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
}

function buildRawWdbc(
  recordCount: number,
  fieldCount: number,
  recordSize: number,
  recordsBytes: Bytes,
  stringBlock: Bytes,
): Bytes {
  const out = new Uint8Array(20 + recordsBytes.byteLength + stringBlock.byteLength);
  out[0] = 0x57;
  out[1] = 0x44;
  out[2] = 0x42;
  out[3] = 0x43;
  const dv = view(out, 0, 20);
  dv.setUint32(4, recordCount, true);
  dv.setUint32(8, fieldCount, true);
  dv.setUint32(12, recordSize, true);
  dv.setUint32(16, stringBlock.byteLength, true);
  out.set(recordsBytes, 20);
  out.set(stringBlock, 20 + recordsBytes.byteLength);
  return out;
}

describe("descriptors", () => {
  it("exposes exact 1.12.1 column counts for all 6 tables", () => {
    const s = makeSpec(null);
    assert.equal(descriptor("Map", s).length, 42);
    assert.equal(descriptor("Map.dbc", s).length, 42);
    assert.equal(descriptor("AreaTable", s).length, 25);
    assert.equal(descriptor("LoadingScreens", s).length, 3);
    assert.equal(descriptor("Light", s).length, 12);
    assert.equal(descriptor("LightParams", s).length, 9);
    assert.equal(descriptor("LightIntBand", s).length, 34);
  });

  it("rejects unknown or unverified table names", () => {
    const s = makeSpec("LightFloatBand");
    assert.throws(
      () => descriptor("LightFloatBand", s),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_UNKNOWN_TABLE",
    );
  });
});

describe("round-trip and string block deduplication", () => {
  it("round-trips Map.dbc with localized string reuse and exact header sizes", () => {
    const spec = makeSpec("Map");
    const model = makeModel([
      {
        tag: "Map",
        key: "0",
        fields: {
          ID: 60001,
          Directory: "Vault",
          InstanceType: 1,
          PVP: 0,
          MapName_enUS: "Synthetic Vault",
          MapName_frFR: "Synthetic Vault",
          MapName_flags: 0x00100001,
          MinLevel: 10,
          MaxLevel: 60,
          MaxPlayers: 5,
          Unknown16: -123,
          Unknown17: 456,
          Unknown18: 0,
          AreaTableID: 66001,
          MapDescription0_enUS: "Horde Desc",
          MapDescription1_enUS: "Alliance Desc",
          LoadingScreenID: 101,
          RaidOffset: -1,
          Unknown40: 7,
          Unknown41: 9,
        },
        payload: new Uint8Array(0),
      },
      {
        tag: "Map",
        key: "1",
        fields: {
          ID: 60002,
          Directory: "Vault",
          InstanceType: 1,
          PVP: 0,
          MapName_enUS: "Synthetic Vault",
          MapName_flags: 0,
          MinLevel: 20,
          MaxLevel: 60,
          MaxPlayers: 10,
          AreaTableID: 0,
          LoadingScreenID: 0,
        },
        payload: new Uint8Array(0),
      },
    ]);

    const layout = planLayout(model, spec);
    const bytes = write(layout, spec);
    assert.equal(bytes.byteLength, layout.size);

    const hdv = view(bytes, 0, 20);
    assert.equal(hdv.getUint32(4, true), 2);
    assert.equal(hdv.getUint32(8, true), 42);
    assert.equal(hdv.getUint32(12, true), 168);
    const strBlockSize = hdv.getUint32(16, true);
    assert.equal(20 + 2 * 168 + strBlockSize, bytes.byteLength);

    // Check string block deduplication: Directory "Vault" and MapName "Synthetic Vault" reuse offsets.
    const r0 = view(bytes, 20, 168);
    const r1 = view(bytes, 20 + 168, 168);
    assert.equal(r0.getUint32(1 * 4, true), r1.getUint32(1 * 4, true)); // Directory
    assert.equal(r0.getUint32(4 * 4, true), r0.getUint32(6 * 4, true)); // MapName_enUS == MapName_frFR
    assert.equal(r0.getUint32(4 * 4, true), r1.getUint32(4 * 4, true)); // Row 0 == Row 1 MapName_enUS
    assert.equal(r0.getUint32(5 * 4, true), 0); // unset koKR == empty string at offset 0

    // Independent inspect & verify
    const insp = verify(bytes, model, spec);
    assert.equal(insp.coverage, "complete");
    assert.equal(insp.findings.length, 0);

    const decoded = read(bytes, spec);
    assert.equal(decoded.records.length, 2);
    assert.equal(decoded.records[0]!.fields["MapName_enUS"], "Synthetic Vault");
    assert.equal(decoded.records[0]!.fields["Unknown16"], -123);
    assert.equal(decoded.records[0]!.fields["MapName_flags"], 0x00100001);
  });

  it("round-trips LoadingScreens, Light, LightParams, and LightIntBand", () => {
    const lsSpec = makeSpec("LoadingScreens");
    const lsModel = makeModel([
      {
        tag: "LoadingScreens",
        key: "0",
        fields: { ID: 101, Name: "Vault Screen", FileName: "Interface\\GLUES\\LOADING\\Vault.blp" },
        payload: new Uint8Array(0),
      },
    ]);
    const lsBytes = write(planLayout(lsModel, lsSpec), lsSpec);
    assert.equal(verify(lsBytes, lsModel, lsSpec).findings.length, 0);

    const lpSpec = makeSpec("LightParams");
    const lpModel = makeModel([
      {
        tag: "LightParams",
        key: "0",
        fields: {
          ID: 1,
          HighlightSky: 1,
          LightSkyboxID: 0,
          Glow: 0.5,
          WaterShallowAlpha: 0.25,
          WaterDeepAlpha: 0.75,
          OceanShallowAlpha: 0.5,
          OceanDeepAlpha: 1.0,
          Flags: 3,
        },
        payload: new Uint8Array(0),
      },
    ]);
    const lpBytes = write(planLayout(lpModel, lpSpec), lpSpec);
    assert.equal(verify(lpBytes, lpModel, lpSpec).findings.length, 0);

    const lSpec = makeSpec("Light");
    const lModel = makeModel([
      {
        tag: "Light",
        key: "0",
        fields: {
          ID: 10,
          ContinentID: 60001,
          X: 1.5,
          Y: -2.25,
          Z: 3.0,
          FalloffStart: 10.0,
          FalloffEnd: 50.0,
          LightParamsID0: 1,
          LightParamsID1: 0,
          LightParamsID2: 0,
          LightParamsID3: 0,
          LightParamsID4: 0,
        },
        payload: new Uint8Array(0),
      },
    ]);
    const lBytes = write(planLayout(lModel, lSpec), lSpec);
    assert.equal(verify(lBytes, lModel, lSpec).findings.length, 0);

    const bSpec = makeSpec("LightIntBand");
    const bModel = makeModel([
      {
        tag: "LightIntBand",
        key: "0",
        fields: {
          ID: 20,
          Num: 2,
          Time0: 0,
          Time1: 1440,
          Data0: -2147483648, // 0x80000000 preserved as i32 bits
          Data1: 0x11223344,
        },
        payload: new Uint8Array(0),
      },
    ]);
    const bBytes = write(planLayout(bModel, bSpec), bSpec);
    assert.equal(verify(bBytes, bModel, bSpec).findings.length, 0);
    const bRead = read(bBytes, bSpec);
    assert.equal(bRead.records[0]!.fields["Data0"], -2147483648);
    assert.equal(bRead.records[0]!.fields["Data1"], 0x11223344);
  });
});

describe("rebuild and unaffected bit patterns", () => {
  it("preserves exact raw bit patterns (including -0.0 float bits) on untouched rows", () => {
    const spec = makeSpec("AreaTable");
    const rawPayload = new Uint8Array(100);
    const pdv = view(rawPayload, 0, 100);
    pdv.setUint32(0, 66001, true); // ID
    pdv.setUint32(1 * 4, 60001, true); // ContinentID
    pdv.setUint32(2 * 4, 0, true); // ParentAreaID
    pdv.setInt32(3 * 4, 42, true); // AreaBit
    pdv.setUint32(4 * 4, 0xdeadbeef, true); // Flags
    pdv.setUint32(19 * 4, 0x00abcdef, true); // AreaName_flags
    pdv.setUint32(23 * 4, 0x80000000, true); // AmbientMultiplier = -0.0f bit pattern

    const base = buildRawWdbc(1, 25, 100, rawPayload, new Uint8Array([0]));
    const updated = rebuild(
      base,
      [
        {
          op: "insert",
          record: {
            tag: "AreaTable",
            key: "",
            fields: {
              ID: 66002,
              ContinentID: 60001,
              ParentAreaID: 66001,
              AreaName_enUS: "Inner Chamber",
              AmbientMultiplier: 1.0,
            },
            payload: new Uint8Array(0),
          },
        },
      ],
      spec,
    );

    const row0 = view(updated, 20, 100);
    assert.equal(row0.getUint32(4 * 4, true), 0xdeadbeef);
    assert.equal(row0.getUint32(19 * 4, true), 0x00abcdef);
    assert.equal(row0.getUint32(23 * 4, true), 0x80000000); // exact -0.0f bit pattern preserved

    const decoded = read(updated, spec);
    assert.equal(decoded.records.length, 2);
    assert.equal(decoded.records[1]!.fields["AreaName_enUS"], "Inner Chamber");
  });

  it("supports replace and remove edits", () => {
    const spec = makeSpec("LoadingScreens");
    const m = makeModel([
      { tag: "LoadingScreens", key: "0", fields: { ID: 1, Name: "One", FileName: "one.blp" }, payload: new Uint8Array(0) },
      { tag: "LoadingScreens", key: "1", fields: { ID: 2, Name: "Two", FileName: "two.blp" }, payload: new Uint8Array(0) },
    ]);
    const base = write(planLayout(m, spec), spec);
    const rebuilt = rebuild(
      base,
      [
        {
          op: "replace",
          record: {
            tag: "LoadingScreens",
            key: "0",
            fields: { Name: "One Updated" },
            payload: new Uint8Array(0),
          },
        },
        { op: "remove", tag: "LoadingScreens", key: "1" },
      ],
      spec,
    );
    const decoded = read(rebuilt, spec);
    assert.equal(decoded.records.length, 1);
    assert.equal(decoded.records[0]!.fields["Name"], "One Updated");
    assert.equal(decoded.records[0]!.fields["FileName"], "one.blp");
  });
});

describe("validation: duplicate IDs, parent cycles, FK closure, bands", () => {
  it("detects duplicate IDs in validate and inspect", () => {
    const spec = makeSpec("LoadingScreens");
    const model = makeModel([
      { tag: "LoadingScreens", key: "0", fields: { ID: 5, Name: "A", FileName: "a.blp" }, payload: new Uint8Array(0) },
      { tag: "LoadingScreens", key: "1", fields: { ID: 5, Name: "B", FileName: "b.blp" }, payload: new Uint8Array(0) },
    ]);
    const findings = validate(model, spec);
    assert.ok(findings.some((f) => f.code === "DBC_DUPLICATE_ID"));

    const bytes = write(planLayout(model, spec), spec);
    const insp = inspect(bytes, spec);
    assert.ok(insp.findings.some((f) => f.code === "DBC_DUPLICATE_ID"));
  });

  it("detects AreaTable parent cycles and missing parent FK", () => {
    const spec = makeSpec("AreaTable");
    const cyclic = makeModel([
      { tag: "AreaTable", key: "0", fields: { ID: 10, ContinentID: 1, ParentAreaID: 20, AreaName_enUS: "A" }, payload: new Uint8Array(0) },
      { tag: "AreaTable", key: "1", fields: { ID: 20, ContinentID: 1, ParentAreaID: 10, AreaName_enUS: "B" }, payload: new Uint8Array(0) },
    ]);
    assert.ok(validate(cyclic, spec).some((f) => f.code === "DBC_PARENT_CYCLE"));

    const missingParent = makeModel([
      { tag: "AreaTable", key: "0", fields: { ID: 10, ContinentID: 1, ParentAreaID: 999, AreaName_enUS: "Orphan" }, payload: new Uint8Array(0) },
    ]);
    assert.ok(validate(missingParent, spec).some((f) => f.code === "DBC_MISSING_FK"));
  });

  it("validates cross-table FK closure including cyclic Map <-> AreaTable links", () => {
    const mapModel = makeModel([
      { tag: "Map", key: "0", fields: { ID: 60001, Directory: "Vault", AreaTableID: 66001, LoadingScreenID: 101 }, payload: new Uint8Array(0) },
    ]);
    const areaModel = makeModel([
      { tag: "AreaTable", key: "0", fields: { ID: 66001, ContinentID: 60001, ParentAreaID: 0, AreaName_enUS: "Vault", LightID: 0 }, payload: new Uint8Array(0) },
    ]);
    const lsModel = makeModel([
      { tag: "LoadingScreens", key: "0", fields: { ID: 101, Name: "Vault", FileName: "vault.blp" }, payload: new Uint8Array(0) },
    ]);

    const mapBytes = write(planLayout(mapModel, makeSpec("Map")), makeSpec("Map"));
    const areaBytes = write(planLayout(areaModel, makeSpec("AreaTable")), makeSpec("AreaTable"));
    const lsBytes = write(planLayout(lsModel, makeSpec("LoadingScreens")), makeSpec("LoadingScreens"));

    const siblings = [
      { path: member("Map.dbc"), bytes: mapBytes },
      { path: member("AreaTable.dbc"), bytes: areaBytes },
      { path: member("LoadingScreens.dbc"), bytes: lsBytes },
    ];
    assert.equal(validate(mapModel, makeSpec("Map", siblings)).length, 0);
    assert.equal(validate(areaModel, makeSpec("AreaTable", siblings)).length, 0);

    const badMap = makeModel([
      { tag: "Map", key: "0", fields: { ID: 60001, Directory: "Vault", AreaTableID: 99999, LoadingScreenID: 88888 }, payload: new Uint8Array(0) },
    ]);
    const fkFindings = validate(badMap, makeSpec("Map", siblings));
    assert.equal(fkFindings.filter((f) => f.code === "DBC_MISSING_FK").length, 2);
  });

  it("validates LightIntBand count 0..16 and ascending times", () => {
    const spec = makeSpec("LightIntBand");
    const badCount = makeModel([
      { tag: "LightIntBand", key: "0", fields: { ID: 1, Num: 17 }, payload: new Uint8Array(0) },
    ]);
    assert.ok(validate(badCount, spec).some((f) => f.code === "DBC_BAND_COUNT_INVALID"));

    const badOrder = makeModel([
      { tag: "LightIntBand", key: "0", fields: { ID: 2, Num: 2, Time0: 500, Time1: 500 }, payload: new Uint8Array(0) },
    ]);
    assert.ok(validate(badOrder, spec).some((f) => f.code === "DBC_BAND_TIME_ORDER"));
  });
});

describe("malformed header and size rejection", () => {
  it("rejects truncated header, bad magic, size mismatch, empty string block, and layout mismatch", () => {
    const spec = makeSpec("LoadingScreens");

    // Truncated header
    assert.throws(
      () => read(new Uint8Array(10), spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_HEADER_TRUNCATED",
    );
    assert.ok(inspect(new Uint8Array(10), spec).findings.some((f) => f.code === "DBC_HEADER_TRUNCATED"));

    // Bad magic
    const badMagic = new Uint8Array(21);
    badMagic.set([0x57, 0x44, 0x42, 0x32], 0); // "WDB2"
    assert.throws(
      () => read(badMagic, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_BAD_MAGIC",
    );
    assert.ok(inspect(badMagic, spec).findings.some((f) => f.code === "DBC_BAD_MAGIC"));

    // Size mismatch (claims 1 record of 12 bytes + 1 byte string block, but buffer is 21 bytes)
    const badSize = new Uint8Array(21);
    badSize.set([0x57, 0x44, 0x42, 0x43], 0);
    const bdv = view(badSize, 0, 20);
    bdv.setUint32(4, 1, true);
    bdv.setUint32(8, 3, true);
    bdv.setUint32(12, 12, true);
    bdv.setUint32(16, 1, true);
    assert.throws(
      () => read(badSize, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "TARGET_DBC_ROW_COUNT_INVALID",
    );
    assert.ok(inspect(badSize, spec).findings.some((f) => f.code === "TARGET_DBC_ROW_COUNT_INVALID"));

    // Empty string block
    const emptyStr = buildRawWdbc(0, 3, 12, new Uint8Array(0), new Uint8Array(0));
    assert.throws(
      () => read(emptyStr, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_EMPTY_STRING_BLOCK",
    );

    // String block offset 0 not NUL
    const nonNul = buildRawWdbc(0, 3, 12, new Uint8Array(0), new Uint8Array([0x41, 0x00]));
    assert.throws(
      () => read(nonNul, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_STRING_OFFSET_ZERO_NONEMPTY",
    );

    // Layout mismatch
    const wrongLayout = buildRawWdbc(0, 4, 16, new Uint8Array(0), new Uint8Array([0]));
    assert.throws(
      () => read(wrongLayout, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_LAYOUT_MISMATCH",
    );
    assert.ok(inspect(wrongLayout, spec).findings.some((f) => f.code === "DBC_LAYOUT_MISMATCH"));
  });

  it("rejects out-of-bounds, unterminated, and invalid UTF-8 strings", () => {
    const spec = makeSpec("LoadingScreens");

    const rowOob = new Uint8Array(12);
    view(rowOob, 0, 12).setUint32(4, 99, true);
    const oob = buildRawWdbc(1, 3, 12, rowOob, new Uint8Array([0]));
    assert.throws(
      () => read(oob, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_STRING_OFFSET_OOB",
    );

    const rowUnterm = new Uint8Array(12);
    view(rowUnterm, 0, 12).setUint32(4, 1, true);
    const unterm = buildRawWdbc(1, 3, 12, rowUnterm, new Uint8Array([0x00, 0x41, 0x42]));
    assert.throws(
      () => read(unterm, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_STRING_UNTERMINATED",
    );

    const rowUtf8 = new Uint8Array(12);
    view(rowUtf8, 0, 12).setUint32(4, 1, true);
    const badUtf8 = buildRawWdbc(1, 3, 12, rowUtf8, new Uint8Array([0x00, 0xff, 0xfe, 0x00]));
    assert.throws(
      () => read(badUtf8, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "DBC_INVALID_UTF8",
    );
  });

  it("independent verify detects corrupted numeric bit patterns and marks coverage unverified", () => {
    const spec = makeSpec("LoadingScreens");
    const m = makeModel([
      { tag: "LoadingScreens", key: "0", fields: { ID: 10, Name: "Test", FileName: "t.blp" }, payload: new Uint8Array(0) },
    ]);
    const bytes = write(planLayout(m, spec), spec);
    const tampered = bytes.slice();
    view(tampered, 20, 4).setUint32(0, 11, true); // flip ID 10 -> 11
    const res = verify(tampered, m, spec);
    assert.equal(res.coverage, "unverified");
    assert.ok(res.findings.some((f) => f.code === "DBC_VERIFY_VALUE_MISMATCH"));

    // Row count mismatch also returns coverage: "unverified"
    const emptyModel = makeModel([]);
    const rowMismatch = verify(bytes, emptyModel, spec);
    assert.equal(rowMismatch.coverage, "unverified");
    assert.ok(rowMismatch.findings.some((f) => f.code === "DBC_VERIFY_ROW_COUNT_MISMATCH"));
  });

  it("inspect enforces ctx.limits.memberBytes", () => {
    const spec = makeSpec("LoadingScreens");
    const m = makeModel([
      { tag: "LoadingScreens", key: "0", fields: { ID: 10, Name: "Test", FileName: "t.blp" }, payload: new Uint8Array(0) },
    ]);
    const bytes = write(planLayout(m, spec), spec);
    const tinySpec: Spec = {
      ...spec,
      ctx: { ...spec.ctx, limits: { ...spec.ctx.limits, memberBytes: bytes.byteLength - 1 } },
    };
    const res = inspect(bytes, tinySpec);
    assert.equal(res.coverage, "unverified");
    assert.ok(res.findings.some((f) => f.code === "DBC_SIZE_LIMIT"));
  });
});

describe("fromScene", () => {
  it("builds valid Map and AreaTable models from a Scene", () => {
    const ids = new Map<string, number>([
      ["map/vault", 60001],
      ["area/hall", 66001],
    ]);
    const scene = {
      terrain: [],
      input: {
        ctx: CTX,
        pack: {} as Scene["input"]["pack"],
        source: {} as Scene["input"]["source"],
        blueprint: {
          schemaVersion: 1,
          projectId: "vault",
          targetProfileId: "fixture-turtle-7272",
          map: { id: "vault", name: "Vault", directory: "Vault", loadingScreenId: 101 },
          units: "yards",
          tiles: [],
          areas: [{ id: "hall", name: "Entry Hall" }],
          placements: [],
          portals: [],
          encounters: [],
          chests: [],
          lootTables: [],
          validation: {},
          artifactRoles: [],
        },
        catalog: {} as Scene["input"]["catalog"],
        ledger: { schemaVersion: 1, allocationId: "a", profileId: "fixture-turtle-7272", dialectId: "vmangos-unverified", evidenceMode: "synthetic", entries: [] },
        server: null,
        base: [],
        digests: new Map(),
      },
      allocation: {
        ledger: { schemaVersion: 1, allocationId: "a", profileId: "fixture-turtle-7272", dialectId: "vmangos-unverified", evidenceMode: "synthetic", entries: [] },
        delta: [],
        ids,
      },
      entities: [],
      faces: [],
      routes: [],
      tiles: [],
      sources: new Map(),
      decoded: false,
    } satisfies Scene;

    const mapSpec = makeSpec("Map");
    const mapModel = fromScene(scene, mapSpec);
    const mapBytes = write(planLayout(mapModel, mapSpec), mapSpec);
    assert.equal(verify(mapBytes, mapModel, mapSpec).findings.length, 0);
    assert.equal(read(mapBytes, mapSpec).records[0]!.fields["ID"], 60001);

    const areaSpec = makeSpec("AreaTable");
    const areaModel = fromScene(scene, areaSpec);
    const areaBytes = write(planLayout(areaModel, areaSpec), areaSpec);
    assert.equal(verify(areaBytes, areaModel, areaSpec).findings.length, 0);
    assert.equal(read(areaBytes, areaSpec).records[0]!.fields["ID"], 66001);
  });
});
