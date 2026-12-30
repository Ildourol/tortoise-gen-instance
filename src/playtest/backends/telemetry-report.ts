export type DefectCategory =
  | "geometry"
  | "collision"
  | "extraction"
  | "server-script"
  | "sql"
  | "encounter-design"
  | "client-compat"
  | "bot-ai"
  | "runner-infra"
  | "unknown";

export const ALL_DEFECT_CATEGORIES: readonly DefectCategory[] = [
  "geometry",
  "collision",
  "extraction",
  "server-script",
  "sql",
  "encounter-design",
  "client-compat",
  "bot-ai",
  "runner-infra",
  "unknown",
];

export type RawTelemetryEvent = {
  readonly eventId: string;
  readonly seq?: number;
  readonly elapsedMs: number;
  readonly kind: string;
  readonly source?: string;
  readonly planPointer?: string;
  readonly payload?: Readonly<Record<string, unknown>>;
};

export type NormalizedTelemetryRecord = {
  readonly schemaVersion: 1;
  readonly eventId: string;
  readonly seq: number;
  readonly elapsedMs: number;
  readonly kind: string;
  readonly source: string;
  readonly coordinateFrame: "W" | "P" | "unknown";
  readonly planPointer: string | null;
  readonly position: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly payload: Readonly<Record<string, unknown>>;
};

export type TelemetryQuality = {
  readonly coordinateFrame: "W" | "P" | "unknown";
  readonly clockSyncSource: "monotonic-elapsed" | "mixed" | "unverified";
  readonly samplingIntervalMs: number | null;
  readonly sequenceGaps: number;
  readonly missingSignals: readonly string[];
  readonly droppedObservations: boolean;
};

export type ReproducibleDefect = {
  readonly defectId: string;
  readonly category: DefectCategory;
  readonly severity: "critical" | "high" | "medium" | "low";
  readonly code: string;
  readonly summary: string;
  readonly planPointer: string | null;
  readonly evidenceEventIds: readonly string[];
  readonly reproductionSteps: readonly string[];
  readonly masksDungeonDefectIfBotTuned: boolean;
};

export type EncounterTimelineEntry = {
  readonly elapsedMs: number;
  readonly eventId: string;
  readonly kind: string;
  readonly summary: string;
};

export type FailureCluster = {
  readonly clusterKey: string;
  readonly category: DefectCategory;
  readonly count: number;
  readonly eventIds: readonly string[];
};

export type AssertionMatrixEntry = {
  readonly assertionId: string;
  readonly expected: string;
  readonly observed: string;
  readonly status: "passed" | "failed" | "unobservable";
};

export type PerformanceSummary = {
  readonly eventCount: number;
  readonly durationMs: number;
  readonly deaths: number;
  readonly stuckDurationMs: number;
  readonly maxBossPhaseReached: number;
};

export type NormalizedTelemetryReport = {
  readonly schemaVersion: 1;
  readonly runId: string;
  readonly completed: boolean;
  readonly assisted: boolean;
  readonly coveragePercent: number;
  readonly quality: TelemetryQuality;
  readonly records: readonly NormalizedTelemetryRecord[];
  readonly routeTrace: readonly { readonly x: number; readonly y: number; readonly z: number }[];
  readonly asciiHeatmap: string;
  readonly encounterTimeline: readonly EncounterTimelineEntry[];
  readonly failureClusters: readonly FailureCluster[];
  readonly assertionMatrix: readonly AssertionMatrixEntry[];
  readonly performance: PerformanceSummary;
  readonly defects: readonly ReproducibleDefect[];
};

export function classifyDefect(code: string, kind = ""): DefectCategory {
  const c = `${code} ${kind}`.toLowerCase();
  if (/(?:^|[^a-z0-9])(geometry|stair|ramp|elevation|void|hole|gap_in_mesh)(?:$|[^a-z0-9])/.test(c)) return "geometry";
  if (/(?:^|[^a-z0-9])(collision|clip|stuck|wall|los|line_of_sight|pillar)(?:$|[^a-z0-9])/.test(c)) return "collision";
  if (/(?:^|[^a-z0-9])(navmesh|no_path|mmap|vmap|adt_extract|extraction)(?:$|[^a-z0-9])/.test(c)) return "extraction";
  if (/(?:^|[^a-z0-9])(door|elevator|trigger|script|phase_script|instance_script)(?:$|[^a-z0-9])/.test(c)) return "server-script";
  if (/(?:^|[^a-z0-9])(add_spawn|aggro|hazard|boss|leash|evade|wipe|encounter|balance)(?:$|[^a-z0-9])/.test(c)) return "encounter-design";
  if (/(?:^|[^a-z0-9])(sql|spawn|entry|loot_table|creature_template|guid)(?:$|[^a-z0-9])/.test(c)) return "sql";
  if (/(?:^|[^a-z0-9])(client|dbc|mpq|build|compat|opcode|patch)(?:$|[^a-z0-9])/.test(c)) return "client-compat";
  if (/(?:^|[^a-z0-9])(bot|ai|target|threat|heal|tank|rotation|pull_order)(?:$|[^a-z0-9])/.test(c)) return "bot-ai";
  if (/(?:^|[^a-z0-9])(rpc|timeout|disconnect|crash|auth|401|403|orphan|socket|runner|infra|dropped)(?:$|[^a-z0-9])/.test(c)) return "runner-infra";
  return "unknown";
}

function extractPos(payload: Readonly<Record<string, unknown>>): { readonly x: number; readonly y: number; readonly z: number } | null {
  const candidate =
    payload["position"] ?? payload["witnessedPosition"] ?? payload["goal"];
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const p = candidate as Readonly<Record<string, unknown>>;
  if (typeof p["x"] === "number" && typeof p["y"] === "number" && typeof p["z"] === "number") {
    return { x: p["x"], y: p["y"], z: p["z"] };
  }
  return null;
}

export function renderAsciiHeatmap(
  points: readonly { readonly x: number; readonly y: number }[],
  width = 20,
  height = 8,
): string {
  if (points.length === 0) return "(no position samples)";
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const grid: number[][] = Array.from({ length: height }, () => Array.from({ length: width }, () => 0));
  for (const p of points) {
    const gx = Math.min(width - 1, Math.max(0, Math.floor(((p.x - minX) / spanX) * (width - 1))));
    const gy = Math.min(height - 1, Math.max(0, Math.floor(((p.y - minY) / spanY) * (height - 1))));
    grid[gy]![gx]!++;
  }
  const chars = " .:-=+*#%@";
  let maxCell = 1;
  for (const row of grid) {
    for (const v of row) {
      if (v > maxCell) maxCell = v;
    }
  }
  return grid
    .map((row) =>
      row
        .map((v) => {
          const idx = v === 0 ? 0 : Math.min(chars.length - 1, Math.ceil((v / maxCell) * (chars.length - 1)));
          return chars[idx]!;
        })
        .join(""),
    )
    .join("\n");
}

export function normalizeTelemetryReport(input: {
  readonly runId: string;
  readonly completed: boolean;
  readonly assisted?: boolean;
  readonly coveragePercent?: number;
  readonly coordinateFrame?: "W" | "P" | "unknown";
  readonly sequenceGaps?: number;
  readonly droppedObservations?: boolean;
  readonly samplingIntervalMs?: number | null;
  readonly events: readonly RawTelemetryEvent[];
  readonly expectedSignals?: readonly string[];
}): NormalizedTelemetryReport {
  const frame = input.coordinateFrame ?? "W";
  const sorted = [...input.events].sort((a, b) => a.elapsedMs - b.elapsedMs || (a.seq ?? 0) - (b.seq ?? 0));

  const records: NormalizedTelemetryRecord[] = sorted.map((ev, idx) => {
    const payload = ev.payload ?? {};
    return {
      schemaVersion: 1,
      eventId: ev.eventId,
      seq: ev.seq ?? idx,
      elapsedMs: ev.elapsedMs,
      kind: ev.kind,
      source: ev.source ?? "runner",
      coordinateFrame: frame,
      planPointer: ev.planPointer ?? null,
      position: extractPos(payload),
      payload,
    };
  });

  const routeTrace = records.filter((r) => r.position !== null).map((r) => r.position!);
  const asciiHeatmap = renderAsciiHeatmap(routeTrace);

  let deaths = 0;
  let stuckDurationMs = 0;
  let maxBossPhaseReached = 0;
  const defects: ReproducibleDefect[] = [];
  const encounterTimeline: EncounterTimelineEntry[] = [];
  const clusterMap = new Map<string, { category: DefectCategory; eventIds: string[] }>();
  const observedKinds = new Set<string>();

  for (const r of records) {
    observedKinds.add(r.kind);
    if (r.kind === "combat" || r.kind === "encounter" || r.kind === "hazard" || r.kind === "object") {
      encounterTimeline.push({
        elapsedMs: r.elapsedMs,
        eventId: r.eventId,
        kind: r.kind,
        summary: `${r.kind}${r.planPointer ? ` @ ${r.planPointer}` : ""}`,
      });
    }
    if (typeof r.payload["deaths"] === "number") deaths += r.payload["deaths"];
    if (r.kind === "stuck" && typeof r.payload["durationMs"] === "number") {
      stuckDurationMs += r.payload["durationMs"];
    }
    if (typeof r.payload["phase"] === "number" && r.payload["phase"] > maxBossPhaseReached) {
      maxBossPhaseReached = r.payload["phase"];
    }

    let defectCode: string | null = null;
    let summary = "";
    let severity: ReproducibleDefect["severity"] = "medium";

    if (r.kind === "navigation" && (r.payload["result"] === "no_path" || r.payload["result"] === "partial")) {
      defectCode = r.planPointer?.includes("boss") ? "BOSS_UNREACHABLE_NAVMESH" : "NAVMESH_NO_PATH";
      summary = `Navigation ${String(r.payload["result"])} at ${r.planPointer ?? "unknown"}`;
      severity = "high";
    } else if (r.kind === "hazard") {
      defectCode = "HAZARD_BOX_HIT";
      summary = `Hazard intersection at ${r.planPointer ?? "unknown"}`;
      severity = "high";
    } else if (r.kind === "object" && r.payload["locked"] === true && r.payload["state"] === "ready") {
      defectCode = "DOOR_BLOCK_LOCKED";
      summary = `Door or interactive object locked at ${r.planPointer ?? "unknown"}`;
      severity = "high";
    } else if (r.kind === "combat" && r.payload["unexpected"] === true) {
      defectCode = "UNPLANNED_AGGRO";
      summary = `Unexpected aggro pull at ${r.planPointer ?? "unknown"}`;
      severity = "medium";
    } else if (r.kind === "stuck") {
      defectCode = "COLLISION_STUCK";
      summary = `Actor stuck for ${String(r.payload["durationMs"] ?? "unknown")}ms`;
      severity = "medium";
    } else if (typeof r.payload["defectCode"] === "string") {
      defectCode = r.payload["defectCode"];
      summary = `Reported defect ${defectCode}`;
      severity = "medium";
    }

    if (defectCode) {
      const category = classifyDefect(defectCode, r.kind);
      defects.push({
        defectId: `def-${r.eventId}`,
        category,
        severity,
        code: defectCode,
        summary,
        planPointer: r.planPointer,
        evidenceEventIds: [r.eventId],
        reproductionSteps: [
          `Load run ${input.runId} plan and position actor near ${r.planPointer ?? "start"}.`,
          `Replay event ${r.eventId} (t=${r.elapsedMs}ms, kind=${r.kind}).`,
        ],
        masksDungeonDefectIfBotTuned:
          category === "geometry" || category === "collision" || category === "extraction" || category === "server-script",
      });
      const existing = clusterMap.get(defectCode);
      if (existing) {
        existing.eventIds.push(r.eventId);
      } else {
        clusterMap.set(defectCode, { category, eventIds: [r.eventId] });
      }
    }
  }

  const seqGaps = input.sequenceGaps ?? 0;
  const dropped = input.droppedObservations ?? false;
  if (seqGaps > 0 || dropped) {
    const code = "RUNNER_DROPPED_EVENTS";
    const category = classifyDefect(code);
    defects.push({
      defectId: `def-infra-gaps-${input.runId}`,
      category,
      severity: "high",
      code,
      summary: `Telemetry stream reported ${seqGaps} sequence gaps (dropped=${String(dropped)}).`,
      planPointer: null,
      evidenceEventIds: [],
      reproductionSteps: [`Inspect runner RPC paging and poll interval for run ${input.runId}.`],
      masksDungeonDefectIfBotTuned: false,
    });
  }

  const failureClusters: FailureCluster[] = [...clusterMap.entries()].map(([clusterKey, v]) => ({
    clusterKey,
    category: v.category,
    count: v.eventIds.length,
    eventIds: v.eventIds,
  }));

  const missingSignals: string[] = [];
  for (const sig of input.expectedSignals ?? []) {
    if (!observedKinds.has(sig)) missingSignals.push(sig);
  }

  const assertionMatrix: AssertionMatrixEntry[] = [
    {
      assertionId: "A-SEQ-INTEGRITY",
      expected: "0 sequence gaps",
      observed: `${seqGaps} gaps`,
      status: seqGaps === 0 && !dropped ? "passed" : "failed",
    },
    {
      assertionId: "A-COMPLETION-UNASSISTED",
      expected: "completed && !assisted",
      observed: `completed=${String(input.completed)}, assisted=${String(Boolean(input.assisted))}`,
      status: input.completed && !input.assisted ? "passed" : "failed",
    },
    {
      assertionId: "A-COORD-FRAME",
      expected: "W or P",
      observed: frame,
      status: frame === "unknown" ? "unobservable" : "passed",
    },
  ];

  const firstTs = records[0]?.elapsedMs ?? 0;
  const lastTs = records[records.length - 1]?.elapsedMs ?? 0;
  const durationMs = Math.max(0, lastTs - firstTs);

  return {
    schemaVersion: 1,
    runId: input.runId,
    completed: input.completed,
    assisted: Boolean(input.assisted),
    coveragePercent: input.coveragePercent ?? (input.completed ? 100 : routeTrace.length > 0 ? 50 : 0),
    quality: {
      coordinateFrame: frame,
      clockSyncSource: "monotonic-elapsed",
      samplingIntervalMs: input.samplingIntervalMs ?? null,
      sequenceGaps: seqGaps,
      missingSignals,
      droppedObservations: dropped,
    },
    records,
    routeTrace,
    asciiHeatmap,
    encounterTimeline,
    failureClusters,
    assertionMatrix,
    performance: {
      eventCount: records.length,
      durationMs,
      deaths,
      stuckDurationMs,
      maxBossPhaseReached,
    },
    defects,
  };
}

export type RunComparison = {
  readonly baselineRunId: string;
  readonly candidateRunId: string;
  readonly coverageDelta: number;
  readonly completionChange: "unchanged" | "improved" | "regressed";
  readonly deathsDelta: number;
  readonly stuckDurationDeltaMs: number;
  readonly bossPhaseDelta: number;
  readonly defectsResolved: readonly string[];
  readonly defectsRegressed: readonly string[];
  readonly defectsUnchanged: readonly string[];
  readonly verdict: "improved" | "regressed" | "inconclusive" | "unchanged";
  readonly notes: readonly string[];
};

export function compareRuns(
  baseline: NormalizedTelemetryReport,
  candidate: NormalizedTelemetryReport,
): RunComparison {
  const baseCodes = new Set(baseline.defects.map((d) => d.code));
  const candCodes = new Set(candidate.defects.map((d) => d.code));
  const defectsResolved = [...baseCodes].filter((c) => !candCodes.has(c)).sort();
  const defectsRegressed = [...candCodes].filter((c) => !baseCodes.has(c)).sort();
  const defectsUnchanged = [...baseCodes].filter((c) => candCodes.has(c)).sort();

  const baseOk = baseline.completed && !baseline.assisted;
  const candOk = candidate.completed && !candidate.assisted;
  const completionChange: RunComparison["completionChange"] =
    baseOk === candOk ? "unchanged" : candOk ? "improved" : "regressed";

  const coverageDelta = candidate.coveragePercent - baseline.coveragePercent;
  const deathsDelta = candidate.performance.deaths - baseline.performance.deaths;
  const stuckDurationDeltaMs =
    candidate.performance.stuckDurationMs - baseline.performance.stuckDurationMs;
  const bossPhaseDelta =
    candidate.performance.maxBossPhaseReached - baseline.performance.maxBossPhaseReached;

  const notes: string[] = [];
  const baselineCorrupt =
    baseline.quality.sequenceGaps > 0 || baseline.quality.droppedObservations;
  const candidateCorrupt =
    candidate.quality.sequenceGaps > 0 || candidate.quality.droppedObservations;
  if (candidate.assisted && !baseline.assisted) {
    notes.push("Candidate used GM/assisted mode and cannot count as an unassisted improvement.");
  }
  if (baselineCorrupt) {
    notes.push("Baseline telemetry has sequence gaps or dropped observations; result is inconclusive.");
  }
  if (candidateCorrupt) {
    notes.push("Candidate telemetry has sequence gaps or dropped observations; result is inconclusive.");
  }
  const maskedCategories: ReadonlySet<DefectCategory> = new Set([
    "geometry",
    "collision",
    "extraction",
    "server-script",
  ]);
  if (
    defectsResolved.some((code) => maskedCategories.has(classifyDefect(code))) &&
    candidate.defects.some((d) => d.category === "bot-ai")
  ) {
    notes.push("Never mask dungeon geometry/collision/extraction/server-script defects by tuning bot behavior.");
  }
  if (deathsDelta > 0) {
    notes.push(`Candidate deaths increased by ${deathsDelta}.`);
  }
  if (stuckDurationDeltaMs > 0) {
    notes.push(`Candidate stuck duration increased by ${stuckDurationDeltaMs}ms.`);
  }

  let verdict: RunComparison["verdict"];
  if (
    baselineCorrupt ||
    candidateCorrupt ||
    (candidate.assisted && !baseline.assisted)
  ) {
    verdict = "inconclusive";
  } else if (
    defectsRegressed.length > 0 ||
    completionChange === "regressed" ||
    coverageDelta < 0 ||
    deathsDelta > 0 ||
    stuckDurationDeltaMs >= 1000
  ) {
    verdict = "regressed";
  } else if (defectsResolved.length > 0 || completionChange === "improved" || coverageDelta > 0) {
    verdict = "improved";
  } else {
    verdict = "unchanged";
  }

  return {
    baselineRunId: baseline.runId,
    candidateRunId: candidate.runId,
    coverageDelta,
    completionChange,
    deathsDelta,
    stuckDurationDeltaMs,
    bossPhaseDelta,
    defectsResolved,
    defectsRegressed,
    defectsUnchanged,
    verdict,
    notes,
  };
}

export type BoundedFeedbackProposal = {
  readonly proposalId: string;
  readonly defectId: string;
  readonly category: DefectCategory;
  readonly targetPointer: string;
  readonly action: string;
  readonly status: "proposed" | "blocked-locked-pointer" | "blocked-retry-budget" | "blocked-no-masking";
  readonly reason: string;
};

export function proposeBoundedFeedback(
  report: NormalizedTelemetryReport,
  lockedPointers: ReadonlySet<string>,
  options: { readonly maxProposals?: number; readonly remainingRetryBudget?: number } = {},
): readonly BoundedFeedbackProposal[] {
  const maxProposals = options.maxProposals ?? 10;
  const budget = options.remainingRetryBudget ?? maxProposals;
  const proposals: BoundedFeedbackProposal[] = [];
  let proposedCount = 0;

  for (let i = 0; i < report.defects.length && proposals.length < maxProposals; i++) {
    const def = report.defects[i]!;
    const targetPointer = def.planPointer ?? "/validation";

    const isLocked = [...lockedPointers].some(
      (lp) => targetPointer === lp || targetPointer.startsWith(`${lp}/`),
    );
    if (isLocked) {
      proposals.push({
        proposalId: `prop-${def.defectId}`,
        defectId: def.defectId,
        category: def.category,
        targetPointer,
        action: "manual-review",
        status: "blocked-locked-pointer",
        reason: `Target pointer "${targetPointer}" is locked and cannot be auto-patched.`,
      });
      continue;
    }

    if (proposedCount >= budget) {
      proposals.push({
        proposalId: `prop-${def.defectId}`,
        defectId: def.defectId,
        category: def.category,
        targetPointer,
        action: "skip",
        status: "blocked-retry-budget",
        reason: `Remaining retry budget (${budget}) exhausted.`,
      });
      continue;
    }

    if (def.category === "runner-infra") {
      proposedCount++;
      proposals.push({
        proposalId: `prop-${def.defectId}`,
        defectId: def.defectId,
        category: def.category,
        targetPointer,
        action: "inspect-runner-infra",
        status: "proposed",
        reason: "Investigate runner RPC/infrastructure fault without mutating blueprint geometry.",
      });
      continue;
    }

    proposedCount++;
    proposals.push({
      proposalId: `prop-${def.defectId}`,
      defectId: def.defectId,
      category: def.category,
      targetPointer,
      action: def.masksDungeonDefectIfBotTuned
        ? "patch-dungeon-source"
        : "patch-encounter-config",
      status: "proposed",
      reason: def.masksDungeonDefectIfBotTuned
        ? `Fix root ${def.category} defect at ${targetPointer}; do not mask via bot-ai tuning.`
        : `Targeted bounded adjustment for ${def.code} at ${targetPointer}.`,
    });
  }

  return proposals;
}
