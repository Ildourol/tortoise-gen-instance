import { existsSync } from "node:fs";
import { resolve } from "node:path";

import type { DocCheckStage } from "./doc-usage-verifier.ts";
import type { CapabilityId } from "./universal-workflow.ts";

/**
 * Specialist dungeon creation roles coordinated by the multi-agent pipeline.
 */
export type AgentRoleId =
  | "orchestrator"
  | "layout-architect"
  | "terrain-water-engineer"
  | "decor-wmo-artist"
  | "gameplay-scripting-engineer"
  | "qa-compat-reviewer";

export interface AgentRoleSkillDefinition {
  readonly role: AgentRoleId;
  readonly title: string;
  readonly skillPath: string;
  readonly ownedCapabilities: readonly CapabilityId[];
  readonly requiredDocIds: readonly string[];
  readonly defaultWriteAllowlist: readonly string[];
  readonly docCheckStages: readonly DocCheckStage[];
}

/**
 * Canonical mapping from each specialist dungeon role to its dedicated SKILL.md,
 * owned `src/` capabilities, required `docs/` IDs, and default disjoint write allowlist.
 */
export const AGENT_ROLE_SKILLS: Readonly<Record<AgentRoleId, AgentRoleSkillDefinition>> = {
  orchestrator: {
    role: "orchestrator",
    title: "Multi-Dungeon Pipeline Orchestrator",
    skillPath: "skills/dungeon-orchestration/SKILL.md",
    ownedCapabilities: [
      "multi-agent-orchestrator",
      "multi-agent-planner",
      "doc-usage-verifier",
      "concept-studio",
    ],
    requiredDocIds: ["dc-readme", "sup-capability-registry"],
    defaultWriteAllowlist: ["artifacts/plan/", "artifacts/manifests/"],
    docCheckStages: ["design", "plan", "review"],
  },
  "layout-architect": {
    role: "layout-architect",
    title: "Layout & Architecture Specialist",
    skillPath: "skills/layout-and-design/SKILL.md",
    ownedCapabilities: ["room-archetypes", "design-quality", "creative-mode"],
    requiredDocIds: ["dc-01-layout", "dc-06-archetypes"],
    defaultWriteAllowlist: ["artifacts/layout/", "artifacts/blueprints/"],
    docCheckStages: ["design", "plan", "review"],
  },
  "terrain-water-engineer": {
    role: "terrain-water-engineer",
    title: "Terrain & Water Engineer",
    skillPath: "skills/terrain-and-water/SKILL.md",
    ownedCapabilities: ["heightfield", "terrain-tools", "water-tools", "adt-format"],
    requiredDocIds: ["dc-02-terrain"],
    defaultWriteAllowlist: ["artifacts/terrain/", "artifacts/water/"],
    docCheckStages: ["plan", "compile", "validate"],
  },
  "decor-wmo-artist": {
    role: "decor-wmo-artist",
    title: "Decor, Walls & WMO Artist",
    skillPath: "skills/decoration-and-wmo/SKILL.md",
    ownedCapabilities: ["decorate-compiler", "theme-registry", "native-patterns"],
    requiredDocIds: ["dc-03-decor"],
    defaultWriteAllowlist: ["artifacts/decor/", "artifacts/wmo/"],
    docCheckStages: ["plan", "compile", "validate"],
  },
  "gameplay-scripting-engineer": {
    role: "gameplay-scripting-engineer",
    title: "Gameplay, Creatures & Loot Engineer",
    skillPath: "skills/scripting-mobs-and-loot/SKILL.md",
    ownedCapabilities: ["living-population", "gameplay-quality"],
    requiredDocIds: ["dc-04-creatures"],
    defaultWriteAllowlist: ["artifacts/gameplay/", "artifacts/sql/"],
    docCheckStages: ["design", "compile", "validate"],
  },
  "qa-compat-reviewer": {
    role: "qa-compat-reviewer",
    title: "QA, Compat-112 & Doc Gate Reviewer",
    skillPath: "skills/validation-and-release/SKILL.md",
    ownedCapabilities: [
      "verify-mpq",
      "map-check",
      "compat-112",
      "adt-diff-and-id",
      "audit-loop",
      "iterative-repair",
    ],
    requiredDocIds: ["dc-05-validation", "dc-readme"],
    defaultWriteAllowlist: ["artifacts/qa/", "artifacts/reports/"],
    docCheckStages: ["validate", "review"],
  },
};

export interface MultiAgentDungeonPlanInput {
  readonly dungeonId: string;
  readonly theme?: string | undefined;
  readonly targetClient?: "1.12" | "turtle-1.18" | undefined;
  readonly includeOptionalPlaytest?: boolean | undefined;
  readonly outputRoot?: string | undefined;
}

export interface AgentTaskAssignment {
  readonly taskId: string;
  readonly role: AgentRoleId;
  readonly title: string;
  readonly skillPath: string;
  readonly capabilityIds: readonly CapabilityId[];
  readonly requiredDocIds: readonly string[];
  readonly docCheckStages: readonly DocCheckStage[];
  readonly writeAllowlist: readonly string[];
  readonly dependsOn: readonly string[];
}

export interface DungeonWavePlan {
  readonly waveNumber: number;
  readonly name: string;
  readonly dependsOnWaves: readonly number[];
  readonly docCheckStages: readonly DocCheckStage[];
  readonly tasks: readonly AgentTaskAssignment[];
}

export interface MultiAgentDungeonPlan {
  readonly dungeonId: string;
  readonly theme: string;
  readonly targetClient: "1.12" | "turtle-1.18";
  readonly outputRoot: string;
  readonly waves: readonly DungeonWavePlan[];
  readonly allWritePaths: readonly string[];
  readonly allConnectedCapabilities: readonly CapabilityId[];
  readonly hasDisjointWriteAllowlists: boolean;
}

function prefixAllowlist(outputRoot: string, paths: readonly string[]): readonly string[] {
  const normalizedRoot = outputRoot.replace(/[\\/]+$/g, "");
  return paths.map((p) => `${normalizedRoot}/${p.replace(/^artifacts\//, "")}`);
}

function uniqueSorted<T extends string>(items: readonly T[]): readonly T[] {
  return [...new Set(items)].sort() as T[];
}

function checkDisjointAllowlists(waves: readonly DungeonWavePlan[]): boolean {
  const seen = new Set<string>();
  for (const wave of waves) {
    for (const task of wave.tasks) {
      for (const path of task.writeAllowlist) {
        if (seen.has(path)) {
          return false;
        }
        seen.add(path);
      }
    }
  }
  return true;
}

/**
 * Deterministically builds a dependency-aware 4-wave multi-agent dungeon creation plan
 * with disjoint write allowlists, assigned SKILL.md paths, connected capability IDs,
 * and multi-stage documentation check gates.
 */
export function buildMultiAgentDungeonPlan(
  input: MultiAgentDungeonPlanInput,
): MultiAgentDungeonPlan {
  const theme = input.theme ?? "classic-dungeon";
  const targetClient = input.targetClient ?? "1.12";
  const outputRoot = input.outputRoot ?? `artifacts/dungeons/${input.dungeonId}`;

  const orch = AGENT_ROLE_SKILLS.orchestrator;
  const layout = AGENT_ROLE_SKILLS["layout-architect"];
  const terrain = AGENT_ROLE_SKILLS["terrain-water-engineer"];
  const decor = AGENT_ROLE_SKILLS["decor-wmo-artist"];
  const gameplay = AGENT_ROLE_SKILLS["gameplay-scripting-engineer"];
  const qa = AGENT_ROLE_SKILLS["qa-compat-reviewer"];

  const wave1: DungeonWavePlan = {
    waveNumber: 1,
    name: "Wave 1: Design & Docs",
    dependsOnWaves: [],
    docCheckStages: ["design", "plan"],
    tasks: [
      {
        taskId: `${input.dungeonId}-w1-orchestrate`,
        role: orch.role,
        title: "Initialize dungeon plan, doc preflight & manifest",
        skillPath: orch.skillPath,
        capabilityIds: orch.ownedCapabilities,
        requiredDocIds: orch.requiredDocIds,
        docCheckStages: ["design", "plan"],
        writeAllowlist: prefixAllowlist(outputRoot, orch.defaultWriteAllowlist),
        dependsOn: [],
      },
      {
        taskId: `${input.dungeonId}-w1-layout`,
        role: layout.role,
        title: "Author room graph, archetypes & layout blueprint",
        skillPath: layout.skillPath,
        capabilityIds: layout.ownedCapabilities,
        requiredDocIds: layout.requiredDocIds,
        docCheckStages: ["design", "plan"],
        writeAllowlist: prefixAllowlist(outputRoot, layout.defaultWriteAllowlist),
        dependsOn: [`${input.dungeonId}-w1-orchestrate`],
      },
    ],
  };

  const wave2: DungeonWavePlan = {
    waveNumber: 2,
    name: "Wave 2: Terrain, Water & Layout",
    dependsOnWaves: [1],
    docCheckStages: ["plan", "compile"],
    tasks: [
      {
        taskId: `${input.dungeonId}-w2-terrain-water`,
        role: terrain.role,
        title: "Generate heightfield, terrain layers, water planes & ADT base",
        skillPath: terrain.skillPath,
        capabilityIds: terrain.ownedCapabilities,
        requiredDocIds: terrain.requiredDocIds,
        docCheckStages: ["plan", "compile"],
        writeAllowlist: prefixAllowlist(outputRoot, terrain.defaultWriteAllowlist),
        dependsOn: [`${input.dungeonId}-w1-layout`],
      },
    ],
  };

  const wave3: DungeonWavePlan = {
    waveNumber: 3,
    name: "Wave 3: Decor, Scripting & Loot",
    dependsOnWaves: [2],
    docCheckStages: ["compile", "validate"],
    tasks: [
      {
        taskId: `${input.dungeonId}-w3-decor`,
        role: decor.role,
        title: "Compile walls, WMOs, props & theme dressing",
        skillPath: decor.skillPath,
        capabilityIds: decor.ownedCapabilities,
        requiredDocIds: decor.requiredDocIds,
        docCheckStages: ["compile", "validate"],
        writeAllowlist: prefixAllowlist(outputRoot, decor.defaultWriteAllowlist),
        dependsOn: [`${input.dungeonId}-w2-terrain-water`],
      },
      {
        taskId: `${input.dungeonId}-w3-gameplay`,
        role: gameplay.role,
        title: "Populate creatures, bosses, encounter pacing & loot SQL",
        skillPath: gameplay.skillPath,
        capabilityIds: gameplay.ownedCapabilities,
        requiredDocIds: gameplay.requiredDocIds,
        docCheckStages: ["compile", "validate"],
        writeAllowlist: prefixAllowlist(outputRoot, gameplay.defaultWriteAllowlist),
        dependsOn: [`${input.dungeonId}-w2-terrain-water`],
      },
    ],
  };

  const qaCapabilities: CapabilityId[] = input.includeOptionalPlaytest
    ? [...qa.ownedCapabilities, "turtle-agent-playtest"]
    : [...qa.ownedCapabilities];

  const wave4: DungeonWavePlan = {
    waveNumber: 4,
    name: "Wave 4: QA, Compat-112 & Multi-Stage Doc Gate",
    dependsOnWaves: [1, 2, 3],
    docCheckStages: ["validate", "review"],
    tasks: [
      {
        taskId: `${input.dungeonId}-w4-qa`,
        role: qa.role,
        title: "Run MPQ/map verification, Compat-112 checks, repair loop & doc gate",
        skillPath: qa.skillPath,
        capabilityIds: qaCapabilities,
        requiredDocIds: qa.requiredDocIds,
        docCheckStages: ["validate", "review"],
        writeAllowlist: prefixAllowlist(outputRoot, qa.defaultWriteAllowlist),
        dependsOn: [`${input.dungeonId}-w3-decor`, `${input.dungeonId}-w3-gameplay`],
      },
    ],
  };

  const waves = [wave1, wave2, wave3, wave4] as const;
  const allWritePaths = waves.flatMap((w) => w.tasks.flatMap((t) => t.writeAllowlist));
  const allConnectedCapabilities = uniqueSorted(
    waves.flatMap((w) => w.tasks.flatMap((t) => t.capabilityIds)),
  );

  return {
    dungeonId: input.dungeonId,
    theme,
    targetClient,
    outputRoot,
    waves,
    allWritePaths,
    allConnectedCapabilities,
    hasDisjointWriteAllowlists: checkDisjointAllowlists(waves),
  };
}

export interface SkillConnectionStatus {
  readonly role: AgentRoleId;
  readonly skillPath: string;
  readonly resolvedPath: string;
  readonly exists: boolean;
}

export interface SkillConnectionsReport {
  readonly passed: boolean;
  readonly workspaceRoot: string;
  readonly totalSkills: number;
  readonly existingSkills: number;
  readonly missingSkillPaths: readonly string[];
  readonly results: readonly SkillConnectionStatus[];
}

/**
 * Verifies that every SKILL.md referenced by AGENT_ROLE_SKILLS exists on disk
 * under the provided workspace root.
 */
export function verifySkillConnections(workspaceRoot: string): SkillConnectionsReport {
  const roles = Object.values(AGENT_ROLE_SKILLS);
  const results: SkillConnectionStatus[] = roles.map((def) => {
    const resolvedPath = resolve(workspaceRoot, def.skillPath);
    return {
      role: def.role,
      skillPath: def.skillPath,
      resolvedPath,
      exists: existsSync(resolvedPath),
    };
  });

  const missingSkillPaths = results.filter((r) => !r.exists).map((r) => r.skillPath);

  return {
    passed: missingSkillPaths.length === 0,
    workspaceRoot,
    totalSkills: results.length,
    existingSkills: results.length - missingSkillPaths.length,
    missingSkillPaths,
    results,
  };
}
