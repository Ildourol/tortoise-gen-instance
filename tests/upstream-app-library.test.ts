import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  auditObjectGrounding,
  auditWorldPackGeometry,
  detectDuplicateWmos,
  detectWmoOverlaps,
  fixObjectGrounding,
  type GroundableObject,
  type WmoPlacement,
} from "../src/geometry/map-check.ts";
import {
  computeShorelineDepthBytes,
  cropDryLiquidCells,
  deriveWaterRamp,
  fitSurfacePlane,
  floodFillBasin,
  walkRiverBanks,
  waterRampCovers,
  waterRampHeightAt,
  type WaterGrid,
} from "../src/geometry/water-tools.ts";
import {
  MCSH_BYTE_SIZE,
  MCVT_VERTEX_COUNT,
  alphaToNibble,
  applyLinearGrade,
  bakeTerrainHeightShadows,
  blurHeightGrid,
  carveTerrainHoleMask,
  computeChunkMccv,
  computeChunkNormals145,
  lowResHolesFromHighRes,
  nibbleToAlpha,
  paintRoadVisibleWeight,
  pruneAndDedupeChunkLayers,
  sculptHeightGrid,
} from "../src/compiler/terrain-tools.ts";
import {
  MINTED_PLACEMENT_ID_BASE,
  VANILLA_SPAWN_GUID_MAX,
  VANILLA_U16_MAX,
  canonicalizeAdtIndexSpaces,
  decodeMclqVertexChannel,
  diffAdtSemantic,
  encodeMclqVertexChannel,
  liquidKindOf,
  mintPlacementId,
  packShadowBits64,
  unpackShadowBits64,
  validateVanillaIdRanges,
} from "../src/formats/adt/diff-and-id.ts";
import {
  auditWorldPackContent,
  auditDungeonCompleteness,
  checkVanilla112Compat,
} from "../src/quality/compat-112.ts";

describe("src/geometry/map-check", () => {
  it("audits object grounding across grounded, floating, partly_floating, buried, and skipped props", () => {
    const getGroundZ = (x: number, _y: number): number => (x >= 50 ? 2 : 0);
    const objects: GroundableObject[] = [
      { id: "crate-grounded", model: "world/crate.m2", position: { x: 0, y: 0, z: 0 } },
      { id: "barrel-floating", model: "world/barrel.m2", position: { x: 10, y: 0, z: 1.5 } },
      {
        id: "plank-partly",
        model: "world/plank.m2",
        position: { x: 50, y: 0, z: 2.0 },
        bounds: { min: { x: -2, y: -1, z: 0 }, max: { x: 2, y: 1, z: 1 } },
      },
      { id: "rock-buried", model: "world/rock.m2", position: { x: 20, y: 0, z: -1.0 } },
      { id: "lamp-hanging", model: "world/hanging_lantern.m2", position: { x: 5, y: 0, z: 8 } },
      { id: "fern-plant", model: "world/jungle_fern.m2", position: { x: 6, y: 0, z: 3 } },
    ];

    const findings = auditObjectGrounding(objects, getGroundZ);
    const byId = new Map(findings.map((f) => [f.objectId, f]));

    assert.equal(byId.get("crate-grounded")?.classification, "grounded");
    assert.equal(byId.get("barrel-floating")?.classification, "floating");
    assert.equal(byId.get("barrel-floating")?.suggestedOffsetZ, -1.5);
    assert.equal(byId.get("plank-partly")?.classification, "partly_floating");
    assert.equal(byId.get("rock-buried")?.classification, "buried");
    assert.equal(byId.get("rock-buried")?.suggestedOffsetZ, 1.0);
    assert.equal(byId.get("lamp-hanging")?.classification, "skipped");
    assert.ok(byId.get("lamp-hanging")?.skipReason !== undefined);
    assert.equal(byId.get("fern-plant")?.classification, "skipped");
  });

  it("detects overlapping vs separated WMOs within tolerance", () => {
    const baseBounds = { min: { x: -5, y: -5, z: 0 }, max: { x: 5, y: 5, z: 10 } };
    const overlapping: WmoPlacement[] = [
      { id: "wmo-a", model: "world/wmo/hall.wmo", position: { x: 0, y: 0, z: 0 }, bounds: baseBounds },
      { id: "wmo-b", model: "world/wmo/hall.wmo", position: { x: 8, y: 0, z: 0 }, bounds: baseBounds },
    ];
    const ov = detectWmoOverlaps(overlapping, 0.2);
    assert.equal(ov.length, 1);
    assert.equal(ov[0]?.aId, "wmo-a");
    assert.equal(ov[0]?.bId, "wmo-b");
    assert.ok(Math.abs((ov[0]?.overlapDepth ?? 0) - 2) < 1e-6);
    assert.equal(ov[0]?.usedObb, false);

    const separated: WmoPlacement[] = [
      { id: "wmo-a", model: "world/wmo/hall.wmo", position: { x: 0, y: 0, z: 0 }, bounds: baseBounds },
      { id: "wmo-c", model: "world/wmo/hall.wmo", position: { x: 9.85, y: 0, z: 0 }, bounds: baseBounds },
    ];
    assert.equal(detectWmoOverlaps(separated, 0.2).length, 0);

    const rotated: WmoPlacement[] = [
      {
        id: "wmo-r1",
        model: "world/wmo/tower.wmo",
        position: { x: 0, y: 0, z: 0 },
        rotation: { roll: 0, pitch: 0, yaw: 45 },
        bounds: { min: { x: -4, y: -4, z: 0 }, max: { x: 4, y: 4, z: 10 } },
      },
      {
        id: "wmo-r2",
        model: "world/wmo/tower.wmo",
        position: { x: 6, y: 6, z: 0 },
        bounds: { min: { x: -4, y: -4, z: 0 }, max: { x: 4, y: 4, z: 10 } },
      },
    ];
    const ovRot = detectWmoOverlaps(rotated, 0.2);
    assert.equal(ovRot.length, 1);
    assert.equal(ovRot[0]?.usedObb, true);
  });

  it("detects duplicate WMOs while ignoring moved or rotated placements", () => {
    const bounds = { min: { x: -2, y: -2, z: 0 }, max: { x: 2, y: 2, z: 4 } };
    const wmos: WmoPlacement[] = [
      {
        id: "w1",
        model: "World\\Wmo\\Arch.wmo",
        position: { x: 10, y: 20, z: 5 },
        rotation: { roll: 0, pitch: 0, yaw: 90 },
        bounds,
      },
      {
        id: "w2",
        model: "world/wmo/arch.wmo",
        position: { x: 10.02, y: 20, z: 5 },
        rotation: { roll: 0, pitch: 0, yaw: 90.2 },
        bounds,
      },
      {
        id: "w3",
        model: "world/wmo/arch.wmo",
        position: { x: 10, y: 20, z: 5 },
        rotation: { roll: 0, pitch: 0, yaw: 180 },
        bounds,
      },
      {
        id: "w4",
        model: "world/wmo/arch.wmo",
        position: { x: 25, y: 20, z: 5 },
        rotation: { roll: 0, pitch: 0, yaw: 90 },
        bounds,
      },
    ];

    const dups = detectDuplicateWmos(wmos, 0.05, 0.5);
    assert.equal(dups.length, 1);
    assert.equal(dups[0]?.aId, "w1");
    assert.equal(dups[0]?.bId, "w2");
  });

  it("fixes object grounding in rest, settle, and align modes with tilt clamp", () => {
    const obj: GroundableObject = {
      id: "pillar",
      model: "world/pillar.m2",
      position: { x: 0, y: 0, z: 5 },
      bounds: { min: { x: -1, y: -1, z: -0.5 }, max: { x: 1, y: 1, z: 4 } },
      scale: 2,
    };

    const rest = fixObjectGrounding(obj, 10, "rest");
    // localMinZ * scale = -0.5 * 2 = -1.0 -> targetZ = 10 - (-1) = 11
    assert.equal(rest.object.position.z, 11);
    assert.equal(rest.offsetZ, 6);
    assert.equal(rest.clamped, false);

    const settle = fixObjectGrounding(obj, 10, "settle", undefined, { settleDepth: 0.25 });
    assert.equal(settle.object.position.z, 10.75);
    assert.equal(settle.mode, "settle");

    // Steep normal (~60 deg from vertical) clamped to 25 deg
    const steepNormal = { x: Math.sin((60 * Math.PI) / 180), y: 0, z: Math.cos((60 * Math.PI) / 180) };
    const aligned = fixObjectGrounding(obj, 10, "align", steepNormal, { maxTiltDeg: 25 });
    assert.equal(aligned.object.position.z, 11);
    assert.equal(aligned.clamped, true);
    assert.ok(Math.abs(aligned.tiltDeg - 25) < 1e-6);
    assert.ok(aligned.object.rotation !== undefined);
    assert.ok(Math.abs(aligned.object.rotation.pitch - 25) < 1e-4);
  });

  it("audits world pack geometry rules G2-G14 for clean and failing packs", () => {
    const clean = auditWorldPackGeometry({
      wmos: [
        {
          id: "wmo-1",
          model: "world/wmo/gate.wmo",
          position: { x: 0, y: 0, z: 0 },
          bounds: { min: { x: -5, y: -5, z: 0 }, max: { x: 5, y: 5, z: 10 } },
        },
        {
          id: "wmo-2",
          model: "world/wmo/hut.wmo",
          position: { x: 40, y: 0, z: 0 },
          bounds: { min: { x: -5, y: -5, z: 0 }, max: { x: 5, y: 5, z: 6 } },
        },
      ],
      objects: [{ id: "crate-1", model: "world/crate.m2", position: { x: 20, y: 0, z: 0 } }],
      spawns: [{ id: "sp-1", position: { x: 15, y: 0, z: 0 } }],
      patrolWaypoints: [
        { pathId: "p1", index: 0, position: { x: 15, y: 0, z: 0 } },
        { pathId: "p1", index: 1, position: { x: 25, y: 0, z: 0 } },
      ],
      chunkSeams: [{ id: "seam-1", heightsA: [0, 1, 2], heightsB: [0, 1, 2] }],
      terrainHoles: [{ id: "hole-1", position: { x: 0, y: 0, z: 0 }, size: 4 }],
      getGroundZ: () => 0,
    });

    assert.equal(clean.passed, true);
    assert.equal(clean.summary.errorCount, 0);
    assert.equal(clean.rules.length, 13);

    const failing = auditWorldPackGeometry({
      wmos: [
        {
          id: "wmo-a",
          model: "world/wmo/keep.wmo",
          position: { x: 0, y: 0, z: 0 },
          scale: 20,
          bounds: { min: { x: 5, y: -5, z: 0 }, max: { x: -5, y: 5, z: 10 } },
        },
        {
          id: "wmo-b",
          model: "world/wmo/keep.wmo",
          position: { x: 0, y: 0, z: 0 },
          bounds: { min: { x: -5, y: -5, z: 0 }, max: { x: 5, y: 5, z: 10 } },
        },
      ],
      objects: [
        { id: "bad-obj", model: "world/vase.m2", position: { x: 0, y: 0, z: 5 } },
        { id: "nan-obj", model: "world/box.m2", position: { x: Number.NaN, y: 0, z: 0 } },
      ],
      spawns: [{ id: "bad-sp", position: { x: 0, y: 0, z: 5 } }],
      patrolWaypoints: [
        { pathId: "p2", index: 0, position: { x: 10, y: 0, z: 0 } },
        { pathId: "p2", index: 1, position: { x: 10, y: 0, z: 0 } },
        { pathId: "p2", index: 2, position: { x: 12, y: 0, z: 4 } },
      ],
      chunkSeams: [{ id: "seam-bad", heightsA: [0, 1], heightsB: [0, 2] }],
      terrainHoles: [{ id: "hole-open", position: { x: 200, y: 200, z: 0 }, size: 4 }],
      getGroundZ: () => 0,
    });

    assert.equal(failing.passed, false);
    const failedRuleIds = new Set(failing.rules.filter((r) => r.status === "fail").map((r) => r.ruleId));
    assert.ok(failedRuleIds.has("G5"));
    assert.ok(failedRuleIds.has("G6"));
    assert.ok(failedRuleIds.has("G7"));
    assert.ok(failedRuleIds.has("G8"));
    assert.ok(failedRuleIds.has("G9"));
    assert.ok(failedRuleIds.has("G10"));
    assert.ok(failedRuleIds.has("G14"));

    const codes = new Set(failing.findings.map((f) => f.code));
    assert.ok(codes.has("WMO_DUPLICATE"));
    assert.ok(codes.has("WMO_SCALE_OUT_OF_RANGE"));
    assert.ok(codes.has("PATROL_DUPLICATE_WAYPOINT"));
    assert.ok(codes.has("SPAWN_INSIDE_WMO"));
  });
});

describe("src/geometry/water-tools", () => {
  function makeGrid(width: number, height: number, fillValue: number): {
    minHeights: Float64Array;
    maxHeights: Float64Array;
  } {
    const n = width * height;
    const minHeights = new Float64Array(n).fill(fillValue);
    const maxHeights = new Float64Array(n).fill(fillValue);
    return { minHeights, maxHeights };
  }

  it("flood-fills contained basins and refuses dry seeds and unbounded basins", () => {
    const w = 5;
    const h = 5;
    const { minHeights, maxHeights } = makeGrid(w, h, 10);
    // Carve a 3x3 basin surrounded by dry rim (height 10)
    for (let y = 1; y <= 3; y++) {
      for (let x = 1; x <= 3; x++) {
        minHeights[y * w + x] = 0;
        maxHeights[y * w + x] = 1;
      }
    }
    const basinGrid: WaterGrid = { width: w, height: h, minHeights, maxHeights };

    const ok = floodFillBasin(basinGrid, { x: 2, y: 2 }, { level: 5 });
    assert.equal(ok.status, "ok");
    assert.equal(ok.cellCount, 9);
    assert.equal(ok.boundaryHit, false);

    const dry = floodFillBasin(basinGrid, { x: 0, y: 0 }, { level: 5 });
    assert.equal(dry.status, "dry-seed");
    assert.equal(dry.cellCount, 0);

    const open = makeGrid(5, 5, 0);
    const unbounded = floodFillBasin(
      { width: 5, height: 5, minHeights: open.minHeights, maxHeights: open.maxHeights },
      { x: 2, y: 2 },
      { level: 5 },
    );
    assert.equal(unbounded.status, "unbounded");
    assert.equal(unbounded.boundaryHit, true);
  });

  it("walks river banks perpendicularly and reports unbounded channels", () => {
    const w = 9;
    const h = 5;
    const { minHeights, maxHeights } = makeGrid(w, h, 0);
    // Dry banks at y=0 and y=4
    for (let x = 0; x < w; x++) {
      minHeights[x] = 10;
      maxHeights[x] = 10;
      minHeights[4 * w + x] = 10;
      maxHeights[4 * w + x] = 10;
    }
    const riverGrid: WaterGrid = { width: w, height: h, minHeights, maxHeights };
    const found = walkRiverBanks(riverGrid, { x: 4.5, y: 2.5 }, { x: 1, y: 0 }, 5, 10);
    assert.equal(found.status, "ok");
    assert.deepEqual(found.leftBank, { x: 4, y: 4 });
    assert.deepEqual(found.rightBank, { x: 4, y: 0 });
    assert.equal(found.widthCells, 4);

    const open = makeGrid(9, 5, 0);
    const unbounded = walkRiverBanks(
      { width: 9, height: 5, minHeights: open.minHeights, maxHeights: open.maxHeights },
      { x: 4.5, y: 2.5 },
      { x: 1, y: 0 },
      5,
      10,
    );
    assert.equal(unbounded.status, "unbounded");
  });

  it("derives exact-endpoint water ramps and checks coverage", () => {
    const ramp = deriveWaterRamp({ x: 0, y: 0, z: 10 }, { x: 100, y: 0, z: 2 }, 5);
    assert.equal(waterRampHeightAt(ramp, 0, 0), 10);
    assert.equal(waterRampHeightAt(ramp, 100, 0), 2);
    assert.equal(waterRampHeightAt(ramp, -50, 0), 10);
    assert.equal(waterRampHeightAt(ramp, 150, 0), 2);
    assert.ok(Math.abs(waterRampHeightAt(ramp, 50, 3) - 6) < 1e-9);

    assert.equal(waterRampCovers(ramp, 50, 4), true);
    assert.equal(waterRampCovers(ramp, 50, 6), false);
    assert.equal(waterRampCovers(ramp, -1, 0), false);
  });

  it("fits planar surfaces and falls back to flat for fewer than 3 samples", () => {
    const samples = [
      { x: 0, y: 0, z: 1 },
      { x: 10, y: 0, z: 3 },
      { x: 0, y: 10, z: 6 },
      { x: 10, y: 10, z: 8 },
    ];
    const fit = fitSurfacePlane(samples);
    assert.equal(fit.flat, false);
    assert.ok(Math.abs(fit.dzdx - 0.2) < 1e-9);
    assert.ok(Math.abs(fit.dzdy - 0.5) < 1e-9);
    assert.ok(fit.normal.z > 0);

    const flat = fitSurfacePlane([
      { x: 0, y: 0, z: 5 },
      { x: 2, y: 2, z: 7 },
    ]);
    assert.equal(flat.flat, true);
    assert.equal(flat.reason, "insufficient-samples");
    assert.deepEqual(flat.normal, { x: 0, y: 0, z: 1 });
  });

  it("crops dry liquid cells and computes non-constant shoreline depth bytes", () => {
    const heights81 = new Float64Array(81).fill(0);
    // Raise top-left corner (row 0..1, col 0..1) above level 5
    heights81[0] = 8;
    heights81[1] = 8;
    heights81[9] = 8;
    heights81[10] = 8;
    // Create a slope across row 4 from dry (6) to deep (0)
    for (let c = 0; c < 9; c++) {
      heights81[4 * 9 + c] = 6 - c;
    }

    const cropped = cropDryLiquidCells(heights81, 5, 0x3n);
    assert.equal(cropped.clearedCount, 1); // bit 0 cleared
    assert.equal(cropped.remainingCount, 1); // bit 1 kept
    assert.equal(cropped.wetMask64, 0x2n);

    const depths = computeShorelineDepthBytes(heights81, 5, 4);
    assert.equal(depths.length, 81);
    assert.equal(depths[4 * 9 + 0], 0); // z=6 > level 5
    assert.equal(depths[4 * 9 + 1], 0); // z=5 == level 5
    assert.equal(depths[4 * 9 + 3], 128); // depth 2 / 4 = 0.5 -> 128
    assert.equal(depths[4 * 9 + 5], 255); // depth 4 / 4 = 1.0 -> 255
    assert.notEqual(new Set(depths).size, 1);
  });
});

describe("src/compiler/terrain-tools", () => {
  it("quantizes alpha to nibble on nearest lattice (v+8)/17", () => {
    assert.equal(alphaToNibble(0), 0);
    assert.equal(alphaToNibble(8), 0);
    assert.equal(alphaToNibble(9), 1);
    assert.equal(alphaToNibble(16), 1);
    assert.equal(alphaToNibble(255), 15);
    assert.equal(nibbleToAlpha(0), 0);
    assert.equal(nibbleToAlpha(1), 17);
    assert.equal(nibbleToAlpha(15), 255);
  });

  it("computes 145x3 normalized +Z hemisphere chunk normals", () => {
    const heights = new Float64Array(MCVT_VERTEX_COUNT);
    for (let i = 0; i < heights.length; i++) {
      heights[i] = Math.sin(i * 0.2) * 3;
    }
    const normals = computeChunkNormals145(heights);
    assert.equal(normals.length, MCVT_VERTEX_COUNT * 3);
    for (let i = 0; i < MCVT_VERTEX_COUNT; i++) {
      const nx = normals[i * 3]!;
      const ny = normals[i * 3 + 1]!;
      const nz = normals[i * 3 + 2]!;
      const len = Math.hypot(nx, ny, nz);
      assert.ok(Math.abs(len - 1) < 1e-4, `normal ${i} length=${len}`);
      assert.ok(nz > 0, `normal ${i} nz=${nz}`);
    }
  });

  it("applies linear grade, sculpting, and blurring without mutating input", () => {
    const gridW = 9;
    const gridH = 9;
    const flat = new Float64Array(gridW * gridH).fill(0);

    const graded = applyLinearGrade(flat, gridW, gridH, 1, {
      x0: 0,
      y0: 4,
      x1: 8,
      y1: 4,
      z0: 0,
      z1: 10,
      halfWidth: 1,
      blendWidth: 1,
    });
    assert.equal(flat[4 * gridW + 8], 0);
    assert.ok(Math.abs((graded[4 * gridW + 8] ?? 0) - 10) < 1e-9);
    assert.ok((graded[4 * gridW + 4] ?? 0) > 4 && (graded[4 * gridW + 4] ?? 0) < 6);

    const raised = sculptHeightGrid(flat, gridW, gridH, {
      kind: "raise",
      cx: 4,
      cy: 4,
      radius: 3,
      strength: 5,
      falloff: "smooth",
    });
    assert.ok((raised[4 * gridW + 4] ?? 0) > 4.9);
    assert.equal(raised[0], 0);

    const blurred = blurHeightGrid(raised, gridW, gridH, 1, 2);
    assert.ok((blurred[4 * gridW + 4] ?? 0) < (raised[4 * gridW + 4] ?? 0));
    assert.ok((blurred[4 * gridW + 3] ?? 0) > 0);
  });

  it("carves low-res hole masks and downsamples high-res uint64 hole masks", () => {
    const mask = carveTerrainHoleMask(
      { minX: 0, minY: 0, maxX: 40, maxY: 40 },
      [{ minX: 1, minY: 1, maxX: 9, maxY: 9 }],
    );
    assert.equal(mask, 0x0001);

    const lowFromHigh = lowResHolesFromHighRes(1n << 0n | 1n << 63n);
    assert.equal(lowFromHigh, (1 << 0) | (1 << 15));
  });

  it("bakes deterministic 512-byte MCSH height shadows", () => {
    const heights = new Float64Array(MCVT_VERTEX_COUNT).fill(0);
    // Raise a ridge so a shadow is cast
    heights[0] = 20;
    heights[1] = 20;
    heights[9] = 20;
    const s1 = bakeTerrainHeightShadows(heights);
    const s2 = bakeTerrainHeightShadows(heights);
    assert.equal(s1.byteLength, MCSH_BYTE_SIZE);
    assert.deepEqual(s1, s2);
  });

  it("computes 145x4 MCCV colors, dedupes/caps layers to 4, and blends visible road weight", () => {
    const heights = new Float64Array(MCVT_VERTEX_COUNT).fill(0);
    const normals = computeChunkNormals145(heights);
    const mccv = computeChunkMccv(normals, heights);
    assert.equal(mccv.byteLength, MCVT_VERTEX_COUNT * 4);
    assert.ok(mccv[0]! > 0 && mccv[3] === 0x7f);

    const layers = pruneAndDedupeChunkLayers([
      { texture: "tileset/base.blp" },
      { texture: "tileset\\road.blp", alpha: new Uint8Array([100, 0]) },
      { texture: "tileset/road.blp", alpha: new Uint8Array([50, 200]) },
      { texture: "tileset/empty.blp", alpha: new Uint8Array([0, 0]) },
      { texture: "tileset/grass.blp", alpha: new Uint8Array([255, 255]) },
      { texture: "tileset/rock.blp", alpha: new Uint8Array([200, 200]) },
      { texture: "tileset/sand.blp", alpha: new Uint8Array([10, 10]) },
    ]);
    assert.equal(layers.length, 4);
    assert.equal(layers[0]?.texture, "tileset/base.blp");
    const road = layers.find((l) => l.texture.toLowerCase().includes("road"));
    assert.ok(road?.alpha !== undefined);
    assert.equal(road.alpha[0], 100);
    assert.equal(road.alpha[1], 200);
    assert.ok(!layers.some((l) => l.texture.includes("empty")));

    assert.equal(paintRoadVisibleWeight(0, 0), 0);
    assert.equal(paintRoadVisibleWeight(100, 0), 100);
    assert.ok(paintRoadVisibleWeight(0, 1) === 255);
    assert.ok(paintRoadVisibleWeight(50, 0.5, 0.4) > 50);
  });
});

describe("src/formats/adt/diff-and-id", () => {
  it("canonicalizes ADT index spaces and detects semantic equality across swapped indices", () => {
    const a = {
      textures: ["Tileset\\B.blp", "Tileset/A.blp"],
      models: ["World\\M2.m2", "world/m1.m2"],
      wmos: ["World/W2.wmo", "world/w1.wmo"],
      textureRefs: [0, 1],
      mddfRefs: [0, 1],
      modfRefs: [1, 0],
    };
    const b = {
      textures: ["tileset/a.blp", "tileset/b.blp"],
      models: ["world/m1.m2", "world/m2.m2"],
      wmos: ["world/w1.wmo", "world/w2.wmo"],
      textureRefs: [1, 0],
      mddfRefs: [1, 0],
      modfRefs: [0, 1],
    };

    const canon = canonicalizeAdtIndexSpaces(a);
    assert.deepEqual(canon.textures, ["tileset/a.blp", "tileset/b.blp"]);
    assert.deepEqual(canon.textureRefs, [1, 0]);

    const diffEq = diffAdtSemantic(a, b);
    assert.equal(diffEq.equal, true);

    const diffChanged = diffAdtSemantic(a, { ...b, models: ["world/m1.m2", "world/m3.m2"] });
    assert.equal(diffChanged.equal, false);
    assert.deepEqual(diffChanged.models.added, ["world/m3.m2"]);
    assert.deepEqual(diffChanged.models.removed, ["world/m2.m2"]);
  });

  it("mints placement IDs >= 0x1000_0000", () => {
    assert.equal(mintPlacementId([]), MINTED_PLACEMENT_ID_BASE);
    assert.equal(
      mintPlacementId([100, MINTED_PLACEMENT_ID_BASE, MINTED_PLACEMENT_ID_BASE + 1]),
      MINTED_PLACEMENT_ID_BASE + 2,
    );
  });

  it("validates Vanilla 1.12.1 ID ceilings for spawn GUID, gossip menu, and spell ID", () => {
    const clean = validateVanillaIdRanges({
      spawnGuids: [1, VANILLA_SPAWN_GUID_MAX],
      gossipMenuIds: [0, VANILLA_U16_MAX],
      spellIds: [1, VANILLA_U16_MAX],
    });
    assert.equal(clean.ok, true);

    const bad = validateVanillaIdRanges({
      spawnGuids: [VANILLA_SPAWN_GUID_MAX + 1],
      gossipMenuIds: [VANILLA_U16_MAX + 1],
      spellIds: [VANILLA_U16_MAX + 1],
    });
    assert.equal(bad.ok, false);
    const categories = new Set(bad.issues.map((i) => i.category));
    assert.ok(categories.has("spawnGuid"));
    assert.ok(categories.has("gossipMenuId"));
    assert.ok(categories.has("spellId"));
  });

  it("maps liquid kinds and round-trips MCLQ vertex channel depth vs UV union", () => {
    assert.equal(liquidKindOf(0), 0);
    assert.equal(liquidKindOf(1), 1);
    assert.equal(liquidKindOf(2), 2);
    assert.equal(liquidKindOf(3), 3);
    assert.equal(liquidKindOf(15), 2); // green lava uses magma/UV channel

    const waterWord = encodeMclqVertexChannel(
      { mode: "depth", depth: 0x42, flow0Pct: 0x10, flow1Pct: 0x20, filler: 0x05 },
      liquidKindOf(0),
    );
    const decodedWater = decodeMclqVertexChannel(waterWord, liquidKindOf(0));
    assert.deepEqual(decodedWater, {
      mode: "depth",
      depth: 0x42,
      flow0Pct: 0x10,
      flow1Pct: 0x20,
      filler: 0x05,
    });

    const lavaWord = encodeMclqVertexChannel(
      { mode: "uv", s: 0x1234, t: 0xabcd },
      liquidKindOf(15),
    );
    const decodedLava = decodeMclqVertexChannel(lavaWord, liquidKindOf(15));
    assert.deepEqual(decodedLava, { mode: "uv", s: 0x1234, t: 0xabcd });
  });

  it("round-trips 64x64 MCSH shadow bits between 4096-byte grid and 512-byte bitfield", () => {
    const grid = new Uint8Array(4096);
    grid[0] = 1;
    grid[7] = 1;
    grid[64 * 13 + 42] = 1;
    grid[4095] = 1;
    const packed = packShadowBits64(grid);
    assert.equal(packed.byteLength, 512);
    const unpacked = unpackShadowBits64(packed);
    assert.deepEqual(unpacked, grid);
  });
});

describe("src/quality/compat-112", () => {
  it("passes a clean Vanilla 1.12.1 bundle and catches MODF 0x3E !== 0 and missing 0x8000", () => {
    const clean = checkVanilla112Compat({
      referencedModels: ["world/crate.m2"],
      availableModels: ["World\\Crate.m2"],
      knownAreaIds: [100],
      chunks: [{ index: 0, areaId: 100, holesMode: "low-res", hasPackedMcal: true, mcnkFlags: 0x8000 }],
      modfEntries: [{ uniqueId: 1, unused0x3E: 0 }],
      liquidIds: [0, 2, 15],
      hasMh2o: false,
    });
    assert.equal(clean.ok, true);
    assert.equal(clean.errorCount, 0);
    assert.equal(clean.warningCount, 0);

    const bad = checkVanilla112Compat({
      referencedModels: ["world/missing.m2"],
      availableModels: ["world/crate.m2"],
      knownAreaIds: [100],
      chunks: [
        {
          index: 1,
          areaId: 999,
          holesMode: "high-res",
          hasPackedMcal: true,
          mcnkFlags: 0,
        },
      ],
      modfEntries: [{ uniqueId: 42, unused0x3E: 1024 }],
      hasMh2o: true,
    });
    assert.equal(bad.ok, false);
    const codes = new Set(bad.findings.map((f) => f.code));
    assert.ok(codes.has("COMPAT_MISSING_MODEL"));
    assert.ok(codes.has("COMPAT_HIGH_RES_HOLES"));
    assert.ok(codes.has("COMPAT_UNKNOWN_AREA_ID"));
    assert.ok(codes.has("COMPAT_UNSUPPORTED_LIQUID"));
    assert.ok(codes.has("COMPAT_MODF_0X3E_NONZERO"));
    assert.ok(codes.has("COMPAT_MCAL_MISSING_0X8000"));

    const emptyMcrf = checkVanilla112Compat({
      mddfCount: 18,
      modfCount: 4,
      totalMcrfDoodadRefs: 0,
      totalMcrfWmoRefs: 0,
    });
    assert.equal(emptyMcrf.ok, false);
    assert.equal(emptyMcrf.errorCount, 2);
    assert.ok(emptyMcrf.findings.every((f) => f.code === "COMPAT_EMPTY_MCRF_REFS"));
  });

  it("audits enclosed dungeon completeness and rejects empty/holey/green builds", () => {
    const complete = auditDungeonCompleteness({
      mddfCount: 219,
      modfCount: 15,
      totalMcrfDoodadRefs: 866,
      totalMcrfWmoRefs: 291,
      wallCount: 48,
      holesCount: 0,
      missingAssetCount: 0,
      hasUnboundedMcal: false,
      playtestWalkVerified: false,
      playtestFallingDetected: false,
    });
    assert.equal(complete.ok, true);
    assert.equal(complete.errorCount, 0);
    assert.equal(complete.warningCount, 1);
    assert.equal(complete.findings[0]?.code, "DUNGEON_PLAYTEST_PENDING");

    const broken = auditDungeonCompleteness({
      mddfCount: 18,
      modfCount: 4,
      totalMcrfDoodadRefs: 0,
      totalMcrfWmoRefs: 0,
      wallCount: 0,
      holesCount: 12,
      missingAssetCount: 1,
      hasUnboundedMcal: true,
      playtestFallingDetected: true,
    });
    assert.equal(broken.ok, false);
    const brokenCodes = new Set(broken.findings.map((f) => f.code));
    assert.ok(brokenCodes.has("DUNGEON_MISSING_ASSETS"));
    assert.ok(brokenCodes.has("DUNGEON_TERRAIN_HOLES"));
    assert.ok(brokenCodes.has("DUNGEON_EMPTY_MCRF"));
    assert.ok(brokenCodes.has("DUNGEON_SPARSE_DOODADS"));
    assert.ok(brokenCodes.has("DUNGEON_SPARSE_WMOS"));
    assert.ok(brokenCodes.has("DUNGEON_SPARSE_WALLS"));
    assert.ok(brokenCodes.has("DUNGEON_UNBOUNDED_MCAL"));
    assert.ok(brokenCodes.has("DUNGEON_PLAYTEST_FALLING"));
  });

  it("checks perimeter and gate collision independently of the placement counts", () => {
    const input = {
      mddfCount: 100,
      modfCount: 8,
      totalMcrfDoodadRefs: 140,
      totalMcrfWmoRefs: 14,
      wallCount: 24,
      holesCount: 0,
      missingAssetCount: 0,
    };
    const wallCollision = {
      perimeterProbeCount: 40,
      blockedPerimeterProbeCount: 40,
      gateProbeCount: 6,
      clearGateProbeCount: 6,
    };
    assert.equal(auditDungeonCompleteness({ ...input, wallCollision }).ok, true);

    const broken = auditDungeonCompleteness({
      ...input,
      wallCollision: { ...wallCollision, blockedPerimeterProbeCount: 0, clearGateProbeCount: 5 },
    });
    assert.equal(broken.ok, false);
    assert.deepEqual(broken.findings.map(({ code }) => code), [
      "DUNGEON_WALL_COLLISION_GAPS", "DUNGEON_GATE_COLLISION_BLOCKED",
    ]);

    for (const invalid of [
      { ...wallCollision, gateProbeCount: 0, clearGateProbeCount: 0 },
      { ...wallCollision, blockedPerimeterProbeCount: 41 },
      { ...wallCollision, perimeterProbeCount: Number.NaN },
    ]) {
      const report = auditDungeonCompleteness({ ...input, wallCollision: invalid });
      assert.equal(report.ok, false);
      assert.deepEqual(report.findings.map(({ code }) => code), ["DUNGEON_WALL_COLLISION_EVIDENCE_INVALID"]);
    }
  });

  it("audits world-pack C1-C16 referential integrity for clean and broken bundles", () => {
    const clean = auditWorldPackContent({
      creatureTemplates: [{ entry: 1000, lootId: 1000, gossipMenuId: 500, spellIds: [133] }],
      creatureSpawns: [{ guid: 1, entry: 1000, mapId: 900, areaId: 4000 }],
      gossipMenus: [{ entry: 500 }, { entry: 501 }],
      gossipMenuOptions: [{ menuId: 500, id: 0, actionMenuId: 501 }],
      lootTemplates: [{ lootId: 1000, itemId: 1234, chance: 25 }],
      questTemplates: [{ entry: 9000, itemIds: [1234] }],
      questRelations: [{ creatureEntry: 1000, questId: 9000 }],
      eventAiScripts: [{ id: 1, creatureId: 1000, textIds: [-100001], castSpellIds: [133] }],
      eventAiTextIds: [-100001],
      knownMapIds: [900],
      knownAreaIds: [4000],
      knownItemIds: [1234],
      knownSpellIds: [133],
    });
    assert.equal(clean.ok, true);
    assert.equal(clean.checks.length, 16);
    assert.equal(clean.errorCount, 0);

    const broken = auditWorldPackContent({
      creatureTemplates: [
        { entry: 1000, lootId: 9999, gossipMenuId: 70000, spellIds: [70000] },
      ],
      creatureSpawns: [
        { guid: VANILLA_SPAWN_GUID_MAX + 5, entry: 8888, mapId: 999, areaId: 888 },
      ],
      gossipMenus: [{ entry: 500 }],
      gossipMenuOptions: [{ menuId: 555, id: 0, actionMenuId: 556 }],
      lootTemplates: [{ lootId: 1000, itemId: 0, chance: 150 }],
      questTemplates: [
        { entry: 9000, itemIds: [4444] },
        { entry: 9000 },
      ],
      questRelations: [{ creatureEntry: 7777, questId: 6666 }],
      eventAiScripts: [{ id: 2, creatureId: 7777, textIds: [-999], castSpellIds: [70000] }],
      eventAiTextIds: [],
      knownMapIds: [900],
      knownAreaIds: [4000],
      knownItemIds: [1234],
      knownSpellIds: [133],
    });
    assert.equal(broken.ok, false);
    const failedChecks = new Set(broken.checks.filter((c) => !c.ok).map((c) => c.checkId));
    for (const id of [
      "C1",
      "C2",
      "C3",
      "C4",
      "C5",
      "C6",
      "C7",
      "C8",
      "C9",
      "C10",
      "C11",
      "C12",
      "C13",
      "C14",
      "C16",
    ] as const) {
      assert.ok(failedChecks.has(id), `Expected check ${id} to fail`);
    }
    // C15 is warning severity
    assert.ok(broken.findings.some((f) => f.checkId === "C15"));
  });
});
