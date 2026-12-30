import { bounded, stream } from "../core/prng.ts";

export type ConceptTopology =
  | "layered-city"
  | "branching-fortress"
  | "exploration-complex"
  | "vertical-tower"
  | "cavern-network";

export type ConceptSelectionMode = "auto" | "user-selected" | "preview-only";

export interface ConceptScores {
  readonly briefFit: number;
  readonly nativePlausibility: number;
  readonly spatialInterest: number;
  readonly gameplay: number;
  readonly feasibility: number;
  readonly performance: number;
  readonly diversity: number;
}

export interface DungeonConcept {
  readonly id: string;
  readonly title: string;
  readonly topology: ConceptTopology;
  readonly themeId: string;
  readonly estimatedMinutes: number;
  readonly floorCount: number;
  readonly roomCount: number;
  readonly bossCount: number;
  readonly scores: ConceptScores;
  readonly totalScore: number;
  readonly rationale: string;
  readonly risks: readonly string[];
}

export interface ConceptStudioInput {
  readonly brief: string;
  readonly seed: number;
  readonly themeId?: string | undefined;
  readonly targetMinutes?: number | undefined;
  readonly targetBossCount?: number | undefined;
  readonly mode?: ConceptSelectionMode | undefined;
  readonly selectedConceptId?: string | undefined;
  readonly preferredTopologies?: readonly ConceptTopology[] | undefined;
}

export interface ConceptStudioResult {
  readonly seed: number;
  readonly mode: ConceptSelectionMode;
  readonly concepts: readonly [DungeonConcept, DungeonConcept, DungeonConcept];
  readonly selectedConceptId: string | null;
  readonly winner: DungeonConcept | null;
  readonly selectionRationale: string;
}

interface TopologyBlueprint {
  readonly topology: ConceptTopology;
  readonly titlePrefixes: readonly string[];
  readonly titleSuffixes: readonly string[];
  readonly baseFloors: readonly [number, number];
  readonly baseRooms: readonly [number, number];
  readonly baseBosses: readonly [number, number];
  readonly baseMinutes: readonly [number, number];
  readonly keywords: readonly string[];
  readonly baseScores: Omit<ConceptScores, "briefFit">;
  readonly risks: readonly string[];
  readonly summary: string;
}

const DEFAULT_THEMES: readonly string[] = [
  "obsidian-citadel",
  "sunken-sanctum",
  "verdant-ruins",
  "frostbound-vault",
  "ashen-foundry",
];

const ALL_TOPOLOGIES: readonly ConceptTopology[] = [
  "layered-city",
  "branching-fortress",
  "exploration-complex",
  "vertical-tower",
  "cavern-network",
];

const TOPOLOGY_BLUEPRINTS: Readonly<Record<ConceptTopology, TopologyBlueprint>> = {
  "layered-city": {
    topology: "layered-city",
    titlePrefixes: ["Sunken", "Lantern", "Terraced"],
    titleSuffixes: ["District", "Undercity", "Quarter"],
    baseFloors: [2, 3],
    baseRooms: [14, 20],
    baseBosses: [3, 4],
    baseMinutes: [40, 60],
    keywords: ["city", "street", "district", "market", "urban", "quarter", "plaza", "town"],
    baseScores: {
      nativePlausibility: 84,
      spatialInterest: 92,
      gameplay: 86,
      feasibility: 78,
      performance: 76,
      diversity: 90,
    },
    risks: [
      "Sightline overlap across elevated terraces can inflate draw calls if portals are under-specified.",
      "Multi-route street loops require clear leading lines to prevent party disorientation.",
    ],
    summary: "Interconnected urban tiers with vertical sightlines, side alleys, and plaza boss arenas.",
  },
  "branching-fortress": {
    topology: "branching-fortress",
    titlePrefixes: ["Iron", "Bastion", "Scarlet"],
    titleSuffixes: ["Keep", "Citadel", "Stronghold"],
    baseFloors: [2, 3],
    baseRooms: [12, 18],
    baseBosses: [3, 5],
    baseMinutes: [35, 55],
    keywords: ["fortress", "keep", "castle", "citadel", "wing", "barracks", "gate", "fort"],
    baseScores: {
      nativePlausibility: 92,
      spatialInterest: 82,
      gameplay: 88,
      feasibility: 90,
      performance: 88,
      diversity: 78,
    },
    risks: [
      "Symmetric wing layouts can feel repetitive without distinct landmark props per wing.",
      "Locked shortcut gates need strict server-state reset handling on soft resets.",
    ],
    summary: "Defensible central hub radiating into distinct military wings with tactical shortcut loops.",
  },
  "exploration-complex": {
    topology: "exploration-complex",
    titlePrefixes: ["Forgotten", "Arcane", "Ruined"],
    titleSuffixes: ["Archives", "Labyrinth", "Sanctum"],
    baseFloors: [1, 3],
    baseRooms: [16, 24],
    baseBosses: [4, 6],
    baseMinutes: [50, 75],
    keywords: ["explore", "complex", "ruins", "archive", "vault", "temple", "labyrinth", "secret"],
    baseScores: {
      nativePlausibility: 86,
      spatialInterest: 90,
      gameplay: 90,
      feasibility: 80,
      performance: 80,
      diversity: 92,
    },
    risks: [
      "Optional wings risk feeling unrewarding unless tied to clear environmental storytelling or loot.",
      "Larger room counts increase navmesh generation and validation time.",
    ],
    summary: "Sprawling interconnected chambers mixing a critical path with optional lore and treasure wings.",
  },
  "vertical-tower": {
    topology: "vertical-tower",
    titlePrefixes: ["Spire of", "Astral", "Obsidian"],
    titleSuffixes: ["Spire", "Tower", "Ascent"],
    baseFloors: [4, 6],
    baseRooms: [10, 16],
    baseBosses: [3, 4],
    baseMinutes: [30, 50],
    keywords: ["tower", "spire", "vertical", "ascent", "climb", "floor", "roof", "sanctuary"],
    baseScores: {
      nativePlausibility: 82,
      spatialInterest: 88,
      gameplay: 82,
      feasibility: 84,
      performance: 90,
      diversity: 84,
    },
    risks: [
      "Stacked collision geometry demands careful Z-height separation for vmap/mmap extraction.",
      "Linear floor progression reduces non-linear route choice during replays.",
    ],
    summary: "Stacked ascending tiers culminating in a dramatic summit encounter with tight pacing.",
  },
  "cavern-network": {
    topology: "cavern-network",
    titlePrefixes: ["Hollow", "Deep", "Cinder"],
    titleSuffixes: ["Caverns", "Delve", "Grotto"],
    baseFloors: [1, 2],
    baseRooms: [12, 18],
    baseBosses: [2, 4],
    baseMinutes: [30, 50],
    keywords: ["cave", "cavern", "mine", "grotto", "underground", "tunnel", "crystal", "depths"],
    baseScores: {
      nativePlausibility: 90,
      spatialInterest: 84,
      gameplay: 84,
      feasibility: 86,
      performance: 84,
      diversity: 80,
    },
    risks: [
      "Organic curved tunnels can create camera-clipping pockets if ceiling clearance is too low.",
      "Natural stone palettes require lighting contrast shifts to maintain landmark readability.",
    ],
    summary: "Organic subterranean chambers linked by looping tunnels, overlooks, and subterranean pools.",
  },
};

const SCORE_WEIGHTS: Readonly<Record<keyof ConceptScores, number>> = {
  briefFit: 0.24,
  nativePlausibility: 0.16,
  spatialInterest: 0.16,
  gameplay: 0.18,
  feasibility: 0.1,
  performance: 0.08,
  diversity: 0.08,
};

const PRNG_RETRY_CAP = 64;

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function pickRange(draw: () => number, range: readonly [number, number]): number {
  const [min, max] = range;
  if (max <= min) return min;
  return min + bounded(draw, max - min + 1, PRNG_RETRY_CAP);
}

function computeBriefFit(
  brief: string,
  blueprint: TopologyBlueprint,
  estimatedMinutes: number,
  bossCount: number,
  targetMinutes: number | undefined,
  targetBossCount: number | undefined,
): number {
  const normalized = brief.toLowerCase();
  let score = 68;

  let keywordHits = 0;
  for (const kw of blueprint.keywords) {
    if (normalized.includes(kw)) {
      keywordHits += 1;
    }
  }
  score += Math.min(20, keywordHits * 7);

  if (targetMinutes !== undefined && Number.isFinite(targetMinutes) && targetMinutes > 0) {
    const diff = Math.abs(estimatedMinutes - targetMinutes);
    score += Math.max(-15, 10 - diff * 0.4);
  }

  if (targetBossCount !== undefined && Number.isFinite(targetBossCount) && targetBossCount > 0) {
    const diff = Math.abs(bossCount - targetBossCount);
    score += Math.max(-12, 8 - diff * 4);
  }

  return clampScore(score);
}

function computeTotalScore(scores: ConceptScores): number {
  const weighted =
    scores.briefFit * SCORE_WEIGHTS.briefFit +
    scores.nativePlausibility * SCORE_WEIGHTS.nativePlausibility +
    scores.spatialInterest * SCORE_WEIGHTS.spatialInterest +
    scores.gameplay * SCORE_WEIGHTS.gameplay +
    scores.feasibility * SCORE_WEIGHTS.feasibility +
    scores.performance * SCORE_WEIGHTS.performance +
    scores.diversity * SCORE_WEIGHTS.diversity;
  return roundTwo(weighted);
}

function chooseTopologies(
  seed: number,
  preferredTopologies: readonly ConceptTopology[] | undefined,
): readonly [ConceptTopology, ConceptTopology, ConceptTopology] {
  const draw = stream(seed, 0, "concept-studio", "topology-selection", 0, 0, 0, "pick-3");
  const pool: ConceptTopology[] = [];

  if (preferredTopologies !== undefined) {
    for (const topology of preferredTopologies) {
      if (!pool.includes(topology)) {
        pool.push(topology);
      }
    }
  }

  const remaining = ALL_TOPOLOGIES.filter((t) => !pool.includes(t));
  while (pool.length < 3 && remaining.length > 0) {
    const idx = bounded(draw, remaining.length, PRNG_RETRY_CAP);
    const chosen = remaining.splice(idx, 1)[0];
    if (chosen !== undefined) {
      pool.push(chosen);
    }
  }

  const first = pool[0] ?? "branching-fortress";
  const second = pool[1] ?? "layered-city";
  const third = pool[2] ?? "cavern-network";
  return [first, second, third];
}

function buildConcept(
  input: ConceptStudioInput,
  topology: ConceptTopology,
  slotIndex: number,
): DungeonConcept {
  const blueprint = TOPOLOGY_BLUEPRINTS[topology];
  const draw = stream(input.seed, 0, "concept-studio", "concept-build", slotIndex, 0, 0, topology);

  const prefixIdx = bounded(draw, blueprint.titlePrefixes.length, PRNG_RETRY_CAP);
  const suffixIdx = bounded(draw, blueprint.titleSuffixes.length, PRNG_RETRY_CAP);
  const prefix = blueprint.titlePrefixes[prefixIdx] ?? "Ancient";
  const suffix = blueprint.titleSuffixes[suffixIdx] ?? "Delve";
  const title = `${prefix} ${suffix}`;

  const themeIdx = bounded(draw, DEFAULT_THEMES.length, PRNG_RETRY_CAP);
  const themeId =
    input.themeId !== undefined && input.themeId.trim().length > 0
      ? input.themeId.trim()
      : (DEFAULT_THEMES[themeIdx] ?? "obsidian-citadel");

  const floorCount = pickRange(draw, blueprint.baseFloors);
  const roomCount = pickRange(draw, blueprint.baseRooms);
  const bossCount =
    input.targetBossCount !== undefined && Number.isFinite(input.targetBossCount) && input.targetBossCount >= 1
      ? Math.round(input.targetBossCount)
      : pickRange(draw, blueprint.baseBosses);

  const rawMinutes = pickRange(draw, blueprint.baseMinutes);
  const estimatedMinutes =
    input.targetMinutes !== undefined && Number.isFinite(input.targetMinutes) && input.targetMinutes >= 10
      ? Math.round((rawMinutes + input.targetMinutes) / 2)
      : rawMinutes;

  const briefFit = computeBriefFit(
    input.brief,
    blueprint,
    estimatedMinutes,
    bossCount,
    input.targetMinutes,
    input.targetBossCount,
  );

  // Small deterministic jitter (+/- 3) so tied blueprints still separate cleanly.
  const jitter = () => bounded(draw, 7, PRNG_RETRY_CAP) - 3;

  const scores: ConceptScores = {
    briefFit,
    nativePlausibility: clampScore(blueprint.baseScores.nativePlausibility + jitter()),
    spatialInterest: clampScore(blueprint.baseScores.spatialInterest + jitter()),
    gameplay: clampScore(blueprint.baseScores.gameplay + jitter()),
    feasibility: clampScore(blueprint.baseScores.feasibility + jitter()),
    performance: clampScore(blueprint.baseScores.performance + jitter()),
    diversity: clampScore(blueprint.baseScores.diversity + jitter()),
  };

  const totalScore = computeTotalScore(scores);
  const id = `concept-${slotIndex + 1}-${topology}`;
  const rationale = `${blueprint.summary} Scored ${totalScore.toFixed(2)} overall (briefFit=${scores.briefFit}, gameplay=${scores.gameplay}, nativePlausibility=${scores.nativePlausibility}).`;

  return {
    id,
    title,
    topology,
    themeId,
    estimatedMinutes,
    floorCount,
    roomCount,
    bossCount,
    scores,
    totalScore,
    rationale,
    risks: [...blueprint.risks],
  };
}

export function generateCompetingConcepts(input: ConceptStudioInput): ConceptStudioResult {
  const mode: ConceptSelectionMode = input.mode ?? "auto";
  const topologies = chooseTopologies(input.seed, input.preferredTopologies);

  const concepts: readonly [DungeonConcept, DungeonConcept, DungeonConcept] = [
    buildConcept(input, topologies[0], 0),
    buildConcept(input, topologies[1], 1),
    buildConcept(input, topologies[2], 2),
  ];

  const ranked = [...concepts].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.scores.briefFit !== a.scores.briefFit) return b.scores.briefFit - a.scores.briefFit;
    return a.id.localeCompare(b.id);
  });

  if (mode === "preview-only") {
    return {
      seed: input.seed,
      mode,
      concepts,
      selectedConceptId: null,
      winner: null,
      selectionRationale:
        "Preview-only mode: generated 3 competing concepts without locking a winner.",
    };
  }

  if (mode === "user-selected") {
    const requestedId = input.selectedConceptId;
    const matched =
      requestedId !== undefined
        ? concepts.find((concept) => concept.id === requestedId)
        : undefined;

    if (matched !== undefined) {
      return {
        seed: input.seed,
        mode,
        concepts,
        selectedConceptId: matched.id,
        winner: matched,
        selectionRationale: `User selected ${matched.id} ("${matched.title}", topology=${matched.topology}, totalScore=${matched.totalScore.toFixed(2)}).`,
      };
    }

    const fallbackWinner = ranked[0] ?? concepts[0];
    return {
      seed: input.seed,
      mode,
      concepts,
      selectedConceptId: fallbackWinner.id,
      winner: fallbackWinner,
      selectionRationale: `User-selected concept id "${requestedId ?? "(none)"}" was not found; defaulted to highest-scoring concept ${fallbackWinner.id} ("${fallbackWinner.title}", totalScore=${fallbackWinner.totalScore.toFixed(2)}).`,
    };
  }

  const autoWinner = ranked[0] ?? concepts[0];
  const runnerUp = ranked[1];
  const margin = runnerUp !== undefined ? roundTwo(autoWinner.totalScore - runnerUp.totalScore) : 0;

  return {
    seed: input.seed,
    mode,
    concepts,
    selectedConceptId: autoWinner.id,
    winner: autoWinner,
    selectionRationale: `Auto-selected ${autoWinner.id} ("${autoWinner.title}", topology=${autoWinner.topology}) with totalScore=${autoWinner.totalScore.toFixed(2)}${runnerUp !== undefined ? `, leading ${runnerUp.id} by ${margin.toFixed(2)} points` : ""}.`,
  };
}
