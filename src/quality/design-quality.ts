export type GenerationPresetId = "minimal" | "classic" | "rich" | "ultra";

export type DungeonArchetype =
  | "dungeon"
  | "raid"
  | "micro_dungeon"
  | "outdoor_zone"
  | "boss_arena"
  | "city_hub";

export type DesignQualityDimension =
  | "environmentalRichness"
  | "architectureLayout"
  | "encounterQuality"
  | "populationActivity"
  | "themeConsistency"
  | "gameplayPacing"
  | "atmosphere"
  | "exploration"
  | "storytelling";

export type DesignQualityGrade = "S" | "A" | "B" | "C" | "D" | "F";

export interface NumericRange {
  readonly min: number;
  readonly max: number;
}

export interface GenerationPresetSpec {
  readonly id: GenerationPresetId;
  readonly label: string;
  readonly description: string;
  readonly rooms: NumericRange;
  readonly bosses: NumericRange;
  readonly spawns: NumericRange;
  readonly staticProps: NumericRange;
  readonly interactiveGos: NumericRange;
  readonly storyScenes: NumericRange;
  readonly secrets: NumericRange;
  readonly targetPlaytimeMinutes: NumericRange;
  readonly targetPartySize: number;
  readonly propsPerRoom: number;
}

export const GENERATION_PRESETS: Readonly<Record<GenerationPresetId, GenerationPresetSpec>> = {
  minimal: {
    id: "minimal",
    label: "Minimal",
    description: "Compact smoke-test or prototype dungeon with essential encounters only.",
    rooms: { min: 4, max: 8 },
    bosses: { min: 1, max: 2 },
    spawns: { min: 15, max: 35 },
    staticProps: { min: 40, max: 120 },
    interactiveGos: { min: 3, max: 8 },
    storyScenes: { min: 1, max: 3 },
    secrets: { min: 0, max: 1 },
    targetPlaytimeMinutes: { min: 10, max: 20 },
    targetPartySize: 5,
    propsPerRoom: 12,
  },
  classic: {
    id: "classic",
    label: "Classic",
    description: "Balanced vanilla-era 5-player dungeon density and pacing.",
    rooms: { min: 10, max: 16 },
    bosses: { min: 3, max: 4 },
    spawns: { min: 50, max: 90 },
    staticProps: { min: 200, max: 420 },
    interactiveGos: { min: 8, max: 16 },
    storyScenes: { min: 4, max: 10 },
    secrets: { min: 1, max: 2 },
    targetPlaytimeMinutes: { min: 25, max: 45 },
    targetPartySize: 5,
    propsPerRoom: 24,
  },
  rich: {
    id: "rich",
    label: "Rich",
    description: "Default 5-player dungeon target with dense props, storytelling, and secrets.",
    rooms: { min: 15, max: 25 },
    bosses: { min: 4, max: 4 },
    spawns: { min: 80, max: 150 },
    staticProps: { min: 400, max: 800 },
    interactiveGos: { min: 15, max: 30 },
    storyScenes: { min: 10, max: 20 },
    secrets: { min: 2, max: 4 },
    targetPlaytimeMinutes: { min: 40, max: 70 },
    targetPartySize: 5,
    propsPerRoom: 30,
  },
  ultra: {
    id: "ultra",
    label: "Ultra",
    description: "Flagship multi-wing dungeon or raid density with rich environmental storytelling.",
    rooms: { min: 24, max: 40 },
    bosses: { min: 5, max: 8 },
    spawns: { min: 140, max: 260 },
    staticProps: { min: 750, max: 1500 },
    interactiveGos: { min: 25, max: 50 },
    storyScenes: { min: 18, max: 35 },
    secrets: { min: 4, max: 8 },
    targetPlaytimeMinutes: { min: 60, max: 120 },
    targetPartySize: 5,
    propsPerRoom: 38,
  },
};

export const DESIGN_QUALITY_WEIGHTS: Readonly<Record<DesignQualityDimension, number>> = {
  environmentalRichness: 0.2,
  architectureLayout: 0.15,
  encounterQuality: 0.15,
  populationActivity: 0.12,
  themeConsistency: 0.1,
  gameplayPacing: 0.1,
  atmosphere: 0.08,
  exploration: 0.05,
  storytelling: 0.05,
};

export interface ContentBudgetInput {
  readonly preset?: GenerationPresetId;
  readonly roomCount: number;
  readonly areaSquareMeters?: number;
  readonly archetype?: DungeonArchetype;
  readonly targetPlaytimeMinutes?: number;
}

export interface ContentBudget {
  readonly preset: GenerationPresetId;
  readonly archetype: DungeonArchetype;
  readonly rooms: number;
  readonly bosses: NumericRange;
  readonly spawns: NumericRange;
  readonly staticProps: NumericRange;
  readonly interactiveGos: NumericRange;
  readonly storyScenes: NumericRange;
  readonly secrets: NumericRange;
  readonly targetPlaytimeMinutes: number;
  readonly propsPer100SqM: number;
}

const ARCHETYPE_MULTIPLIERS: Readonly<Record<DungeonArchetype, number>> = {
  dungeon: 1.0,
  raid: 1.35,
  micro_dungeon: 0.65,
  outdoor_zone: 1.2,
  boss_arena: 0.45,
  city_hub: 1.15,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function scaleRange(range: NumericRange, factor: number, minFloor = 0): NumericRange {
  const scaledMin = Math.max(minFloor, Math.round(range.min * factor));
  const scaledMax = Math.max(scaledMin, Math.round(range.max * factor));
  return { min: scaledMin, max: scaledMax };
}

export function calculateContentBudget(input: ContentBudgetInput): ContentBudget {
  const presetId: GenerationPresetId = input.preset ?? "rich";
  const archetype: DungeonArchetype = input.archetype ?? "dungeon";
  const spec = GENERATION_PRESETS[presetId];
  const rooms = Math.max(1, Math.round(input.roomCount));
  const midpointRooms = (spec.rooms.min + spec.rooms.max) / 2;
  const roomFactor = clamp(rooms / midpointRooms, 0.25, 4.0);
  const archetypeFactor = ARCHETYPE_MULTIPLIERS[archetype];
  const defaultPlaytime = (spec.targetPlaytimeMinutes.min + spec.targetPlaytimeMinutes.max) / 2;
  const targetPlaytimeMinutes = Math.max(5, Math.round(input.targetPlaytimeMinutes ?? defaultPlaytime));
  const playtimeFactor = clamp(targetPlaytimeMinutes / defaultPlaytime, 0.5, 2.0);
  const combinedFactor = roomFactor * archetypeFactor * (0.7 + 0.3 * playtimeFactor);

  const staticProps = scaleRange(spec.staticProps, combinedFactor, rooms * 4);
  const area = input.areaSquareMeters && input.areaSquareMeters > 0 ? input.areaSquareMeters : rooms * 180;
  const propsMid = (staticProps.min + staticProps.max) / 2;

  return {
    preset: presetId,
    archetype,
    rooms,
    bosses: scaleRange(spec.bosses, Math.max(0.25, roomFactor * archetypeFactor), archetype === "city_hub" ? 0 : 1),
    spawns: scaleRange(spec.spawns, combinedFactor, archetype === "city_hub" ? 0 : rooms * 2),
    staticProps,
    interactiveGos: scaleRange(spec.interactiveGos, combinedFactor, 0),
    storyScenes: scaleRange(spec.storyScenes, combinedFactor, 0),
    secrets: scaleRange(spec.secrets, Math.max(0.5, combinedFactor), 0),
    targetPlaytimeMinutes,
    propsPer100SqM: roundTo((propsMid / area) * 100, 1),
  };
}

export interface RoomDensitySample {
  readonly roomId: string;
  readonly areaSquareMeters?: number;
  readonly propCount: number;
}

export interface DesignQualityInput {
  readonly technicalGatePassed: boolean;
  readonly preset?: GenerationPresetId;
  readonly archetype?: DungeonArchetype;
  readonly roomCount: number;
  readonly areaSquareMeters?: number;
  readonly targetPlaytimeMinutes?: number;
  readonly staticPropCount: number;
  readonly uniquePropCategories?: number;
  readonly interactiveGoCount: number;
  readonly chestCount?: number;
  readonly storySceneCount: number;
  readonly secretCount?: number;
  readonly branchCount?: number;
  readonly loopCount?: number;
  readonly verticalityLevels?: number;
  readonly landmarkCount?: number;
  readonly bossCount: number;
  readonly spawnCount: number;
  readonly patrolCount?: number;
  readonly themeMatchedPropRatio?: number;
  readonly lightingZones?: number;
  readonly hasAmbientAudio?: boolean;
  readonly hasFogOrWeather?: boolean;
  readonly roomDensities?: readonly RoomDensitySample[];
  readonly minReleaseScore?: number;
}

export interface DesignQualityDimensionScore {
  readonly key: DesignQualityDimension;
  readonly weight: number;
  readonly rawScore: number;
  readonly weightedScore: number;
  readonly notes: string;
}

export interface EmptyAreaWarning {
  readonly roomId: string;
  readonly propCount: number;
  readonly message: string;
}

export interface DesignQualityResult {
  readonly technicalGatePassed: boolean;
  readonly totalScore: number;
  readonly grade: DesignQualityGrade;
  readonly breakdown: Record<DesignQualityDimension, DesignQualityDimensionScore>;
  readonly emptyAreaWarnings: EmptyAreaWarning[];
  readonly recommendations: string[];
  readonly passedReleaseGate: boolean;
}

function scoreRatio(actual: number, target: number): number {
  if (actual <= 0 || target <= 0) return 0;
  const ratio = actual / target;
  if (ratio >= 1) {
    return clamp(100 - Math.max(0, ratio - 1.5) * 15, 75, 100);
  }
  return clamp(ratio * 100, 0, 100);
}

function toGrade(score: number): DesignQualityGrade {
  if (score >= 90) return "S";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "F";
}

function buildDimension(
  key: DesignQualityDimension,
  rawScore: number,
  notes: string,
): DesignQualityDimensionScore {
  const weight = DESIGN_QUALITY_WEIGHTS[key];
  const clampedRaw = roundTo(clamp(rawScore, 0, 100), 1);
  return {
    key,
    weight,
    rawScore: clampedRaw,
    weightedScore: roundTo(clampedRaw * weight, 2),
    notes,
  };
}

export function evaluateDesignQuality(input: DesignQualityInput): DesignQualityResult {
  const budgetInput: ContentBudgetInput = {
    roomCount: input.roomCount,
    ...(input.preset !== undefined ? { preset: input.preset } : {}),
    ...(input.archetype !== undefined ? { archetype: input.archetype } : {}),
    ...(input.areaSquareMeters !== undefined ? { areaSquareMeters: input.areaSquareMeters } : {}),
    ...(input.targetPlaytimeMinutes !== undefined
      ? { targetPlaytimeMinutes: input.targetPlaytimeMinutes }
      : {}),
  };
  const budget = calculateContentBudget(budgetInput);

  const recommendations: string[] = [];
  const emptyAreaWarnings: EmptyAreaWarning[] = [];

  if (input.roomDensities) {
    for (const room of input.roomDensities) {
      if (room.propCount <= 0) {
        emptyAreaWarnings.push({
          roomId: room.roomId,
          propCount: room.propCount,
          message: `Room "${room.roomId}" has 0 static props and appears completely empty.`,
        });
      } else if (room.areaSquareMeters && room.areaSquareMeters >= 150 && room.propCount < 5) {
        emptyAreaWarnings.push({
          roomId: room.roomId,
          propCount: room.propCount,
          message: `Room "${room.roomId}" is under-dressed (${room.propCount} props for ${room.areaSquareMeters}m²).`,
        });
      }
    }
  }

  // 1. Environmental Richness (0.20)
  const propScore = scoreRatio(input.staticPropCount, budget.staticProps.min);
  const categoryTarget = Math.max(3, Math.round(budget.rooms / 4));
  const categoryScore = input.uniquePropCategories !== undefined
    ? scoreRatio(input.uniquePropCategories, categoryTarget)
    : input.staticPropCount > 0 ? Math.min(70, propScore) : 0;
  const envRaw = propScore * 0.75 + categoryScore * 0.25;
  if (input.staticPropCount < budget.staticProps.min) {
    recommendations.push(
      `Increase static props from ${input.staticPropCount} toward ${budget.staticProps.min}-${budget.staticProps.max} for the "${budget.preset}" preset.`,
    );
  }

  // 2. Architecture & Layout (0.15)
  const branchCount = input.branchCount ?? 0;
  const loopCount = input.loopCount ?? 0;
  const verticalityLevels = input.verticalityLevels ?? 1;
  const landmarkCount = input.landmarkCount ?? 0;
  const archScore =
    scoreRatio(branchCount, Math.max(2, Math.round(budget.rooms / 6))) * 0.35 +
    scoreRatio(loopCount, 1) * 0.2 +
    scoreRatio(Math.max(0, verticalityLevels - 1), 2) * 0.25 +
    scoreRatio(landmarkCount, Math.max(1, Math.round(budget.rooms / 8))) * 0.2;
  if (branchCount === 0 && loopCount === 0) {
    recommendations.push("Add branching corridors or a loop back to reduce straight-line corridor monotony.");
  }

  // 3. Encounter Quality (0.15)
  const bossScore = budget.bosses.min === 0 ? 100 : scoreRatio(input.bossCount, budget.bosses.min);
  const interactiveScore = scoreRatio(input.interactiveGoCount, budget.interactiveGos.min);
  const encounterRaw = bossScore * 0.65 + interactiveScore * 0.35;
  if (input.bossCount < budget.bosses.min) {
    recommendations.push(`Add ${budget.bosses.min - input.bossCount} more boss encounter(s) to meet preset expectations.`);
  }

  // 4. Population & Activity (0.12)
  const spawnScore = budget.spawns.min === 0 ? 100 : scoreRatio(input.spawnCount, budget.spawns.min);
  const patrolCount = input.patrolCount ?? 0;
  const patrolTarget = Math.max(1, Math.round(input.spawnCount * 0.1));
  const patrolScore = input.spawnCount > 0 ? scoreRatio(patrolCount, patrolTarget) : 0;
  const popRaw = spawnScore * 0.75 + patrolScore * 0.25;
  if (input.spawnCount < budget.spawns.min) {
    recommendations.push(
      `Increase NPC/creature spawns from ${input.spawnCount} toward ${budget.spawns.min}-${budget.spawns.max}.`,
    );
  }

  // 5. Theme Consistency (0.10)
  const themeRaw =
    input.staticPropCount === 0
      ? 0
      : input.themeMatchedPropRatio !== undefined
        ? clamp(input.themeMatchedPropRatio * 100, 0, 100)
        : 60;
  if (input.themeMatchedPropRatio !== undefined && input.themeMatchedPropRatio < 0.75) {
    recommendations.push("Replace off-theme props to bring theme consistency ratio above 75%.");
  }

  // 6. Gameplay Pacing (0.10)
  const roomTarget = GENERATION_PRESETS[budget.preset].rooms.min;
  const pacingRoomScore = scoreRatio(input.roomCount, roomTarget);
  const chestCount = input.chestCount ?? 0;
  const chestTarget = Math.max(2, Math.round(budget.interactiveGos.min * 0.25));
  const chestScore = scoreRatio(chestCount, chestTarget);
  const pacingRaw = pacingRoomScore * 0.6 + chestScore * 0.4;
  if (chestCount === 0) {
    recommendations.push("Place reward chests or interactive loot objects along optional and main paths.");
  }

  // 7. Atmosphere (0.08)
  const lightingZones = input.lightingZones ?? 0;
  const lightingScore = scoreRatio(lightingZones, Math.max(2, Math.round(budget.rooms / 5)));
  const audioScore = input.hasAmbientAudio ? 100 : 0;
  const fogScore = input.hasFogOrWeather ? 100 : 0;
  const atmosphereRaw = lightingScore * 0.5 + audioScore * 0.25 + fogScore * 0.25;
  if (lightingZones === 0) {
    recommendations.push("Define distinct lighting zones to separate rooms and highlight landmarks.");
  }

  // 8. Exploration (0.05)
  const secretCount = input.secretCount ?? 0;
  const explorationRaw =
    budget.secrets.min === 0 && secretCount > 0
      ? 100
      : scoreRatio(secretCount, Math.max(1, budget.secrets.min));
  if (secretCount < budget.secrets.min) {
    recommendations.push(`Add ${budget.secrets.min - secretCount} secret room(s) or hidden discovery object(s).`);
  }

  // 9. Storytelling (0.05)
  const storytellingRaw =
    budget.storyScenes.min === 0
      ? input.storySceneCount > 0 ? 100 : 0
      : scoreRatio(input.storySceneCount, budget.storyScenes.min);
  if (input.storySceneCount < budget.storyScenes.min) {
    recommendations.push(
      `Add environmental storytelling scenes (${input.storySceneCount}/${budget.storyScenes.min} minimum for "${budget.preset}").`,
    );
  }

  const breakdown: Record<DesignQualityDimension, DesignQualityDimensionScore> = {
    environmentalRichness: buildDimension(
      "environmentalRichness",
      envRaw,
      `${input.staticPropCount} props (target ${budget.staticProps.min}-${budget.staticProps.max})`,
    ),
    architectureLayout: buildDimension(
      "architectureLayout",
      archScore,
      `${branchCount} branches, ${loopCount} loops, ${verticalityLevels} vertical levels, ${landmarkCount} landmarks`,
    ),
    encounterQuality: buildDimension(
      "encounterQuality",
      encounterRaw,
      `${input.bossCount} bosses (target ${budget.bosses.min}-${budget.bosses.max}), ${input.interactiveGoCount} interactive GOs`,
    ),
    populationActivity: buildDimension(
      "populationActivity",
      popRaw,
      `${input.spawnCount} spawns (target ${budget.spawns.min}-${budget.spawns.max}), ${patrolCount} patrols`,
    ),
    themeConsistency: buildDimension(
      "themeConsistency",
      themeRaw,
      input.themeMatchedPropRatio !== undefined
        ? `${roundTo(input.themeMatchedPropRatio * 100, 1)}% theme-matched props`
        : "Theme ratio not provided",
    ),
    gameplayPacing: buildDimension(
      "gameplayPacing",
      pacingRaw,
      `${input.roomCount} rooms, ${chestCount} chests`,
    ),
    atmosphere: buildDimension(
      "atmosphere",
      atmosphereRaw,
      `${lightingZones} lighting zones, audio=${Boolean(input.hasAmbientAudio)}, fog/weather=${Boolean(input.hasFogOrWeather)}`,
    ),
    exploration: buildDimension(
      "exploration",
      explorationRaw,
      `${secretCount} secrets (target ${budget.secrets.min}-${budget.secrets.max})`,
    ),
    storytelling: buildDimension(
      "storytelling",
      storytellingRaw,
      `${input.storySceneCount} story scenes (target ${budget.storyScenes.min}-${budget.storyScenes.max})`,
    ),
  };

  const totalScore = roundTo(
    Object.values(breakdown).reduce((sum, dim) => sum + dim.weightedScore, 0),
    2,
  );
  const minReleaseScore = input.minReleaseScore ?? 70;
  const passedReleaseGate = input.technicalGatePassed && totalScore >= minReleaseScore;

  if (!input.technicalGatePassed) {
    recommendations.unshift("Technical validation gate failed; release gate is blocked regardless of visual score.");
  }

  return {
    technicalGatePassed: input.technicalGatePassed,
    totalScore,
    grade: toGrade(totalScore),
    breakdown,
    emptyAreaWarnings,
    recommendations,
    passedReleaseGate,
  };
}
