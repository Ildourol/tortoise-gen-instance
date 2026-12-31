import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Canonical stages where design/creation documentation must be actively consulted.
 */
export const DOC_CHECK_STAGES = [
  "design",
  "plan",
  "compile",
  "validate",
  "review",
] as const;

export type DocCheckStage = (typeof DOC_CHECK_STAGES)[number];

export interface DocRuleRequirement {
  readonly docId: string;
  readonly path: string;
  readonly title: string;
  readonly requiredStages: readonly DocCheckStage[];
  readonly ruleIds: readonly string[];
}

export interface DocConsultationRecord {
  readonly docId: string;
  readonly stage: DocCheckStage;
  readonly contentHash?: string | undefined;
  readonly checkedRuleIds: readonly string[];
  readonly passedRuleIds: readonly string[];
  readonly notes?: string | undefined;
}

export type DocUsageGapKind =
  | "missing-stage"
  | "insufficient-stages"
  | "missing-rule"
  | "failed-rule"
  | "hash-mismatch"
  | "missing-hash";

export interface DocUsageGap {
  readonly docId: string;
  readonly path: string;
  readonly kind: DocUsageGapKind;
  readonly stage?: DocCheckStage | undefined;
  readonly ruleId?: string | undefined;
  readonly detail: string;
}

export interface DocUsageVerificationResult {
  readonly passed: boolean;
  readonly totalDocs: number;
  readonly satisfiedDocs: number;
  readonly totalRequiredChecks: number;
  readonly gaps: readonly DocUsageGap[];
  readonly stagesByDoc: Readonly<Record<string, readonly DocCheckStage[]>>;
}

/**
 * Default requirements covering all 13 canonical dungeon-creation and supporting docs.
 */
export const DEFAULT_DOC_REQUIREMENTS: readonly DocRuleRequirement[] = [
  // 7 dungeon-creation docs
  {
    docId: "dc-readme",
    path: "docs/dungeon-creation/README.md",
    title: "Dungeon Creation Suite Index & Core Rules",
    requiredStages: ["design", "review"],
    ruleIds: ["dc-readme.suite-preflight", "dc-readme.update-on-discovery"],
  },
  {
    docId: "dc-01-layout",
    path: "docs/dungeon-creation/01-design-and-layout.md",
    title: "Design and Layout",
    requiredStages: ["design", "plan", "review"],
    ruleIds: ["dc-01.spatial-flow", "dc-01.connectivity", "dc-01.scale-and-sightlines"],
  },
  {
    docId: "dc-02-terrain",
    path: "docs/dungeon-creation/02-terrain-and-water.md",
    title: "Terrain and Water",
    requiredStages: ["plan", "compile", "validate"],
    ruleIds: ["dc-02.heightfield-continuity", "dc-02.texture-blending", "dc-02.water-levels"],
  },
  {
    docId: "dc-03-decor",
    path: "docs/dungeon-creation/03-walls-wmos-and-decor.md",
    title: "Walls, WMOs, and Decor",
    requiredStages: ["plan", "compile", "validate"],
    ruleIds: ["dc-03.asset-resolution", "dc-03.collision-and-framing", "dc-03.visual-density"],
  },
  {
    docId: "dc-04-creatures",
    path: "docs/dungeon-creation/04-creatures-bosses-and-loot.md",
    title: "Creatures, Bosses, and Loot",
    requiredStages: ["design", "compile", "validate"],
    ruleIds: ["dc-04.encounter-pacing", "dc-04.boss-mechanics", "dc-04.loot-progression"],
  },
  {
    docId: "dc-05-validation",
    path: "docs/dungeon-creation/05-validation-playtest-and-release.md",
    title: "Validation, Playtest, and Release",
    requiredStages: ["validate", "review"],
    ruleIds: ["dc-05.technical-gates", "dc-05.evidence-honesty"],
  },
  {
    docId: "dc-06-archetypes",
    path: "docs/dungeon-creation/06-dungeon-archetypes-and-boss-patterns.md",
    title: "Dungeon Archetypes and Boss Patterns",
    requiredStages: ["design", "plan"],
    ruleIds: ["dc-06.archetype-selection", "dc-06.boss-pattern-fit"],
  },
  // 6 supporting docs
  {
    docId: "sup-capability-registry",
    path: "docs/CAPABILITY_REGISTRY.md",
    title: "Capability Registry",
    requiredStages: ["plan", "review"],
    ruleIds: ["sup-cap.capability-alignment"],
  },
  {
    docId: "sup-continuous-improvement",
    path: "docs/CONTINUOUS_IMPROVEMENT.md",
    title: "Continuous Improvement",
    requiredStages: ["design", "review"],
    ruleIds: ["sup-ci.knowledge-feedback-loop"],
  },
  {
    docId: "sup-v5",
    path: "docs/project/V5_LIVING_DUNGEON_ENGINE.md",
    title: "V5 Living Dungeon Engine",
    requiredStages: ["design", "review"],
    ruleIds: ["sup-v5.universal-workflow-alignment"],
  },
  {
    docId: "sup-v6",
    path: "docs/V6_AUTONOMOUS_STUDIO.md",
    title: "V6 Autonomous Studio",
    requiredStages: ["plan", "validate"],
    ruleIds: ["sup-v6.bounded-iteration-and-concepts"],
  },
  {
    docId: "sup-v7",
    path: "docs/V7_GAMEPLAY_AND_SCRIPTING.md",
    title: "V7 Gameplay and Scripting",
    requiredStages: ["plan", "validate", "review"],
    ruleIds: ["sup-v7.gameplay-quality-and-compat"],
  },
  {
    docId: "sup-opt-history",
    path: "docs/project/self-optimization-history.md",
    title: "Self-Optimization History",
    requiredStages: ["validate", "review"],
    ruleIds: ["sup-opt.history-logged"],
  },
] as const;

const MIN_DISTINCT_STAGES_PER_DOC = 2;

/**
 * Verifies that every required doc was consulted at all required stages
 * (and at least 2 distinct stages each), that every required ruleId was checked
 * and passed, and that SHA-256 content hashes match when `currentHashes` is supplied.
 */
export function verifyDocUsage(
  consultations: readonly DocConsultationRecord[],
  requirements: readonly DocRuleRequirement[] = DEFAULT_DOC_REQUIREMENTS,
  currentHashes?: Readonly<Record<string, string>>,
): DocUsageVerificationResult {
  const gaps: DocUsageGap[] = [];
  const stagesByDoc: Record<string, readonly DocCheckStage[]> = {};

  const byDocId = new Map<string, DocConsultationRecord[]>();
  for (const record of consultations) {
    const existing = byDocId.get(record.docId);
    if (existing !== undefined) {
      existing.push(record);
    } else {
      byDocId.set(record.docId, [record]);
    }
  }

  let satisfiedDocs = 0;
  let totalRequiredChecks = 0;

  for (const req of requirements) {
    const records = byDocId.get(req.docId) ?? [];
    const docGapsStart = gaps.length;

    const distinctStages = new Set<DocCheckStage>();
    const checkedRules = new Set<string>();
    const passedRules = new Set<string>();

    for (const rec of records) {
      distinctStages.add(rec.stage);
      for (const ruleId of rec.checkedRuleIds) {
        checkedRules.add(ruleId);
      }
      for (const ruleId of rec.passedRuleIds) {
        passedRules.add(ruleId);
      }
    }

    const orderedStages = DOC_CHECK_STAGES.filter((s) => distinctStages.has(s));
    stagesByDoc[req.docId] = orderedStages;

    // 1. Check required stages
    totalRequiredChecks += req.requiredStages.length;
    for (const requiredStage of req.requiredStages) {
      if (!distinctStages.has(requiredStage)) {
        gaps.push({
          docId: req.docId,
          path: req.path,
          kind: "missing-stage",
          stage: requiredStage,
          detail: `Doc "${req.docId}" (${req.path}) was not consulted during required stage "${requiredStage}".`,
        });
      }
    }

    // 2. Enforce at least 2 distinct stages per doc
    if (distinctStages.size < MIN_DISTINCT_STAGES_PER_DOC) {
      gaps.push({
        docId: req.docId,
        path: req.path,
        kind: "insufficient-stages",
        detail: `Doc "${req.docId}" (${req.path}) was consulted in only ${distinctStages.size} distinct stage(s); minimum is ${MIN_DISTINCT_STAGES_PER_DOC}.`,
      });
    }

    // 3. Check required ruleIds were checked and passed
    totalRequiredChecks += req.ruleIds.length;
    for (const ruleId of req.ruleIds) {
      if (!checkedRules.has(ruleId)) {
        gaps.push({
          docId: req.docId,
          path: req.path,
          kind: "missing-rule",
          ruleId,
          detail: `Rule "${ruleId}" for doc "${req.docId}" was not checked in any consultation record.`,
        });
      } else if (!passedRules.has(ruleId)) {
        gaps.push({
          docId: req.docId,
          path: req.path,
          kind: "failed-rule",
          ruleId,
          detail: `Rule "${ruleId}" for doc "${req.docId}" was checked but did not pass.`,
        });
      }
    }

    // 4. Verify SHA-256 content hashes when currentHashes are provided
    if (currentHashes !== undefined) {
      const expectedHash = currentHashes[req.docId] ?? currentHashes[req.path];
      if (expectedHash !== undefined) {
        totalRequiredChecks += 1;
        if (records.length === 0) {
          gaps.push({
            docId: req.docId,
            path: req.path,
            kind: "missing-hash",
            detail: `Doc "${req.docId}" (${req.path}) has no consultation record to verify SHA-256 hash.`,
          });
        } else {
          for (const rec of records) {
            if (rec.contentHash === undefined || rec.contentHash.length === 0) {
              gaps.push({
                docId: req.docId,
                path: req.path,
                kind: "missing-hash",
                stage: rec.stage,
                detail: `Consultation for "${req.docId}" at stage "${rec.stage}" is missing contentHash.`,
              });
            } else if (rec.contentHash.toLowerCase() !== expectedHash.toLowerCase()) {
              gaps.push({
                docId: req.docId,
                path: req.path,
                kind: "hash-mismatch",
                stage: rec.stage,
                detail: `SHA-256 hash mismatch for "${req.docId}" at stage "${rec.stage}" (expected ${expectedHash.slice(0, 12)}..., got ${rec.contentHash.slice(0, 12)}...).`,
              });
            }
          }
        }
      }
    }

    if (gaps.length === docGapsStart) {
      satisfiedDocs += 1;
    }
  }

  return {
    passed: gaps.length === 0,
    totalDocs: requirements.length,
    satisfiedDocs,
    totalRequiredChecks,
    gaps,
    stagesByDoc,
  };
}

/**
 * Reads each required doc file from disk under `workspaceRoot` and returns a
 * map of `docId -> sha256 hex digest`.
 */
export function computeDocHashes(
  workspaceRoot: string,
  requirements: readonly DocRuleRequirement[] = DEFAULT_DOC_REQUIREMENTS,
): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const req of requirements) {
    const fullPath = resolve(workspaceRoot, req.path);
    const content = readFileSync(fullPath);
    hashes[req.docId] = createHash("sha256").update(content).digest("hex");
  }
  return hashes;
}

/**
 * Builds a concise human- and agent-readable summary of a doc usage check.
 */
export function buildDocUsageSummary(result: DocUsageVerificationResult): string {
  const status = result.passed ? "PASS" : "FAIL";
  const lines: string[] = [
    `Doc Usage Verification: ${status} (${result.satisfiedDocs}/${result.totalDocs} docs satisfied, ${result.gaps.length} gap(s))`,
  ];

  if (result.gaps.length === 0) {
    lines.push("All required docs were consulted across required stages with passing rules.");
    return lines.join("\n");
  }

  const maxListed = 20;
  const shown = result.gaps.slice(0, maxListed);
  for (const gap of shown) {
    const scope =
      gap.stage !== undefined
        ? `[${gap.docId}@${gap.stage}]`
        : gap.ruleId !== undefined
          ? `[${gap.docId}:${gap.ruleId}]`
          : `[${gap.docId}]`;
    lines.push(`- ${scope} ${gap.kind}: ${gap.detail}`);
  }

  if (result.gaps.length > maxListed) {
    lines.push(`... and ${result.gaps.length - maxListed} more gap(s).`);
  }

  return lines.join("\n");
}
