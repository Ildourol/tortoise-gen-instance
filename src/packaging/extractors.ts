import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import type { Build, Member, ServerDoc } from "../core/types.ts";
import { BUNDLE_PATHS, extractorScriptPath } from "./layout.ts";

const utf8Encoder = new TextEncoder();

export const EXTRACTOR_SLOTS = [
  "ad",
  "vmap_extractor",
  "vmap_assembler",
  "mmap_generator",
] as const;

export type ExtractorSlot = (typeof EXTRACTOR_SLOTS)[number];

const SLOT_DESCRIPTIONS: Readonly<Record<ExtractorSlot, string>> = {
  ad: "Extract map files from authorized isolated test client archives.",
  vmap_extractor: "Extract VMap source geometry from authorized isolated test client archives.",
  vmap_assembler: "Assemble VMap tiles from extracted geometry into server vmaps directory.",
  mmap_generator: "Generate Recast/Detour navigation meshes (mmaps) for the target map.",
};

function findToolSlot(
  server: ServerDoc | null,
  slot: ExtractorSlot,
): ServerDoc["toolSlots"][number] | null {
  if (!server) return null;
  return server.toolSlots.find((s) => s.slot === slot) ?? null;
}

function sanitizeShellMeta(value: string): string {
  return value.replace(/[^A-Za-z0-9._:-]/g, "_");
}

function sanitizeMarkdownCell(value: string): string {
  return sanitizeShellMeta(value).replace(/[|`]/g, "_");
}

function renderScript(
  slot: ExtractorSlot,
  server: ServerDoc | null,
  projectId: string,
  profileId: string,
): string {
  const meta = findToolSlot(server, slot);
  const safeSlot = sanitizeShellMeta(slot);
  const status = sanitizeShellMeta(meta?.status ?? "unverified");
  const descriptorRevision = sanitizeShellMeta(meta?.descriptorRevision ?? "unset");
  const executableSha256 = sanitizeShellMeta(meta?.executableSha256 ?? "unset");
  const dialectId = sanitizeShellMeta(server?.dialectId ?? "unset");
  const safeProjectId = sanitizeShellMeta(projectId);
  const safeProfileId = sanitizeShellMeta(profileId);

  const lines = [
    "#!/usr/bin/env sh",
    "set -eu",
    "",
    `# HMD operator-invoked extractor script: ${safeSlot}`,
    "# Gate status: G4/G5 operator-invoked ONLY — NEVER executed automatically by HMD.",
    `# Project: ${safeProjectId}`,
    `# Target profile: ${safeProfileId}`,
    `# Server dialect: ${dialectId}`,
    `# Tool slot status: ${status}`,
    `# Descriptor revision: ${descriptorRevision}`,
    `# Expected executable SHA-256: ${executableSha256}`,
    `# Purpose: ${SLOT_DESCRIPTIONS[slot]}`,
    "",
    'if [ -z "${HMD_GATE_APPROVAL:-}" ]; then',
    '  echo "REFUSED: HMD_GATE_APPROVAL is required for G4/G5 operator-invoked extraction." >&2',
    "  exit 3",
    "fi",
    "",
    'if [ -z "${HMD_TOOL_BIN:-}" ]; then',
    `  echo "REFUSED: HMD_TOOL_BIN must point to the verified ${safeSlot} executable." >&2`,
    "  exit 3",
    "fi",
    "",
    'if [ -z "${HMD_CLIENT_DATA_DIR:-}" ] || [ -z "${HMD_OUTPUT_DIR:-}" ]; then',
    '  echo "REFUSED: HMD_CLIENT_DATA_DIR and HMD_OUTPUT_DIR must both be set." >&2',
    "  exit 2",
    "fi",
    "",
    `echo "G4/G5 dry-notice: invoke verified ${safeSlot} manually after confirming binary SHA-256 ${executableSha256}." >&2`,
    "exit 6",
    "",
  ];
  return lines.join("\n");
}

function renderChecklist(b: Build): string {
  const server = b.scene.input.server;
  const projectId = sanitizeMarkdownCell(b.scene.input.blueprint.projectId);
  const profileId = sanitizeMarkdownCell(b.scene.input.ctx.target.profileId);

  const lines = [
    "# Server Extractor Verification Checklist (G4/G5 Operator-Invoked)",
    "",
    `- Project: \`${projectId}\``,
    `- Target Profile: \`${profileId}\``,
    `- Evidence Mode: \`${sanitizeMarkdownCell(b.scene.input.ctx.target.evidenceMode)}\``,
    `- Server Dialect: \`${sanitizeMarkdownCell(server?.dialectId ?? "unset")}\``,
    "- Execution Policy: All scripts in `server/extractors/` are operator-invoked under future gates G4/G5 and are never executed by HMD.",
    "",
    "## Tool Slots",
    "",
    "| Slot | Script | Status | Descriptor Revision | Expected SHA-256 |",
    "|---|---|---|---|---|",
  ];

  for (const slot of EXTRACTOR_SLOTS) {
    const meta = findToolSlot(server, slot);
    lines.push(
      `| \`${sanitizeMarkdownCell(slot)}\` | \`server/extractors/${sanitizeMarkdownCell(slot)}.sh\` | \`${sanitizeMarkdownCell(meta?.status ?? "unverified")}\` | \`${sanitizeMarkdownCell(meta?.descriptorRevision ?? "unset")}\` | \`${sanitizeMarkdownCell(meta?.executableSha256 ?? "unset")}\` |`,
    );
  }

  lines.push(
    "",
    "## Required Checks Before Operator Execution",
    "",
    "1. Confirm G4/G5 owner approval reference (`HMD_GATE_APPROVAL`) is active and scoped to an isolated test environment.",
    "2. Verify SHA-256 digest of each extractor binary matches the pinned `toolSlots` record.",
    "3. Run `ad`, `vmap_extractor`, `vmap_assembler`, and `mmap_generator` strictly in order against isolated client data.",
    "4. Capture output digests, exit codes, and logs outside the immutable bundle before server smoke testing.",
    "",
  );

  return lines.join("\n");
}

export function generateExtractors(b: Build): readonly Member[] {
  const server = b.scene.input.server;
  const projectId = b.scene.input.blueprint.projectId;
  const profileId = b.scene.input.ctx.target.profileId;

  const out: Member[] = [];
  for (const slot of EXTRACTOR_SLOTS) {
    const content = renderScript(slot, server, projectId, profileId);
    const bytes = utf8Encoder.encode(content);
    out.push({
      path: extractorScriptPath(slot),
      bytes,
      sha256: sha256(bytes),
      byteCount: bytes.byteLength,
      role: "server-extractor-script",
      logicalPath: null,
      pairId: null,
    });
  }

  const checklistBytes = utf8Encoder.encode(renderChecklist(b));
  out.push({
    path: BUNDLE_PATHS.extractorChecklist,
    bytes: checklistBytes,
    sha256: sha256(checklistBytes),
    byteCount: checklistBytes.byteLength,
    role: "server-extractor-checklist",
    logicalPath: null,
    pairId: null,
  });

  return out;
}

export type SingleMapExtractorOptions = {
  readonly mapId: number;
  readonly slug: string;
  readonly clientDataDir?: string;
  readonly outputDir?: string;
  readonly backupDir?: string;
  readonly toolDir?: string;
};

export type SingleMapExtractorTemplates = {
  readonly powershellPath: string;
  readonly powershellScript: string;
  readonly posixPath: string;
  readonly posixScript: string;
};

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const UNSAFE_SHELL_META_RE = /[;&|`$<>(){}[\]!*?'"\r\n\0]/;

function assertSafeMapId(mapId: number): void {
  if (!Number.isSafeInteger(mapId) || mapId <= 0) {
    throw new HmdError({
      exit: 2,
      code: "EXTRACTOR_INVALID_MAP_ID",
      stage: "packaging",
      message: `Single-map extractor mapId must be a positive safe integer; got ${String(mapId)}.`,
      path: "/mapId",
      span: null,
      profile: null,
      expected: "positive integer",
      observed: mapId,
      retryable: false,
    });
  }
}

function assertSafeSlug(slug: string): void {
  if (!SAFE_SLUG_RE.test(slug)) {
    throw new HmdError({
      exit: 2,
      code: "EXTRACTOR_INVALID_SLUG",
      stage: "packaging",
      message: `Single-map extractor slug must match ${SAFE_SLUG_RE.source}; got "${slug}".`,
      path: "/slug",
      span: null,
      profile: null,
      expected: SAFE_SLUG_RE.source,
      observed: slug,
      retryable: false,
    });
  }
}

function assertSafeExtractorPath(value: string, field: string): string {
  if (value.trim().length === 0) {
    throw new HmdError({
      exit: 2,
      code: "EXTRACTOR_INVALID_PATH",
      stage: "packaging",
      message: `Single-map extractor "${field}" must not be empty.`,
      path: `/${field}`,
      span: null,
      profile: null,
      expected: "non-empty safe path",
      observed: value,
      retryable: false,
    });
  }
  if (UNSAFE_SHELL_META_RE.test(value)) {
    throw new HmdError({
      exit: 2,
      code: "EXTRACTOR_UNSAFE_PATH",
      stage: "packaging",
      message: `Single-map extractor "${field}" contains forbidden shell metacharacters, newlines, or NUL bytes.`,
      path: `/${field}`,
      span: null,
      profile: null,
      expected: "path without shell metacharacters",
      observed: value,
      retryable: false,
    });
  }
  if (value.endsWith("\\")) {
    throw new HmdError({
      exit: 2,
      code: "EXTRACTOR_UNSAFE_PATH",
      stage: "packaging",
      message: `Single-map extractor "${field}" must not end with a trailing backslash.`,
      path: `/${field}`,
      span: null,
      profile: null,
      expected: "path without trailing backslash",
      observed: value,
      retryable: false,
    });
  }
  const normalized = value.replaceAll("\\", "/");
  if (normalized.split("/").includes("..")) {
    throw new HmdError({
      exit: 2,
      code: "EXTRACTOR_PATH_TRAVERSAL",
      stage: "packaging",
      message: `Single-map extractor "${field}" must not contain parent-directory traversal ("..").`,
      path: `/${field}`,
      span: null,
      profile: null,
      expected: "path without '..' segments",
      observed: value,
      retryable: false,
    });
  }
  return value;
}

/**
 * Generates opt-in, single-map vMaNGOS extractor script templates for Windows
 * PowerShell (.ps1) and POSIX sh (.sh).
 *
 * Security invariants:
 * - Strictly validates mapId, slug, and optional path defaults (no traversal or shell metacharacters).
 * - Requires explicit -ApprovalId / --approval-id gate approval before running any binary.
 * - Requires an existing backup directory before writing outputs.
 * - Never mutates the source client Data directory (reads input, writes to separate staging outputDir).
 * - Computes SHA-256 digests of generated output artifacts.
 */
export function generateSingleMapExtractorTemplates(
  opts: SingleMapExtractorOptions,
): SingleMapExtractorTemplates {
  assertSafeMapId(opts.mapId);
  assertSafeSlug(opts.slug);

  const clientDataDir =
    opts.clientDataDir !== undefined
      ? assertSafeExtractorPath(opts.clientDataDir, "clientDataDir")
      : "./client-data-readonly";
  const outputDir =
    opts.outputDir !== undefined
      ? assertSafeExtractorPath(opts.outputDir, "outputDir")
      : `./staging-extract/${opts.slug}`;
  const backupDir =
    opts.backupDir !== undefined
      ? assertSafeExtractorPath(opts.backupDir, "backupDir")
      : `./backups/${opts.slug}`;
  const toolDir =
    opts.toolDir !== undefined
      ? assertSafeExtractorPath(opts.toolDir, "toolDir")
      : "./tools/vmangos-extractors";

  const mapIdStr = String(opts.mapId);
  const slug = opts.slug;

  const psLines = [
    "#requires -Version 5.1",
    "<#",
    `  HMD opt-in single-map extractor template (Windows PowerShell)`,
    `  Map ID: ${mapIdStr} | Slug: ${slug}`,
    "  Gate: G4/G5 operator-invoked ONLY (AUTH-02) - NEVER executed automatically by HMD.",
    "  Source client Data directory is treated as strictly READ-ONLY.",
    "#>",
    "param(",
    '  [Parameter(Mandatory = $true)]',
    '  [ValidateNotNullOrEmpty()]',
    '  [string]$ApprovalId,',
    `  [string]$ClientDataDir = '${clientDataDir}',`,
    `  [string]$OutputDir = '${outputDir}',`,
    `  [string]$BackupDir = '${backupDir}',`,
    `  [string]$ToolDir = '${toolDir}'`,
    ")",
    "",
    '$ErrorActionPreference = "Stop"',
    `$MapId = ${mapIdStr}`,
    `$MapSlug = '${slug}'`,
    "",
    'if (-not $ApprovalId.StartsWith("AUTH-")) {',
    '  Write-Error "REFUSED: -ApprovalId must reference an approved authorization entry (e.g. AUTH-02)."',
    "  exit 3",
    "}",
    "",
    "foreach ($p in @($ClientDataDir, $OutputDir, $BackupDir, $ToolDir)) {",
    '  if ($p -match "\\.\\." -or $p -match "[;&|`$<>\\r\\n]") {',
    '    Write-Error "REFUSED: Unsafe path rejected: $p"',
    "    exit 2",
    "  }",
    "}",
    "",
    'if (-not (Test-Path -LiteralPath $ClientDataDir -PathType Container)) {',
    '  Write-Error "REFUSED: Read-only ClientDataDir does not exist: $ClientDataDir"',
    "  exit 2",
    "}",
    "",
    'if (-not (Test-Path -LiteralPath $BackupDir -PathType Container)) {',
    '  Write-Error "REFUSED: BackupDir must exist with a prior backup before extraction: $BackupDir"',
    "  exit 3",
    "}",
    "",
    '$ResolvedClient = (Resolve-Path -LiteralPath $ClientDataDir).Path',
    '$ResolvedOutput = [System.IO.Path]::GetFullPath($OutputDir)',
    'if ($ResolvedOutput.StartsWith($ResolvedClient, [System.StringComparison]::OrdinalIgnoreCase)) {',
    '  Write-Error "REFUSED: OutputDir must NOT be inside the read-only ClientDataDir."',
    "  exit 3",
    "}",
    "",
    'New-Item -ItemType Directory -Force -Path $ResolvedOutput | Out-Null',
    'foreach ($sub in @("dbc", "maps", "Buildings", "vmaps", "mmaps")) {',
    '  New-Item -ItemType Directory -Force -Path (Join-Path $ResolvedOutput $sub) | Out-Null',
    "}",
    "",
    "# Invoke compiled vMaNGOS extractors strictly in order against read-only client data.",
    '& (Join-Path $ToolDir "ad.exe") -i $ResolvedClient -o $ResolvedOutput -m $MapId',
    'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    "",
    '& (Join-Path $ToolDir "vmap_extractor.exe") -d $ResolvedClient -o (Join-Path $ResolvedOutput "Buildings")',
    'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    "",
    '& (Join-Path $ToolDir "vmap_assembler.exe") (Join-Path $ResolvedOutput "Buildings") (Join-Path $ResolvedOutput "vmaps")',
    'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    "",
    '& (Join-Path $ToolDir "mmap_generator.exe") --workdir $ResolvedOutput --map $MapId',
    'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    "",
    "# Record SHA-256 verification digests for all extracted output files.",
    '$DigestFile = Join-Path $ResolvedOutput "sha256sums-$MapSlug.txt"',
    'Get-ChildItem -LiteralPath $ResolvedOutput -Recurse -File |',
    '  Where-Object { $_.FullName -ne $DigestFile } |',
    '  Sort-Object FullName |',
    '  ForEach-Object {',
    '    $h = (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLowerInvariant()',
    '    $rel = $_.FullName.Substring($ResolvedOutput.Length).TrimStart("\\", "/")',
    '    "$h  $rel"',
    '  } | Set-Content -LiteralPath $DigestFile -Encoding utf8',
    'Write-Host "Completed single-map extraction for map $MapId ($MapSlug). Digests: $DigestFile"',
    "",
  ];

  const shEscape = (v: string): string => v.replaceAll("\\", "\\\\");
  const shLines = [
    "#!/usr/bin/env sh",
    "set -eu",
    "",
    "# HMD opt-in single-map extractor template (POSIX sh)",
    `# Map ID: ${mapIdStr} | Slug: ${slug}`,
    "# Gate: G4/G5 operator-invoked ONLY (AUTH-02) — NEVER executed automatically by HMD.",
    "# Source client Data directory is treated as strictly READ-ONLY.",
    "",
    `MAP_ID="${mapIdStr}"`,
    `MAP_SLUG="${slug}"`,
    `CLIENT_DATA_DIR="${shEscape(clientDataDir)}"`,
    `OUTPUT_DIR="${shEscape(outputDir)}"`,
    `BACKUP_DIR="${shEscape(backupDir)}"`,
    `TOOL_DIR="${shEscape(toolDir)}"`,
    'APPROVAL_ID=""',
    "",
    'while [ "$#" -gt 0 ]; do',
    '  case "$1" in',
    '    --approval-id) APPROVAL_ID="${2:-}"; shift 2 ;;',
    '    --client-data-dir) CLIENT_DATA_DIR="${2:-}"; shift 2 ;;',
    '    --output-dir) OUTPUT_DIR="${2:-}"; shift 2 ;;',
    '    --backup-dir) BACKUP_DIR="${2:-}"; shift 2 ;;',
    '    --tool-dir) TOOL_DIR="${2:-}"; shift 2 ;;',
    '    *) echo "REFUSED: Unknown argument: $1" >&2; exit 2 ;;',
    "  esac",
    "done",
    "",
    'case "$APPROVAL_ID" in',
    '  AUTH-*) ;;',
    '  *) echo "REFUSED: --approval-id AUTH-... is required for G4/G5 extraction." >&2; exit 3 ;;',
    "esac",
    "",
    'for p in "$CLIENT_DATA_DIR" "$OUTPUT_DIR" "$BACKUP_DIR" "$TOOL_DIR"; do',
    '  case "$p" in',
    '    *..*|*";"*|*"&"*|*"|"*|*"`"*|*"$"*) echo "REFUSED: Unsafe path rejected: $p" >&2; exit 2 ;;',
    "  esac",
    "done",
    "",
    'if [ ! -d "$CLIENT_DATA_DIR" ]; then',
    '  echo "REFUSED: Read-only CLIENT_DATA_DIR does not exist: $CLIENT_DATA_DIR" >&2',
    "  exit 2",
    "fi",
    "",
    'if [ ! -d "$BACKUP_DIR" ]; then',
    '  echo "REFUSED: BACKUP_DIR must exist with a prior backup before extraction: $BACKUP_DIR" >&2',
    "  exit 3",
    "fi",
    "",
    'mkdir -p "$OUTPUT_DIR/dbc" "$OUTPUT_DIR/maps" "$OUTPUT_DIR/Buildings" "$OUTPUT_DIR/vmaps" "$OUTPUT_DIR/mmaps"',
    "",
    "# Invoke compiled vMaNGOS extractors strictly in order against read-only client data.",
    '"$TOOL_DIR/ad" -i "$CLIENT_DATA_DIR" -o "$OUTPUT_DIR" -m "$MAP_ID"',
    '"$TOOL_DIR/vmap_extractor" -d "$CLIENT_DATA_DIR" -o "$OUTPUT_DIR/Buildings"',
    '"$TOOL_DIR/vmap_assembler" "$OUTPUT_DIR/Buildings" "$OUTPUT_DIR/vmaps"',
    '"$TOOL_DIR/mmap_generator" --workdir "$OUTPUT_DIR" --map "$MAP_ID"',
    "",
    "# Record SHA-256 verification digests for all extracted output files.",
    'DIGEST_FILE="$OUTPUT_DIR/sha256sums-$MAP_SLUG.txt"',
    'if command -v sha256sum >/dev/null 2>&1; then',
    '  find "$OUTPUT_DIR" -type f ! -path "$DIGEST_FILE" -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > "$DIGEST_FILE"',
    'elif command -v shasum >/dev/null 2>&1; then',
    '  find "$OUTPUT_DIR" -type f ! -path "$DIGEST_FILE" -print0 | LC_ALL=C sort -z | xargs -0 shasum -a 256 > "$DIGEST_FILE"',
    "else",
    '  echo "REFUSED: Neither sha256sum nor shasum is available for output verification." >&2',
    "  exit 6",
    "fi",
    'echo "Completed single-map extraction for map $MAP_ID ($MAP_SLUG). Digests: $DIGEST_FILE"',
    "",
  ];

  return {
    powershellPath: `server/extractors/single-map-${slug}.ps1`,
    powershellScript: psLines.join("\n"),
    posixPath: `server/extractors/single-map-${slug}.sh`,
    posixScript: shLines.join("\n"),
  };
}
