export type KnowledgeStatus =
  | "raw"
  | "hypothesis"
  | "validated"
  | "promoted"
  | "rejected"
  | "deprecated";

export type KnowledgeKind = "pattern" | "failure" | "rule" | "compatibility";

export interface KnowledgeRecord {
  readonly id: string;
  readonly version: string;
  readonly title: string;
  readonly kind: KnowledgeKind;
  readonly status: KnowledgeStatus;
  readonly source: string;
  readonly date: string;
  readonly clientCompatibility: readonly string[];
  readonly tags: readonly string[];
  readonly themes: readonly string[];
  readonly evidence: readonly string[];
  readonly confidence: number;
  readonly transferTested: boolean;
  readonly notes?: string;
}

export interface KnowledgeQuery {
  readonly tags?: readonly string[];
  readonly theme?: string;
  readonly status?: KnowledgeStatus;
  readonly kind?: KnowledgeKind;
  readonly includeDeprecated?: boolean;
}

export interface KnowledgePromotionResult {
  readonly record: KnowledgeRecord;
  readonly previousStatus: KnowledgeStatus;
  readonly promoted: boolean;
  readonly reason: string;
}

export interface KnowledgeRetirementResult {
  readonly record: KnowledgeRecord;
  readonly previousStatus: KnowledgeStatus;
  readonly reason: string;
}

export function retrieveKnowledge(
  records: readonly KnowledgeRecord[],
  query: KnowledgeQuery = {},
): KnowledgeRecord[] {
  const includeDeprecated =
    query.includeDeprecated === true || query.status === "deprecated";
  const requiredTags = query.tags
    ? query.tags.map((tag) => tag.toLowerCase())
    : undefined;
  const requiredTheme =
    query.theme !== undefined ? query.theme.toLowerCase() : undefined;

  return records
    .filter((record) => {
      if (!includeDeprecated && record.status === "deprecated") {
        return false;
      }
      if (query.status !== undefined && record.status !== query.status) {
        return false;
      }
      if (query.kind !== undefined && record.kind !== query.kind) {
        return false;
      }
      if (requiredTheme !== undefined) {
        const hasTheme = record.themes.some(
          (theme) => theme.toLowerCase() === requiredTheme,
        );
        if (!hasTheme) {
          return false;
        }
      }
      if (requiredTags !== undefined && requiredTags.length > 0) {
        const recordTags = new Set(record.tags.map((tag) => tag.toLowerCase()));
        if (!requiredTags.every((tag) => recordTags.has(tag))) {
          return false;
        }
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const idCmp = a.id.localeCompare(b.id);
      if (idCmp !== 0) {
        return idCmp;
      }
      return a.version.localeCompare(b.version);
    });
}

export function promoteKnowledgeRecord(
  record: KnowledgeRecord,
  contrastingTestPassed: boolean,
): KnowledgePromotionResult {
  const previousStatus = record.status;

  if (record.status === "deprecated") {
    return {
      record,
      previousStatus,
      promoted: false,
      reason: "Cannot promote a deprecated knowledge record.",
    };
  }

  if (record.evidence.length === 0) {
    const nextRecord: KnowledgeRecord = {
      ...record,
      status: "hypothesis",
      transferTested: contrastingTestPassed,
    };
    return {
      record: nextRecord,
      previousStatus,
      promoted: false,
      reason:
        "Missing evidence: record kept as hypothesis until at least one evidence item is attached.",
    };
  }

  if (contrastingTestPassed !== true) {
    const nextRecord: KnowledgeRecord = {
      ...record,
      status: "rejected",
      transferTested: false,
    };
    return {
      record: nextRecord,
      previousStatus,
      promoted: false,
      reason:
        "Contrasting test did not pass: record rejected from promotion.",
    };
  }

  const nextRecord: KnowledgeRecord = {
    ...record,
    status: "promoted",
    transferTested: true,
  };
  return {
    record: nextRecord,
    previousStatus,
    promoted: true,
    reason:
      "Promoted after passing contrasting test with recorded evidence.",
  };
}

export function retireKnowledgeRecord(
  record: KnowledgeRecord,
  reason: string,
): KnowledgeRetirementResult {
  const trimmedReason = reason.trim();
  const effectiveReason =
    trimmedReason.length > 0 ? trimmedReason : "Retired without explicit reason.";

  const nextRecord: KnowledgeRecord = {
    ...record,
    status: "deprecated",
    notes: record.notes
      ? `${record.notes}\nRetired: ${effectiveReason}`
      : `Retired: ${effectiveReason}`,
  };

  return {
    record: nextRecord,
    previousStatus: record.status,
    reason: effectiveReason,
  };
}
