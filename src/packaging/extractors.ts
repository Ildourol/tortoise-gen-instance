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
