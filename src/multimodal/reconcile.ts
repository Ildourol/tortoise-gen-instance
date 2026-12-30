export type EpistemicClass = "fact" | "inference" | "invented";

export type EvidenceClaim = {
  readonly id: string;
  readonly sourceId: string;
  readonly field: string;
  readonly value: string;
  readonly userPriority: number;
  readonly confidence: number;
  readonly timestampDensity: number;
  readonly epistemic: EpistemicClass;
  readonly pointer?: string;
};

export type ReconciliationConflict = {
  readonly id: string;
  readonly field: string;
  readonly distinctValues: readonly string[];
  readonly claims: readonly EvidenceClaim[];
  readonly resolution: "resolved" | "open-question";
  readonly winningClaimId: string | null;
  readonly winningValue: string | null;
  readonly rationale: string;
};

export type OpenQuestion = {
  readonly id: string;
  readonly field: string;
  readonly prompt: string;
  readonly candidateValues: readonly string[];
  readonly sourceIds: readonly string[];
};

export type ReconciliationResult = {
  readonly resolvedFields: Readonly<Record<string, EvidenceClaim>>;
  readonly conflicts: readonly ReconciliationConflict[];
  readonly openQuestions: readonly OpenQuestion[];
  readonly counts: {
    readonly totalClaims: number;
    readonly fact: number;
    readonly inference: number;
    readonly invented: number;
    readonly conflicts: number;
    readonly resolvedConflicts: number;
    readonly unresolvedConflicts: number;
  };
};

const MATERIAL_FIELDS: ReadonlySet<string> = new Set([
  "room-count",
  "floor-count",
  "boss-phase-count",
  "encounter-count",
  "scale",
  "coordinates",
  "theme",
  "mechanics",
]);

function compareRank(a: EvidenceClaim, b: EvidenceClaim): number {
  if (a.userPriority !== b.userPriority) return b.userPriority - a.userPriority;
  if (a.confidence !== b.confidence) return b.confidence - a.confidence;
  if (a.timestampDensity !== b.timestampDensity) return b.timestampDensity - a.timestampDensity;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function normalizeClaimValue(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Deterministically reconciles evidence claims across multiple multimodal sources.
 * Ranking rule: explicit userPriority > confidence > timestampDensity > id (tie-breaker).
 * Emits unresolved material conflicts as explicit open questions instead of silently guessing.
 * Tracks epistemic counts separating `fact`, `inference`, and `invented`.
 */
export function reconcileEvidence(claims: readonly EvidenceClaim[]): ReconciliationResult {
  const byField = new Map<string, EvidenceClaim[]>();
  let fact = 0;
  let inference = 0;
  let invented = 0;

  for (const c of claims) {
    if (c.epistemic === "fact") fact++;
    else if (c.epistemic === "inference") inference++;
    else invented++;

    const list = byField.get(c.field) ?? [];
    list.push(c);
    byField.set(c.field, list);
  }

  const resolvedFields: Record<string, EvidenceClaim> = {};
  const conflicts: ReconciliationConflict[] = [];
  const openQuestions: OpenQuestion[] = [];
  let conflictSeq = 1;

  const sortedFields = [...byField.keys()].sort();

  for (const field of sortedFields) {
    const fieldClaims = [...(byField.get(field) ?? [])].sort(compareRank);
    if (fieldClaims.length === 0) continue;

    const distinctNorm = new Map<string, string>();
    for (const c of fieldClaims) {
      const norm = normalizeClaimValue(c.value);
      if (!distinctNorm.has(norm)) {
        distinctNorm.set(norm, c.value.trim());
      }
    }

    if (distinctNorm.size === 1) {
      resolvedFields[field] = fieldClaims[0]!;
      continue;
    }

    const top = fieldClaims[0]!;
    const runnerUp = fieldClaims[1]!;
    const conflictId = `conflict-${String(conflictSeq++).padStart(3, "0")}`;
    const distinctValues = [...distinctNorm.values()];
    const isMaterial = MATERIAL_FIELDS.has(field);

    const hasClearPriorityWin = top.userPriority > runnerUp.userPriority;
    const hasClearConfidenceWin =
      top.userPriority === runnerUp.userPriority &&
      Math.abs(top.confidence - runnerUp.confidence) >= 0.15;
    const hasClearDensityWin =
      top.userPriority === runnerUp.userPriority &&
      top.confidence === runnerUp.confidence &&
      top.timestampDensity > runnerUp.timestampDensity * 1.25;

    if (hasClearPriorityWin) {
      resolvedFields[field] = top;
      conflicts.push({
        id: conflictId,
        field,
        distinctValues,
        claims: fieldClaims,
        resolution: "resolved",
        winningClaimId: top.id,
        winningValue: top.value,
        rationale: `Resolved by explicit user priority (${top.userPriority} > ${runnerUp.userPriority}).`,
      });
    } else if (hasClearConfidenceWin) {
      resolvedFields[field] = top;
      conflicts.push({
        id: conflictId,
        field,
        distinctValues,
        claims: fieldClaims,
        resolution: "resolved",
        winningClaimId: top.id,
        winningValue: top.value,
        rationale: `Resolved by higher source confidence (${top.confidence} > ${runnerUp.confidence}).`,
      });
    } else if (hasClearDensityWin) {
      resolvedFields[field] = top;
      conflicts.push({
        id: conflictId,
        field,
        distinctValues,
        claims: fieldClaims,
        resolution: "resolved",
        winningClaimId: top.id,
        winningValue: top.value,
        rationale: `Resolved by higher timestamp density (${top.timestampDensity} > ${runnerUp.timestampDensity}).`,
      });
    } else if (isMaterial) {
      const sourceIds = [...new Set(fieldClaims.map((c) => c.sourceId))].sort();
      conflicts.push({
        id: conflictId,
        field,
        distinctValues,
        claims: fieldClaims,
        resolution: "open-question",
        winningClaimId: null,
        winningValue: null,
        rationale: `Material conflict on "${field}" cannot be resolved safely without user confirmation.`,
      });
      openQuestions.push({
        id: `oq-${conflictId}`,
        field,
        prompt: `Sources disagree on "${field}" (${distinctValues.join(" vs ")}). Which value should govern generation?`,
        candidateValues: distinctValues,
        sourceIds,
      });
    } else {
      resolvedFields[field] = top;
      conflicts.push({
        id: conflictId,
        field,
        distinctValues,
        claims: fieldClaims,
        resolution: "resolved",
        winningClaimId: top.id,
        winningValue: top.value,
        rationale: `Resolved non-material conflict deterministically via tie-break order.`,
      });
    }
  }

  const resolvedConflicts = conflicts.filter((c) => c.resolution === "resolved").length;
  const unresolvedConflicts = conflicts.length - resolvedConflicts;

  return {
    resolvedFields,
    conflicts,
    openQuestions,
    counts: {
      totalClaims: claims.length,
      fact,
      inference,
      invented,
      conflicts: conflicts.length,
      resolvedConflicts,
      unresolvedConflicts,
    },
  };
}
