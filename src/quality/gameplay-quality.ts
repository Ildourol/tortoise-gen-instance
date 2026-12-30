export type GameplayQualityDimension =
  | "encounterVariety"
  | "bossCounterplay"
  | "pacing"
  | "spatialIntegration"
  | "optionalContent"
  | "narrativeRewardCoherence"
  | "resetReliability";

export type GameplayDefectCode =
  | "EMPTY_ENCOUNTER"
  | "UNREACHABLE_OBJECTIVE"
  | "UNSUPPORTED_ABILITY"
  | "UNBOUNDED_SUMMON"
  | "DUPLICATED_REWARD"
  | "DEADLOCKED_DOOR";

export type GameplayDefectSeverity = "blocker" | "major" | "minor";

export interface GameplayDefect {
  readonly code: GameplayDefectCode;
  readonly severity: GameplayDefectSeverity;
  readonly targetId: string;
  readonly message: string;
}

export interface GameplayQualityDimensionScore {
  readonly dimension: GameplayQualityDimension;
  readonly weight: number;
  readonly normalizedScore: number;
  readonly weightedScore: number;
}

export interface GameplayAbilityInput {
  readonly id: string;
  readonly supported?: boolean | undefined;
}

export interface GameplaySummonInput {
  readonly id: string;
  readonly maxActive?: number | undefined;
  readonly bounded?: boolean | undefined;
}

export interface GameplayEncounterInput {
  readonly id: string;
  readonly participantCount: number;
  readonly archetype?: string | undefined;
  readonly isBoss?: boolean | undefined;
  readonly hasTelegraph?: boolean | undefined;
  readonly hasCounterplay?: boolean | undefined;
  readonly phaseCount?: number | undefined;
  readonly spatialMechanicCount?: number | undefined;
  readonly abilities?: readonly GameplayAbilityInput[] | undefined;
  readonly summons?: readonly GameplaySummonInput[] | undefined;
  readonly resetsCleanly?: boolean | undefined;
}

export interface GameplayObjectiveInput {
  readonly id: string;
  readonly reachable: boolean;
  readonly optional?: boolean | undefined;
}

export interface GameplayDoorInput {
  readonly id: string;
  readonly unlockConditionCount?: number | undefined;
  readonly deadlocked?: boolean | undefined;
  readonly hasResetFailSafe?: boolean | undefined;
}

export interface GameplayRewardInput {
  readonly id: string;
  readonly sourceId: string;
  readonly itemId?: string | undefined;
  readonly narrativeLinked?: boolean | undefined;
}

export interface GameplayQualityInput {
  readonly encounters: readonly GameplayEncounterInput[];
  readonly objectives?: readonly GameplayObjectiveInput[] | undefined;
  readonly doors?: readonly GameplayDoorInput[] | undefined;
  readonly rewards?: readonly GameplayRewardInput[] | undefined;
  readonly targetPlaytimeMinutes?: number | undefined;
  readonly optionalRoomCount?: number | undefined;
  readonly secretCount?: number | undefined;
  readonly narrativeBeatCount?: number | undefined;
  readonly dimensionOverrides?: Partial<Record<GameplayQualityDimension, number>> | undefined;
  readonly minReleaseScore?: number | undefined;
}

export interface GameplayQualityResult {
  readonly hardGatePassed: boolean;
  readonly totalScore: number;
  readonly breakdown: Readonly<Record<GameplayQualityDimension, GameplayQualityDimensionScore>>;
  readonly defects: readonly GameplayDefect[];
  readonly passedReleaseGate: boolean;
}

export const GAMEPLAY_QUALITY_WEIGHTS: Readonly<Record<GameplayQualityDimension, number>> = {
  encounterVariety: 15,
  bossCounterplay: 20,
  pacing: 15,
  spatialIntegration: 15,
  optionalContent: 10,
  narrativeRewardCoherence: 10,
  resetReliability: 15,
};

export const GAMEPLAY_RELEASE_GATE_MIN_SCORE = 75;

const DIMENSIONS: readonly GameplayQualityDimension[] = [
  "encounterVariety",
  "bossCounterplay",
  "pacing",
  "spatialIntegration",
  "optionalContent",
  "narrativeRewardCoherence",
  "resetReliability",
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function collectDefects(input: GameplayQualityInput): GameplayDefect[] {
  const defects: GameplayDefect[] = [];

  for (const encounter of input.encounters) {
    if (encounter.participantCount <= 0) {
      defects.push({
        code: "EMPTY_ENCOUNTER",
        severity: "blocker",
        targetId: encounter.id,
        message: `Encounter "${encounter.id}" has no participants.`,
      });
    }

    for (const ability of encounter.abilities ?? []) {
      if (ability.supported === false) {
        defects.push({
          code: "UNSUPPORTED_ABILITY",
          severity: "blocker",
          targetId: `${encounter.id}:${ability.id}`,
          message: `Ability "${ability.id}" in encounter "${encounter.id}" is unsupported.`,
        });
      }
    }

    for (const summon of encounter.summons ?? []) {
      const isUnbounded =
        summon.bounded === false ||
        summon.maxActive === undefined ||
        !Number.isFinite(summon.maxActive) ||
        summon.maxActive <= 0;
      if (isUnbounded) {
        defects.push({
          code: "UNBOUNDED_SUMMON",
          severity: "blocker",
          targetId: `${encounter.id}:${summon.id}`,
          message: `Summon "${summon.id}" in encounter "${encounter.id}" is unbounded.`,
        });
      }
    }
  }

  for (const objective of input.objectives ?? []) {
    if (!objective.reachable) {
      defects.push({
        code: "UNREACHABLE_OBJECTIVE",
        severity: "blocker",
        targetId: objective.id,
        message: `Objective "${objective.id}" is unreachable.`,
      });
    }
  }

  const seenRewardIds = new Set<string>();
  const seenRewardKeys = new Set<string>();
  for (const reward of input.rewards ?? []) {
    if (seenRewardIds.has(reward.id)) {
      defects.push({
        code: "DUPLICATED_REWARD",
        severity: "blocker",
        targetId: reward.id,
        message: `Reward id "${reward.id}" is duplicated.`,
      });
      continue;
    }
    seenRewardIds.add(reward.id);

    if (reward.itemId !== undefined) {
      const key = `${reward.sourceId}::${reward.itemId}`;
      if (seenRewardKeys.has(key)) {
        defects.push({
          code: "DUPLICATED_REWARD",
          severity: "blocker",
          targetId: reward.id,
          message: `Reward item "${reward.itemId}" from source "${reward.sourceId}" is duplicated.`,
        });
      } else {
        seenRewardKeys.add(key);
      }
    }
  }

  for (const door of input.doors ?? []) {
    const implicitlyDeadlocked =
      door.unlockConditionCount !== undefined && door.unlockConditionCount <= 0;
    if (door.deadlocked === true || implicitlyDeadlocked) {
      defects.push({
        code: "DEADLOCKED_DOOR",
        severity: "blocker",
        targetId: door.id,
        message: `Door "${door.id}" is deadlocked with no valid unlock path.`,
      });
    }
  }

  return defects;
}

function computeNormalizedScores(
  input: GameplayQualityInput,
): Record<GameplayQualityDimension, number> {
  const encounters = input.encounters;
  const objectives = input.objectives ?? [];
  const doors = input.doors ?? [];
  const rewards = input.rewards ?? [];

  // encounterVariety
  const distinctArchetypes = new Set<string>();
  for (const encounter of encounters) {
    if (encounter.archetype !== undefined && encounter.archetype.length > 0) {
      distinctArchetypes.add(encounter.archetype);
    }
  }
  const encounterVariety =
    encounters.length === 0
      ? 0
      : distinctArchetypes.size > 0
        ? clamp01(distinctArchetypes.size / Math.min(encounters.length, 4))
        : 0.5;

  // bossCounterplay
  const bosses = encounters.filter((e) => e.isBoss === true);
  let bossCounterplay = 0.5;
  if (bosses.length > 0) {
    let bossSum = 0;
    for (const boss of bosses) {
      let score = 0;
      if (boss.hasTelegraph === true) score += 0.4;
      if (boss.hasCounterplay === true) score += 0.4;
      if ((boss.phaseCount ?? 1) >= 2) score += 0.2;
      bossSum += score;
    }
    bossCounterplay = clamp01(bossSum / bosses.length);
  }

  // pacing
  const minutes = input.targetPlaytimeMinutes;
  let pacing = 0.5;
  if (minutes !== undefined && Number.isFinite(minutes) && minutes > 0) {
    if (minutes >= 20 && minutes <= 75) {
      pacing = 1;
    } else if (minutes < 20) {
      pacing = clamp01(minutes / 20);
    } else {
      pacing = clamp01(75 / minutes);
    }
  } else if (encounters.length > 0) {
    pacing = clamp01(encounters.length / 4);
  }

  // spatialIntegration
  let spatialIntegration = 0.5;
  if (encounters.length > 0) {
    const withSpatial = encounters.filter((e) => (e.spatialMechanicCount ?? 0) > 0).length;
    spatialIntegration = clamp01(withSpatial / encounters.length);
  }

  // optionalContent
  const optionalObjectives = objectives.filter((o) => o.optional === true).length;
  const optionalTotal =
    (input.optionalRoomCount ?? 0) + (input.secretCount ?? 0) + optionalObjectives;
  const optionalContent = clamp01(optionalTotal / 3);

  // narrativeRewardCoherence
  let narrativeRewardCoherence = 0.5;
  if (rewards.length > 0) {
    const linkedCount = rewards.filter((r) => r.narrativeLinked === true).length;
    const beatBonus = (input.narrativeBeatCount ?? 0) > 0 ? 0.2 : 0;
    narrativeRewardCoherence = clamp01((linkedCount / rewards.length) * 0.8 + beatBonus);
  } else if ((input.narrativeBeatCount ?? 0) > 0) {
    narrativeRewardCoherence = 0.6;
  }

  // resetReliability
  const totalResetSubjects = encounters.length + doors.length;
  let resetReliability = 1;
  if (totalResetSubjects > 0) {
    const cleanEncounters = encounters.filter((e) => e.resetsCleanly !== false).length;
    const safeDoors = doors.filter(
      (d) => d.hasResetFailSafe !== false && d.deadlocked !== true,
    ).length;
    resetReliability = clamp01((cleanEncounters + safeDoors) / totalResetSubjects);
  }

  const base: Record<GameplayQualityDimension, number> = {
    encounterVariety,
    bossCounterplay,
    pacing,
    spatialIntegration,
    optionalContent,
    narrativeRewardCoherence,
    resetReliability,
  };

  const overrides = input.dimensionOverrides;
  if (overrides !== undefined) {
    for (const dim of DIMENSIONS) {
      const value = overrides[dim];
      if (value !== undefined) {
        base[dim] = clamp01(value);
      }
    }
  }

  return base;
}

export function evaluateGameplayQuality(input: GameplayQualityInput): GameplayQualityResult {
  const defects = collectDefects(input);
  const hardGatePassed = defects.every((d) => d.severity !== "blocker");

  const normalized = computeNormalizedScores(input);
  const breakdown = {} as Record<GameplayQualityDimension, GameplayQualityDimensionScore>;
  let totalScore = 0;

  for (const dimension of DIMENSIONS) {
    const weight = GAMEPLAY_QUALITY_WEIGHTS[dimension];
    const normalizedScore = round2(normalized[dimension]);
    const weightedScore = round2(normalized[dimension] * weight);
    breakdown[dimension] = {
      dimension,
      weight,
      normalizedScore,
      weightedScore,
    };
    totalScore += weightedScore;
  }

  const roundedTotal = round2(totalScore);
  const minReleaseScore = input.minReleaseScore ?? GAMEPLAY_RELEASE_GATE_MIN_SCORE;
  const passedReleaseGate = hardGatePassed && roundedTotal >= minReleaseScore;

  return {
    hardGatePassed,
    totalScore: roundedTotal,
    breakdown,
    defects,
    passedReleaseGate,
  };
}
