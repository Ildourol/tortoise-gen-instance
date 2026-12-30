export const BEHAVIOR_TYPES = [
  "guarding",
  "patrolling",
  "working",
  "training",
  "socializing",
  "worshipping",
  "sleeping",
  "eating",
  "investigating",
  "reinforcing",
  "fleeing",
  "wildlife",
] as const;

export type BehaviorType = (typeof BEHAVIOR_TYPES)[number];

export interface BehaviorSpec {
  readonly behavior: BehaviorType;
  readonly sqlSupported: boolean;
  readonly recommendedEmote: string;
  readonly formation: string;
  readonly supportNote: string;
}

export const BEHAVIOR_CATALOG: Readonly<Record<BehaviorType, BehaviorSpec>> = {
  guarding: {
    behavior: "guarding",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_STAND",
    formation: "paired-post",
    supportNote: "Static spawn with facing orientation and optional guard emote state in creature_addon.",
  },
  patrolling: {
    behavior: "patrolling",
    sqlSupported: true,
    recommendedEmote: "EMOTE_ONESHOT_NONE",
    formation: "loop-route",
    supportNote: "Supported via MovementType=2 and waypoint_data rows with explicit wait times.",
  },
  working: {
    behavior: "working",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_WORK",
    formation: "station-cluster",
    supportNote: "Supported via looping work emote state in creature_addon near prop/station coordinates.",
  },
  training: {
    behavior: "training",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_READY1H",
    formation: "spar-pair",
    supportNote: "Supported via combat-ready emote state in creature_addon facing a dummy or sparring partner.",
  },
  socializing: {
    behavior: "socializing",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_TALK",
    formation: "conversation-ring",
    supportNote: "Supported via looping talk emote state with inward-facing orientations.",
  },
  worshipping: {
    behavior: "worshipping",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_KNEEL",
    formation: "altar-rows",
    supportNote: "Supported via kneel or pray emote state facing a focal altar or shrine.",
  },
  sleeping: {
    behavior: "sleeping",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_SLEEP",
    formation: "bunk-row",
    supportNote: "Supported via sleep emote state in creature_addon aligned to bed or rug coordinates.",
  },
  eating: {
    behavior: "eating",
    sqlSupported: true,
    recommendedEmote: "EMOTE_STATE_EAT",
    formation: "table-group",
    supportNote: "Supported via eat emote state seated or standing around table props.",
  },
  investigating: {
    behavior: "investigating",
    sqlSupported: false,
    recommendedEmote: "EMOTE_ONESHOT_QUESTION",
    formation: "loose-arc",
    supportNote: "Not purely SQL-driven: requires creature AI or scripted event triggers to react to disturbances.",
  },
  reinforcing: {
    behavior: "reinforcing",
    sqlSupported: false,
    recommendedEmote: "EMOTE_ONESHOT_ROAR",
    formation: "call-for-help-wedge",
    supportNote: "Not purely SQL-driven: requires call-for-help AI or linked pull scripting in the server core.",
  },
  fleeing: {
    behavior: "fleeing",
    sqlSupported: false,
    recommendedEmote: "EMOTE_STATE_COWER",
    formation: "retreat-scatter",
    supportNote: "Not purely SQL-driven: requires low-health flee AI flags or scripted retreat paths.",
  },
  wildlife: {
    behavior: "wildlife",
    sqlSupported: true,
    recommendedEmote: "EMOTE_ONESHOT_NONE",
    formation: "ambient-scatter",
    supportNote: "Supported via random movement radius (MovementType=1, spawndist) for ambient fauna.",
  },
};

export type RoomSize = "small" | "medium" | "boss";

export interface ScaleBand {
  readonly min: number;
  readonly max: number;
}

export const SCALE_BANDS: Readonly<Record<RoomSize, ScaleBand>> = {
  small: { min: 0.5, max: 0.9 },
  medium: { min: 0.95, max: 1.2 },
  boss: { min: 1.5, max: 2.2 },
};

export interface BehaviorRequest {
  readonly behavior: BehaviorType;
  readonly count: number;
  readonly creatureTemplateId?: number;
}

export interface RoomPopulationInput {
  readonly roomId: string;
  readonly roomSize: RoomSize;
  readonly requests: readonly BehaviorRequest[];
}

export interface NpcPlanEntry {
  readonly slotId: string;
  readonly behavior: BehaviorType;
  readonly sqlSupported: boolean;
  readonly scale: number;
  readonly recommendedEmote: string;
  readonly formation: string;
  readonly supportNote: string;
  readonly creatureTemplateId?: number;
}

export interface UnsupportedBehaviorReport {
  readonly behavior: BehaviorType;
  readonly count: number;
  readonly recommendedEmote: string;
  readonly formation: string;
  readonly supportNote: string;
}

export interface RoomPopulationSummary {
  readonly totalNpcs: number;
  readonly sqlSupportedCount: number;
  readonly unsupportedCount: number;
}

export interface RoomPopulationPlan {
  readonly roomId: string;
  readonly roomSize: RoomSize;
  readonly scaleBand: ScaleBand;
  readonly entries: readonly NpcPlanEntry[];
  readonly unsupportedBehaviors: readonly UnsupportedBehaviorReport[];
  readonly summary: RoomPopulationSummary;
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeScale(band: ScaleBand, index: number, total: number): number {
  if (total <= 1) {
    return roundToTwoDecimals((band.min + band.max) / 2);
  }
  const ratio = index / (total - 1);
  return roundToTwoDecimals(band.min + (band.max - band.min) * ratio);
}

export function planRoomPopulation(input: RoomPopulationInput): RoomPopulationPlan {
  const scaleBand = SCALE_BANDS[input.roomSize];
  const entries: NpcPlanEntry[] = [];
  const unsupportedCounts = new Map<BehaviorType, number>();

  const totalNpcs = input.requests.reduce((sum, req) => sum + Math.max(0, Math.floor(req.count)), 0);
  let globalIndex = 0;

  for (const request of input.requests) {
    const count = Math.max(0, Math.floor(request.count));
    if (count === 0) {
      continue;
    }

    const spec = BEHAVIOR_CATALOG[request.behavior];
    if (!spec.sqlSupported) {
      unsupportedCounts.set(request.behavior, (unsupportedCounts.get(request.behavior) ?? 0) + count);
    }

    for (let i = 0; i < count; i++) {
      const entry: NpcPlanEntry = {
        slotId: `${input.roomId}:${request.behavior}:${i + 1}`,
        behavior: spec.behavior,
        sqlSupported: spec.sqlSupported,
        scale: computeScale(scaleBand, globalIndex, totalNpcs),
        recommendedEmote: spec.recommendedEmote,
        formation: spec.formation,
        supportNote: spec.supportNote,
        ...(request.creatureTemplateId !== undefined
          ? { creatureTemplateId: request.creatureTemplateId }
          : {}),
      };
      entries.push(entry);
      globalIndex++;
    }
  }

  const unsupportedBehaviors: UnsupportedBehaviorReport[] = [];
  for (const [behavior, count] of unsupportedCounts) {
    const spec = BEHAVIOR_CATALOG[behavior];
    unsupportedBehaviors.push({
      behavior,
      count,
      recommendedEmote: spec.recommendedEmote,
      formation: spec.formation,
      supportNote: spec.supportNote,
    });
  }

  const unsupportedCount = unsupportedBehaviors.reduce((sum, item) => sum + item.count, 0);

  return {
    roomId: input.roomId,
    roomSize: input.roomSize,
    scaleBand,
    entries,
    unsupportedBehaviors,
    summary: {
      totalNpcs: entries.length,
      sqlSupportedCount: entries.length - unsupportedCount,
      unsupportedCount,
    },
  };
}
