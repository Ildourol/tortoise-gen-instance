import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateHeightfield,
  sampleHeightfieldStats,
  seatPlacementsOnHeightfield,
  sandstoneRiverCityHeightfield,
} from "../src/geometry/heightfield.ts";
import {
  extractAdtAssetPools,
  normalizeAssetPath,
  verifyAdtAssetRefs,
} from "../src/assets/verify-mpq.ts";
import {
  buildAuditLoopReport,
  diffAuditPasses,
  renderHeightfieldSvg,
} from "../src/v42/audit-loop.ts";

function makeChunk(tag: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  out[0] = tag.charCodeAt(3);
  out[1] = tag.charCodeAt(2);
  out[2] = tag.charCodeAt(1);
  out[3] = tag.charCodeAt(0);
  new DataView(out.buffer).setUint32(4, payload.byteLength, true);
  out.set(payload, 8);
  return out;
}

function encodePool(items: string[]): Uint8Array {
  const enc = new TextEncoder();
  const bytes = items.map((s) => enc.encode(s + "\0"));
  const total = bytes.reduce((acc, b) => acc + b.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const b of bytes) {
    out.set(b, pos);
    pos += b.byteLength;
  }
  return out;
}

describe("heightfield module", () => {
  it("evaluates non-flat multi-tier sandstone river-city terrain", () => {
    const hf = sandstoneRiverCityHeightfield();
    const entranceZ = evaluateHeightfield(hf, -452, -266);
    const courtyardZ = evaluateHeightfield(hf, -406, -266);
    const oasisZ = evaluateHeightfield(hf, -268, -358);
    const sanctumZ = evaluateHeightfield(hf, -108, -266);

    assert.ok(entranceZ > courtyardZ, `expected entrance (${entranceZ}) > courtyard (${courtyardZ})`);
    assert.ok(oasisZ < (hf.waterLevel ?? 99), `expected oasis (${oasisZ}) < waterLevel`);
    assert.ok(sanctumZ >= 15.5, `expected sanctum (${sanctumZ}) >= 15.5`);

    const stats = sampleHeightfieldStats(hf, { minX: -480, maxX: -70, minY: -400, maxY: -190 }, 24);
    assert.equal(stats.isFlat, false);
    assert.ok(stats.spanZ >= 8.0, `expected spanZ >= 8, got ${stats.spanZ}`);
  });

  it("seats placements deterministically onto heightfield", () => {
    const hf = sandstoneRiverCityHeightfield();
    const seated = seatPlacementsOnHeightfield(hf, [
      { id: "hadan", wx: -442, wy: -262 },
      { id: "siamat", wx: -108, wy: -266, zOffset: 0.2 },
    ]);
    assert.equal(seated.length, 2);
    assert.ok(seated[1]!.wz > seated[0]!.wz);
    assert.equal(seated[1]!.wz, evaluateHeightfield(hf, -108, -266) + 0.2);
  });
});

describe("ADT asset-ref verifier", () => {
  it("normalizes slashes and casing", () => {
    assert.equal(
      normalizeAssetPath("World/Kalimdor//Silithus/QuirajWall01.M2"),
      "world\\kalimdor\\silithus\\quirajwall01.m2",
    );
  });

  it("detects missing and duplicate paths in MTEX/MMDX/MWMO", () => {
    const mtex = makeChunk("MTEX", encodePool(["Tileset\\Tanaris\\TanarisSandBase01.blp"]));
    const mmdx = makeChunk("MMDX", encodePool([
      "World\\Kalimdor\\Silithus\\PassiveDoodads\\QuirajRuins\\QuirajWall01.m2",
      "World\\Kalimdor\\Silithus\\PassiveDoodads\\QuirajWall\\QuirajWall01.m2",
    ]));
    const mwmo = makeChunk("MWMO", encodePool(["World\\wmo\\Kalimdor\\CollidableDoodads\\Silithus\\QuirajTower01.wmo"]));
    const adt = new Uint8Array(mtex.byteLength + mmdx.byteLength + mwmo.byteLength);
    adt.set(mtex, 0);
    adt.set(mmdx, mtex.byteLength);
    adt.set(mwmo, mtex.byteLength + mmdx.byteLength);

    const pools = extractAdtAssetPools(adt);
    assert.equal(pools.MMDX.length, 2);

    const report = verifyAdtAssetRefs(adt, [
      "tileset/tanaris/tanarissandbase01.blp",
      "world/kalimdor/silithus/passivedoodads/quirajruins/quirajwall01.m2",
      "world/wmo/kalimdor/collidabledoodads/silithus/quirajtower01.wmo",
    ]);
    assert.equal(report.ok, false);
    assert.equal(report.totalRefs, 4);
    assert.equal(report.verifiedCount, 3);
    assert.equal(report.missingCount, 1);
    assert.equal(report.byChunk.MMDX.missing, 1);
    assert.equal(report.issues[0]?.reason, "missing");
  });
});

describe("audit loop & elevation heatmap SVG", () => {
  it("computes multi-pass deltas and flags regressions", () => {
    const report = buildAuditLoopReport([
      { pass: 1, label: "v6.1", timestamp: "2026-12-30T18:00:00Z", adtErrors: 0, missingAssets: 0, doodadCount: 187, wmoCount: 20, spawnCount: 18, bossLootRows: 0, minZ: 7.0, maxZ: 13.5 },
      { pass: 2, label: "v7", timestamp: "2026-12-30T18:20:00Z", adtErrors: 0, missingAssets: 0, doodadCount: 243, wmoCount: 20, spawnCount: 36, bossLootRows: 25, minZ: 6.4, maxZ: 16.0 },
    ]);
    assert.equal(report.totalPasses, 2);
    assert.equal(report.latestOk, true);
    assert.equal(report.deltas[0]?.doodadDelta, 56);
    assert.equal(report.deltas[0]?.spawnDelta, 18);
    assert.equal(report.deltas[0]?.bossLootDelta, 25);
    assert.deepEqual(report.deltas[0]?.regressions, []);

    const bad = diffAuditPasses(report.snapshots[1]!, {
      pass: 3, label: "flat-broken", timestamp: "2026-12-30T18:30:00Z", adtErrors: 2, missingAssets: 1, doodadCount: 100, wmoCount: 10, spawnCount: 18, bossLootRows: 0, minZ: 10.0, maxZ: 10.0,
    });
    assert.equal(bad.regressions.length, 4);
  });

  it("renders valid SVG elevation heatmap with markers and walk path", () => {
    const svg = renderHeightfieldSvg(
      sandstoneRiverCityHeightfield(),
      { minX: -480, maxX: -70, minY: -400, maxY: -190 },
      {
        title: "Sandstone River-City Heightfield",
        gridStep: 10,
        cellPx: 8,
        markers: [
          { wx: -442, wy: -262, label: "Captain Hadan", color: "#47d147" },
          { wx: -108, wy: -266, label: "Siamat", color: "#ff3333" },
        ],
        walkPath: [[-442, -262], [-370, -266], [-210, -240], [-108, -266]],
      },
    );
    assert.ok(svg.startsWith("<svg "));
    assert.ok(svg.endsWith("</svg>"));
    assert.ok(svg.includes("Captain Hadan"));
    assert.ok(svg.includes("polyline"));
    assert.ok(svg.includes("#1f6f8b")); // liquid water tint present
  });
});
