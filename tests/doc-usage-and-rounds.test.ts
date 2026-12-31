import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decorateRooms, decorateWarnings } from "../src/compiler/decorate.ts";
import type { Id } from "../src/core/types.ts";
import {
  bakeTerrainHeightShadows,
  CHUNK_SIZE_DEFAULT,
  computeChunkNormals145,
  MCSH_BYTE_SIZE,
  MCVT_VERTEX_COUNT,
} from "../src/compiler/terrain-tools.ts";
import {
  validateVanillaIdRanges,
  VANILLA_SPAWN_GUID_MAX,
  VANILLA_U16_MAX,
} from "../src/formats/adt/diff-and-id.ts";
import {
  evaluateHeightfield,
  type HeightfieldSpec,
  sampleHeightfieldStats,
  seatPlacementsOnHeightfield,
  sandstoneRiverCityHeightfield,
} from "../src/geometry/heightfield.ts";
import {
  auditObjectGrounding,
  detectDuplicateWmos,
  type GroundableObject,
  type WmoPlacement,
} from "../src/geometry/map-check.ts";
import { computeShorelineDepthBytes } from "../src/geometry/water-tools.ts";
import { checkVanilla112Compat } from "../src/quality/compat-112.ts";
import {
  buildDocUsageSummary,
  computeDocHashes,
  DEFAULT_DOC_REQUIREMENTS,
  DOC_CHECK_STAGES,
  type DocCheckStage,
  type DocConsultationRecord,
  verifyDocUsage,
} from "../src/workflow/doc-usage-verifier.ts";

/**
 * Contrasting Dwarven industrial dungeon heightfield (multi-tier foundry pit,
 * upper forge terrace, and cooling lava/water trench).
 */
function dwarvenFoundryHeightfield(): HeightfieldSpec {
  return {
    id: "ironforge-underfoundry-test",
    baseZ: 24.0,
    waterLevel: 19.5,
    zones: [
      {
        id: "entry-lift-landing",
        kind: "rect-plateau",
        centerX: -120,
        centerY: 0,
        innerRadiusX: 14,
        outerRadiusX: 24,
        innerRadiusY: 20,
        outerRadiusY: 30,
        deltaZ: 4.5,
      },
      {
        id: "slag-basin",
        kind: "basin",
        centerX: -60,
        centerY: 0,
        innerRadiusX: 18,
        outerRadiusX: 30,
        deltaZ: -7.5,
      },
      {
        id: "anvil-channel",
        kind: "channel",
        centerX: -20,
        centerY: 0,
        innerRadiusX: 4,
        outerRadiusX: 8,
        innerRadiusY: 20,
        outerRadiusY: 28,
        deltaZ: -3.0,
      },
      {
        id: "overseer-dais",
        kind: "plateau",
        centerX: 40,
        centerY: 0,
        innerRadiusX: 14,
        outerRadiusX: 24,
        deltaZ: 5.5,
      },
    ],
  };
}

/**
 * Samples an interleaved 145-vertex MCVT height array from a HeightfieldSpec
 * over a single ADT chunk square starting at `(originX, originY)`.
 */
function sampleChunkHeights145(
  spec: HeightfieldSpec,
  originX: number,
  originY: number,
  chunkSize = CHUNK_SIZE_DEFAULT,
): Float32Array {
  const heights = new Float32Array(MCVT_VERTEX_COUNT);
  const step = chunkSize / 8;
  let cursor = 0;

  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      heights[cursor++] = evaluateHeightfield(spec, originX + col * step, originY + row * step);
    }
    if (row < 8) {
      for (let col = 0; col < 8; col++) {
        heights[cursor++] = evaluateHeightfield(
          spec,
          originX + (col + 0.5) * step,
          originY + (row + 0.5) * step,
        );
      }
    }
  }
  return heights;
}

/**
 * Samples the 9x9 outer corner vertex grid (81 values) for shoreline depth calculation.
 */
function sampleGrid81(
  spec: HeightfieldSpec,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): Float64Array {
  const out = new Float64Array(81);
  for (let r = 0; r < 9; r++) {
    const wy = minY + ((maxY - minY) * r) / 8;
    for (let c = 0; c < 9; c++) {
      const wx = minX + ((maxX - minX) * c) / 8;
      out[r * 9 + c] = evaluateHeightfield(spec, wx, wy);
    }
  }
  return out;
}

function qToNumber(q: readonly [bigint, bigint]): number {
  return Number(q[0]) / Number(q[1]);
}

describe("Rounds 2-4: Normal-Case Dungeon Verification", () => {
  const sandstone = sandstoneRiverCityHeightfield();
  const dwarven = dwarvenFoundryHeightfield();

  it("evaluates sandstoneRiverCityHeightfield and dwarven heightfield with spanZ >= 6 yd", () => {
    const sandstoneStats = sampleHeightfieldStats(
      sandstone,
      { minX: -480, maxX: -60, minY: -400, maxY: -180 },
      36,
    );
    assert.equal(sandstoneStats.isFlat, false);
    assert.ok(sandstoneStats.spanZ >= 6, `Expected sandstone spanZ >= 6, got ${sandstoneStats.spanZ}`);
    assert.ok(Number.isFinite(sandstoneStats.meanZ));

    const dwarvenStats = sampleHeightfieldStats(
      dwarven,
      { minX: -150, maxX: 80, minY: -40, maxY: 40 },
      36,
    );
    assert.equal(dwarvenStats.isFlat, false);
    assert.ok(dwarvenStats.spanZ >= 6, `Expected dwarven spanZ >= 6, got ${dwarvenStats.spanZ}`);
    assert.ok(Number.isFinite(dwarvenStats.meanZ));
  });

  it("computes unit-length +Z hemisphere normals via computeChunkNormals145", () => {
    const sandstoneChunk = sampleChunkHeights145(sandstone, -175, -280);
    const dwarvenChunk = sampleChunkHeights145(dwarven, -85, -16);

    for (const [label, chunk] of [
      ["sandstone", sandstoneChunk],
      ["dwarven", dwarvenChunk],
    ] as const) {
      const normals = computeChunkNormals145(chunk);
      assert.equal(normals.length, MCVT_VERTEX_COUNT * 3, `${label}: unexpected normal count`);

      for (let i = 0; i < MCVT_VERTEX_COUNT; i++) {
        const nx = normals[i * 3 + 0]!;
        const ny = normals[i * 3 + 1]!;
        const nz = normals[i * 3 + 2]!;
        const len = Math.hypot(nx, ny, nz);
        assert.ok(Math.abs(len - 1) < 1e-4, `${label}[${i}]: normal not unit length (${len})`);
        assert.ok(nz > 0, `${label}[${i}]: normal nz must be in +Z hemisphere (${nz})`);
      }
    }
  });

  it("bakes 512-byte packed MCSH terrain shadows via bakeTerrainHeightShadows", () => {
    // Steep rim crossing from oasis lagoon up toward bazaar/sanctum
    const sandstoneSlope = sampleChunkHeights145(sandstone, -155, -280);
    const sandstoneMcsh = bakeTerrainHeightShadows(sandstoneSlope);
    assert.equal(sandstoneMcsh.byteLength, MCSH_BYTE_SIZE);

    const dwarvenSlope = sampleChunkHeights145(dwarven, -45, -16);
    const dwarvenMcsh = bakeTerrainHeightShadows(dwarvenSlope);
    assert.equal(dwarvenMcsh.byteLength, MCSH_BYTE_SIZE);

    // At least one sloped chunk must contain real packed shadow bits
    let nonZeroBits = 0;
    for (const b of sandstoneMcsh) {
      if (b !== 0) nonZeroBits++;
    }
    for (const b of dwarvenMcsh) {
      if (b !== 0) nonZeroBits++;
    }
    assert.ok(nonZeroBits > 0, "Expected sloped terrain to bake non-zero MCSH shadow bits");
  });

  it("produces varied shoreline depth bytes (not constant 0x80)", () => {
    const sandstoneGrid = sampleGrid81(sandstone, -320, -210, -400, -300);
    const sandstoneDepths = computeShorelineDepthBytes(sandstoneGrid, sandstone.waterLevel ?? 8.4, 4.0);
    assert.equal(sandstoneDepths.length, 81);
    const sandstoneUnique = new Set(sandstoneDepths);
    assert.ok(sandstoneUnique.size > 4, `Expected varied sandstone shoreline gradient, got ${sandstoneUnique.size} unique values`);
    assert.ok(sandstoneUnique.has(0), "Expected dry shoreline vertices (depth 0)");
    assert.ok([...sandstoneDepths].some((d) => d > 0 && d !== 0x80), "Expected real depth bytes distinct from constant 0x80");

    const dwarvenGrid = sampleGrid81(dwarven, -90, -55, -25, 25);
    const dwarvenDepths = computeShorelineDepthBytes(dwarvenGrid, dwarven.waterLevel ?? 19.5, 4.0);
    assert.equal(dwarvenDepths.length, 81);
    const dwarvenUnique = new Set(dwarvenDepths);
    assert.ok(dwarvenUnique.size > 4, `Expected varied Dwarven shoreline gradient, got ${dwarvenUnique.size} unique values`);
    assert.ok(dwarvenUnique.has(0), "Expected dry rim vertices (depth 0)");
    assert.ok([...dwarvenDepths].some((d) => d > 0 && d !== 0x80), "Expected real depth bytes distinct from constant 0x80");
  });

  it("decorates both dwarven-industrial and desert-ancient-city with organic yaw preserved", () => {
    const rooms = [
      { id: "entry-hall", x: -452, y: -266, z: 11.4, length: 40, width: 36 },
      { id: "mid-corridor", x: -320, y: -266, z: 9.5, length: 44, width: 36 },
      { id: "boss-sanctum", x: -108, y: -266, z: 16.0, length: 48, width: 44 },
    ];

    for (const theme of ["dwarven-industrial", "desert-ancient-city"] as const) {
      const decorated = decorateRooms(theme, 20261231, 755, rooms, "floor-0" as Id, {
        snapQuarterTurns: false,
      });
      assert.ok(decorated.entities.length >= 20, `${theme}: expected >= 20 decorated props`);
      assert.equal(
        decorated.sources.size,
        decorated.entities.length,
        `${theme}: every decorated entity must have a source model path`,
      );

      const yaws = decorated.entities.map((e) => qToNumber(e.pose.yaw));
      const nonQuarterTurnCount = yaws.filter((y) => Math.abs(y % 90) > 1e-6).length;
      assert.ok(
        nonQuarterTurnCount > 0,
        `${theme}: expected organic non-quarter-turn yaws to be preserved`,
      );

      // No snap warnings when snapQuarterTurns is false
      const warnings = decorateWarnings(theme, rooms, { snapQuarterTurns: false });
      assert.equal(warnings.length, 0, `${theme}: expected no yaw-snap warnings`);
    }
  });

  it("audits object grounding and detects duplicate WMOs", () => {
    const getGroundZ = (x: number, y: number): number => evaluateHeightfield(sandstone, x, y);
    const seated = seatPlacementsOnHeightfield(sandstone, [
      { wx: -452, wy: -266 },
      { wx: -362, wy: -266 },
    ]);

    const objects: GroundableObject[] = [
      {
        id: "crate-grounded",
        model: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Crates\\DarkIronCrate01.m2",
        position: { x: seated[0]!.wx, y: seated[0]!.wy, z: seated[0]!.wz },
      },
      {
        id: "crate-floating",
        model: "World\\Generic\\DarkIronDwarf\\Passive Doodads\\Crates\\DarkIronCrate02.m2",
        position: { x: seated[1]!.wx, y: seated[1]!.wy, z: seated[1]!.wz + 2.5 },
      },
      {
        id: "banner-hanging",
        model: "World\\Generic\\Dwarf\\Passive Doodads\\Banners\\IronForgeBanner01.m2",
        position: { x: seated[0]!.wx + 4, y: seated[0]!.wy, z: seated[0]!.wz + 3.0 },
      },
    ];

    const grounding = auditObjectGrounding(objects, getGroundZ);
    const byId = new Map(grounding.map((f) => [f.objectId, f]));
    assert.equal(byId.get("crate-grounded")?.classification, "grounded");
    assert.equal(byId.get("crate-floating")?.classification, "floating");
    assert.equal(byId.get("banner-hanging")?.classification, "skipped");

    const cleanWmos: WmoPlacement[] = [
      {
        id: "wmo-gate",
        model: "World\\wmo\\Dungeon\\UldumGate.wmo",
        position: { x: -452, y: -266, z: 11.4 },
        bounds: { min: { x: -8, y: -8, z: 0 }, max: { x: 8, y: 8, z: 14 } },
      },
      {
        id: "wmo-sanctum",
        model: "World\\wmo\\Dungeon\\UldumSanctum.wmo",
        position: { x: -108, y: -266, z: 16.0 },
        bounds: { min: { x: -14, y: -14, z: 0 }, max: { x: 14, y: 14, z: 20 } },
      },
    ];
    assert.equal(detectDuplicateWmos(cleanWmos).length, 0);

    const dupWmos: WmoPlacement[] = [
      ...cleanWmos,
      {
        id: "wmo-gate-dup",
        model: "world/wmo/dungeon/uldumgate.wmo",
        position: { x: -452.01, y: -266, z: 11.4 },
        bounds: { min: { x: -8, y: -8, z: 0 }, max: { x: 8, y: 8, z: 14 } },
      },
    ];
    const dups = detectDuplicateWmos(dupWmos);
    assert.equal(dups.length, 1);
    assert.equal(dups[0]!.aId, "wmo-gate");
    assert.equal(dups[0]!.bId, "wmo-gate-dup");
  });

  it("validates Vanilla 1.12.1 ID ranges", () => {
    const okReport = validateVanillaIdRanges({
      spawnGuids: [900_001, 900_002, VANILLA_SPAWN_GUID_MAX],
      gossipMenuIds: [12_000, VANILLA_U16_MAX],
      spellIds: [116, 133, 25_000],
      customRanges: [
        {
          namespace: "desert-creatures",
          ids: [95_001, 95_002, 95_003],
          min: 95_000,
          max: 95_999,
          reservedIds: [95_999],
        },
      ],
    });
    assert.equal(okReport.ok, true);
    assert.equal(okReport.issues.length, 0);

    const badReport = validateVanillaIdRanges({
      spawnGuids: [VANILLA_SPAWN_GUID_MAX + 1],
      spellIds: [VANILLA_U16_MAX + 1],
    });
    assert.equal(badReport.ok, false);
    assert.equal(badReport.issues.length, 2);
  });

  it("passes checkVanilla112Compat for a clean Vanilla 1.12.1 bundle and rejects regressions", () => {
    const clean = checkVanilla112Compat({
      referencedModels: [
        "World\\Generic\\Dwarf\\Passive Doodads\\Braziers\\DwarvenBrazier01.m2",
        "World\\wmo\\Dungeon\\UldumGate.wmo",
      ],
      availableModels: [
        "world/generic/dwarf/passive doodads/braziers/dwarvenbrazier01.m2",
        "world/wmo/dungeon/uldumgate.wmo",
      ],
      knownAreaIds: [1001, 1002],
      hasMh2o: false,
      liquidIds: [0, 2, 15],
      chunks: [
        { index: 0, areaId: 1001, holesMode: "low-res", hasPackedMcal: true, mcnkFlags: 0x8000 },
        { index: 1, areaId: 1002, holesMode: "low-res", hasPackedMcal: false, mcnkFlags: 0 },
      ],
      modfEntries: [{ uniqueId: 0x1000_0000, unused0x3E: 0 }],
    });
    assert.equal(clean.ok, true);
    assert.equal(clean.errorCount, 0);
    assert.equal(clean.warningCount, 0);

    const bad = checkVanilla112Compat({
      hasMh2o: true,
      chunks: [{ index: 4, holesMode: "high-res", hasPackedMcal: true, mcnkFlags: 0 }],
      modfEntries: [{ uniqueId: 0x1000_0001, unused0x3E: 1024 }],
    });
    assert.equal(bad.ok, false);
    assert.ok(bad.errorCount >= 3);
    assert.ok(bad.warningCount >= 1);
  });
});

describe("Round 5: Mandatory Multi-Stage Doc Usage Verification", () => {
  const realHashes = computeDocHashes(process.cwd(), DEFAULT_DOC_REQUIREMENTS);

  function buildPassingRecords(
    hashes: Readonly<Record<string, string>>,
  ): DocConsultationRecord[] {
    const records: DocConsultationRecord[] = [];
    for (const req of DEFAULT_DOC_REQUIREMENTS) {
      for (const stage of req.requiredStages) {
        records.push({
          docId: req.docId,
          stage,
          contentHash: hashes[req.docId],
          checkedRuleIds: [...req.ruleIds],
          passedRuleIds: [...req.ruleIds],
          notes: `Verified ${req.docId} at stage ${stage} against Round 2-4 checks.`,
        });
      }
    }
    return records;
  }

  it("reads real SHA-256 digests for all 13 canonical docs (7 dungeon-creation + 6 supporting)", () => {
    assert.equal(DEFAULT_DOC_REQUIREMENTS.length, 13);

    const dungeonDocs = DEFAULT_DOC_REQUIREMENTS.filter((d) =>
      d.path.startsWith("docs/dungeon-creation/"),
    );
    const supportingDocs = DEFAULT_DOC_REQUIREMENTS.filter(
      (d) => !d.path.startsWith("docs/dungeon-creation/"),
    );
    assert.equal(dungeonDocs.length, 7);
    assert.equal(supportingDocs.length, 6);

    const sha256Re = /^[0-9a-f]{64}$/;
    for (const req of DEFAULT_DOC_REQUIREMENTS) {
      const digest = realHashes[req.docId];
      assert.ok(digest !== undefined, `Missing hash for ${req.docId}`);
      assert.match(digest, sha256Re, `Invalid SHA-256 digest for ${req.docId}: ${digest}`);
      assert.ok(
        req.requiredStages.length >= 2,
        `Doc ${req.docId} must require at least 2 distinct stages`,
      );
    }
    assert.deepEqual([...DOC_CHECK_STAGES], ["design", "plan", "compile", "validate", "review"]);
  });

  it("passes when every doc is verified across all required stages (>= 2 each) with real hashes", () => {
    const records = buildPassingRecords(realHashes);
    const result = verifyDocUsage(records, DEFAULT_DOC_REQUIREMENTS, realHashes);

    assert.equal(result.passed, true);
    assert.equal(result.totalDocs, 13);
    assert.equal(result.satisfiedDocs, 13);
    assert.equal(result.gaps.length, 0);

    for (const req of DEFAULT_DOC_REQUIREMENTS) {
      const consultedStages = result.stagesByDoc[req.docId] ?? [];
      assert.ok(
        consultedStages.length >= 2,
        `Expected >= 2 distinct stages for ${req.docId}, got ${consultedStages.length}`,
      );
      for (const stage of req.requiredStages) {
        assert.ok(
          consultedStages.includes(stage as DocCheckStage),
          `Doc ${req.docId} missing stage ${stage}`,
        );
      }
    }

    const summary = buildDocUsageSummary(result);
    assert.match(summary, /PASS/);
    assert.match(summary, /13\/13 docs satisfied/);
    assert.match(summary, /0 gap\(s\)/);
  });

  it("fails with insufficient-stages when every doc is consulted at only 1 stage (design)", () => {
    const singleStageRecords: DocConsultationRecord[] = DEFAULT_DOC_REQUIREMENTS.map((req) => ({
      docId: req.docId,
      stage: "design",
      contentHash: realHashes[req.docId],
      checkedRuleIds: [...req.ruleIds],
      passedRuleIds: [...req.ruleIds],
    }));

    const result = verifyDocUsage(singleStageRecords, DEFAULT_DOC_REQUIREMENTS, realHashes);
    assert.equal(result.passed, false);
    assert.equal(result.satisfiedDocs, 0);
    const insufficient = result.gaps.filter((g) => g.kind === "insufficient-stages");
    assert.equal(insufficient.length, 13);

    const summary = buildDocUsageSummary(result);
    assert.match(summary, /FAIL/);
    assert.match(summary, /0\/13 docs satisfied/);
    assert.match(summary, /insufficient-stages/);
  });

  it("fails with hash-mismatch when a doc has a stale SHA-256 hash", () => {
    const records = buildPassingRecords(realHashes);
    const staleHash = "0".repeat(64);
    const tampered = records.map((rec, idx) =>
      idx === 0 ? { ...rec, contentHash: staleHash } : rec,
    );

    const result = verifyDocUsage(tampered, DEFAULT_DOC_REQUIREMENTS, realHashes);
    assert.equal(result.passed, false);
    assert.equal(result.satisfiedDocs, 12);
    assert.ok(
      result.gaps.some((g) => g.kind === "hash-mismatch" && g.docId === records[0]!.docId),
      "Expected hash-mismatch gap for tampered doc record",
    );
  });

  it("fails with missing-rule and failed-rule when rules are unchecked or fail", () => {
    const records = buildPassingRecords(realHashes);

    // Drop a rule completely (unchecked) from dc-01-layout
    const uncheckedRecords = records.map((rec) =>
      rec.docId === "dc-01-layout"
        ? {
            ...rec,
            checkedRuleIds: rec.checkedRuleIds.filter((r) => r !== "dc-01.spatial-flow"),
            passedRuleIds: rec.passedRuleIds.filter((r) => r !== "dc-01.spatial-flow"),
          }
        : rec,
    );
    const uncheckedResult = verifyDocUsage(uncheckedRecords, DEFAULT_DOC_REQUIREMENTS, realHashes);
    assert.equal(uncheckedResult.passed, false);
    assert.ok(
      uncheckedResult.gaps.some(
        (g) => g.kind === "missing-rule" && g.ruleId === "dc-01.spatial-flow",
      ),
      "Expected missing-rule gap for unchecked dc-01.spatial-flow",
    );

    // Mark a rule checked but not passed (failed) on dc-02-terrain
    const failedRecords = records.map((rec) =>
      rec.docId === "dc-02-terrain"
        ? {
            ...rec,
            passedRuleIds: rec.passedRuleIds.filter((r) => r !== "dc-02.water-levels"),
          }
        : rec,
    );
    const failedResult = verifyDocUsage(failedRecords, DEFAULT_DOC_REQUIREMENTS, realHashes);
    assert.equal(failedResult.passed, false);
    assert.ok(
      failedResult.gaps.some(
        (g) => g.kind === "failed-rule" && g.ruleId === "dc-02.water-levels",
      ),
      "Expected failed-rule gap for failed dc-02.water-levels",
    );
  });
});
