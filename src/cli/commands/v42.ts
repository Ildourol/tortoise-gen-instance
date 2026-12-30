import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HmdError } from "../../core/errors.ts";
import { commit, member } from "../../core/fs-safe.ts";
import { sha256 } from "../../core/hash.ts";
import { parse as parseStrictJson } from "../../core/json.ts";
import type { J, Reply, Request } from "../../core/types.ts";
import {
  buildCoverageLedger,
  ingestSource,
  ingestSources,
  matchCatalogAssets,
  parseCombatLogOrTranscript,
  parseDescription,
  planAdaptiveSampling,
  planVideoChunks,
  reconcileEvidence,
  type AdaptiveSamplingOptions,
  type AssetCatalogCandidate,
  type ChunkingOptions,
  type EvidenceClaim,
  type MultimodalSourceInput,
} from "../../multimodal/index.ts";
import {
  buildBackendRegistry,
  buildConfigTemplate,
  compareRuns,
  getBackendDescriptor,
  normalizeTelemetryReport,
  planBuild,
  planInstall,
  ALL_MOCK_FAULT_MODES,
  MockLoopbackRunner,
  type BackendId,
  type MockFaultMode,
  type NormalizedTelemetryReport,
  type RawTelemetryEvent,
} from "../../playtest/backends/index.ts";
import { renderInspectionHtml, type HtmlPreviewInput } from "../../preview/html.ts";
import {
  buildReconstructionPlan,
  CREATIVITY_LEVELS,
  diffSpatialGraphs,
  enhanceDungeonCreatively,
  generateCreatureMovementSqlPair,
  generateGraphDungeon,
  generateVmangosBossAiCpp,
  inferEncounterFsm,
  inferPatrolGraph,
  THEME_IDS,
  validatePatrolGraph,
  validateSpatialGraph,
  type CreativityLevel,
  type EncounterObservation,
  type InferEncounterOptions,
  type InferPatrolOptions,
  type PatrolObservation,
  type PatrolValidationConstraints,
  type ReconstructionModeConfig,
  type SourceEvidenceRecord,
  type SpatialGraph,
  type SpellCatalogEntry,
  type ThemeId,
} from "../../reconstruction/index.ts";
import {
  planMultiAgentDungeonWorkflow,
  type MultiAgentSource,
  type MultiAgentWorkflowInput,
} from "../../v42/multi-agent.ts";
import { DEFAULT_LIMITS, fileExists, readFileBytes, resolveDirRoot } from "../context.ts";
import { validateV42, type V42SchemaKey } from "../../v42/registry.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(
  __dirname,
  __dirname.includes(`${path.sep}dist${path.sep}`) ? "../../../.." : "../../..",
);

type RecordedPlaytestRun = {
  readonly runId: string;
  readonly backend: "offline-mock" | "turtle-agent";
  status: "ready" | "running" | "stopped" | "failed";
  readonly startedAt: string;
  stoppedAt: string | null;
  readonly report: NormalizedTelemetryReport | null;
};

const ACTIVE_RUNS = new Map<string, RecordedPlaytestRun>();
let RUN_SEQ = 1;

function getPlaytestStateDir(): string {
  const override = process.env["HMD_PLAYTEST_STATE_DIR"];
  if (typeof override === "string" && override.trim().length > 0) {
    return path.resolve(override);
  }
  return path.join(REPO_ROOT, "artifacts", "playtest-runs");
}

function safeRunIdFileName(runId: string, stage: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(runId)) {
    failV42(2, "INVALID_RUN_ID", stage, `Invalid playtest run id: "${runId}".`, runId);
  }
  return `${runId}.json`;
}

function isRecordedPlaytestRun(v: unknown): v is RecordedPlaytestRun {
  if (!isRecord(v)) return false;
  const status = v["status"];
  const backend = v["backend"];
  return (
    typeof v["runId"] === "string" &&
    (backend === "offline-mock" || backend === "turtle-agent") &&
    (status === "ready" || status === "running" || status === "stopped" || status === "failed") &&
    typeof v["startedAt"] === "string" &&
    (v["stoppedAt"] === null || typeof v["stoppedAt"] === "string") &&
    (v["report"] === null || isNormalizedReport(v["report"]))
  );
}

async function persistPlaytestRun(record: RecordedPlaytestRun, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    failV42(5, "CANCELLED", "playtest run", "Command cancelled before persisting playtest run state.");
  }
  const stateDir = getPlaytestStateDir();
  await mkdir(stateDir, { recursive: true });
  const root = await resolveDirRoot(stateDir);
  const fileName = member(safeRunIdFileName(record.runId, "playtest run"));
  const destPath = path.join(root, fileName);
  const tmpPath = path.join(root, `.${fileName}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
  const bytes = new TextEncoder().encode(JSON.stringify(record, null, 2) + "\n");
  await writeFile(tmpPath, bytes);
  await rename(tmpPath, destPath);
}

async function loadPlaytestRun(runId: string, stage: string): Promise<RecordedPlaytestRun | null> {
  const fileName = safeRunIdFileName(runId, stage);
  const filePath = path.join(getPlaytestStateDir(), fileName);
  if (await fileExists(filePath)) {
    const parsed = await readJsonFile(filePath, stage);
    if (!isRecordedPlaytestRun(parsed)) {
      failV42(2, "INVALID_RUN_STATE", stage, `Persisted playtest run state for "${runId}" is invalid.`, runId);
    }
    ACTIVE_RUNS.set(runId, parsed);
    return parsed;
  }
  return ACTIVE_RUNS.get(runId) ?? null;
}

function validateV42IfEnvelope(key: V42SchemaKey, value: unknown): boolean {
  if (!isRecord(value) || value["schemaVersion"] !== 1) return false;
  let matchesEnvelope = false;
  switch (key) {
    case "reference-manifest":
      matchesEnvelope =
        typeof value["manifestId"] === "string" &&
        Array.isArray(value["userOverrides"]) &&
        Array.isArray(value["exclusions"]);
      break;
    case "video-coverage":
      matchesEnvelope =
        typeof value["sourceSha256"] === "string" && typeof value["pipelineVersion"] === "string";
      break;
    case "spatial-graph":
      matchesEnvelope =
        typeof value["seed"] === "number" &&
        value["units"] === "yards" &&
        Array.isArray(value["lockedIds"]);
      break;
    case "encounter-fsm":
      matchesEnvelope = typeof value["encounterId"] === "string" && Array.isArray(value["states"]);
      break;
    case "patrol-graph":
      matchesEnvelope = typeof value["graphId"] === "string" && Array.isArray(value["groups"]);
      break;
    case "fidelity-report":
      matchesEnvelope =
        typeof value["reportId"] === "string" && typeof value["blueprintSha256"] === "string";
      break;
    default:
      matchesEnvelope = false;
      break;
  }
  if (!matchesEnvelope) return false;
  validateV42(key, value);
  return true;
}

function failV42(
  exit: 2 | 3 | 4 | 5 | 6,
  code: string,
  stage: string,
  message: string,
  observed: J = null,
): never {
  throw new HmdError({
    exit,
    code,
    stage,
    message,
    path: null,
    span: null,
    profile: null,
    expected: null,
    observed,
    retryable: false,
  });
}

function getFlag(q: Request, name: string): string | undefined {
  return q.flags.get(name)?.at(-1);
}

function isDryRun(q: Request): boolean {
  return getFlag(q, "dry-run") === "true";
}

function requireArg(q: Request, idx: number, label: string): string {
  const val = q.args[idx];
  if (!val || val.length === 0) {
    failV42(2, "MISSING_ARGUMENT", q.verb, `Missing required argument: <${label}>.`);
  }
  return val;
}

async function readJsonFile(filePath: string, stage: string): Promise<unknown> {
  const abs = path.resolve(filePath);
  const bytes = await readFileBytes(abs, DEFAULT_LIMITS.jsonBytes);
  try {
    return parseStrictJson(bytes, DEFAULT_LIMITS).value;
  } catch (err) {
    if (err instanceof HmdError) {
      failV42(
        err.problem.exit === 6 ? 6 : 2,
        err.problem.code,
        stage,
        `Failed to parse JSON file "${filePath}": ${err.problem.message}`,
        filePath,
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    failV42(2, "INVALID_JSON", stage, `Failed to parse JSON file "${filePath}": ${msg}`, filePath);
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isSpatialGraph(v: unknown): v is SpatialGraph {
  return (
    isRecord(v) &&
    Array.isArray(v["floors"]) &&
    Array.isArray(v["rooms"]) &&
    Array.isArray(v["portals"])
  );
}

function stripRawBytes<T extends { rawBytes?: unknown }>(source: T): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...source };
  delete copy["rawBytes"];
  return copy;
}

function diffJsonValues(a: unknown, b: unknown, prefix = ""): {
  added: string[];
  removed: string[];
  changed: string[];
} {
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];

  if (a === b) return { added, removed, changed };
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    changed.push(prefix || "/");
    return { added, removed, changed };
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      changed.push(prefix || "/");
    }
    return { added, removed, changed };
  }
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(recA), ...Object.keys(recB)])].sort();
  for (const key of keys) {
    const p = `${prefix}/${key}`;
    const hasA = Object.prototype.hasOwnProperty.call(recA, key);
    const hasB = Object.prototype.hasOwnProperty.call(recB, key);
    if (!hasA && hasB) added.push(p);
    else if (hasA && !hasB) removed.push(p);
    else {
      const sub = diffJsonValues(recA[key], recB[key], p);
      added.push(...sub.added);
      removed.push(...sub.removed);
      changed.push(...sub.changed);
    }
  }
  return { added, removed, changed };
}

function isNormalizedReport(v: unknown): v is NormalizedTelemetryReport {
  return (
    isRecord(v) &&
    typeof v["runId"] === "string" &&
    isRecord(v["performance"]) &&
    isRecord(v["quality"]) &&
    Array.isArray(v["defects"])
  );
}

function toNormalizedReport(raw: unknown, fallbackRunId: string): NormalizedTelemetryReport {
  if (isNormalizedReport(raw)) return raw;
  if (!isRecord(raw)) {
    failV42(2, "INVALID_RUN_INPUT", "playtest report", "Run input JSON must be an object.");
  }
  const events = Array.isArray(raw["events"]) ? (raw["events"] as RawTelemetryEvent[]) : [];
  const runId = typeof raw["runId"] === "string" ? raw["runId"] : fallbackRunId;
  const completed = typeof raw["completed"] === "boolean" ? raw["completed"] : false;
  const assisted = typeof raw["assisted"] === "boolean" ? raw["assisted"] : undefined;
  const coveragePercent = typeof raw["coveragePercent"] === "number" ? raw["coveragePercent"] : undefined;
  const sequenceGaps = typeof raw["sequenceGaps"] === "number" ? raw["sequenceGaps"] : undefined;
  const droppedObservations =
    typeof raw["droppedObservations"] === "boolean" ? raw["droppedObservations"] : undefined;
  const expectedSignals = Array.isArray(raw["expectedSignals"])
    ? (raw["expectedSignals"] as string[])
    : undefined;

  return normalizeTelemetryReport({
    runId,
    completed,
    ...(assisted !== undefined ? { assisted } : {}),
    ...(coveragePercent !== undefined ? { coveragePercent } : {}),
    ...(sequenceGaps !== undefined ? { sequenceGaps } : {}),
    ...(droppedObservations !== undefined ? { droppedObservations } : {}),
    ...(expectedSignals !== undefined ? { expectedSignals } : {}),
    events,
  });
}

// ---------------------------------------------------------------------------
// Reference commands
// ---------------------------------------------------------------------------

export async function handleReferenceIngest(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "reference ingest");
  validateV42IfEnvelope("reference-manifest", raw);

  if (Array.isArray(raw)) {
    const res = await ingestSources(raw as MultimodalSourceInput[], { workspaceRoot: REPO_ROOT });
    return {
      kind: "reference_ingest",
      data: {
        sources: res.sources.map(stripRawBytes) as unknown as J,
        accessibleCount: res.accessibleCount,
        partialCount: res.partialCount,
        blockedCount: res.blockedCount,
        flaggedCount: res.flaggedCount,
        batchSha256: res.batchSha256,
      },
      warnings: [],
    };
  }

  if (isRecord(raw) && Array.isArray(raw["sources"])) {
    const res = await ingestSources(raw["sources"] as MultimodalSourceInput[], {
      workspaceRoot: REPO_ROOT,
    });
    return {
      kind: "reference_ingest",
      data: {
        sources: res.sources.map(stripRawBytes) as unknown as J,
        accessibleCount: res.accessibleCount,
        partialCount: res.partialCount,
        blockedCount: res.blockedCount,
        flaggedCount: res.flaggedCount,
        batchSha256: res.batchSha256,
      },
      warnings: [],
    };
  }

  if (isRecord(raw) && typeof raw["id"] === "string" && typeof raw["kind"] === "string") {
    const single = await ingestSource(raw as unknown as MultimodalSourceInput, {
      workspaceRoot: REPO_ROOT,
    });
    return {
      kind: "reference_ingest",
      data: {
        sources: [stripRawBytes(single)] as unknown as J,
        accessibleCount: single.accessStatus === "accessible" ? 1 : 0,
        partialCount: single.accessStatus === "partial" ? 1 : 0,
        blockedCount: single.accessStatus === "blocked" ? 1 : 0,
        flaggedCount: single.derived.securityFlags.length > 0 ? 1 : 0,
        batchSha256: single.sourceSha256,
      },
      warnings: [],
    };
  }

  failV42(
    2,
    "INVALID_INGEST_INPUT",
    "reference ingest",
    "Expected a MultimodalSourceInput object, array, or { sources: [...] }.",
  );
}

export async function handleReferenceAnalyze(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "reference analyze");
  if (!isRecord(raw)) {
    failV42(2, "INVALID_ANALYZE_INPUT", "reference analyze", "Input JSON must be an object.");
  }

  const descriptionText = typeof raw["description"] === "string" ? raw["description"] : null;
  const transcriptText = typeof raw["transcript"] === "string" ? raw["transcript"] : null;
  const catalog = Array.isArray(raw["catalog"]) ? (raw["catalog"] as AssetCatalogCandidate[]) : [];
  const assetQueries = Array.isArray(raw["assetQueries"])
    ? (raw["assetQueries"].filter((x): x is string => typeof x === "string"))
    : [];
  const claims = Array.isArray(raw["claims"]) ? (raw["claims"] as EvidenceClaim[]) : [];

  const description = descriptionText !== null ? parseDescription(descriptionText) : null;
  const transcript = transcriptText !== null ? parseCombatLogOrTranscript(transcriptText) : null;
  const assetMatches =
    catalog.length > 0 && assetQueries.length > 0
      ? assetQueries.map((qry) => matchCatalogAssets(qry, catalog))
      : [];
  const reconciliation = claims.length > 0 ? reconcileEvidence(claims) : null;

  return {
    kind: "reference_analysis",
    data: {
      description: description as unknown as J,
      transcript: transcript as unknown as J,
      assetMatches: assetMatches as unknown as J,
      reconciliation: reconciliation as unknown as J,
    },
    warnings: [],
  };
}

export async function handleReferenceCoverage(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "reference coverage");
  if (!isRecord(raw)) {
    failV42(2, "INVALID_COVERAGE_INPUT", "reference coverage", "Input JSON must be an object.");
  }
  validateV42IfEnvelope("video-coverage", raw);

  const durationMs = typeof raw["durationMs"] === "number" ? raw["durationMs"] : 0;
  const analyzedIntervals = Array.isArray(raw["analyzedIntervals"])
    ? (raw["analyzedIntervals"] as { startMs: number; endMs: number }[])
    : [];
  const hasVisualMedia = typeof raw["hasVisualMedia"] === "boolean" ? raw["hasVisualMedia"] : false;
  const transcriptOnly = typeof raw["transcriptOnly"] === "boolean" ? raw["transcriptOnly"] : false;

  const ledger = buildCoverageLedger({
    durationMs,
    analyzedIntervals,
    hasVisualMedia,
    transcriptOnly,
  });

  const samplingOpts: AdaptiveSamplingOptions = {
    durationMs,
    ...(typeof raw["baselineIntervalMs"] === "number"
      ? { baselineIntervalMs: raw["baselineIntervalMs"] }
      : {}),
    ...(typeof raw["denseIntervalMs"] === "number"
      ? { denseIntervalMs: raw["denseIntervalMs"] }
      : {}),
    ...(Array.isArray(raw["interestWindows"])
      ? { interestWindows: raw["interestWindows"] as NonNullable<AdaptiveSamplingOptions["interestWindows"]> }
      : {}),
  };
  const sampling = planAdaptiveSampling(samplingOpts);

  const chunkDurationMs =
    typeof raw["chunkDurationMs"] === "number" ? raw["chunkDurationMs"] : 60_000;
  const chunkOpts: ChunkingOptions = {
    durationMs,
    chunkDurationMs,
    ...(typeof raw["overlapMs"] === "number" ? { overlapMs: raw["overlapMs"] } : {}),
  };
  const chunks = planVideoChunks(chunkOpts);

  return {
    kind: "reference_coverage",
    data: {
      ledger: ledger as unknown as J,
      sampling: sampling as unknown as J,
      chunks: chunks as unknown as J,
    },
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Blueprint reconstruction commands
// ---------------------------------------------------------------------------

export async function handleBlueprintPropose(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "blueprint propose");
  if (!isRecord(raw)) {
    failV42(2, "INVALID_PROPOSE_INPUT", "blueprint propose", "Input JSON must be an object.");
  }
  validateV42IfEnvelope("spatial-graph", isRecord(raw["graph"]) ? raw["graph"] : raw);

  let graph: SpatialGraph;
  if (isSpatialGraph(raw["graph"])) {
    graph = raw["graph"];
  } else if (isSpatialGraph(raw)) {
    graph = raw;
  } else {
    const seed = typeof raw["seed"] === "number" ? raw["seed"] : 1;
    graph = generateGraphDungeon({
      seed,
      ...(typeof raw["mapId"] === "number" ? { mapId: raw["mapId"] } : {}),
      ...(typeof raw["mainPathLength"] === "number" ? { mainPathLength: raw["mainPathLength"] } : {}),
      ...(typeof raw["branchingWings"] === "number" ? { branchingWings: raw["branchingWings"] } : {}),
      ...(typeof raw["wingLength"] === "number" ? { wingLength: raw["wingLength"] } : {}),
    });
  }

  const validation = validateSpatialGraph(graph);
  const projectId =
    typeof raw["projectId"] === "string" ? raw["projectId"] : graph.graphId;
  const modes: ReconstructionModeConfig = isRecord(raw["modes"])
    ? (raw["modes"] as unknown as ReconstructionModeConfig)
    : {
        layout: "description-driven",
        visual: "description-driven",
        encounter: "description-driven",
        behavior: "description-driven",
      };
  const evidence = Array.isArray(raw["evidence"])
    ? (raw["evidence"] as SourceEvidenceRecord[])
    : [];

  const plan = buildReconstructionPlan({
    projectId,
    modes,
    baseGraph: graph,
    evidence,
  });

  return {
    kind: "blueprint_proposal",
    data: {
      graph: graph as unknown as J,
      validation: validation as unknown as J,
      plan: plan as unknown as J,
    },
    warnings: [],
  };
}

export async function handleBlueprintCompare(q: Request): Promise<Reply> {
  const aPath = requireArg(q, 0, "a.json");
  const bPath = requireArg(q, 1, "b.json");
  const a = await readJsonFile(aPath, "blueprint compare");
  const b = await readJsonFile(bPath, "blueprint compare");

  if (isSpatialGraph(a) && isSpatialGraph(b)) {
    const diff = diffSpatialGraphs(a, b);
    const summary = {
      roomsAdded: diff.rooms.added.length,
      roomsRemoved: diff.rooms.removed.length,
      roomsModified: diff.rooms.modified.length,
      portalsAdded: diff.portals.added.length,
      portalsRemoved: diff.portals.removed.length,
      floorsAdded: diff.floors.added.length,
      floorsRemoved: diff.floors.removed.length,
    };
    return {
      kind: "blueprint_diff",
      data: {
        kind: "spatial-graph",
        diff: diff as unknown as J,
        summary,
      },
      warnings: [],
    };
  }

  const diff = diffJsonValues(a, b);
  return {
    kind: "blueprint_diff",
    data: {
      kind: "json",
      diff: diff as unknown as J,
      summary: {
        added: diff.added.length,
        removed: diff.removed.length,
        changed: diff.changed.length,
      },
    },
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Encounter & Patrol inference commands
// ---------------------------------------------------------------------------

export async function handleEncounterInfer(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "encounter infer");
  validateV42IfEnvelope("encounter-fsm", raw);
  if (!isRecord(raw) || !Array.isArray(raw["observations"])) {
    failV42(
      2,
      "INVALID_ENCOUNTER_INPUT",
      "encounter infer",
      "Input JSON must be an object with an 'observations' array.",
    );
  }

  const observations = raw["observations"] as EncounterObservation[];
  const encounterName =
    typeof raw["encounterName"] === "string" ? raw["encounterName"] : "Inferred Encounter";
  const opts: InferEncounterOptions = {
    encounterName,
    ...(typeof raw["bossEntry"] === "number" ? { bossEntry: raw["bossEntry"] } : {}),
    ...(Array.isArray(raw["spellCatalog"])
      ? { spellCatalog: raw["spellCatalog"] as SpellCatalogEntry[] }
      : {}),
    ...(Array.isArray(raw["persistenceNotes"])
      ? { persistenceNotes: raw["persistenceNotes"] as string[] }
      : {}),
  };

  const fsm = inferEncounterFsm(observations, opts);
  const className =
    typeof raw["className"] === "string"
      ? raw["className"]
      : `boss_${encounterName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "inferred"}AI`;
  const scriptName =
    typeof raw["scriptName"] === "string"
      ? raw["scriptName"]
      : `boss_${encounterName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "inferred"}`;

  const cppScaffold = generateVmangosBossAiCpp(fsm, {
    className,
    scriptName,
  });

  return {
    kind: "encounter_inference",
    data: {
      fsm: fsm as unknown as J,
      cppScaffold,
    },
    warnings: [],
  };
}

export async function handlePatrolInfer(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "patrol infer");
  validateV42IfEnvelope("patrol-graph", raw);
  if (!isRecord(raw) || !Array.isArray(raw["observations"])) {
    failV42(
      2,
      "INVALID_PATROL_INPUT",
      "patrol infer",
      "Input JSON must be an object with an 'observations' array.",
    );
  }

  if (raw["options"] !== undefined && !isRecord(raw["options"])) {
    failV42(2, "INVALID_PATROL_INPUT", "patrol infer", "Field 'options' must be an object when provided.");
  }
  const observations = raw["observations"] as PatrolObservation[];
  const inferOpts: InferPatrolOptions = isRecord(raw["options"])
    ? (raw["options"] as unknown as InferPatrolOptions)
    : {};
  const graph = inferPatrolGraph(observations, inferOpts);

  const constraints: PatrolValidationConstraints = isRecord(raw["constraints"])
    ? (raw["constraints"] as unknown as PatrolValidationConstraints)
    : {};
  const validation = validatePatrolGraph(graph, constraints);

  const ownershipRef =
    typeof raw["ownershipRef"] === "string" ? raw["ownershipRef"] : "hmd-patrol-synthetic";
  const serverSchemaSha256 =
    typeof raw["serverSchemaSha256"] === "string"
      ? raw["serverSchemaSha256"]
      : "0".repeat(64);
  const sqlPair = generateCreatureMovementSqlPair(graph, {
    ownershipRef,
    serverSchemaSha256,
  });

  return {
    kind: "patrol_inference",
    data: {
      graph: graph as unknown as J,
      validation: validation as unknown as J,
      sqlPair: sqlPair as unknown as J,
    },
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// HTML Preview command
// ---------------------------------------------------------------------------

export async function handlePreviewHtml(q: Request, signal: AbortSignal): Promise<Reply> {
  const inputPath = requireArg(q, 0, "blueprint-or-spec.json");
  const outArg = getFlag(q, "out") ?? "preview-html";
  const raw = await readJsonFile(inputPath, "preview html");

  let previewInput: HtmlPreviewInput;
  if (isRecord(raw) && isSpatialGraph(raw["graph"])) {
    if (raw["theme"] !== undefined && !isRecord(raw["theme"])) {
      failV42(2, "INVALID_PREVIEW_INPUT", "preview html", "Field 'theme' must be an object when provided.");
    }
    previewInput = {
      title: typeof raw["title"] === "string" ? raw["title"] : raw["graph"].mapName,
      graph: raw["graph"],
      ...(isRecord(raw["theme"]) ? { theme: raw["theme"] as unknown as NonNullable<HtmlPreviewInput["theme"]> } : {}),
      ...(isRecord(raw["patrols"]) ? { patrols: raw["patrols"] as unknown as NonNullable<HtmlPreviewInput["patrols"]> } : {}),
      ...(Array.isArray(raw["encounters"]) ? { encounters: raw["encounters"] as NonNullable<HtmlPreviewInput["encounters"]> } : {}),
      ...(Array.isArray(raw["evidence"]) ? { evidence: raw["evidence"] as NonNullable<HtmlPreviewInput["evidence"]> } : {}),
      ...(typeof raw["previewPngBase64"] === "string" ? { previewPngBase64: raw["previewPngBase64"] } : {}),
    };
  } else if (isSpatialGraph(raw)) {
    previewInput = {
      title: raw.mapName,
      graph: raw,
    };
  } else {
    failV42(
      2,
      "INVALID_PREVIEW_INPUT",
      "preview html",
      "Input JSON must be a SpatialGraph or { title?, graph: SpatialGraph, ... }.",
    );
  }

  const html = renderInspectionHtml(previewInput);
  const bytes = new TextEncoder().encode(html);
  const htmlSha = sha256(bytes);
  const outPath = path.join(path.resolve(outArg), "index.html");

  if (isDryRun(q)) {
    return {
      kind: "html_preview",
      data: {
        ready: true,
        effects: [{ op: "write", path: outPath, byteCount: bytes.byteLength }],
      },
      warnings: [],
    };
  }

  const absOut = path.resolve(outArg);
  await mkdir(absOut, { recursive: true });
  const root = await resolveDirRoot(absOut);
  const fileName = member("index.html");
  await commit(root, fileName, [{ path: fileName, bytes }], true, async () => undefined, signal);

  return {
    kind: "html_preview",
    data: {
      outPath,
      sha256: htmlSha,
      byteCount: bytes.byteLength,
    },
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Playtest backend commands
// ---------------------------------------------------------------------------

export function handlePlaytestDoctor(q: Request): Reply {
  const snapshot = buildBackendRegistry({ workspaceRoot: REPO_ROOT });
  const backendFlag = getFlag(q, "backend");
  let selected: J = null;
  if (backendFlag !== undefined) {
    const validIds: readonly BackendId[] = ["offline-mock", "turtle-agent", "tortoisebots", "combined"];
    if (!validIds.includes(backendFlag as BackendId)) {
      failV42(
        2,
        "INVALID_BACKEND",
        "playtest doctor",
        `Unknown backend "${backendFlag}". Expected one of: ${validIds.join(", ")}.`,
        backendFlag,
      );
    }
    selected = getBackendDescriptor(snapshot, backendFlag as BackendId) as unknown as J;
  }

  return {
    kind: "playtest_doctor",
    data: {
      host: snapshot.host as unknown as J,
      backends: snapshot.backends as unknown as J,
      selected,
    },
    warnings: [],
  };
}

export function handlePlaytestInstall(q: Request): Reply {
  const backend = getFlag(q, "backend") ?? "turtle-agent";
  if (backend !== "turtle-agent") {
    failV42(
      2,
      "UNSUPPORTED_BACKEND",
      "playtest install",
      `Install plan is currently supported only for backend "turtle-agent" (got "${backend}").`,
      backend,
    );
  }
  const revision = getFlag(q, "revision");
  const plan = planInstall({
    workspaceRoot: REPO_ROOT,
    ...(revision !== undefined ? { pinnedCommit: revision } : {}),
  });
  return {
    kind: "playtest_plan",
    data: { plan: plan as unknown as J },
    warnings: [],
  };
}

export function handlePlaytestBuild(q: Request): Reply {
  const backend = getFlag(q, "backend") ?? "turtle-agent";
  if (backend !== "turtle-agent") {
    failV42(
      2,
      "UNSUPPORTED_BACKEND",
      "playtest build",
      `Build plan is currently supported only for backend "turtle-agent" (got "${backend}").`,
      backend,
    );
  }
  const mode = getFlag(q, "mode") ?? "nocgo";
  if (mode !== "nocgo" && mode !== "cgo-detour") {
    failV42(
      2,
      "INVALID_BUILD_MODE",
      "playtest build",
      `Invalid --mode "${mode}". Expected "nocgo" or "cgo-detour".`,
      mode,
    );
  }
  const plan = planBuild({
    workspaceRoot: REPO_ROOT,
    mode,
  });
  return {
    kind: "playtest_plan",
    data: { plan: plan as unknown as J },
    warnings: [],
  };
}

export async function handlePlaytestConfigure(q: Request, signal: AbortSignal): Promise<Reply> {
  const backend = getFlag(q, "backend") ?? "turtle-agent";
  if (backend !== "turtle-agent") {
    failV42(
      2,
      "UNSUPPORTED_BACKEND",
      "playtest configure",
      `Config template is currently supported only for backend "turtle-agent" (got "${backend}").`,
      backend,
    );
  }
  const template = buildConfigTemplate();
  const outFlag = getFlag(q, "out");
  let outPath: string | null = null;

  if (outFlag !== undefined) {
    const absOut = path.resolve(outFlag);
    const parentDir = path.dirname(absOut);
    await mkdir(parentDir, { recursive: true });
    const parentRoot = await resolveDirRoot(parentDir);
    const fileName = member(path.basename(absOut));
    const bytes = new TextEncoder().encode(JSON.stringify(template, null, 2) + "\n");
    await commit(parentRoot, fileName, [{ path: fileName, bytes }], true, async () => undefined, signal);
    outPath = absOut;
  }

  return {
    kind: "playtest_config",
    data: {
      template: template as unknown as J,
      outPath,
    },
    warnings: [],
  };
}

export async function handlePlaytestRun(q: Request, signal: AbortSignal): Promise<Reply> {
  const planPath = getFlag(q, "plan");
  if (!planPath) {
    failV42(2, "MISSING_PLAN", "playtest run", "Flag --plan <file> is required.");
  }
  const backend = getFlag(q, "backend") ?? "offline-mock";
  if (backend !== "offline-mock" && backend !== "turtle-agent") {
    failV42(
      2,
      "INVALID_BACKEND",
      "playtest run",
      `Invalid --backend "${backend}". Expected "offline-mock" or "turtle-agent".`,
      backend,
    );
  }
  const faultRaw = getFlag(q, "fault") ?? "normal";
  if (!ALL_MOCK_FAULT_MODES.includes(faultRaw as MockFaultMode)) {
    failV42(
      2,
      "INVALID_FAULT_MODE",
      "playtest run",
      `Invalid --fault "${faultRaw}".`,
      faultRaw,
    );
  }
  const faultMode = faultRaw as MockFaultMode;
  const dryRun = isDryRun(q);

  // Validate plan file exists and is valid JSON
  await readJsonFile(planPath, "playtest run");

  if (backend === "turtle-agent") {
    const approval = getFlag(q, "approval");
    if (dryRun) {
      const snapshot = buildBackendRegistry({ workspaceRoot: REPO_ROOT });
      const ta = getBackendDescriptor(snapshot, "turtle-agent");
      return {
        kind: "playtest_run",
        data: {
          runId: null,
          backend,
          mode: "live",
          dryRun: true,
          status: ta.status,
          report: null,
          lifecycle: { blockers: [...ta.blockers] },
        },
        warnings: [],
      };
    }
    if (!approval || approval.trim().length === 0) {
      failV42(
        3,
        "PLAYTEST_CONSENT_REQUIRED",
        "playtest run",
        "Live turtle-agent run requires explicit G5 approval (--approval <ref>).",
      );
    }
    const snapshot = buildBackendRegistry({ workspaceRoot: REPO_ROOT });
    const ta = getBackendDescriptor(snapshot, "turtle-agent");
    failV42(
      6,
      "PLAYTEST_BACKEND_BLOCKED",
      "playtest run",
      `turtle-agent backend is not ready for live execution: ${ta.blockers.join(" ")}`,
      [...ta.blockers],
    );
  }

  // offline-mock backend
  const runId = `mock-run-${String(RUN_SEQ++).padStart(4, "0")}-${randomUUID().slice(0, 8)}`;
  if (dryRun) {
    return {
      kind: "playtest_run",
      data: {
        runId,
        backend: "offline-mock",
        mode: "mock",
        dryRun: true,
        status: "ready",
        report: null,
        lifecycle: { faultMode, phases: ["start", "ready", "events", "stop"] },
      },
      warnings: [],
    };
  }

  const runner = new MockLoopbackRunner({ faultMode });
  const adapter = runner.createTransportAdapter();
  const startedAt = new Date().toISOString();
  const events: RawTelemetryEvent[] = [];
  let status: RecordedPlaytestRun["status"] = "stopped";
  let completed = true;
  let evOk = true;
  let sequenceGaps = 0;
  let droppedObservations = false;
  let errorMessage: string | null = null;

  try {
    const deadlineMs = Date.now() + 5000;
    await adapter.start(signal);
    const ready = await adapter.checkReady(deadlineMs, signal);
    if (!ready) {
      throw new Error("Mock runner did not report ready.");
    }
    const evRes = await adapter.sendRpc("events", {}, deadlineMs, signal);
    if (isRecord(evRes)) {
      if (evRes["ok"] === false) evOk = false;
      if (typeof evRes["sequenceGaps"] === "number") sequenceGaps = evRes["sequenceGaps"];
      if (typeof evRes["droppedObservations"] === "boolean") {
        droppedObservations = evRes["droppedObservations"];
      }
      if (Array.isArray(evRes["events"])) {
        for (let i = 0; i < evRes["events"].length; i++) {
          const item = evRes["events"][i];
          if (isRecord(item)) {
            events.push({
              eventId: typeof item["eventId"] === "string" ? item["eventId"] : `ev-${i}`,
              seq: typeof item["seq"] === "number" ? item["seq"] : i,
              elapsedMs: typeof item["elapsedMs"] === "number" ? item["elapsedMs"] : i * 100,
              kind: typeof item["kind"] === "string" ? item["kind"] : "navigation",
              ...(typeof item["planPointer"] === "string" ? { planPointer: item["planPointer"] } : {}),
              ...(isRecord(item["payload"]) ? { payload: item["payload"] } : {}),
            });
          }
        }
      }
    }
  } catch (err) {
    completed = false;
    evOk = false;
    status = "failed";
    errorMessage = err instanceof Error ? err.message : String(err);
    events.push({
      eventId: "mock-fault-error",
      seq: 0,
      elapsedMs: 0,
      kind: "runner-infra",
      payload: { code: faultMode, message: errorMessage },
    });
  } finally {
    await adapter.stop(Date.now() + 2000, signal).catch(() => undefined);
    await runner.close().catch(() => undefined);
  }

  const streamHealthy = evOk && sequenceGaps === 0 && !droppedObservations;
  const initialReport = normalizeTelemetryReport({
    runId,
    completed: completed && streamHealthy,
    ...(completed && streamHealthy ? { coveragePercent: 100 } : {}),
    sequenceGaps,
    droppedObservations,
    events,
  });
  const finalCompleted = completed && streamHealthy && initialReport.defects.length === 0;
  const report =
    finalCompleted === initialReport.completed
      ? initialReport
      : normalizeTelemetryReport({
          runId,
          completed: finalCompleted,
          coveragePercent: finalCompleted
            ? 100
            : initialReport.routeTrace.length > 0
              ? 50
              : 0,
          sequenceGaps,
          droppedObservations,
          events,
        });

  const record: RecordedPlaytestRun = {
    runId,
    backend: "offline-mock",
    status,
    startedAt,
    stoppedAt: new Date().toISOString(),
    report,
  };
  ACTIVE_RUNS.set(runId, record);
  await persistPlaytestRun(record, signal);

  return {
    kind: "playtest_run",
    data: {
      runId,
      backend: "offline-mock",
      mode: "mock",
      dryRun: false,
      status,
      report: report as unknown as J,
      lifecycle: {
        faultMode,
        startedAt: record.startedAt,
        stoppedAt: record.stoppedAt,
        error: errorMessage,
      },
    },
    warnings: [],
  };
}

export async function handlePlaytestStatus(q: Request): Promise<Reply> {
  const runId = getFlag(q, "run");
  if (!runId) {
    failV42(2, "MISSING_RUN", "playtest status", "Flag --run <id> is required.");
  }
  const rec = await loadPlaytestRun(runId, "playtest status");
  if (!rec) {
    failV42(4, "PLAYTEST_RUN_NOT_FOUND", "playtest status", `Unknown playtest run id: "${runId}".`, runId);
  }
  return {
    kind: "playtest_status",
    data: {
      runId: rec.runId,
      status: rec.status,
      backend: rec.backend,
    },
    warnings: [],
  };
}

export async function handlePlaytestStop(q: Request, signal: AbortSignal): Promise<Reply> {
  const runId = getFlag(q, "run");
  if (!runId) {
    failV42(2, "MISSING_RUN", "playtest stop", "Flag --run <id> is required.");
  }
  const rec = await loadPlaytestRun(runId, "playtest stop");
  if (!rec) {
    failV42(4, "PLAYTEST_RUN_NOT_FOUND", "playtest stop", `Unknown playtest run id: "${runId}".`, runId);
  }
  const updated: RecordedPlaytestRun = {
    ...rec,
    status: "stopped",
    stoppedAt: new Date().toISOString(),
  };
  ACTIVE_RUNS.set(runId, updated);
  await persistPlaytestRun(updated, signal);
  return {
    kind: "playtest_status",
    data: {
      runId: updated.runId,
      status: updated.status,
      stopped: true,
    },
    warnings: [],
  };
}

export async function handlePlaytestReport(q: Request): Promise<Reply> {
  const runFile = getFlag(q, "run");
  if (!runFile) {
    failV42(2, "MISSING_RUN", "playtest report", "Flag --run <file> is required.");
  }
  const raw = await readJsonFile(runFile, "playtest report");
  validateV42IfEnvelope("fidelity-report", raw);
  const report = toNormalizedReport(raw, path.basename(runFile, path.extname(runFile)));
  return {
    kind: "playtest_report",
    data: {
      report: report as unknown as J,
    },
    warnings: [],
  };
}

export async function handlePlaytestCompare(q: Request): Promise<Reply> {
  const baselinePath = getFlag(q, "baseline");
  const candidatePath = getFlag(q, "candidate");
  if (!baselinePath) {
    failV42(2, "MISSING_BASELINE", "playtest compare", "Flag --baseline <file> is required.");
  }
  if (!candidatePath) {
    failV42(2, "MISSING_CANDIDATE", "playtest compare", "Flag --candidate <file> is required.");
  }
  const rawBase = await readJsonFile(baselinePath, "playtest compare");
  const rawCand = await readJsonFile(candidatePath, "playtest compare");
  const baseReport = toNormalizedReport(rawBase, "baseline");
  const candReport = toNormalizedReport(rawCand, "candidate");
  const comparison = compareRuns(baseReport, candReport);
  return {
    kind: "playtest_comparison",
    data: {
      comparison: comparison as unknown as J,
    },
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Creative enhancement & multi-agent workflow commands
// ---------------------------------------------------------------------------

function readOptionalStringArray(
  obj: Record<string, unknown>,
  key: string,
  stage: string,
  code: string,
): string[] | undefined {
  const val = obj[key];
  if (val === undefined) return undefined;
  if (!Array.isArray(val) || !val.every((item): item is string => typeof item === "string")) {
    failV42(2, code, stage, `Field '${key}' must be an array of strings when provided.`, key);
  }
  return val;
}

const VALID_WORKFLOW_SOURCE_KINDS = new Set<MultiAgentSource["kind"]>([
  "video",
  "image",
  "description",
  "transcript",
  "existing-map",
]);

export async function handleCreativeEnhance(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "creative enhance");
  if (!isRecord(raw)) {
    failV42(2, "INVALID_CREATIVE_INPUT", "creative enhance", "Input JSON must be an object.");
  }

  const baseGraph = raw["baseGraph"];
  if (!isSpatialGraph(baseGraph)) {
    failV42(
      2,
      "INVALID_CREATIVE_INPUT",
      "creative enhance",
      "Input JSON must include a valid 'baseGraph' SpatialGraph object.",
    );
  }

  const themeFlag = getFlag(q, "theme");
  const themeRaw = themeFlag !== undefined ? themeFlag : raw["themeId"];
  if (typeof themeRaw !== "string" || !THEME_IDS.includes(themeRaw as ThemeId)) {
    failV42(
      2,
      "INVALID_THEME_ID",
      "creative enhance",
      `Invalid themeId "${String(themeRaw)}". Expected one of: ${THEME_IDS.join(", ")}.`,
      typeof themeRaw === "string" ? themeRaw : null,
    );
  }
  const themeId = themeRaw as ThemeId;

  const seedFlag = getFlag(q, "seed");
  let seed: number;
  if (seedFlag !== undefined) {
    if (!/^-?[0-9]+$/.test(seedFlag)) {
      failV42(
        2,
        "INVALID_SEED",
        "creative enhance",
        `Flag --seed must be an integer (got "${seedFlag}").`,
        seedFlag,
      );
    }
    const parsed = Number(seedFlag);
    if (!Number.isSafeInteger(parsed)) {
      failV42(
        2,
        "INVALID_SEED",
        "creative enhance",
        `Flag --seed is out of safe integer range (got "${seedFlag}").`,
        seedFlag,
      );
    }
    seed = parsed;
  } else {
    const rawSeed = raw["seed"];
    if (typeof rawSeed !== "number" || !Number.isFinite(rawSeed)) {
      failV42(
        2,
        "INVALID_SEED",
        "creative enhance",
        "Field 'seed' must be a finite number.",
        typeof rawSeed === "number" ? String(rawSeed) : null,
      );
    }
    seed = rawSeed;
  }

  const levelFlag = getFlag(q, "level");
  const levelRaw =
    levelFlag !== undefined
      ? levelFlag
      : raw["creativityLevel"] !== undefined
        ? raw["creativityLevel"]
        : "balanced";
  if (
    typeof levelRaw !== "string" ||
    !CREATIVITY_LEVELS.includes(levelRaw as CreativityLevel)
  ) {
    failV42(
      2,
      "INVALID_CREATIVITY_LEVEL",
      "creative enhance",
      `Invalid creativityLevel "${String(levelRaw)}". Expected one of: ${CREATIVITY_LEVELS.join(", ")}.`,
      typeof levelRaw === "string" ? levelRaw : null,
    );
  }
  const creativityLevel = levelRaw as CreativityLevel;

  const lockedRoomIds = readOptionalStringArray(
    raw,
    "lockedRoomIds",
    "creative enhance",
    "INVALID_CREATIVE_INPUT",
  );
  const enabledPasses = readOptionalStringArray(
    raw,
    "enabledPasses",
    "creative enhance",
    "INVALID_CREATIVE_INPUT",
  );
  const disabledPasses = readOptionalStringArray(
    raw,
    "disabledPasses",
    "creative enhance",
    "INVALID_CREATIVE_INPUT",
  );

  let report;
  try {
    report = enhanceDungeonCreatively({
      baseGraph,
      themeId,
      seed,
      creativityLevel,
      ...(lockedRoomIds !== undefined ? { lockedRoomIds } : {}),
      ...(enabledPasses !== undefined ? { enabledPasses } : {}),
      ...(disabledPasses !== undefined ? { disabledPasses } : {}),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failV42(2, "CREATIVE_ENHANCE_FAILED", "creative enhance", msg);
  }

  return {
    kind: "creative_enhance",
    data: report as unknown as Readonly<Record<string, J>>,
    warnings: report.warnings.map((message) => ({ code: "CREATIVE_PASS_WARNING", message })),
  };
}

export async function handleWorkflowPlan(q: Request): Promise<Reply> {
  const inputPath = requireArg(q, 0, "input.json");
  const raw = await readJsonFile(inputPath, "workflow plan");
  if (!isRecord(raw)) {
    failV42(2, "INVALID_WORKFLOW_INPUT", "workflow plan", "Input JSON must be an object.");
  }

  const projectId = raw["projectId"];
  const title = raw["title"];
  const themeId = raw["themeId"];
  const mode = raw["mode"];
  if (
    typeof projectId !== "string" ||
    typeof title !== "string" ||
    typeof themeId !== "string" ||
    typeof mode !== "string"
  ) {
    failV42(
      2,
      "INVALID_WORKFLOW_INPUT",
      "workflow plan",
      "Input JSON must include string fields: projectId, title, themeId, mode.",
    );
  }

  const rawSources = raw["sources"];
  if (!Array.isArray(rawSources)) {
    failV42(
      2,
      "INVALID_WORKFLOW_INPUT",
      "workflow plan",
      "Input JSON must include a 'sources' array.",
    );
  }
  const sources: MultiAgentSource[] = [];
  for (let i = 0; i < rawSources.length; i++) {
    const item = rawSources[i];
    if (
      !isRecord(item) ||
      typeof item["id"] !== "string" ||
      typeof item["kind"] !== "string" ||
      !VALID_WORKFLOW_SOURCE_KINDS.has(item["kind"] as MultiAgentSource["kind"]) ||
      typeof item["ref"] !== "string"
    ) {
      failV42(
        2,
        "INVALID_WORKFLOW_INPUT",
        "workflow plan",
        `Invalid source entry at sources[${i}]. Expected { id, kind, ref } with valid kind.`,
        i,
      );
    }
    sources.push({
      id: item["id"],
      kind: item["kind"] as MultiAgentSource["kind"],
      ref: item["ref"],
    });
  }

  const rawLevel = raw["creativityLevel"];
  if (
    rawLevel !== undefined &&
    (typeof rawLevel !== "string" || !CREATIVITY_LEVELS.includes(rawLevel as CreativityLevel))
  ) {
    failV42(
      2,
      "INVALID_CREATIVITY_LEVEL",
      "workflow plan",
      `Invalid creativityLevel "${String(rawLevel)}". Expected one of: ${CREATIVITY_LEVELS.join(", ")}.`,
      typeof rawLevel === "string" ? rawLevel : null,
    );
  }

  const includePlaytest = raw["includePlaytest"];
  if (includePlaytest !== undefined && typeof includePlaytest !== "boolean") {
    failV42(
      2,
      "INVALID_WORKFLOW_INPUT",
      "workflow plan",
      "Field 'includePlaytest' must be a boolean when provided.",
    );
  }

  const liveRealmApproved = raw["liveRealmApproved"];
  if (liveRealmApproved !== undefined && typeof liveRealmApproved !== "boolean") {
    failV42(
      2,
      "INVALID_WORKFLOW_INPUT",
      "workflow plan",
      "Field 'liveRealmApproved' must be a boolean when provided.",
    );
  }

  const preferredProviders = readOptionalStringArray(
    raw,
    "preferredProviders",
    "workflow plan",
    "INVALID_WORKFLOW_INPUT",
  );

  const outDir = raw["outDir"];
  if (outDir !== undefined && typeof outDir !== "string") {
    failV42(
      2,
      "INVALID_WORKFLOW_INPUT",
      "workflow plan",
      "Field 'outDir' must be a string when provided.",
    );
  }

  const input: MultiAgentWorkflowInput = {
    projectId,
    title,
    themeId,
    mode,
    sources,
    ...(rawLevel !== undefined ? { creativityLevel: rawLevel as CreativityLevel } : {}),
    ...(includePlaytest !== undefined ? { includePlaytest } : {}),
    ...(liveRealmApproved !== undefined ? { liveRealmApproved } : {}),
    ...(preferredProviders !== undefined ? { preferredProviders } : {}),
    ...(outDir !== undefined ? { outDir } : {}),
  };

  let plan;
  try {
    plan = planMultiAgentDungeonWorkflow(input);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failV42(2, "INVALID_WORKFLOW_INPUT", "workflow plan", msg);
  }

  return {
    kind: "workflow_plan",
    data: plan as unknown as Readonly<Record<string, J>>,
    warnings: [],
  };
}
