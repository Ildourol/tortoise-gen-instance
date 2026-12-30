import { HmdError } from "../core/errors.ts";

export type CommandDescriptor = {
  readonly kind: string;
  readonly fields: readonly string[];
  readonly writes: boolean;
};

const DESCRIPTORS: Readonly<Record<string, CommandDescriptor>> = {
  help: {
    kind: "capabilities",
    fields: ["commands", "globalFlags", "exitCodes"],
    writes: false,
  },
  version: {
    kind: "capabilities",
    fields: ["name", "version"],
    writes: false,
  },
  doctor: {
    kind: "capabilities",
    fields: ["checks"],
    writes: false,
  },
  schema: {
    kind: "schema",
    fields: ["document", "id", "sha256"],
    writes: false,
  },
  init: {
    kind: "pack",
    fields: ["inventory", "packSha256"],
    writes: true,
  },
  "new world": {
    kind: "blueprint",
    fields: ["templateRevision", "seed", "sha256", "validation"],
    writes: true,
  },
  "new area": {
    kind: "blueprint",
    fields: ["templateRevision", "seed", "sha256", "validation"],
    writes: true,
  },
  "new instance": {
    kind: "blueprint",
    fields: ["templateRevision", "seed", "sha256", "validation"],
    writes: true,
  },
  plan: {
    kind: "build_plan",
    fields: ["ready", "blockers", "plan", "planSha256"],
    writes: false,
  },
  validate: {
    kind: "validation",
    fields: ["diagnostics", "validationReport", "subject"],
    writes: false,
  },
  compile: {
    kind: "bundle",
    fields: ["bundleId", "manifestSha256", "manifestByteCount", "roles", "receipt"],
    writes: true,
  },
  preview: {
    kind: "preview",
    fields: ["summary", "pixelSha256", "sha256", "byteCount"],
    writes: true,
  },
  "pack-mpq": {
    kind: "archive",
    fields: ["sha256", "byteCount", "inventory"],
    writes: true,
  },
  "inspect-mpq": {
    kind: "inspection",
    fields: [
      "family",
      "version",
      "sha256",
      "byteCount",
      "spans",
      "counts",
      "dependencies",
      "bounds",
      "findings",
      "coverage",
      "header",
      "members",
      "unnamedBlocks",
    ],
    writes: false,
  },
  optimize: {
    kind: "optimization",
    fields: ["baseline", "best", "stopReason", "traceSha256", "eligible"],
    writes: true,
  },
  export: {
    kind: "export",
    fields: ["receipt"],
    writes: true,
  },
  "rollback check": {
    kind: "rollback_review",
    fields: ["pairs"],
    writes: false,
  },
  "playtest plan": {
    kind: "playtest_review",
    fields: ["document", "sha256", "bindings"],
    writes: false,
  },
  "playtest validate": {
    kind: "playtest_review",
    fields: ["checks", "blockers"],
    writes: false,
  },
  "playtest dry-run": {
    kind: "playtest_review",
    fields: ["phases", "budgets", "missingApprovals", "cleanupOwner"],
    writes: false,
  },
  "playtest attach": {
    kind: "playtest_run",
    fields: ["run"],
    writes: false,
  },
  "playtest analyze": {
    kind: "playtest_feedback",
    fields: ["feedback", "patches"],
    writes: false,
  },
  "reference ingest": {
    kind: "reference_ingest",
    fields: [
      "sources",
      "accessibleCount",
      "partialCount",
      "blockedCount",
      "flaggedCount",
      "batchSha256",
    ],
    writes: false,
  },
  "reference analyze": {
    kind: "reference_analysis",
    fields: ["description", "transcript", "assetMatches", "reconciliation"],
    writes: false,
  },
  "reference coverage": {
    kind: "reference_coverage",
    fields: ["ledger", "sampling", "chunks"],
    writes: false,
  },
  "blueprint propose": {
    kind: "blueprint_proposal",
    fields: ["graph", "validation", "plan"],
    writes: false,
  },
  "blueprint compare": {
    kind: "blueprint_diff",
    fields: ["kind", "diff", "summary"],
    writes: false,
  },
  "encounter infer": {
    kind: "encounter_inference",
    fields: ["fsm", "cppScaffold"],
    writes: false,
  },
  "patrol infer": {
    kind: "patrol_inference",
    fields: ["graph", "validation", "sqlPair"],
    writes: false,
  },
  "creative enhance": {
    kind: "creative_enhance",
    fields: [
      "baseGraphDigest",
      "enhancedGraphDigest",
      "themeId",
      "seed",
      "creativityLevel",
      "passesApplied",
      "lockedRoomIdsPreserved",
      "enhancedGraph",
      "additions",
      "inventedCount",
      "warnings",
    ],
    writes: false,
  },
  "workflow plan": {
    kind: "workflow_plan",
    fields: [
      "version",
      "planId",
      "projectId",
      "title",
      "mode",
      "creativityLevel",
      "totalWaves",
      "maxParallelism",
      "packets",
      "ownershipConflicts",
      "deterministicDigest",
    ],
    writes: false,
  },
  "preview html": {
    kind: "html_preview",
    fields: ["outPath", "sha256", "byteCount"],
    writes: true,
  },
  "playtest doctor": {
    kind: "playtest_doctor",
    fields: ["host", "backends", "selected"],
    writes: false,
  },
  "playtest install": {
    kind: "playtest_plan",
    fields: ["plan"],
    writes: false,
  },
  "playtest build": {
    kind: "playtest_plan",
    fields: ["plan"],
    writes: false,
  },
  "playtest configure": {
    kind: "playtest_config",
    fields: ["template", "outPath"],
    writes: true,
  },
  "playtest run": {
    kind: "playtest_run",
    fields: ["runId", "backend", "mode", "dryRun", "status", "report", "lifecycle"],
    writes: false,
  },
  "playtest status": {
    kind: "playtest_status",
    fields: ["runId", "status", "backend"],
    writes: false,
  },
  "playtest stop": {
    kind: "playtest_status",
    fields: ["runId", "status", "stopped"],
    writes: false,
  },
  "playtest report": {
    kind: "playtest_report",
    fields: ["report"],
    writes: false,
  },
  "playtest compare": {
    kind: "playtest_comparison",
    fields: ["comparison"],
    writes: false,
  },
};

const INSPECT_DESCRIPTOR: CommandDescriptor = DESCRIPTORS["inspect-mpq"]!;

export const COMMAND_NAMES: readonly string[] = Object.freeze([
  "doctor",
  "schema <key>",
  "init <dir>",
  "new world|area|instance <slug> [--seed N]",
  "plan <blueprint>",
  "validate <blueprint> [--tier preflight|full]",
  "compile <blueprint> [--plan-sha256 SHA] [--out dir] [--dry-run]",
  "preview <blueprint> [--out dir]",
  "pack-mpq <staging-dir> <out.mpq>",
  "inspect-mpq <file.mpq>",
  "inspect adt|wdt|wdl|dbc|mpq|blp|wmo|m2 <file>",
  "optimize <blueprint> [--out dir] [--iterations N] [--evaluations N]",
  "export <bundle> --receipt <file> --out <dir>",
  "rollback check <bundle> --receipt <file>",
  "playtest plan <blueprint>",
  "playtest validate <bundle> --receipt <file>",
  "playtest dry-run <bundle> --receipt <file> [--config <file>]",
  "playtest attach <bundle> --receipt <file> [--config <file>] [--approval <ref>]",
  "playtest analyze <bundle> --receipt <file> --run <file> --telemetry <file>",
  "reference ingest <input.json>",
  "reference analyze <input.json>",
  "reference coverage <input.json>",
  "blueprint propose <input.json>",
  "blueprint compare <a.json> <b.json>",
  "encounter infer <input.json>",
  "patrol infer <input.json>",
  "creative enhance <input.json> [--level conservative|balanced|imaginative] [--theme <themeId>] [--seed N]",
  "workflow plan <input.json>",
  "preview html <blueprint-or-spec.json> [--out <dir>]",
  "playtest doctor [--backend <id>]",
  "playtest install [--backend turtle-agent] [--revision <sha>]",
  "playtest build [--backend turtle-agent] [--mode nocgo|cgo-detour]",
  "playtest configure [--backend turtle-agent] [--out <file>]",
  "playtest run --plan <file> [--dry-run] [--backend offline-mock|turtle-agent] [--approval <ref>] [--fault <mode>]",
  "playtest status --run <id>",
  "playtest stop --run <id>",
  "playtest report --run <file>",
  "playtest compare --baseline <file> --candidate <file>",
]);

export const GLOBAL_FLAGS: readonly string[] = Object.freeze([
  "--pretty",
  "--compact",
  "--fields <a,b.c>",
  "--fields-strict",
  "--profile <id>",
  "--dialect <agent|scaffold>",
  "--out <dir>",
  "--cache-dir <dir>",
  "--dry-run",
  "--help",
  "--version",
]);

export const EXIT_CODES: Readonly<Record<string, string>> = Object.freeze({
  "0": "ok",
  "1": "internal error",
  "2": "validation or input error",
  "3": "scope, path, or consent refusal",
  "4": "missing resource or schema",
  "5": "cancelled",
  "6": "limit, conflict, or unavailable capability",
});

export function describe(
  verb: string,
  dry: boolean,
): { kind: string; fields: readonly string[]; writes: boolean } {
  const base = verb.startsWith("inspect ")
    ? INSPECT_DESCRIPTOR
    : DESCRIPTORS[verb];
  if (!base) {
    throw new HmdError({
      exit: 2,
      code: "UNKNOWN_COMMAND",
      stage: "registry",
      message: `No command descriptor registered for "${verb}".`,
      path: null,
      span: null,
      profile: null,
      expected: "registered hmd verb",
      observed: verb,
      retryable: false,
    });
  }
  if (dry) {
    return {
      kind: base.kind,
      fields: ["ready", "effects"],
      writes: false,
    };
  }
  return {
    kind: base.kind,
    fields: [...base.fields],
    writes: base.writes,
  };
}
