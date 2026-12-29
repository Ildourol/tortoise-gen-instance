import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import type { Ctx, ImageData, Path, Spec } from "../src/core/types.ts";
import {
  decode as blpDecode,
  encode as blpEncode,
  planLayout as blpPlanLayout,
  read as blpRead,
  rebuild as blpRebuild,
  translate as blpTranslate,
  validate as blpValidate,
  write as blpWrite,
} from "../src/formats/blp/index.ts";
import {
  inspect as blpInspect,
  verify as blpVerify,
} from "../src/formats/blp/verify.ts";
import {
  inspect as m2Inspect,
  read as m2Read,
  validate as m2Validate,
} from "../src/formats/m2/index.ts";
import {
  inspect as wmoInspect,
  read as wmoRead,
  validate as wmoValidate,
} from "../src/formats/wmo/index.ts";

function makeCtx(): Ctx {
  return {
    profile: {
      schemaVersion: 1,
      profileId: "test-profile",
      targetProfileId: "test-target",
      evidenceMode: "synthetic",
      transform: {
        id: "t1",
        originTileYards: "533.333333",
        tileYards: "533.333333",
        chunkYards: "33.333333",
        yawConvention: "ccw-z-up",
        status: "synthetic",
      },
      movement: {
        radiusYards: 0.6,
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
      profileId: "test-target",
      evidenceMode: "synthetic",
      client: { family: "vanilla", version: "1.12.1", build: 5875, locale: "enUS" },
      evidenceSource: { evidenceId: "ev-1", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "ev-1" },
      dbcLayouts: [],
      serverDialect: { dialectId: "vmangos-1.12.1", status: "synthetic", evidenceId: "ev-1" },
      limitations: [],
    },
    limits: {
      jsonBytes: 16 * 1024 * 1024,
      depth: 64,
      tiles: 64,
      entities: 10000,
      visits: 100000,
      states: 100000,
      files: 1024,
      memberBytes: 64 * 1024 * 1024,
      expandedBytes: 128 * 1024 * 1024,
      pixels: 4096 * 4096,
      envelopeBytes: 16 * 1024 * 1024,
      workers: 1,
      cacheBytes: 64 * 1024 * 1024,
    },
    signal: new AbortController().signal,
  };
}

function makeSpec(table: string | null = null): Spec {
  return { ctx: makeCtx(), table, siblings: [] };
}

function makeTestImage(width: number, height: number): ImageData {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = (x * 63) & 0xff;
      rgba[i + 1] = (y * 63) & 0xff;
      rgba[i + 2] = ((x + y) * 31) & 0xff;
      rgba[i + 3] = (x & 1) === 0 ? 255 : 64;
    }
  }
  return { width, height, rgba };
}

function writeReversedFourCC(out: Uint8Array, at: number, tag: string): void {
  out[at] = tag.charCodeAt(3);
  out[at + 1] = tag.charCodeAt(2);
  out[at + 2] = tag.charCodeAt(1);
  out[at + 3] = tag.charCodeAt(0);
}

function makeWmoChunk(tag: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  writeReversedFourCC(out, 0, tag);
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

function buildWmoRoot(version: number, bbox: readonly [number, number, number, number, number, number]): Uint8Array {
  const mver = new Uint8Array(4);
  new DataView(mver.buffer).setUint32(0, version, true);

  const mohd = new Uint8Array(64);
  const hdv = new DataView(mohd.buffer);
  hdv.setUint32(0, 1, true); // nMaterials
  hdv.setUint32(4, 1, true); // nGroups
  hdv.setUint32(32, 42, true); // wmoId
  for (let i = 0; i < 6; i++) hdv.setFloat32(36 + i * 4, bbox[i]!, true);

  const motx = new TextEncoder().encode("textures\\stone\\wall.blp\0");
  const modn = new TextEncoder().encode("world\\doodads\\lamp.m2\0");

  const mogi = new Uint8Array(32);
  const gdv = new DataView(mogi.buffer);
  for (let i = 0; i < 6; i++) gdv.setFloat32(4 + i * 4, bbox[i]!, true);

  return concatBytes([
    makeWmoChunk("MVER", mver),
    makeWmoChunk("MOHD", mohd),
    makeWmoChunk("MOTX", motx),
    makeWmoChunk("MODN", modn),
    makeWmoChunk("MOGI", mogi),
  ]);
}

function buildWmoGroup(version: number, indices: readonly number[], vertexCount: number): Uint8Array {
  const mver = new Uint8Array(4);
  new DataView(mver.buffer).setUint32(0, version, true);

  const movt = new Uint8Array(vertexCount * 12);
  const vdv = new DataView(movt.buffer);
  for (let i = 0; i < vertexCount; i++) {
    vdv.setFloat32(i * 12, i, true);
    vdv.setFloat32(i * 12 + 4, i * 2, true);
    vdv.setFloat32(i * 12 + 8, 0, true);
  }

  const movi = new Uint8Array(indices.length * 2);
  const idv = new DataView(movi.buffer);
  for (let i = 0; i < indices.length; i++) idv.setUint16(i * 2, indices[i]!, true);

  const mogpHeader = new Uint8Array(68);
  const hdv = new DataView(mogpHeader.buffer);
  hdv.setFloat32(12, 0, true);
  hdv.setFloat32(16, 0, true);
  hdv.setFloat32(20, 0, true);
  hdv.setFloat32(24, 10, true);
  hdv.setFloat32(28, 10, true);
  hdv.setFloat32(32, 10, true);
  hdv.setUint32(56, 777, true);

  const mogpPayload = concatBytes([
    mogpHeader,
    makeWmoChunk("MOVT", movt),
    makeWmoChunk("MOVI", movi),
  ]);

  return concatBytes([makeWmoChunk("MVER", mver), makeWmoChunk("MOGP", mogpPayload)]);
}

function buildM2(version: number, triIndices: readonly number[], colVertCount: number, badAabb = false): Uint8Array {
  const headerSize = 0x104;
  const nameBytes = new TextEncoder().encode("Crate\0");
  const texNameBytes = new TextEncoder().encode("textures\\crate.blp\0");
  const texTable = new Uint8Array(16);
  const nameOff = headerSize;
  const texOff = nameOff + nameBytes.byteLength;
  const texNameOff = texOff + texTable.byteLength;
  const colVertsOff = texNameOff + texNameBytes.byteLength;
  const colVertsBytes = new Uint8Array(colVertCount * 12);
  const colTrisOff = colVertsOff + colVertsBytes.byteLength;
  const colTrisBytes = new Uint8Array(triIndices.length * 2);
  const trisDv = new DataView(colTrisBytes.buffer);
  for (let i = 0; i < triIndices.length; i++) trisDv.setUint16(i * 2, triIndices[i]!, true);

  const texDv = new DataView(texTable.buffer);
  texDv.setUint32(8, texNameBytes.byteLength, true);
  texDv.setUint32(12, texNameOff, true);

  const header = new Uint8Array(headerSize);
  const dv = new DataView(header.buffer);
  header[0] = "M".charCodeAt(0);
  header[1] = "D".charCodeAt(0);
  header[2] = "2".charCodeAt(0);
  header[3] = "0".charCodeAt(0);
  dv.setUint32(0x04, version, true);
  dv.setUint32(0x08, nameBytes.byteLength, true);
  dv.setUint32(0x0c, nameOff, true);
  dv.setUint32(0x5c, 1, true);
  dv.setUint32(0x60, texOff, true);

  // Bounding box at 0xB4
  dv.setFloat32(0xb4, badAabb ? 10 : -1, true);
  dv.setFloat32(0xb8, -2, true);
  dv.setFloat32(0xbc, -3, true);
  dv.setFloat32(0xc0, badAabb ? -10 : 4, true);
  dv.setFloat32(0xc4, 5, true);
  dv.setFloat32(0xc8, 6, true);
  dv.setFloat32(0xcc, 8.5, true);

  // Collision box at 0xD0
  dv.setFloat32(0xd0, -1, true);
  dv.setFloat32(0xd4, -2, true);
  dv.setFloat32(0xd8, -3, true);
  dv.setFloat32(0xdc, 4, true);
  dv.setFloat32(0xe0, 5, true);
  dv.setFloat32(0xe4, 6, true);
  dv.setFloat32(0xe8, 8.5, true);

  dv.setUint32(0xec, triIndices.length, true);
  dv.setUint32(0xf0, colTrisOff, true);
  dv.setUint32(0xf4, colVertCount, true);
  dv.setUint32(0xf8, colVertsOff, true);

  return concatBytes([header, nameBytes, texTable, texNameBytes, colVertsBytes, colTrisBytes]);
}

// ── BLP2 tests ───────────────────────────────────────────────────────────────

test("BLP2 uncompressed BGRA encode/decode round-trip and independent verify", () => {
  const img = makeTestImage(8, 4);
  const spec = makeSpec("bgra");
  const bytes = blpEncode(img, null, spec);
  const decoded = blpDecode(bytes, spec);
  assert.equal(decoded.width, 8);
  assert.equal(decoded.height, 4);
  assert.deepEqual(decoded.rgba, img.rgba);

  const model = blpRead(bytes, spec);
  assert.equal(blpValidate(model, spec).length, 0);
  const layout = blpPlanLayout(model, spec);
  const rewritten = blpWrite(layout, spec);
  assert.deepEqual(rewritten, bytes);

  const inspection = blpInspect(bytes, spec);
  assert.equal(inspection.coverage, "complete");
  assert.equal(inspection.family, "blp");
  assert.equal(inspection.version, "2");
  const verified = blpVerify(bytes, model, spec);
  assert.equal(verified.coverage, "complete");
  assert.equal(verified.findings.filter((f) => f.severity === "error").length, 0);
});

test("BLP2 DXT1/DXT3/DXT5 encode/decode and alpha behavior", () => {
  const img = makeTestImage(8, 8);

  // DXT1 (BC1)
  const dxt1Spec = makeSpec("dxt1");
  const dxt1Bytes = blpEncode(img, null, dxt1Spec);
  const dxt1Dec = blpDecode(dxt1Bytes, dxt1Spec);
  assert.equal(dxt1Dec.width, 8);
  assert.equal(dxt1Dec.height, 8);
  assert.equal(blpInspect(dxt1Bytes, dxt1Spec).coverage, "complete");

  // DXT3 (BC2) explicit alpha
  const dxt3Spec = makeSpec("dxt3");
  const dxt3Bytes = blpEncode(img, null, dxt3Spec);
  assert.equal(dxt3Bytes[9], 4); // alphaDepth = 4 for DXT3
  const dxt3Dec = blpDecode(dxt3Bytes, dxt3Spec);
  assert.equal(dxt3Dec.rgba[3], 255);
  assert.ok(dxt3Dec.rgba[7]! <= 80 && dxt3Dec.rgba[7]! >= 50);
  assert.equal(blpInspect(dxt3Bytes, dxt3Spec).coverage, "complete");

  // DXT5 (BC3) interpolated alpha
  const dxt5Spec = makeSpec("dxt5");
  const dxt5Bytes = blpEncode(img, null, dxt5Spec);
  const dxt5Dec = blpDecode(dxt5Bytes, dxt5Spec);
  assert.equal(dxt5Dec.rgba[3], 255);
  assert.ok(dxt5Dec.rgba[7]! <= 80 && dxt5Dec.rgba[7]! >= 50);
  assert.equal(blpInspect(dxt5Bytes, dxt5Spec).coverage, "complete");
});

test("BLP2 indexed palette encode/decode round-trip", () => {
  const img = makeTestImage(4, 4);
  const spec = makeSpec("palette");
  const bytes = blpEncode(img, null, spec);
  assert.equal(bytes[10], 8); // default alphaEncoding = 8 for palettized BLP2
  const decoded = blpDecode(bytes, spec);
  assert.deepEqual(decoded.rgba, img.rgba);
  assert.equal(blpInspect(bytes, spec).coverage, "complete");

  // Invalid alphaDepth
  const badDepth = bytes.slice();
  badDepth[9] = 3;
  const depthInsp = blpInspect(badDepth, spec);
  assert.equal(depthInsp.coverage, "unverified");
  assert.ok(depthInsp.findings.some((f) => f.code === "BLP_VERIFY_ALPHA_DEPTH"));

  // Invalid alphaEncoding
  const badAlphaEnc = bytes.slice();
  badAlphaEnc[10] = 5;
  const encInsp = blpInspect(badAlphaEnc, spec);
  assert.equal(encInsp.coverage, "unverified");
  assert.ok(encInsp.findings.some((f) => f.code === "BLP_VERIFY_ALPHA_ENCODING"));

  // Mip 0 offset overlapping reserved palette region [148, 1172)
  const palOverlap = bytes.slice();
  new DataView(palOverlap.buffer).setUint32(20, 200, true);
  const overlapInsp = blpInspect(palOverlap, spec);
  assert.equal(overlapInsp.coverage, "unverified");
  assert.ok(overlapInsp.findings.some((f) => f.code === "BLP_VERIFY_MIP_PALETTE_OVERLAP"));
});

test("BLP2 mipmaps generation, non-square edges, and rebuild", () => {
  const img = makeTestImage(5, 3);
  const spec = makeSpec("bgra:mips");
  const bytes = blpEncode(img, null, spec);
  const model = blpRead(bytes, spec);
  const mips = model.records.filter((r) => r.tag === "MIP");
  // 5x3 -> 2x1 -> 1x1
  assert.equal(mips.length, 3);
  assert.equal(blpValidate(model, spec).filter((f) => f.severity === "error").length, 0);
  assert.equal(blpInspect(bytes, spec).counts["mips"], 3);

  // Non-square DXT1 edge clamping
  const dxtNonSq = blpEncode(img, null, makeSpec("dxt1:mips"));
  const dxtDec = blpDecode(dxtNonSq, makeSpec("dxt1:mips"));
  assert.equal(dxtDec.width, 5);
  assert.equal(dxtDec.height, 3);
  assert.equal(blpInspect(dxtNonSq, makeSpec("dxt1:mips")).coverage, "complete");

  // Rebuild replacing mip 0 with zeroed payload
  const mip0 = mips[0]!;
  const zeroPayload = new Uint8Array(mip0.payload.byteLength);
  const rebuilt = blpRebuild(bytes, [{ op: "replace", record: { ...mip0, payload: zeroPayload } }], spec);
  const rebuiltDec = blpDecode(rebuilt, spec);
  assert.equal(rebuiltDec.rgba[0], 0);
  assert.equal(rebuiltDec.rgba[3], 0);

  // Independent verify catches mismatch against original model
  const mismatch = blpVerify(rebuilt, model, spec);
  assert.equal(mismatch.coverage, "unverified");
  assert.ok(mismatch.findings.some((f) => f.code === "BLP_VERIFY_MIP_DATA_MISMATCH"));
});

test("BLP2 specular _s.blp gloss and matte alpha", () => {
  const img = makeTestImage(4, 4);
  const gloss = new Uint8Array(16).fill(120);
  const specBytes = blpEncode(img, gloss, makeSpec("specular"));
  const specDec = blpDecode(specBytes, makeSpec("specular"));
  for (let i = 0; i < 16; i++) {
    assert.equal(specDec.rgba[i * 4 + 3], 120);
  }

  const matteBytes = blpEncode(img, null, makeSpec("matte"));
  const matteDec = blpDecode(matteBytes, makeSpec("matte"));
  for (let i = 0; i < 16; i++) {
    assert.equal(matteDec.rgba[i * 4 + 3], 0);
  }
});

test("BLP2 rejects unknown descriptor and malformed inputs", () => {
  const img = makeTestImage(4, 4);
  assert.throws(() => blpEncode(img, null, makeSpec("unknown-fmt")), HmdError);
  assert.throws(() => blpRead(new Uint8Array(10), makeSpec()), HmdError);
  const badMagic = blpEncode(img, null, makeSpec("bgra"));
  badMagic[0] = 0x58; // 'X'
  assert.throws(() => blpDecode(badMagic, makeSpec()), HmdError);
  assert.equal(blpInspect(badMagic, makeSpec()).coverage, "unverified");
});

test("md5translate.trs merge, deterministic sort, and duplicate rejection", () => {
  const base = new TextEncoder().encode(
    "dir: Zebra\r\nZebra\\map02_02.blp\toldhash.blp\r\nZebra\\map01_01.blp\tkeep.blp\r\n",
  );
  const tileA = new Uint8Array([1, 2, 3]);
  const tileB = new Uint8Array([4, 5, 6]);
  const md5A = createHash("md5").update(tileA).digest("hex");
  const md5B = createHash("md5").update(tileB).digest("hex");

  const merged = blpTranslate(
    base,
    [
      { path: "world/maps/Zebra/map02_02.blp" as Path, bytes: tileA },
      { path: "world/maps/Alpha/map00_00.blp" as Path, bytes: tileB },
    ],
    makeSpec(),
  );
  const text = new TextDecoder().decode(merged);
  assert.equal(
    text,
    [
      "dir: Alpha",
      `Alpha\\map00_00.blp\t${md5B}.blp`,
      "dir: Zebra",
      "Zebra\\map01_01.blp\tkeep.blp",
      `Zebra\\map02_02.blp\t${md5A}.blp`,
      "",
    ].join("\r\n"),
  );

  // Duplicate entry names rejected
  assert.throws(
    () =>
      blpTranslate(
        new Uint8Array(0),
        [
          { path: "Alpha/map00_00.blp" as Path, bytes: tileA },
          { path: "alpha/MAP00_00.blp" as Path, bytes: tileB },
        ],
        makeSpec(),
      ),
    HmdError,
  );
});

// ── WMO tests ────────────────────────────────────────────────────────────────

test("WMO v14 and v17 root and group parsing, AABB, and bounds", () => {
  const spec = makeSpec();
  const root17 = buildWmoRoot(17, [-10, -20, -30, 10, 20, 30]);
  const model17 = wmoRead(root17, spec);
  assert.equal(model17.family, "wmo");
  assert.equal(model17.version, "17");
  assert.ok(model17.bounds);
  assert.equal(model17.bounds.min[0][0], -10n);
  assert.equal(model17.bounds.max[2][0], 30n);
  assert.equal(model17.dependencies.length, 2);
  assert.equal(wmoValidate(model17, spec).length, 0);
  const insp17 = wmoInspect(root17, spec);
  assert.equal(insp17.coverage, "complete");

  // WMO v14 monolithic (root + group)
  const mono14 = concatBytes([
    buildWmoRoot(14, [0, 0, 0, 5, 5, 5]),
    makeWmoChunk("MOGP", buildWmoGroup(14, [0, 1, 2], 3).subarray(20)),
  ]);
  const insp14 = wmoInspect(mono14, spec);
  assert.equal(insp14.version, "14");
  assert.equal(insp14.coverage, "complete");

  // Group with out-of-bounds MOVI index
  const badGroup = buildWmoGroup(17, [0, 1, 99], 3);
  const badInsp = wmoInspect(badGroup, spec);
  assert.equal(badInsp.coverage, "unverified");
  assert.ok(badInsp.findings.some((f) => f.code === "WMO_INDEX_OUT_OF_BOUNDS"));

  // Unsupported version rejected
  assert.throws(() => wmoRead(buildWmoRoot(16, [0, 0, 0, 1, 1, 1]), spec), HmdError);

  // Trailing 1-7 bytes rejected
  const withTrail = concatBytes([root17, new Uint8Array([1, 2, 3])]);
  const trailInsp = wmoInspect(withTrail, spec);
  assert.equal(trailInsp.coverage, "unverified");
  assert.ok(trailInsp.findings.some((f) => f.code === "WMO_TRAILING_BYTES"));

  // MOVI without MOVT validates indices against vertexCount=0
  const mver = new Uint8Array(4);
  new DataView(mver.buffer).setUint32(0, 17, true);
  const moviOnly = new Uint8Array(6);
  const mogpHdr = new Uint8Array(68);
  const noMovt = concatBytes([
    makeWmoChunk("MVER", mver),
    makeWmoChunk("MOGP", concatBytes([mogpHdr, makeWmoChunk("MOVI", moviOnly)])),
  ]);
  const noMovtInsp = wmoInspect(noMovt, spec);
  assert.equal(noMovtInsp.coverage, "unverified");
  assert.ok(noMovtInsp.findings.some((f) => f.code === "WMO_INDEX_OUT_OF_BOUNDS"));
});

// ── M2 tests ─────────────────────────────────────────────────────────────────

test("M2 MD20 v256 and v257 parsing, AABB, and triangle bounds", () => {
  const spec = makeSpec();
  const m256 = buildM2(256, [0, 1, 2], 3);
  const model256 = m2Read(m256, spec);
  assert.equal(model256.family, "m2");
  assert.equal(model256.version, "256");
  assert.ok(model256.bounds);
  assert.equal(model256.bounds.min[0][0], -1n);
  assert.equal(model256.bounds.max[2][0], 6n);
  assert.equal(model256.dependencies.length, 1);
  assert.equal(m2Validate(model256, spec).length, 0);
  assert.equal(m2Inspect(m256, spec).coverage, "complete");

  const m257 = buildM2(257, [0, 1, 2], 3);
  assert.equal(m2Inspect(m257, spec).coverage, "complete");

  // Out-of-bounds collision triangle index
  const badTri = buildM2(256, [0, 1, 5], 3);
  const badTriInsp = m2Inspect(badTri, spec);
  assert.equal(badTriInsp.coverage, "unverified");
  assert.ok(badTriInsp.findings.some((f) => f.code === "M2_TRIANGLE_INDEX_OUT_OF_BOUNDS"));

  // Inverted AABB flagged
  const badBox = buildM2(256, [0, 1, 2], 3, true);
  assert.ok(m2Validate(m2Read(badBox, spec), spec).some((f) => f.code === "M2_INVALID_AABB"));

  // Unsupported version and truncated header rejected
  assert.throws(() => m2Read(buildM2(264, [], 0), spec), HmdError);
  assert.throws(() => m2Read(new Uint8Array(16), spec), HmdError);

  // Non-finite sphere radius rejected instead of coerced to 0
  const badRadius = m256.slice();
  new DataView(badRadius.buffer).setFloat32(0xcc, Number.NaN, true);
  assert.throws(
    () => m2Read(badRadius, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "M2_NONFINITE_FLOAT",
  );

  // Out-of-bounds verticesRef and colNormsRef caught
  const badVerts = m256.slice();
  const vdv = new DataView(badVerts.buffer);
  vdv.setUint32(0x44, 10, true);
  vdv.setUint32(0x48, badVerts.byteLength, true);
  vdv.setUint32(0xfc, 10, true);
  vdv.setUint32(0x100, badVerts.byteLength, true);
  const badRefsInsp = m2Inspect(badVerts, spec);
  assert.equal(badRefsInsp.coverage, "unverified");
  assert.ok(badRefsInsp.findings.some((f) => f.code === "M2_VERTICES_OOB"));
  assert.ok(badRefsInsp.findings.some((f) => f.code === "M2_COLLISION_NORMS_OOB"));
});
