import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DESIGN_QUALITY_WEIGHTS,
  GENERATION_PRESETS,
  calculateContentBudget,
  evaluateDesignQuality,
} from "../src/quality/index.ts";
import {
  DECORATION_LAYERS,
  THEME_IDS,
  combineThemes,
  getThemePack,
  validateLayerCoverage,
} from "../src/environment/index.ts";
import {
  ROOM_ARCHETYPES,
  filterRoomArchetypes,
  getRoomArchetype,
} from "../src/design/index.ts";
import {
  BEHAVIOR_TYPES,
  SCALE_BANDS,
  planRoomPopulation,
} from "../src/population/index.ts";

describe("V5 Living Dungeon Engine", () => {
  it("design-quality weights sum to 1.0 and enforce technical gate", () => {
    const sum = Object.values(DESIGN_QUALITY_WEIGHTS).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1.0) < 1e-9, `expected sum 1.0, got ${sum}`);
    assert.equal(GENERATION_PRESETS.rich.rooms.min, 15);

    const budget = calculateContentBudget({
      preset: "rich",
      roomCount: 20,
      areaSquareMeters: 6400,
      archetype: "city_hub",
      targetPlaytimeMinutes: 40,
    });
    assert.ok(budget.staticProps.max >= budget.staticProps.min);

    const blocked = evaluateDesignQuality({
      technicalGatePassed: false,
      preset: "rich",
      roomCount: 20,
      staticPropCount: 600,
      interactiveGoCount: 20,
      storySceneCount: 12,
      bossCount: 4,
      spawnCount: 110,
    });
    assert.equal(blocked.passedReleaseGate, false);

    const sparse = evaluateDesignQuality({
      technicalGatePassed: true,
      preset: "rich",
      roomCount: 3,
      staticPropCount: 0,
      interactiveGoCount: 0,
      bossCount: 1,
      spawnCount: 8,
      storySceneCount: 0,
      secretCount: 0,
    });
    assert.ok(sparse.totalScore < 40, `expected sparse score < 40, got ${sparse.totalScore}`);
    assert.equal(sparse.passedReleaseGate, false);
  });

  it("theme-registry provides 15 packs, legacy alias, hybrid combining, and 7 layers", () => {
    assert.equal(THEME_IDS.length, 15);
    assert.equal(DECORATION_LAYERS.length, 7);
    assert.equal(getThemePack("ember-dwarven")?.id, "dwarven-industrial");
    const hybrid = combineThemes("titan-archaeological", "undead-gothic");
    assert.equal(hybrid.primaryId, "titan-archaeological");
    assert.equal(hybrid.secondaryId, "undead-gothic");
    const cov = validateLayerCoverage([1, 2, 3, 4, 5, 6, 7]);
    assert.equal(cov.valid, true);
    assert.equal(cov.coverageRatio, 1);
  });

  it("room-archetypes catalog exposes 30 archetypes with filtering", () => {
    assert.equal(Object.keys(ROOM_ARCHETYPES).length, 30);
    assert.equal(getRoomArchetype("marketplace")?.typicalSize, "large");
    assert.ok(filterRoomArchetypes({ typicalSize: "small" }).length >= 3);
  });

  it("living-population exposes 12 behaviors and reports unsupported ones honestly", () => {
    assert.equal(BEHAVIOR_TYPES.length, 12);
    assert.ok(SCALE_BANDS.small.max < SCALE_BANDS.boss.min);
    const plan = planRoomPopulation({
      roomId: "oasis_01",
      roomSize: "small",
      requests: [
        { behavior: "wildlife", count: 3 },
        { behavior: "reinforcing", count: 2 },
      ],
    });
    assert.equal(plan.summary.totalNpcs, 5);
    assert.equal(plan.unsupportedBehaviors[0]?.behavior, "reinforcing");
  });
});
