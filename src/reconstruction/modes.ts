import { canonical, sha256 } from "../core/hash.ts";
import {
  stableSpatialId,
  type SpatialGraph,
  type SpatialOrigin,
} from "./spatial-graph.ts";

export const RECONSTRUCTION_MODES = [
  "faithful",
  "similar",
  "hybrid",
  "enhanced",
  "creative",
  "description-driven",
  "image-driven",
  "video-driven",
  "encounter-only",
  "modify-existing",
] as const;

export type ReconstructionMode = (typeof RECONSTRUCTION_MODES)[number];

export interface ReconstructionModeConfig {
  readonly layout: ReconstructionMode;
  readonly visual: ReconstructionMode;
  readonly encounter: ReconstructionMode;
  readonly behavior: ReconstructionMode;
}

export interface SourceEvidenceRecord {
  readonly id: string;
  readonly kind: "description" | "image" | "video" | "combat-log" | "existing-map" | "manual";
  readonly confidence: number;
  readonly timestampMs?: number;
  readonly summary: string;
  readonly roomIds: readonly string[];
  readonly mechanicIds: readonly string[];
}

export interface AmbiguityCandidate {
  readonly id: string;
  readonly topic: string;
  readonly chosenOption: string;
  readonly alternativeOptions: readonly string[];
  readonly sourceIds: readonly string[];
  readonly confidenceGap: number;
}

export interface TransitionSpaceSpec {
  readonly id: string;
  readonly fromRoomId: string;
  readonly toRoomId: string;
  readonly origin: Extract<SpatialOrigin, "inferred" | "invented">;
  readonly reason: string;
  readonly widthYards: number;
  readonly heightYards: number;
  readonly sourceIds: readonly string[];
}

export interface FidelityDimensionScore {
  readonly dimension:
    | "topology"
    | "scale"
    | "visuals"
    | "atmosphere"
    | "encounters"
    | "patrols"
    | "pacing";
  readonly rawScore: number;
  readonly weight: number;
  readonly sourceConfidence: number;
  readonly weightedScore: number;
  readonly note: string;
}

export interface FidelityReport {
  readonly modeProfile: ReconstructionModeConfig;
  readonly dimensions: readonly FidelityDimensionScore[];
  readonly overallWeightedScore: number;
  readonly sourceConfidenceMean: number;
}

export interface PlanIssue {
  readonly code: "MISSING_BASE_GRAPH" | "MISSING_SOURCE_KIND" | "LOCK_CONFLICT";
  readonly severity: "error" | "warning";
  readonly message: string;
  readonly dimension?: keyof ReconstructionModeConfig;
}

export interface ReconstructionPlanInput {
  readonly projectId: string;
  readonly modes: ReconstructionModeConfig;
  readonly baseGraph?: SpatialGraph;
  readonly evidence: readonly SourceEvidenceRecord[];
  readonly lockedIds?: readonly string[];
  readonly lockedPointers?: readonly string[];
  readonly ambiguities?: readonly AmbiguityCandidate[];
  readonly requestedTransitions?: readonly {
    readonly fromRoomId: string;
    readonly toRoomId: string;
    readonly reason: string;
    readonly origin?: "inferred" | "invented";
  }[];
  readonly observedCoverage?: {
    readonly topology?: number;
    readonly scale?: number;
    readonly visuals?: number;
    readonly atmosphere?: number;
    readonly encounters?: number;
    readonly patrols?: number;
    readonly pacing?: number;
  };
}

export interface ReconstructionPlan {
  readonly schemaVersion: 1;
  readonly planId: string;
  readonly projectId: string;
  readonly requestedModes: ReconstructionModeConfig;
  readonly substitutedModes: false;
  readonly issues: readonly PlanIssue[];
  readonly ready: boolean;
  readonly transitions: readonly TransitionSpaceSpec[];
  readonly alternatives: readonly AmbiguityCandidate[];
  readonly preservedLocks: {
    readonly ids: readonly string[];
    readonly pointers: readonly string[];
  };
  readonly traceability: {
    readonly sourceToRooms: Readonly<Record<string, readonly string[]>>;
    readonly sourceToMechanics: Readonly<Record<string, readonly string[]>>;
  };
  readonly fidelityReport: FidelityReport;
}

type DimensionWeights = Readonly<
  Record<FidelityDimensionScore["dimension"], number>
>;

const MODE_WEIGHT_TEMPLATES: Readonly<Record<ReconstructionMode, DimensionWeights>> = {
  faithful: {
    topology: 1.0,
    scale: 1.0,
    visuals: 1.0,
    atmosphere: 0.9,
    encounters: 1.0,
    patrols: 0.95,
    pacing: 0.9,
  },
  similar: {
    topology: 0.75,
    scale: 0.7,
    visuals: 0.75,
    atmosphere: 0.8,
    encounters: 0.8,
    patrols: 0.7,
    pacing: 0.75,
  },
  hybrid: {
    topology: 0.85,
    scale: 0.75,
    visuals: 0.8,
    atmosphere: 0.8,
    encounters: 0.9,
    patrols: 0.8,
    pacing: 0.85,
  },
  enhanced: {
    topology: 0.7,
    scale: 0.7,
    visuals: 0.9,
    atmosphere: 0.95,
    encounters: 0.85,
    patrols: 0.85,
    pacing: 0.9,
  },
  creative: {
    topology: 0.5,
    scale: 0.55,
    visuals: 0.95,
    atmosphere: 1.0,
    encounters: 0.85,
    patrols: 0.8,
    pacing: 0.95,
  },
  "description-driven": {
    topology: 0.65,
    scale: 0.55,
    visuals: 0.6,
    atmosphere: 0.75,
    encounters: 0.8,
    patrols: 0.55,
    pacing: 0.7,
  },
  "image-driven": {
    topology: 0.55,
    scale: 0.6,
    visuals: 1.0,
    atmosphere: 0.95,
    encounters: 0.35,
    patrols: 0.25,
    pacing: 0.4,
  },
  "video-driven": {
    topology: 0.85,
    scale: 0.8,
    visuals: 0.9,
    atmosphere: 0.85,
    encounters: 0.95,
    patrols: 0.9,
    pacing: 0.95,
  },
  "encounter-only": {
    topology: 0.3,
    scale: 0.2,
    visuals: 0.2,
    atmosphere: 0.2,
    encounters: 1.0,
    patrols: 0.8,
    pacing: 0.9,
  },
  "modify-existing": {
    topology: 0.95,
    scale: 0.95,
    visuals: 0.85,
    atmosphere: 0.85,
    encounters: 0.95,
    patrols: 0.9,
    pacing: 0.9,
  },
};

const FIDELITY_DIMENSIONS: readonly FidelityDimensionScore["dimension"][] = [
  "topology",
  "scale",
  "visuals",
  "atmosphere",
  "encounters",
  "patrols",
  "pacing",
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function meanConfidence(evidence: readonly SourceEvidenceRecord[]): number {
  if (evidence.length === 0) return 0;
  let sum = 0;
  for (const ev of evidence) {
    sum += clamp01(ev.confidence);
  }
  return round4(sum / evidence.length);
}

function modeForDimension(
  dim: FidelityDimensionScore["dimension"],
  modes: ReconstructionModeConfig,
): ReconstructionMode {
  switch (dim) {
    case "topology":
    case "scale":
      return modes.layout;
    case "visuals":
    case "atmosphere":
      return modes.visual;
    case "encounters":
      return modes.encounter;
    case "patrols":
    case "pacing":
      return modes.behavior;
  }
}

export function buildReconstructionPlan(
  input: ReconstructionPlanInput,
): ReconstructionPlan {
  const issues: PlanIssue[] = [];
  const evidenceKinds = new Set(input.evidence.map((e) => e.kind));

  const modeEntries: readonly [keyof ReconstructionModeConfig, ReconstructionMode][] = [
    ["layout", input.modes.layout],
    ["visual", input.modes.visual],
    ["encounter", input.modes.encounter],
    ["behavior", input.modes.behavior],
  ];

  for (const [dim, mode] of modeEntries) {
    if (mode === "modify-existing" && input.baseGraph === undefined) {
      issues.push({
        code: "MISSING_BASE_GRAPH",
        severity: "error",
        dimension: dim,
        message: `Mode 'modify-existing' on '${dim}' requires a baseGraph; refusing to substitute another mode.`,
      });
    }
    if (mode === "image-driven" && !evidenceKinds.has("image")) {
      issues.push({
        code: "MISSING_SOURCE_KIND",
        severity: "warning",
        dimension: dim,
        message: `Mode 'image-driven' on '${dim}' has no image evidence; mode is preserved without silent substitution.`,
      });
    }
    if (mode === "video-driven" && !evidenceKinds.has("video")) {
      issues.push({
        code: "MISSING_SOURCE_KIND",
        severity: "warning",
        dimension: dim,
        message: `Mode 'video-driven' on '${dim}' has no video evidence; mode is preserved without silent substitution.`,
      });
    }
    if (mode === "description-driven" && !evidenceKinds.has("description")) {
      issues.push({
        code: "MISSING_SOURCE_KIND",
        severity: "warning",
        dimension: dim,
        message: `Mode 'description-driven' on '${dim}' has no description evidence; mode is preserved without silent substitution.`,
      });
    }
  }

  const transitions: TransitionSpaceSpec[] = (input.requestedTransitions ?? []).map(
    (t) => ({
      id: stableSpatialId("transition", `${t.fromRoomId}->${t.toRoomId}:${t.reason}`),
      fromRoomId: t.fromRoomId,
      toRoomId: t.toRoomId,
      // Transitions are explicitly never labeled 'observed'
      origin: t.origin === "inferred" ? "inferred" : "invented",
      reason: t.reason,
      widthYards: 5,
      heightYards: 6,
      sourceIds: input.evidence.map((e) => e.id).sort(),
    }),
  );

  const sourceToRooms: Record<string, readonly string[]> = {};
  const sourceToMechanics: Record<string, readonly string[]> = {};
  for (const ev of [...input.evidence].sort((a, b) => a.id.localeCompare(b.id))) {
    sourceToRooms[ev.id] = [...new Set(ev.roomIds)].sort();
    sourceToMechanics[ev.id] = [...new Set(ev.mechanicIds)].sort();
  }

  const lockedIds = [...new Set(input.lockedIds ?? [])].sort();
  const lockedPointers = [...new Set(input.lockedPointers ?? [])].sort();

  const confidenceMean = meanConfidence(input.evidence);
  const coverage = input.observedCoverage ?? {};
  const dimensions: FidelityDimensionScore[] = [];
  let weightSum = 0;
  let weightedTotal = 0;

  for (const dim of FIDELITY_DIMENSIONS) {
    const activeMode = modeForDimension(dim, input.modes);
    const weight = MODE_WEIGHT_TEMPLATES[activeMode][dim];
    const hasObservedCoverage = coverage[dim] !== undefined;
    const rawScore = clamp01(coverage[dim] ?? confidenceMean);
    const confidenceFactor =
      confidenceMean === 0 && !hasObservedCoverage ? 0 : 0.25 + 0.75 * confidenceMean;
    const weightedScore = round4(rawScore * weight * confidenceFactor);
    weightSum += weight;
    weightedTotal += weightedScore;
    dimensions.push({
      dimension: dim,
      rawScore: round4(rawScore),
      weight,
      sourceConfidence: confidenceMean,
      weightedScore,
      note: `Evaluated under mode '${activeMode}' with source confidence ${confidenceMean}.`,
    });
  }

  const overallWeightedScore =
    weightSum > 0 ? round4(weightedTotal / weightSum) : 0;

  const normalizedTransitions = (input.requestedTransitions ?? []).map((t) => ({
    fromRoomId: t.fromRoomId,
    toRoomId: t.toRoomId,
    reason: t.reason,
    origin: t.origin === "inferred" ? "inferred" : "invented",
  }));
  const ambiguityIds = [...new Set((input.ambiguities ?? []).map((a) => a.id))].sort();

  const planId = `plan-${sha256(
    canonical([
      input.projectId,
      input.modes.layout,
      input.modes.visual,
      input.modes.encounter,
      input.modes.behavior,
      input.baseGraph?.graphId ?? null,
      lockedIds,
      lockedPointers,
      input.evidence.map((e) => e.id).sort(),
      normalizedTransitions,
      input.observedCoverage ?? null,
      ambiguityIds,
    ]),
  ).slice(0, 12)}`;

  return {
    schemaVersion: 1,
    planId,
    projectId: input.projectId,
    requestedModes: { ...input.modes },
    substitutedModes: false,
    issues,
    ready: !issues.some((i) => i.severity === "error"),
    transitions,
    alternatives: input.ambiguities ?? [],
    preservedLocks: {
      ids: lockedIds,
      pointers: lockedPointers,
    },
    traceability: {
      sourceToRooms,
      sourceToMechanics,
    },
    fidelityReport: {
      modeProfile: { ...input.modes },
      dimensions,
      overallWeightedScore,
      sourceConfidenceMean: confidenceMean,
    },
  };
}
