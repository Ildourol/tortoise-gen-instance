export const WORKFLOW_STAGES = [
  "intake",
  "discover",
  "design",
  "select",
  "plan",
  "compile",
  "validate",
  "review",
  "playtest",
  "refine",
  "package",
  "learn",
] as const;

export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];

export type WorkflowInputKind =
  | "prompt"
  | "blueprint"
  | "video"
  | "images"
  | "transcript"
  | "reference-map"
  | "hybrid";

export type CapabilityStatus = "implemented" | "external-gated";

export type CapabilityId =
  | "adt-format"
  | "mpq-pack"
  | "decorate-compiler"
  | "theme-registry"
  | "room-archetypes"
  | "living-population"
  | "design-quality"
  | "creative-mode"
  | "multi-agent-planner"
  | "heightfield"
  | "verify-mpq"
  | "audit-loop"
  | "multimodal-ingest"
  | "turtle-agent-playtest"
  | "doc-usage-verifier"
  | "map-check"
  | "water-tools"
  | "terrain-tools"
  | "adt-diff-and-id"
  | "compat-112"
  | "gameplay-quality"
  | "concept-studio"
  | "native-patterns"
  | "iterative-repair"
  | "multi-agent-orchestrator"
  | "adt-relocate"
  | "chunk-transform";

export interface CapabilityDefinition {
  readonly id: CapabilityId;
  readonly label: string;
  readonly status: CapabilityStatus;
  readonly modulePath: string;
  readonly applicableInputs: readonly WorkflowInputKind[];
  readonly stages: readonly WorkflowStage[];
  readonly gateNote?: string;
}

const ALL_INPUTS: readonly WorkflowInputKind[] = [
  "prompt",
  "blueprint",
  "video",
  "images",
  "transcript",
  "reference-map",
  "hybrid",
];

const MULTIMODAL_INPUTS: readonly WorkflowInputKind[] = [
  "video",
  "images",
  "transcript",
  "hybrid",
];

export const CAPABILITY_REGISTRY: readonly CapabilityDefinition[] = [
  {
    id: "adt-format",
    label: "ADT Binary Format Codec",
    status: "implemented",
    modulePath: "src/formats/adt/index.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["compile", "package"],
  },
  {
    id: "mpq-pack",
    label: "MPQ Archive Packer",
    status: "implemented",
    modulePath: "src/formats/mpq/index.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["package"],
  },
  {
    id: "decorate-compiler",
    label: "Decoration Compiler",
    status: "implemented",
    modulePath: "src/compiler/decorate.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["compile"],
  },
  {
    id: "theme-registry",
    label: "Environment Theme Registry",
    status: "implemented",
    modulePath: "src/environment/theme-registry.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["discover", "design"],
  },
  {
    id: "room-archetypes",
    label: "Room Archetypes Catalog",
    status: "implemented",
    modulePath: "src/design/room-archetypes.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["design", "plan"],
  },
  {
    id: "living-population",
    label: "Living Population Planner",
    status: "implemented",
    modulePath: "src/population/living-population.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["design", "compile"],
  },
  {
    id: "design-quality",
    label: "Design Quality Evaluator",
    status: "implemented",
    modulePath: "src/quality/design-quality.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["validate", "review"],
  },
  {
    id: "creative-mode",
    label: "Creative Reconstruction Mode",
    status: "implemented",
    modulePath: "src/reconstruction/creative.ts",
    applicableInputs: ["prompt", "images", "transcript", "hybrid"],
    stages: ["design", "plan"],
  },
  {
    id: "multi-agent-planner",
    label: "Multi-Agent Spatial Planner",
    status: "implemented",
    modulePath: "src/v42/multi-agent.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["plan", "refine"],
  },
  {
    id: "heightfield",
    label: "Heightfield Terrain Compiler",
    status: "implemented",
    modulePath: "src/compiler/terrain.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["compile"],
  },
  {
    id: "verify-mpq",
    label: "MPQ Integrity Verifier",
    status: "implemented",
    modulePath: "src/assets/verify-mpq.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["validate", "package"],
  },
  {
    id: "audit-loop",
    label: "Iterative Audit Loop",
    status: "implemented",
    modulePath: "src/v42/audit-loop.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["review", "refine", "learn"],
  },
  {
    id: "multimodal-ingest",
    label: "Multimodal Reference Ingest",
    status: "implemented",
    modulePath: "src/multimodal/index.ts",
    applicableInputs: MULTIMODAL_INPUTS,
    stages: ["intake", "discover"],
  },
  {
    id: "turtle-agent-playtest",
    label: "Turtle-Agent Attached Playtest",
    status: "external-gated",
    modulePath: "src/playtest/backends/turtle-agent-manager.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["playtest"],
    gateNote: "Requires AUTH-05 isolated realm login and attached playtest approval.",
  },
  {
    id: "doc-usage-verifier",
    label: "Doc Usage & SHA-256 Verifier",
    status: "implemented",
    modulePath: "src/workflow/doc-usage-verifier.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["design", "plan", "compile", "validate", "review"],
  },
  {
    id: "map-check",
    label: "Map Geometry & Integrity Checker",
    status: "implemented",
    modulePath: "src/geometry/map-check.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["validate", "review"],
  },
  {
    id: "water-tools",
    label: "Water Plane & Liquid Tools",
    status: "implemented",
    modulePath: "src/geometry/water-tools.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["plan", "compile"],
  },
  {
    id: "terrain-tools",
    label: "Terrain Sculpting & Blending Tools",
    status: "implemented",
    modulePath: "src/compiler/terrain-tools.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["compile"],
  },
  {
    id: "adt-diff-and-id",
    label: "ADT Diff & Unique ID Tools",
    status: "implemented",
    modulePath: "src/formats/adt/diff-and-id.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["validate", "refine"],
  },
  {
    id: "compat-112",
    label: "1.12.1 Client Compatibility Checker",
    status: "implemented",
    modulePath: "src/quality/compat-112.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["validate", "review"],
  },
  {
    id: "gameplay-quality",
    label: "Gameplay Quality Evaluator",
    status: "implemented",
    modulePath: "src/quality/gameplay-quality.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["validate", "review"],
  },
  {
    id: "concept-studio",
    label: "Competing Concept Studio",
    status: "implemented",
    modulePath: "src/design/concept-studio.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["design", "select"],
  },
  {
    id: "native-patterns",
    label: "Native Dungeon Pattern Library",
    status: "implemented",
    modulePath: "src/design/native-patterns.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["design", "plan"],
  },
  {
    id: "iterative-repair",
    label: "Bounded Iterative Repair Loop",
    status: "implemented",
    modulePath: "src/workflow/iterative-repair.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["refine", "review"],
  },
  {
    id: "multi-agent-orchestrator",
    label: "Multi-Agent Wave Orchestrator",
    status: "implemented",
    modulePath: "src/workflow/multi-agent-orchestrator.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["plan", "compile", "validate", "review"],
  },
  {
    id: "adt-relocate",
    label: "ADT Coordinate Relocator",
    status: "implemented",
    modulePath: "src/formats/adt/relocate.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["compile", "package"],
  },
  {
    id: "chunk-transform",
    label: "ADT Chunk Transform Utilities",
    status: "implemented",
    modulePath: "src/geometry/chunk-transform.ts",
    applicableInputs: ALL_INPUTS,
    stages: ["compile", "refine"],
  },
] as const;

export interface WorkflowInput {
  readonly runId: string;
  readonly inputKind: WorkflowInputKind;
  readonly seed: string;
  readonly promptVersion?: string;
  readonly knowledgeVersion?: string;
  readonly themeId?: string;
  readonly resumeFromStage?: WorkflowStage;
  readonly completedStages?: readonly WorkflowStage[];
  readonly includeExternalPlaytest?: boolean;
  readonly enableMultiAgent?: boolean;
  readonly enableCreativeMode?: boolean;
  readonly enableAuditLoop?: boolean;
  readonly enablePopulation?: boolean;
  readonly enableDesignQuality?: boolean;
  readonly hasMultimodalAssets?: boolean;
}

export interface SkippedCapability {
  readonly id: CapabilityId;
  readonly reason: string;
}

export interface CapabilitySelection {
  readonly selected: readonly CapabilityId[];
  readonly skipped: readonly SkippedCapability[];
}

export interface WorkflowStagePlan {
  readonly stage: WorkflowStage;
  readonly order: number;
  readonly status: "completed" | "ready" | "pending" | "gated";
  readonly resumable: boolean;
  readonly capabilities: readonly CapabilityId[];
  readonly gate?: string;
}

export interface RunManifest {
  readonly seed: string;
  readonly promptVersion: string;
  readonly knowledgeVersion: string;
  readonly selectedCapabilities: readonly CapabilityId[];
  readonly skippedCapabilities: readonly SkippedCapability[];
}

export interface UniversalWorkflowPlan {
  readonly runId: string;
  readonly inputKind: WorkflowInputKind;
  readonly resumeFromStage: WorkflowStage;
  readonly stages: readonly WorkflowStagePlan[];
  readonly runManifest: RunManifest;
}

const DEFAULT_PROMPT_VERSION = "v5.0.0";
const DEFAULT_KNOWLEDGE_VERSION = "v5.0.0";

function isApplicable(cap: CapabilityDefinition, input: WorkflowInput): boolean {
  if (cap.id === "multimodal-ingest" && input.hasMultimodalAssets === true) {
    return true;
  }
  return cap.applicableInputs.includes(input.inputKind);
}

function getSkipReason(cap: CapabilityDefinition, input: WorkflowInput): string | undefined {
  if (cap.id === "turtle-agent-playtest" && input.includeExternalPlaytest !== true) {
    return cap.gateNote ?? "External-gated capability not enabled for this run.";
  }
  if (cap.id === "multi-agent-planner" && input.enableMultiAgent === false) {
    return "Disabled by enableMultiAgent=false.";
  }
  if (cap.id === "creative-mode" && input.enableCreativeMode === false) {
    return "Disabled by enableCreativeMode=false.";
  }
  if (cap.id === "audit-loop" && input.enableAuditLoop === false) {
    return "Disabled by enableAuditLoop=false.";
  }
  if (cap.id === "living-population" && input.enablePopulation === false) {
    return "Disabled by enablePopulation=false.";
  }
  if (cap.id === "design-quality" && input.enableDesignQuality === false) {
    return "Disabled by enableDesignQuality=false.";
  }
  if (!isApplicable(cap, input)) {
    return `Not applicable to inputKind "${input.inputKind}".`;
  }
  return undefined;
}

export function selectCapabilities(input: WorkflowInput): CapabilitySelection {
  const selected: CapabilityId[] = [];
  const skipped: SkippedCapability[] = [];

  for (const cap of CAPABILITY_REGISTRY) {
    const reason = getSkipReason(cap, input);
    if (reason !== undefined) {
      skipped.push({ id: cap.id, reason });
    } else {
      selected.push(cap.id);
    }
  }

  return { selected, skipped };
}

export function buildUniversalWorkflowPlan(input: WorkflowInput): UniversalWorkflowPlan {
  const selection = selectCapabilities(input);
  const selectedSet = new Set<CapabilityId>(selection.selected);
  const completedSet = new Set<WorkflowStage>(input.completedStages ?? []);
  const resumeFromStage: WorkflowStage = input.resumeFromStage ?? "intake";
  const resumeIndex = WORKFLOW_STAGES.indexOf(resumeFromStage);

  const stages: WorkflowStagePlan[] = WORKFLOW_STAGES.map((stage, index) => {
    const capabilities: CapabilityId[] = [];
    let gate: string | undefined;

    for (const cap of CAPABILITY_REGISTRY) {
      if (selectedSet.has(cap.id) && cap.stages.includes(stage)) {
        capabilities.push(cap.id);
        if (cap.status === "external-gated" && cap.gateNote !== undefined) {
          gate = cap.gateNote;
        }
      }
    }

    let status: WorkflowStagePlan["status"];
    if (completedSet.has(stage) || index < resumeIndex) {
      status = "completed";
    } else if (stage === "playtest" && gate !== undefined) {
      status = "gated";
    } else if (index === resumeIndex) {
      status = "ready";
    } else {
      status = "pending";
    }

    const plan: WorkflowStagePlan =
      gate !== undefined
        ? {
            stage,
            order: index + 1,
            status,
            resumable: true,
            capabilities,
            gate,
          }
        : {
            stage,
            order: index + 1,
            status,
            resumable: true,
            capabilities,
          };

    return plan;
  });

  const runManifest: RunManifest = {
    seed: input.seed,
    promptVersion: input.promptVersion ?? DEFAULT_PROMPT_VERSION,
    knowledgeVersion: input.knowledgeVersion ?? DEFAULT_KNOWLEDGE_VERSION,
    selectedCapabilities: selection.selected,
    skippedCapabilities: selection.skipped,
  };

  return {
    runId: input.runId,
    inputKind: input.inputKind,
    resumeFromStage,
    stages,
    runManifest,
  };
}
