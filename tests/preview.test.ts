import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { rational } from "../src/core/coords.ts";
import { HmdError } from "../src/core/errors.ts";
import { sha256 } from "../src/core/hash.ts";
import type {
  Bytes,
  Ctx,
  Entity,
  Face,
  Fluid,
  Ground,
  Id,
  ImageData,
  Inputs,
  Limits,
  Q,
  Review,
  Route,
  Scene,
  Sha,
  Terrain,
  V,
  View,
} from "../src/core/types.ts";
import { render } from "../src/preview/index.ts";
import { pixels, png } from "../src/preview/png.ts";

const DEFAULT_LIMITS: Limits = {
  jsonBytes: 1_048_576,
  depth: 32,
  tiles: 64,
  entities: 1024,
  visits: 4096,
  states: 4096,
  files: 1024,
  memberBytes: 16 * 1024 * 1024,
  expandedBytes: 32 * 1024 * 1024,
  pixels: 1024 * 1024,
  envelopeBytes: 1_048_576,
  workers: 1,
  cacheBytes: 16 * 1024 * 1024,
};

function makeQ(n: number, d = 1): Q {
  return rational(BigInt(n), BigInt(d));
}

function makeV(x: number, y: number, z: number): V {
  return [makeQ(x), makeQ(y), makeQ(z)];
}

function zeroSha(): Sha {
  return "0".repeat(64) as Sha;
}

function readU32BE(b: Bytes, offset: number): number {
  return (
    ((b[offset]! << 24) |
      (b[offset + 1]! << 16) |
      (b[offset + 2]! << 8) |
      b[offset + 3]!) >>>
    0
  );
}

function makeTestCtx(limits: Limits = DEFAULT_LIMITS): Ctx {
  return {
    profile: {
      schemaVersion: 1,
      profileId: "fixture-turtle-7272",
      targetProfileId: "fixture-turtle-7272",
      evidenceMode: "synthetic",
      transform: {
        id: "t-v1",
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
      evidenceSource: { evidenceId: "synth-01", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "synth-01" },
      dbcLayouts: [],
      serverDialect: {
        dialectId: "vmangos-synthetic",
        status: "synthetic",
        evidenceId: "synth-01",
      },
      limitations: [],
    },
    limits,
    signal: new AbortController().signal,
  };
}

function makeScene(opts: {
  entities?: readonly Entity[];
  faces?: readonly Face[];
  routes?: readonly Route[];
  terrain?: readonly Terrain[];
  limits?: Limits;
}): Scene {
  const ctx = makeTestCtx(opts.limits ?? DEFAULT_LIMITS);
  const input: Inputs = {
    ctx,
    pack: {
      schemaVersion: 1,
      projectId: "preview-test",
      targetProfileId: "fixture-turtle-7272",
      seed: 0,
      templateRevision: "v1",
      limits: ctx.limits,
      inputs: {},
    },
    source: { value: {}, decimal: new Map(), raw: zeroSha() },
    blueprint: {
      schemaVersion: 1,
      projectId: "preview-test",
      targetProfileId: "fixture-turtle-7272",
      map: {},
      units: "yards",
      tiles: [],
      placements: [],
      portals: [],
      encounters: [],
      chests: [],
      lootTables: [],
      validation: {},
      artifactRoles: ["preview-png"],
    },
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
    ledger: {
      schemaVersion: 1,
      allocationId: "alloc-1",
      profileId: "fixture-turtle-7272",
      dialectId: "vmangos-synthetic",
      evidenceMode: "synthetic",
      entries: [],
    },
    server: null,
    base: [],
    digests: new Map(),
  };
  return {
    terrain: opts.terrain ?? [],
    input,
    allocation: { ledger: input.ledger, delta: [], ids: new Map() },
    entities: opts.entities ?? [],
    faces: opts.faces ?? [],
    routes: opts.routes ?? [],
    tiles: [],
    sources: new Map(),
    decoded: true,
  };
}

function makeReview(witnesses: Review["witnesses"] = []): Review {
  return {
    report: {
      schemaVersion: 1,
      reportId: "rep-1",
      subject: {
        kind: "normalized",
        canonicalSha256: zeroSha(),
        projectId: "preview-test",
        targetProfileId: "fixture-turtle-7272",
      },
      evidenceMode: "synthetic",
      phase: "geometry",
      findings: witnesses.map((w) => w.finding),
    },
    check: {
      schemaVersion: 1,
      reportId: "chk-1",
      subject: {
        projectId: "preview-test",
        targetProfileId: "fixture-turtle-7272",
        subjectSha256: zeroSha(),
      },
      tier: "structural",
      evidenceMode: "synthetic",
      validator: { name: "hmd", version: "0.1.0" },
      checks: [],
    },
    witnesses,
  };
}

function makeEntity(
  id: string,
  kind: string,
  floor: string,
  x: number,
  y: number,
  z: number,
  size = 2,
  faces: readonly Face[] = [],
): Entity {
  return {
    id: id as Id,
    kind,
    floor: floor as Id,
    pose: { anchor: makeV(x, y, z), yaw: makeQ(0), scale: makeQ(1) },
    bounds: {
      min: makeV(x - size, y - size, z),
      max: makeV(x + size, y + size, z + size),
    },
    faces,
    pointer: `/entities/${id}`,
    entry: 1,
    spawn: 1,
    movable: false,
  };
}

test("png magic bytes, chunk order, independent inflate, and IEND CRC AE426082", () => {
  const width = 7;
  const height = 5;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = (i * 37) & 0xff;
    rgba[i * 4 + 1] = (i * 71) & 0xff;
    rgba[i * 4 + 2] = (i * 113) & 0xff;
    rgba[i * 4 + 3] = 255;
  }

  const encoded = png({ width, height, rgba }, DEFAULT_LIMITS);

  // PNG magic bytes
  assert.deepEqual(
    Array.from(encoded.subarray(0, 8)),
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  );

  // Walk chunks: IHDR, IDAT, IEND
  let pos = 8;
  const chunks: { type: string; body: Uint8Array; crc: number }[] = [];
  while (pos < encoded.byteLength) {
    const len = readU32BE(encoded, pos);
    const type = String.fromCharCode(
      encoded[pos + 4]!,
      encoded[pos + 5]!,
      encoded[pos + 6]!,
      encoded[pos + 7]!,
    );
    const body = encoded.subarray(pos + 8, pos + 8 + len);
    const crc = readU32BE(encoded, pos + 8 + len);
    chunks.push({ type, body, crc });
    pos += 12 + len;
  }

  assert.equal(pos, encoded.byteLength);
  assert.deepEqual(
    chunks.map((c) => c.type),
    ["IHDR", "IDAT", "IEND"],
  );

  // IHDR checks
  const ihdr = chunks[0]!.body;
  assert.equal(ihdr.byteLength, 13);
  assert.equal(readU32BE(ihdr, 0), width);
  assert.equal(readU32BE(ihdr, 4), height);
  assert.equal(ihdr[8], 8); // bit depth
  assert.equal(ihdr[9], 6); // RGBA
  assert.equal(ihdr[10], 0); // deflate
  assert.equal(ihdr[11], 0); // filter
  assert.equal(ihdr[12], 0); // non-interlaced

  // IEND CRC must be AE426082
  const iend = chunks[2]!;
  assert.equal(iend.body.byteLength, 0);
  assert.equal(iend.crc, 0xae426082);

  // Independently inflate IDAT and verify scanlines
  const raw = inflateSync(chunks[1]!.body);
  assert.equal(raw.byteLength, (width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    assert.equal(raw[y * (width * 4 + 1)], 0);
  }
});

test("pixels() exact round-trip including alpha and non-square sizes", () => {
  const img: ImageData = {
    width: 13,
    height: 9,
    rgba: new Uint8Array(13 * 9 * 4),
  };
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const idx = (y * img.width + x) * 4;
      img.rgba[idx] = (x * 19) & 0xff;
      img.rgba[idx + 1] = (y * 29) & 0xff;
      img.rgba[idx + 2] = ((x + y) * 11) & 0xff;
      img.rgba[idx + 3] = ((x * 7 + y * 13) * 3) & 0xff;
    }
  }

  const encoded = png(img, DEFAULT_LIMITS);
  const decoded = pixels(encoded, DEFAULT_LIMITS);
  assert.equal(decoded.width, img.width);
  assert.equal(decoded.height, img.height);
  assert.deepEqual(decoded.rgba, img.rgba);
});

test("png/pixels enforce limits and reject corrupt CRC, signature, and trailing bytes", () => {
  const tiny: ImageData = { width: 4, height: 4, rgba: new Uint8Array(64) };
  const valid = png(tiny, DEFAULT_LIMITS);

  // Pixel limit exceeded on encode
  assert.throws(
    () => png(tiny, { ...DEFAULT_LIMITS, pixels: 15 }),
    (err: unknown) => err instanceof HmdError && err.problem.code === "PNG_PIXEL_LIMIT",
  );

  // Wrong RGBA buffer length
  assert.throws(
    () => png({ width: 4, height: 4, rgba: new Uint8Array(60) }, DEFAULT_LIMITS),
    (err: unknown) => err instanceof HmdError && err.problem.code === "PNG_RGBA_LENGTH",
  );

  // Corrupt CRC
  const badCrc = new Uint8Array(valid);
  badCrc[badCrc.length - 1] = badCrc[badCrc.length - 1]! ^ 0xff;
  assert.throws(
    () => pixels(badCrc, DEFAULT_LIMITS),
    (err: unknown) => err instanceof HmdError && err.problem.code === "PNG_CRC_MISMATCH",
  );

  // Bad signature
  const badSig = new Uint8Array(valid);
  badSig[0] = 0;
  assert.throws(
    () => pixels(badSig, DEFAULT_LIMITS),
    (err: unknown) => err instanceof HmdError && err.problem.code === "PNG_BAD_SIGNATURE",
  );

  // Trailing bytes after IEND
  const trailing = new Uint8Array(valid.length + 1);
  trailing.set(valid);
  trailing[valid.length] = 0x42;
  assert.throws(
    () => pixels(trailing, DEFAULT_LIMITS),
    (err: unknown) => err instanceof HmdError && err.problem.code === "PNG_TRAILING_BYTES",
  );

  // Pixel limit exceeded on decode
  assert.throws(
    () => pixels(valid, { ...DEFAULT_LIMITS, pixels: 15 }),
    (err: unknown) => err instanceof HmdError && err.problem.code === "PNG_PIXEL_LIMIT",
  );
});

test("render() COORD-05 pixel projection places (190, 130) at pixel (5, 7)", () => {
  const floor = "F0" as Id;
  const view: View = {
    floor,
    originE: makeQ(180),
    originN: makeQ(144),
    yardsPerPixel: makeQ(2),
    width: 16,
    height: 16,
    gutter: 0,
  };

  const emptyPreview = render(makeScene({}), makeReview(), view);
  const emptyPixels = pixels(emptyPreview.png, DEFAULT_LIMITS);
  assert.equal(emptyPixels.width, 16);
  assert.equal(emptyPixels.height, 16);

  // All content layers should report empty when scene is empty, legend not-requested when gutter=0
  for (const layer of emptyPreview.summary.layers) {
    if (layer.name === "legend") {
      assert.equal(layer.status, "not-requested");
    } else {
      assert.equal(layer.status, "empty");
    }
  }

  // Place a mob at canonical (E=190, N=130, Z=25) -> floor((190-180)/2)=5, floor((144-130)/2)=7
  const mob = makeEntity("mob-1", "creature", "F0", 190, 130, 25, 1);
  const mobPreview = render(makeScene({ entities: [mob] }), makeReview(), view);
  const mobPixels = pixels(mobPreview.png, DEFAULT_LIMITS);

  const idx57 = (7 * 16 + 5) * 4;
  const idx00 = 0;

  // Pixel (5, 7) changed to mob marker color
  assert.notDeepEqual(
    Array.from(mobPixels.rgba.subarray(idx57, idx57 + 4)),
    Array.from(emptyPixels.rgba.subarray(idx57, idx57 + 4)),
  );
  // Pixel (0, 0) remains background
  assert.deepEqual(
    Array.from(mobPixels.rgba.subarray(idx00, idx00 + 4)),
    Array.from(emptyPixels.rgba.subarray(idx00, idx00 + 4)),
  );

  // spawns-patrols is now rendered
  const spawnsLayer = mobPreview.summary.layers.find((l) => l.name === "spawns-patrols");
  assert.equal(spawnsLayer?.status, "rendered");
});

test("render() multi-layer dungeon preview with terrain, liquids, diagnostics, entities, legend and determinism", () => {
  const floor = "F0" as Id;
  const view: View = {
    floor,
    originE: makeQ(0),
    originN: makeQ(64),
    yardsPerPixel: makeQ(1),
    width: 64,
    height: 64,
    gutter: 120,
  };

  // Floor face covering part of view
  const faces: readonly Face[] = [
    {
      id: "face-1" as Id,
      floor,
      vertices: [makeV(4, 58, 10), makeV(60, 58, 12), makeV(60, 6, 14)],
      support: true,
    },
    {
      id: "face-2" as Id,
      floor,
      vertices: [makeV(4, 58, 10), makeV(60, 6, 14), makeV(4, 6, 12)],
      support: true,
    },
  ];

  // Terrain chunk with liquid masks aligned near (E=0, N=0) -> tile (32, 31)
  const cells = new Uint8Array(64);
  for (let i = 0; i < 64; i++) cells[i] = 0x01; // visible water
  const fluidWater: Fluid = {
    kind: "water",
    heights: [],
    attributes: new Uint8Array(0),
    cells,
    flows: [],
  };
  const fluidLava: Fluid = {
    kind: "magma",
    heights: [],
    attributes: new Uint8Array(0),
    cells,
    flows: [],
  };
  const fluidSlime: Fluid = {
    kind: "slime",
    heights: [],
    attributes: new Uint8Array(0),
    cells,
    flows: [],
  };
  const chunks: Ground[] = Array.from({ length: 256 }, (_, idx) => ({
    area: 1,
    holes: 0,
    heights: [makeQ(10), makeQ(14)],
    normals: [makeV(0, 0, 1)],
    textures: [],
    alpha: [],
    fluids:
      idx === 240
        ? [fluidWater]
        : idx === 241
          ? [fluidLava]
          : idx === 242
            ? [fluidSlime]
            : [],
  }));
  const terrain: readonly Terrain[] = [{ tile: [32, 31], chunks, owned: [240, 241, 242] }];

  const entities: readonly Entity[] = [
    makeEntity("wmo-hall", "wmo", "F0", 32, 32, 10, 14),
    makeEntity("prop-box", "m2-prop", "F0", 20, 40, 10, 2),
    makeEntity("mob-trash", "creature", "F0", 28, 30, 10, 1),
    makeEntity("boss-1", "boss", "F0", 44, 22, 12, 2),
    makeEntity("portal-in", "portal", "F0", 12, 50, 10, 1),
    makeEntity("chest-loot", "chest", "F0", 52, 14, 14, 1),
  ];

  const routes: readonly Route[] = [
    {
      id: "patrol-1" as Id,
      floor,
      points: [makeV(18, 42, 10), makeV(34, 34, 10), makeV(42, 24, 12)],
      members: ["mob-trash" as Id],
      radius: makeQ(8),
      requires: [],
    },
  ];

  const review = makeReview([
    {
      finding: {
        code: "CORRIDOR_NARROW",
        severity: "error",
        phase: "geometry",
        message: "Narrow gap",
        location: { frame: "map-canonical", x: 30, y: 36, z: 10 },
      },
      entity: "mob-trash" as Id,
      actual: makeQ(1, 1),
      limit: makeQ(3, 2),
      deficit: makeQ(1, 2),
      shift: null,
    },
  ]);

  const scene = makeScene({ entities, faces, routes, terrain });
  const previewA = render(scene, review, view);
  const previewB = render(scene, review, view);

  // Dimensions & contentRect
  assert.equal(previewA.summary.widthPx, 184);
  assert.equal(previewA.summary.heightPx, 64);
  assert.deepEqual(previewA.summary.contentRect, { x: 0, y: 0, width: 64, height: 64 });
  assert.equal(previewA.summary.elevationMinYards, 10);
  assert.equal(previewA.summary.elevationMaxYards, 14);
  assert.equal(previewA.summary.frameId, "map-canonical");
  assert.equal(previewA.summary.paletteVersion, "hmd-preview-palette-1");

  // All 8 layers rendered
  assert.equal(previewA.summary.layers.length, 8);
  for (const layer of previewA.summary.layers) {
    assert.equal(layer.status, "rendered", `expected layer ${layer.name} to be rendered`);
  }

  // pixelSha256 matches decoded raw RGBA
  const decoded = pixels(previewA.png, DEFAULT_LIMITS);
  assert.equal(previewA.pixelSha256, sha256(decoded.rgba));

  // Determinism
  assert.equal(previewA.pixelSha256, previewB.pixelSha256);
  assert.deepEqual(previewA.png, previewB.png);

  // Legend gutter contains non-background glyph/scale pixels
  let gutterDiffs = 0;
  for (let y = 0; y < decoded.height; y++) {
    for (let x = 64; x < decoded.width; x++) {
      const idx = (y * decoded.width + x) * 4;
      if (
        decoded.rgba[idx] !== 16 ||
        decoded.rgba[idx + 1] !== 19 ||
        decoded.rgba[idx + 2] !== 24
      ) {
        gutterDiffs++;
      }
    }
  }
  assert.ok(gutterDiffs > 50, `expected visible legend/scale pixels in gutter, got ${gutterDiffs}`);
});
