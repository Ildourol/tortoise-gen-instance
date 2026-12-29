import { HmdError } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { validate } from "../core/registry.ts";
import type { J, Limits, Policy, ScoreTermKey, Sha } from "../core/types.ts";

export const TERM_ORDER: readonly ScoreTermKey[] = [
  "validation",
  "clearance",
  "contact",
  "pullMargin",
  "grade",
  "rewards",
  "archiveSize",
  "pacing",
] as const;

export const DEFAULT_WEIGHTS: Readonly<Record<ScoreTermKey, number>> = Object.freeze({
  validation: 25,
  clearance: 15,
  contact: 10,
  pullMargin: 12,
  grade: 10,
  rewards: 10,
  archiveSize: 8,
  pacing: 10,
});

const POLICY_LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 32,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 256,
  memberBytes: 1024 * 1024,
  expandedBytes: 1024 * 1024,
  pixels: 1024,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 1024 * 1024,
};

export function defaultPolicy(overrides?: Partial<Policy>): Policy {
  const base: Policy = {
    schemaVersion: 1,
    policyId: "default-objective-1",
    objectiveRevision: 1,
    weights: overrides?.weights ? { ...DEFAULT_WEIGHTS, ...overrides.weights } : { ...DEFAULT_WEIGHTS },
    targetMpqBytes: overrides?.targetMpqBytes ?? 2 * 1024 * 1024,
    gridStepYards: overrides?.gridStepYards ?? 0.25,
    maxHorizontalOffsetYards: overrides?.maxHorizontalOffsetYards ?? 2,
    maxVariantsPerWitness: overrides?.maxVariantsPerWitness ?? 32,
    maxIterations: overrides?.maxIterations ?? 20,
    maxEvaluations: overrides?.maxEvaluations ?? 256,
    editablePointers: overrides?.editablePointers ?? [
      "/placements",
      "/encounters",
      "/chests",
      "/portals",
      "/generation/operations",
    ],
    protectedPointers: overrides?.protectedPointers ?? [
      "/tiles",
      "/map",
      "/lootTables",
      "/artifactRoles",
      "/targetProfileId",
      "/projectId",
    ],
    activeTerms: overrides?.activeTerms ?? [...TERM_ORDER],
  };
  return validatePolicy(base);
}

export function validatePolicy(p: Policy): Policy {
  const parsed = parse(canonical(p as unknown as J), POLICY_LIMITS);
  const validated = validate("policy", parsed);

  let totalWeight = 0;
  for (const key of TERM_ORDER) {
    const w = validated.weights[key];
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new HmdError({
        exit: 2,
        code: "POLICY_INVALID_WEIGHT",
        stage: "optimizer",
        message: `Policy weight for "${key}" must be a non-negative integer.`,
        path: `/weights/${key}`,
        span: null,
        profile: null,
        expected: "integer >= 0",
        observed: w,
        retryable: false,
      });
    }
    totalWeight += w;
  }

  const uniqueActiveTerms = [...new Set(validated.activeTerms)];
  let activeWeight = 0;
  for (const key of uniqueActiveTerms) {
    activeWeight += validated.weights[key];
  }
  if (activeWeight <= 0) {
    throw new HmdError({
      exit: 2,
      code: "POLICY_ZERO_ACTIVE_WEIGHT",
      stage: "optimizer",
      message: "Sum of active policy weights must be positive.",
      path: "/activeTerms",
      span: null,
      profile: null,
      expected: "> 0",
      observed: activeWeight,
      retryable: false,
    });
  }

  if (totalWeight !== 100 && uniqueActiveTerms.length === TERM_ORDER.length) {
    throw new HmdError({
      exit: 2,
      code: "POLICY_WEIGHT_SUM",
      stage: "optimizer",
      message: "Objective revision 1 weights must sum to exactly 100 when all terms are active.",
      path: "/weights",
      span: null,
      profile: null,
      expected: 100,
      observed: totalWeight,
      retryable: false,
    });
  }

  if (
    !Number.isFinite(validated.gridStepYards) ||
    validated.gridStepYards <= 0 ||
    !Number.isFinite(validated.maxHorizontalOffsetYards) ||
    validated.maxHorizontalOffsetYards <= 0
  ) {
    throw new HmdError({
      exit: 2,
      code: "POLICY_INVALID_GRID",
      stage: "optimizer",
      message: "Grid step and max horizontal offset must be finite positive numbers.",
      path: "/gridStepYards",
      span: null,
      profile: null,
      expected: "> 0",
      observed: {
        gridStepYards: validated.gridStepYards,
        maxHorizontalOffsetYards: validated.maxHorizontalOffsetYards,
      },
      retryable: false,
    });
  }

  return validated;
}

export function policyDigest(p: Policy): Sha {
  return sha256(canonical(p as unknown as J));
}

function pointerMatchesPrefix(pointer: string, prefix: string): boolean {
  if (prefix === "") return true;
  if (pointer === prefix) return true;
  return pointer.startsWith(`${prefix}/`);
}

export function isPointerEditable(pointer: string, p: Policy): boolean {
  // Protected pointers always win (deny-override).
  for (const prot of p.protectedPointers) {
    if (pointerMatchesPrefix(pointer, prot)) {
      return false;
    }
  }
  if (p.editablePointers.length === 0) {
    return false;
  }
  for (const edit of p.editablePointers) {
    if (pointerMatchesPrefix(pointer, edit)) {
      return true;
    }
  }
  return false;
}
