import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { rational } from "../src/core/coords.ts";
import { HmdError } from "../src/core/errors.ts";
import { member } from "../src/core/fs-safe.ts";
import { sha256 } from "../src/core/hash.ts";
import type {
  Bytes,
  Ctx,
  Fluid,
  Ground,
  Limits,
  Q,
  RecordData,
  Scene,
  Spec,
  Terrain,
  V,
} from "../src/core/types.ts";
import {
  decodeAlphaPacked,
  decodeAlphaRle,
  encodeAlphaPacked,
  encodeAlphaRle,
  fromScene,
  liquid,
  planLayout,
  read,
  rebuild,
  validate,
  write,
} from "../src/formats/adt/index.ts";
import { inspect, verify } from "../src/formats/adt/verify.ts";

const LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 128,
  memberBytes: 16 * 1024 * 1024,
  expandedBytes: 32 * 1024 * 1024,
  pixels: 16384,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 0,
};

function makeSpec(): Spec {
  const ctx = {
    profile: {
      schemaVersion: 1,
      profileId: "synthetic-5875",
      targetProfileId: "synthetic-5875",
      evidenceMode: "synthetic",
      transform: {
        id: "t-v1",
        originTileYards: "17066.666666666666",
        tileYards: "533.333333333333",
        chunkYards: "33.333333333333",
        yawConvention: "ccw-z-up",
        status: "synthetic",
      },
      movement: {
        radiusYards: 0.5,
        sideMarginYards: 0.1,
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
      profileId: "synthetic-5875",
      evidenceMode: "synthetic",
      client: { family: "vanilla", version: "1.12.1", build: 5875, locale: "enUS" },
      evidenceSource: { evidenceId: "syn", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "syn" },
      dbcLayouts: [],
      serverDialect: { dialectId: "vmangos-1.12.1", status: "synthetic", evidenceId: "syn" },
      limitations: [],
    },
    limits: LIMITS,
    signal: new AbortController().signal,
  } as unknown as Ctx;
  return { ctx, table: null, siblings: [] };
}

function makeMclqLayer(height: number, nFlows: number, dirtyTail = false): Uint8Array {
  const buf = new Uint8Array(804);
  const dv = new DataView(buf.buffer);
  dv.setFloat32(0, height, true);
  dv.setFloat32(4, height, true);
  for (let i = 0; i < 81; i++) {
    buf[8 + i * 8 + 0] = 64; // depth
    buf[8 + i * 8 + 1] = 0;
    buf[8 + i * 8 + 2] = 0;
    buf[8 + i * 8 + 3] = 0;
    dv.setFloat32(8 + i * 8 + 4, height, true);
  }
  // 64 cell bytes (all visible)
  buf.fill(0x00, 8 + 81 * 8, 8 + 81 * 8 + 64);
  const flowCountOff = 8 + 81 * 8 + 64;
  dv.setUint32(flowCountOff, nFlows, true);
  const flowsStart = flowCountOff + 4;
  for (let f = 0; f < 2; f++) {
    if (f < nFlows) {
      dv.setFloat32(flowsStart + f * 40, 1.5 + f, true);
    } else if (dirtyTail) {
      buf.fill(0xab, flowsStart + f * 40, flowsStart + (f + 1) * 40);
    }
  }
  return buf;
}

function makeFlatScene(
  fluidsByChunk: ReadonlyMap<number, readonly Fluid[]> = new Map(),
  textures: readonly string[] = ["Tileset/Elwynn/Grass01.blp"],
): Scene {
  const texPaths = textures.map((t) => member(t));
  const zeroQ: Q = rational(0n, 1n);
  const oneQ: Q = rational(1n, 1n);
  const flatHeights: Q[] = Array.from({ length: 145 }, () => zeroQ);
  const flatNormals: V[] = Array.from({ length: 145 }, () => [zeroQ, zeroQ, oneQ] as V);
  const chunks: Ground[] = [];
  for (let i = 0; i < 256; i++) {
    chunks.push({
      area: 12,
      holes: 0,
      heights: flatHeights,
      normals: flatNormals,
      textures: texPaths,
      alpha: texPaths.length > 1 ? [new Uint8Array(4096).fill(128)] : [],
      fluids: fluidsByChunk.get(i) ?? [],
    });
  }
  const terrain: Terrain = { tile: [32, 32], chunks, owned: Array.from({ length: 256 }, (_, i) => i) };
  return {
    terrain: [terrain],
    input: {} as unknown as Scene["input"],
    allocation: { ledger: {} as unknown as Scene["allocation"]["ledger"], delta: [], ids: new Map() },
    entities: [],
    faces: [],
    routes: [],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
}

function writeChunkTag(buf: Uint8Array, offset: number, tag: string, size: number): void {
  buf[offset] = tag.charCodeAt(3);
  buf[offset + 1] = tag.charCodeAt(2);
  buf[offset + 2] = tag.charCodeAt(1);
  buf[offset + 3] = tag.charCodeAt(0);
  new DataView(buf.buffer, buf.byteOffset + offset + 4, 4).setUint32(0, size, true);
}

describe("IMPL-02 ADT & Vanilla MCLQ", () => {
  it("writes ordered MCRF references for both model types without setting terrain holes", () => {
    const spec = makeSpec();
    const flat = makeFlatScene();
    const q = (value: number): Q => rational(BigInt(value), 1n);
    const place = (id: string, kind: string, east: number, north: number, radius: number): Scene["entities"][number] => ({
      id: id as Scene["entities"][number]["id"], kind,
      floor: "ground" as Scene["entities"][number]["floor"],
      pose: { anchor: [q(east), q(north), q(2)], yaw: q(0), scale: q(1) },
      bounds: { min: [q(-radius), q(-radius), q(0)], max: [q(radius), q(radius), q(6)] },
      faces: [], pointer: "", entry: null, spawn: null, movable: false,
    });
    const prop = place("prop", "m2", 16, -24, 1);
    const doodad = { ...prop, pose: { ...prop.pose, yaw: q(30) } };
    const shell = place("shell", "wmo", 16, -33, 3);
    const structure: typeof shell = { ...shell, bounds: { ...shell.bounds, max: [q(7), q(3), q(6)] } };
    const outside = place("outside", "m2", -20, -24, 1);
    const scene: Scene = {
      ...flat,
      entities: [doodad, structure, outside],
      sources: new Map([[doodad.id, "World/prop.m2"], [structure.id, "World/shell.wmo"], [outside.id, "World/outside.m2"]]),
    };
    const parsed = read(write(planLayout(fromScene(scene, [32, 32], spec), spec), spec), spec);
    assert.deepEqual(validate(parsed, spec), []);
    assert.equal(parsed.records.find((r) => r.tag === "MDDF")?.fields["count"], 1);
    const modf = parsed.records.find((r) => r.tag === "MODF")!;
    const placement = new DataView(modf.payload.buffer, modf.payload.byteOffset, modf.payload.byteLength);
    assert.equal(placement.getUint16(0x3e, true), 0);
    assert.ok(placement.getFloat32(0x20, true) < placement.getFloat32(0x2c, true));
    assert.ok(Math.abs((placement.getFloat32(0x34, true) - placement.getFloat32(0x28, true)) - 10) < 0.01);
    const chunks = parsed.records.filter((r) => r.tag === "MCNK");
    const refs = (index: number) => {
      const rec = parsed.records.find((r) => r.tag === "MCRF" && r.key.startsWith(chunks[index]!.key + "/"))!;
      return [...new Uint32Array(rec.payload.slice().buffer)];
    };
    assert.deepEqual(refs(0), [0, 0]);
    assert.deepEqual(refs(16), [0]);
    assert.deepEqual(refs(1), []);
    assert.equal(chunks[0]?.fields["nMapObjRefs"], 1);
    assert.ok(chunks.every((chunk) => chunk.fields["holes"] === 0));
  });

  it("verify.ts never imports index.ts", async () => {
    const src = await readFile(new URL("../src/formats/adt/verify.ts", import.meta.url), "utf8");
    assert.equal(src.includes("index.ts"), false);
  });

  it("round-trips 256-MCNK ADT with valid MHDR/MCIN pointers and MCNR 13-byte pad", () => {
    const spec = makeSpec();
    const scene = makeFlatScene(new Map(), [
      "Tileset/Elwynn/Grass01.blp",
      "Tileset/Elwynn/Dirt01.blp",
    ]);
    const model = fromScene(scene, [32, 32], spec);
    const layout = planLayout(model, spec);
    const bytes = write(layout, spec);

    const parsed = read(bytes, spec);
    assert.equal(parsed.family, "adt");
    assert.equal(parsed.version, "18");

    const findings = validate(parsed, spec);
    assert.deepEqual(findings, []);

    const mcnks = parsed.records.filter((r) => r.tag === "MCNK" && !r.key.includes("/"));
    assert.equal(mcnks.length, 256);

    const mcnr0 = parsed.records.find((r) => r.tag === "MCNR");
    assert.ok(mcnr0);
    assert.equal(mcnr0.fields["declaredSize"], 435);
    assert.equal(mcnr0.fields["physicalSize"], 448);
    assert.equal(mcnr0.fields["padBytes"], 13);

    const insp = inspect(bytes, spec);
    assert.equal(insp.coverage, "complete");
    assert.equal(insp.counts["MCNK"], 256);
    assert.equal(insp.findings.length, 0);

    const ver = verify(bytes, parsed, spec);
    assert.equal(ver.coverage, "complete");
    assert.equal(ver.findings.length, 0);
  });

  it("encodes and decodes packed and RLE MCAL alpha accurately", () => {
    const samples = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) {
      samples[i] = i < 200 ? 0 : i < 210 ? (i - 200) * 17 : 255;
    }
    const rle = encodeAlphaRle(samples);
    assert.ok(rle.byteLength < 4096);
    assert.deepEqual(decodeAlphaRle(rle), samples);

    const quantized = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) {
      quantized[i] = (i % 16) * 17;
    }
    const packed = encodeAlphaPacked(quantized);
    assert.equal(packed.byteLength, 2048);
    assert.deepEqual(decodeAlphaPacked(packed), quantized);

    // Reject truncated/trailing RLE
    assert.throws(() => decodeAlphaRle(rle.subarray(0, rle.byteLength - 1)), HmdError);
    const withTrail = new Uint8Array(rle.byteLength + 1);
    withTrail.set(rle);
    assert.throws(() => decodeAlphaRle(withTrail), HmdError);
  });

  it("validates 804-byte MCLQ layers and zeroes unused flow tail slots", () => {
    const spec = makeSpec();
    const rawLayer = makeMclqLayer(10.5, 1, true);
    const rec: RecordData = { tag: "MCLQ", key: "0", fields: { kind: "water" }, payload: rawLayer };
    const out = liquid([rec], spec);
    assert.equal(out.byteLength, 804);
    const flowsStart = 8 + 81 * 8 + 64 + 4;
    // Flow slot 1 (unused) must be zeroed
    for (let i = 0; i < 40; i++) {
      assert.equal(out[flowsStart + 40 + i], 0);
    }

    // Reject flow count > 2
    const badFlow = makeMclqLayer(5.0, 3, false);
    assert.throws(
      () => liquid([{ tag: "MCLQ", key: "0", fields: { kind: "water" }, payload: badFlow }], spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ADT_MCLQ_FLOW_COUNT",
    );

    // Reject truncated 720-byte prefix
    assert.throws(
      () =>
        liquid(
          [{ tag: "MCLQ", key: "0", fields: { kind: "water" }, payload: rawLayer.subarray(0, 720) }],
          spec,
        ),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ADT_MCLQ_LAYER_SIZE",
    );
  });

  it("handles multi-liquid flag ordering (water, ocean, magma, slime) in fromScene + inspect", () => {
    const spec = makeSpec();
    const makeFluid = (kind: Fluid["kind"], h: number): Fluid => ({
      kind,
      heights: Array.from({ length: 81 }, () => rational(BigInt(Math.round(h * 10)), 10n)),
      attributes: new Uint8Array(81 * 4),
      cells: new Uint8Array(64),
      flows: [],
    });
    const map = new Map<number, readonly Fluid[]>([
      [5, [makeFluid("magma", 2.0), makeFluid("water", 1.0)]],
      [20, [makeFluid("ocean", 0.0), makeFluid("slime", -1.0)]],
    ]);
    const scene = makeFlatScene(map);
    const model = fromScene(scene, [32, 32], spec);
    const bytes = write(planLayout(model, spec), spec);
    const parsed = read(bytes, spec);
    assert.deepEqual(validate(parsed, spec), []);

    const mclq5 = parsed.records.find((r) => r.tag === "MCLQ" && r.key.startsWith("9/"));
    assert.ok(mclq5);
    assert.equal(mclq5.payload.byteLength, 804 * 2);
    assert.equal(mclq5.fields["layerCount"], 2);

    const layers = mclq5.fields["layers"] as readonly { readonly kind: string }[];
    assert.equal(layers[0]?.kind, "water");
    assert.equal(layers[1]?.kind, "magma");

    const insp = inspect(bytes, spec);
    assert.equal(insp.coverage, "complete");
  });

  it("accepts zero-inner-size MCLQ variant when MCNK sizeLiquid = 8 + 804*n", () => {
    const spec = makeSpec();
    const water: Fluid = {
      kind: "water",
      heights: Array.from({ length: 81 }, () => rational(4n, 1n)),
      attributes: new Uint8Array(81 * 4),
      cells: new Uint8Array(64),
      flows: [],
    };
    const scene = makeFlatScene(new Map([[0, [water]]]));
    const model = fromScene(scene, [32, 32], spec);
    const modifiedRecords: RecordData[] = model.records.map((r) =>
      r.tag === "MCLQ" ? { ...r, fields: { ...r.fields, zeroInnerSize: true } } : r,
    );
    const layout = planLayout({ ...model, records: modifiedRecords }, spec);
    const bytes = write(layout, spec);

    const parsed = read(bytes, spec);
    const mclq = parsed.records.find((r) => r.tag === "MCLQ");
    assert.ok(mclq);
    assert.equal(mclq.fields["declaredSize"], 0);
    assert.equal(mclq.fields["physicalSize"], 804);
    assert.equal(mclq.fields["zeroInnerSize"], true);

    const insp = inspect(bytes, spec);
    assert.equal(insp.coverage, "complete");
  });

  it("rejects MH2O at root level and inside MCNK", () => {
    const spec = makeSpec();
    // Root MH2O
    const buf = new Uint8Array(8);
    writeChunkTag(buf, 0, "MH2O", 0);
    assert.throws(
      () => read(buf, spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ADT_MH2O_UNSUPPORTED",
    );
    const insp = inspect(buf, spec);
    assert.equal(insp.coverage, "unverified");
    assert.ok(insp.findings.some((f) => f.code === "ADT_MH2O_UNSUPPORTED"));

    // Inside liquid()
    assert.throws(
      () => liquid([{ tag: "MH2O", key: "0", fields: {}, payload: new Uint8Array(0) }], spec),
      (err: unknown) => err instanceof HmdError && err.problem.code === "ADT_MH2O_UNSUPPORTED",
    );
  });

  it("preserves untouched chunk payload digests on rebuild", () => {
    const spec = makeSpec();
    const scene = makeFlatScene();
    const model = fromScene(scene, [32, 32], spec);
    const originalBytes = write(planLayout(model, spec), spec);
    const before = read(originalBytes, spec);

    const targetMcvt = before.records.find((r) => r.tag === "MCVT" && r.key.startsWith("4/"));
    assert.ok(targetMcvt);
    const newMcvt = new Uint8Array(targetMcvt.payload);
    new DataView(newMcvt.buffer).setFloat32(0, 12.25, true);

    const rebuiltBytes: Bytes = rebuild(
      originalBytes,
      [{ op: "replace", record: { ...targetMcvt, payload: newMcvt } }],
      spec,
    );
    const after = read(rebuiltBytes, spec);
    assert.equal(inspect(rebuiltBytes, spec).coverage, "complete");

    // Check every other MCNK's MCVT digest is byte-identical
    const beforeMcvts = before.records.filter((r) => r.tag === "MCVT");
    const afterMcvts = after.records.filter((r) => r.tag === "MCVT");
    assert.equal(beforeMcvts.length, 256);
    assert.equal(afterMcvts.length, 256);
    for (let i = 1; i < 256; i++) {
      assert.equal(sha256(afterMcvts[i]!.payload), sha256(beforeMcvts[i]!.payload));
    }
    assert.notEqual(sha256(afterMcvts[0]!.payload), sha256(beforeMcvts[0]!.payload));
  });

  it("writes unswapped MCNK posX/posY matching tileY/cy and tileX/cx, normalizes MTEX backslashes, sets nLayers=0 when untextured, and sets 0x8000 for packed MCAL", () => {
    const spec = makeSpec();
    const TILE_SIZE = 533.33333;
    const CHUNK_SIZE = TILE_SIZE / 16;
    const ORIGIN = 32 * TILE_SIZE;

    const zeroQ: Q = rational(0n, 1n);
    const oneQ: Q = rational(1n, 1n);
    const flatHeights: Q[] = Array.from({ length: 145 }, () => zeroQ);
    const flatNormals: V[] = Array.from({ length: 145 }, () => [zeroQ, zeroQ, oneQ] as V);
    const chunks: Ground[] = [];
    for (let i = 0; i < 256; i++) {
      chunks.push({
        area: 12,
        holes: 0,
        heights: flatHeights,
        normals: flatNormals,
        textures: i === 0 ? [member("Tileset/Elwynn/Grass01.blp"), member("Tileset/Elwynn/Dirt01.blp")] : [],
        alpha: i === 0 ? [new Uint8Array(4096).fill(128)] : [],
        fluids: [],
      });
    }
    const scene: Scene = {
      terrain: [{ tile: [10, 20], chunks, owned: Array.from({ length: 256 }, (_, i) => i) }],
      input: {} as unknown as Scene["input"],
      allocation: { ledger: {} as unknown as Scene["allocation"]["ledger"], delta: [], ids: new Map() },
      entities: [],
      faces: [],
      routes: [],
      tiles: [],
      sources: new Map(),
      decoded: true,
    };

    const model = fromScene(scene, [10, 20], spec);
    const bytes = write(planLayout(model, spec), spec);
    const parsed = read(bytes, spec);

    // MTEX strings use Windows backslashes
    const mtex = parsed.records.find((r) => r.tag === "MTEX");
    assert.ok(mtex);
    assert.deepEqual(mtex.fields["strings"], [
      "Tileset\\Elwynn\\Grass01.blp",
      "Tileset\\Elwynn\\Dirt01.blp",
    ]);

    const mcnks = parsed.records.filter((r) => r.tag === "MCNK" && !r.key.includes("/"));
    // Check asymmetric chunk cx=3, cy=5 (index = 5*16 + 3 = 83)
    const c = mcnks[5 * 16 + 3]!;
    const expectedX = Math.fround(ORIGIN - 20 * TILE_SIZE - 5 * CHUNK_SIZE);
    const expectedY = Math.fround(ORIGIN - 10 * TILE_SIZE - 3 * CHUNK_SIZE);
    assert.equal(c.fields["positionX"], expectedX);
    assert.equal(c.fields["positionY"], expectedY);
    assert.equal(c.fields["nLayers"], 0);

    // Chunk 0 has 4-bit packed 2048-byte MCAL => DO_NOT_FIX_ALPHA_MAP (0x8000) must be set
    assert.equal(((mcnks[0]!.fields["flags"] as number) & 0x8000) !== 0, true);
    assert.equal(mcnks[0]!.fields["nLayers"], 2);
  });

  it("breaks compressed MCAL RLE runs at 64-byte row boundaries", () => {
    const samples = new Uint8Array(4096).fill(255);
    const rle = encodeAlphaRle(samples);
    assert.deepEqual(decodeAlphaRle(rle), samples);

    // Walk control bytes and verify no run crosses a 64-byte row boundary
    let si = 0;
    let di = 0;
    while (si < rle.byteLength) {
      const ctrl = rle[si++]!;
      const isRepeat = (ctrl & 0x80) !== 0;
      const count = ctrl & 0x7f;
      assert.ok(count >= 1 && count <= 64, `unexpected run length ${count}`);
      const rowStart = Math.floor(di / 64) * 64;
      assert.ok(di + count <= rowStart + 64, `run [${di}, ${di + count}) crossed row boundary ${rowStart + 64}`);
      si += isRepeat ? 1 : count;
      di += count;
    }
    assert.equal(di, 4096);
  });

  it("validates MCAL when useAlpha=false follows useAlpha=true", () => {
    const spec = makeSpec();
    const scene = makeFlatScene(new Map(), [
      "Tileset/Elwynn/Grass01.blp",
      "Tileset/Elwynn/Dirt01.blp",
      "Tileset/Elwynn/Rock01.blp",
    ]);
    const model = fromScene(scene, [32, 32], spec);
    const bytes = write(planLayout(model, spec), spec);
    const parsed = read(bytes, spec);

    // Make layer 2 have useAlpha=false (clear 0x100 flag) and bogus offset 0
    const targetMcly = parsed.records.find((r) => r.tag === "MCLY" && r.key.startsWith("4/"))!;
    const newMcly = new Uint8Array(targetMcly.payload);
    const dv = new DataView(newMcly.buffer);
    dv.setUint32(2 * 16 + 4, 0, true); // flags = 0 (useAlpha=false)
    dv.setUint32(2 * 16 + 8, 0, true); // ofs = 0

    // Keep single 2048-byte MCAL slice for layer 1
    const targetMcal = parsed.records.find((r) => r.tag === "MCAL" && r.key.startsWith("4/"))!;
    const rebuilt = rebuild(
      bytes,
      [
        { op: "replace", record: { ...targetMcly, payload: newMcly } },
        { op: "replace", record: { ...targetMcal, payload: targetMcal.payload.subarray(0, 2048) } },
      ],
      spec,
    );

    const after = read(rebuilt, spec);
    assert.deepEqual(validate(after, spec), []);
    const insp = inspect(rebuilt, spec);
    assert.equal(insp.coverage, "complete");
  });

  it("preserves MFBO, MTXF, and unknown top-level chunks across rebuild", () => {
    const spec = makeSpec();
    const scene = makeFlatScene();
    const model = fromScene(scene, [32, 32], spec);
    const baseBytes = write(planLayout(model, spec), spec);

    const mfboPayload = new Uint8Array(36).fill(0x11);
    const mtxfPayload = new Uint8Array(4).fill(0x22);
    const unkPayload = new Uint8Array(12).fill(0x33);
    const rebuilt = rebuild(
      baseBytes,
      [
        { op: "insert", record: { tag: "MFBO", key: "mfbo", fields: {}, payload: mfboPayload } },
        { op: "insert", record: { tag: "MTXF", key: "mtxf", fields: {}, payload: mtxfPayload } },
        { op: "insert", record: { tag: "TEST", key: "test", fields: {}, payload: unkPayload } },
      ],
      spec,
    );

    const parsed = read(rebuilt, spec);
    assert.deepEqual(parsed.records.find((r) => r.tag === "MFBO")?.payload, mfboPayload);
    assert.deepEqual(parsed.records.find((r) => r.tag === "MTXF")?.payload, mtxfPayload);
    assert.deepEqual(parsed.records.find((r) => r.tag === "TEST")?.payload, unkPayload);
    assert.equal(inspect(rebuilt, spec).coverage, "complete");
  });

  it("verify() catches corrupted MCVT height and MCLQ liquid payloads", () => {
    const spec = makeSpec();
    const water: Fluid = {
      kind: "water",
      heights: Array.from({ length: 81 }, () => rational(4n, 1n)),
      attributes: new Uint8Array(81 * 4),
      cells: new Uint8Array(64),
      flows: [],
    };
    const scene = makeFlatScene(new Map([[0, [water]]]));
    const model = fromScene(scene, [32, 32], spec);
    const bytes = write(planLayout(model, spec), spec);
    const expected = read(bytes, spec);

    // Corrupt MCVT height
    const mcvtSpan = inspect(bytes, spec).spans.find((sp) => sp.tag === "MCVT")!;
    const badHeight = new Uint8Array(bytes);
    new DataView(badHeight.buffer).setFloat32(mcvtSpan.start + 8, 99.5, true);
    const heightVer = verify(badHeight, expected, spec);
    assert.equal(heightVer.coverage, "unverified");
    assert.ok(heightVer.findings.some((f) => f.code === "ADT_VERIFY_MCVT_MISMATCH"));

    // Corrupt MCLQ vertex height
    const mclqSpan = inspect(bytes, spec).spans.find((sp) => sp.tag === "MCLQ")!;
    const badLiquid = new Uint8Array(bytes);
    new DataView(badLiquid.buffer).setFloat32(mclqSpan.start + 8 + 8 + 4, 42.0, true);
    const liquidVer = verify(badLiquid, expected, spec);
    assert.equal(liquidVer.coverage, "unverified");
    assert.ok(liquidVer.findings.some((f) => f.code === "ADT_VERIFY_MCLQ_MISMATCH"));
  });

  it("inspect() flags non-zero MHDR offsets pointing to absent chunks and OOB MCNK subchunk offsets", () => {
    const spec = makeSpec();
    const scene = makeFlatScene();
    const model = fromScene(scene, [32, 32], spec);
    const bytes = write(planLayout(model, spec), spec);

    const badMhdr = new Uint8Array(bytes);
    const mhdrSpan = inspect(bytes, spec).spans.find((sp) => sp.tag === "MHDR")!;
    new DataView(badMhdr.buffer).setUint32(mhdrSpan.start + 8 + 0x24, 0x100, true); // absent MFBO
    const mhdrInsp = inspect(badMhdr, spec);
    assert.equal(mhdrInsp.coverage, "unverified");
    assert.ok(mhdrInsp.findings.some((f) => f.code === "ADT_MHDR_POINTER_MISSING"));

    const badSub = new Uint8Array(bytes);
    const mcnkSpan = inspect(bytes, spec).spans.find((sp) => sp.tag === "MCNK")!;
    new DataView(badSub.buffer).setUint32(mcnkSpan.start + 8 + 0x14, 99999, true); // OOB ofsHeight
    const subInsp = inspect(badSub, spec);
    assert.equal(subInsp.coverage, "unverified");
    assert.ok(subInsp.findings.some((f) => f.code === "ADT_MCNK_SUBCHUNK_OFFSET_OOB"));
  });
});
