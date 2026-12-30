/**
 * Versioned Gameplay IR & Backend Capability Matrix for Headless Map Design.
 *
 * Strictly typed and `exactOptionalPropertyTypes` safe.
 * Compatible with `erasableSyntaxOnly` and `verbatimModuleSyntax`.
 */

export const GAMEPLAY_IR_VERSION = "1.0.0" as const;

export type GameplayCapability =
  | "timed-ability"
  | "hp-phase"
  | "dialogue-yell"
  | "door-link"
  | "escort-event"
  | "wave-spawner"
  | "loot-table"
  | "quest-objective"
  | "custom-aura-stack"
  | "modern-ui-telegraph";

export type GameplayBackend =
  | "native-sql"
  | "eventai"
  | "scripted-cpp"
  | "unsupported";

export const BACKEND_CAPABILITY_MATRIX: Readonly<
  Record<GameplayCapability, GameplayBackend>
> = Object.freeze({
  "timed-ability": "eventai",
  "hp-phase": "eventai",
  "dialogue-yell": "eventai",
  "door-link": "native-sql",
  "escort-event": "scripted-cpp",
  "wave-spawner": "scripted-cpp",
  "loot-table": "native-sql",
  "quest-objective": "native-sql",
  "custom-aura-stack": "scripted-cpp",
  "modern-ui-telegraph": "unsupported",
});

export interface AbilityScheduleEntry {
  readonly id: string;
  readonly spellId: number;
  readonly name: string;
  readonly initialDelayMs: number;
  readonly repeatMinMs: number;
  readonly repeatMaxMs: number;
  readonly target: "self" | "victim" | "random" | "friendly" | "area";
  readonly requiredCapability?: GameplayCapability | undefined;
  readonly optional?: boolean | undefined;
}

export interface BossPhaseSpec {
  readonly id: string;
  readonly label: string;
  readonly triggerHpPercent: number;
  readonly abilities: readonly AbilityScheduleEntry[];
  readonly yellText?: string | undefined;
  readonly summonWaveCount?: number | undefined;
  readonly maxActiveSummons?: number | undefined;
  readonly capabilities?: readonly GameplayCapability[] | undefined;
}

export interface GameplayEncounterNode {
  readonly id: string;
  readonly name: string;
  readonly creatureEntryId?: number | undefined;
  readonly mandatory: boolean;
  readonly prerequisites: readonly string[];
  readonly capabilities: readonly GameplayCapability[];
  readonly phases: readonly BossPhaseSpec[];
  readonly lootTableId?: number | undefined;
  readonly waveCount?: number | undefined;
  readonly maxActiveSummons?: number | undefined;
  readonly doorLinks?: readonly string[] | undefined;
  readonly backendOverride?: GameplayBackend | undefined;
}

export interface QuestObjectiveSpec {
  readonly id: string;
  readonly questId: number;
  readonly title: string;
  readonly objectiveType: "kill" | "collect" | "escort" | "interact" | "explore";
  readonly targetId: string;
  readonly requiredCount: number;
  readonly mandatory: boolean;
  readonly capabilities?: readonly GameplayCapability[] | undefined;
}

export interface InteractiveObjectSpec {
  readonly id: string;
  readonly gameObjectEntryId?: number | undefined;
  readonly name: string;
  readonly kind: "door" | "lever" | "chest" | "shrine" | "portal" | "trigger";
  readonly linkedEncounterId?: string | undefined;
  readonly opensOnVictory?: boolean | undefined;
  readonly lockedByDefault?: boolean | undefined;
}

export interface InstanceLifecycleSpec {
  readonly mapId: number;
  readonly maxPlayers: number;
  readonly resetTimerSeconds: number;
  readonly graveyardId?: number | undefined;
  readonly lockoutDurationSeconds?: number | undefined;
  readonly saveProgressOnBossKill: boolean;
}

export interface GameplayGraphIR {
  readonly version: typeof GAMEPLAY_IR_VERSION;
  readonly mapName: string;
  readonly lifecycle: InstanceLifecycleSpec;
  readonly encounters: readonly GameplayEncounterNode[];
  readonly quests: readonly QuestObjectiveSpec[];
  readonly interactiveObjects: readonly InteractiveObjectSpec[];
}

export interface GameplayValidationIssue {
  readonly code: string;
  readonly message: string;
  readonly nodeId?: string | undefined;
  readonly capability?: GameplayCapability | undefined;
}

export interface GameplayValidationResult {
  readonly valid: boolean;
  readonly blockers: readonly GameplayValidationIssue[];
  readonly warnings: readonly GameplayValidationIssue[];
}

function checkUniqueId(
  seen: Set<string>,
  id: string,
  kind: string,
  blockers: GameplayValidationIssue[],
): void {
  const trimmed = id.trim();
  if (trimmed.length === 0) {
    blockers.push({
      code: "EMPTY_ID",
      message: `${kind} has an empty logical ID.`,
    });
    return;
  }
  if (seen.has(trimmed)) {
    blockers.push({
      code: "DUPLICATE_ID",
      message: `Duplicate logical ID "${trimmed}" detected (${kind}).`,
      nodeId: trimmed,
    });
    return;
  }
  seen.add(trimmed);
}

function checkCapabilitySupport(
  capability: GameplayCapability,
  nodeId: string,
  mandatory: boolean,
  blockers: GameplayValidationIssue[],
  warnings: GameplayValidationIssue[],
): void {
  const backend = BACKEND_CAPABILITY_MATRIX[capability];
  if (backend === "unsupported") {
    const issue: GameplayValidationIssue = {
      code: "UNSUPPORTED_CAPABILITY",
      message: `Capability "${capability}" on "${nodeId}" is unsupported by the target backend matrix.`,
      nodeId,
      capability,
    };
    if (mandatory) {
      blockers.push(issue);
    } else {
      warnings.push(issue);
    }
  }
}

function checkBoundedWaves(
  nodeId: string,
  waveCount: number | undefined,
  maxActiveSummons: number | undefined,
  hasWaveCapability: boolean,
  blockers: GameplayValidationIssue[],
): void {
  if (waveCount !== undefined) {
    if (!Number.isFinite(waveCount) || !Number.isInteger(waveCount) || waveCount <= 0) {
      blockers.push({
        code: "UNBOUNDED_WAVE_COUNT",
        message: `Node "${nodeId}" has invalid or unbounded waveCount (${String(waveCount)}); must be a finite positive integer.`,
        nodeId,
        capability: "wave-spawner",
      });
    }
  }
  if (maxActiveSummons !== undefined) {
    if (
      !Number.isFinite(maxActiveSummons) ||
      !Number.isInteger(maxActiveSummons) ||
      maxActiveSummons <= 0
    ) {
      blockers.push({
        code: "UNBOUNDED_SUMMON_CAP",
        message: `Node "${nodeId}" has invalid or unbounded maxActiveSummons (${String(maxActiveSummons)}); must be a finite positive integer.`,
        nodeId,
        capability: "wave-spawner",
      });
    }
  }
  if (hasWaveCapability && (waveCount === undefined || maxActiveSummons === undefined)) {
    blockers.push({
      code: "MISSING_WAVE_BOUNDS",
      message: `Node "${nodeId}" declares "wave-spawner" capability but lacks explicit finite waveCount and/or maxActiveSummons bounds.`,
      nodeId,
      capability: "wave-spawner",
    });
  }
}

/**
 * Validates a GameplayGraphIR document against uniqueness, backend capability support,
 * bounded wave/summon counts, and acyclic mandatory progression.
 */
export function validateGameplayIR(ir: GameplayGraphIR): GameplayValidationResult {
  const blockers: GameplayValidationIssue[] = [];
  const warnings: GameplayValidationIssue[] = [];
  const seenIds = new Set<string>();
  const encounterById = new Map<string, GameplayEncounterNode>();

  // 1. Unique logical IDs across all top-level and nested specs
  for (const encounter of ir.encounters) {
    checkUniqueId(seenIds, encounter.id, "encounter", blockers);
    encounterById.set(encounter.id, encounter);

    for (const phase of encounter.phases) {
      checkUniqueId(seenIds, phase.id, "phase", blockers);
      for (const ability of phase.abilities) {
        checkUniqueId(seenIds, ability.id, "ability", blockers);
      }
    }
  }

  for (const quest of ir.quests) {
    checkUniqueId(seenIds, quest.id, "quest", blockers);
  }

  for (const obj of ir.interactiveObjects) {
    checkUniqueId(seenIds, obj.id, "interactiveObject", blockers);
  }

  // 2. Backend capability support & bounded wave checks
  for (const encounter of ir.encounters) {
    if (encounter.backendOverride === "unsupported") {
      const issue: GameplayValidationIssue = {
        code: "UNSUPPORTED_BACKEND_OVERRIDE",
        message: `Encounter "${encounter.id}" explicitly overrides backend to "unsupported".`,
        nodeId: encounter.id,
      };
      if (encounter.mandatory) {
        blockers.push(issue);
      } else {
        warnings.push(issue);
      }
    }

    const encounterHasWave = encounter.capabilities.includes("wave-spawner");
    for (const cap of encounter.capabilities) {
      checkCapabilitySupport(cap, encounter.id, encounter.mandatory, blockers, warnings);
    }

    checkBoundedWaves(
      encounter.id,
      encounter.waveCount,
      encounter.maxActiveSummons,
      encounterHasWave,
      blockers,
    );

    for (const phase of encounter.phases) {
      const phaseCaps = phase.capabilities ?? [];
      const phaseHasWave = phaseCaps.includes("wave-spawner");
      for (const cap of phaseCaps) {
        checkCapabilitySupport(cap, phase.id, encounter.mandatory, blockers, warnings);
      }
      checkBoundedWaves(
        phase.id,
        phase.summonWaveCount,
        phase.maxActiveSummons,
        phaseHasWave,
        blockers,
      );

      for (const ability of phase.abilities) {
        if (ability.requiredCapability !== undefined) {
          const isMandatory = encounter.mandatory && ability.optional !== true;
          checkCapabilitySupport(
            ability.requiredCapability,
            ability.id,
            isMandatory,
            blockers,
            warnings,
          );
        }
      }
    }
  }

  for (const quest of ir.quests) {
    const questCaps = quest.capabilities ?? [];
    for (const cap of questCaps) {
      checkCapabilitySupport(cap, quest.id, quest.mandatory, blockers, warnings);
    }
  }

  // 3. Prerequisite references & acyclic mandatory progression (DFS)
  const mandatoryEncounters = ir.encounters.filter((e) => e.mandatory);
  const mandatoryIds = new Set(mandatoryEncounters.map((e) => e.id));

  for (const encounter of ir.encounters) {
    for (const prereqId of encounter.prerequisites) {
      if (!encounterById.has(prereqId)) {
        blockers.push({
          code: "MISSING_PREREQUISITE",
          message: `Encounter "${encounter.id}" references unknown prerequisite "${prereqId}".`,
          nodeId: encounter.id,
        });
      }
    }
  }

  const visitState = new Map<string, "visiting" | "visited">();

  const visit = (id: string, stack: string[]): void => {
    const state = visitState.get(id);
    if (state === "visited") return;
    if (state === "visiting") {
      const cycleStart = stack.indexOf(id);
      const cyclePath =
        cycleStart >= 0 ? [...stack.slice(cycleStart), id].join(" -> ") : id;
      blockers.push({
        code: "CYCLIC_MANDATORY_PROGRESSION",
        message: `Cyclic mandatory progression detected: ${cyclePath}.`,
        nodeId: id,
      });
      return;
    }

    visitState.set(id, "visiting");
    stack.push(id);
    const node = encounterById.get(id);
    if (node !== undefined) {
      for (const prereqId of node.prerequisites) {
        if (mandatoryIds.has(prereqId)) {
          visit(prereqId, stack);
        }
      }
    }
    stack.pop();
    visitState.set(id, "visited");
  };

  for (const encounter of mandatoryEncounters) {
    if (!visitState.has(encounter.id)) {
      visit(encounter.id, []);
    }
  }

  return {
    valid: blockers.length === 0,
    blockers,
    warnings,
  };
}
