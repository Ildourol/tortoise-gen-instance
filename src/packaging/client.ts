import { HmdError } from "../core/errors.ts";
import { member } from "../core/fs-safe.ts";
import { sha256 } from "../core/hash.ts";
import { pack } from "../formats/mpq/index.ts";
import type {
  Build,
  FileData,
  Member,
  Spec,
} from "../core/types.ts";
import {
  BUNDLE_PATHS,
  CLIENT_LOOSE_ROLES,
  logicalArchivePath,
} from "./layout.ts";

const utf8Encoder = new TextEncoder();

export type ArchiveMemberEntry = {
  readonly logicalPath: string;
  readonly loosePath: string;
  readonly sha256: string;
  readonly byteCount: number;
};

export type ClientStageResult = {
  readonly mpqMember: Member;
  readonly archiveIndexMember: Member;
  readonly installNotesMember: Member;
  readonly archiveMembers: readonly ArchiveMemberEntry[];
};

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function stageClient(
  b: Build,
  looseMembers: readonly Member[],
): ClientStageResult {
  const clientFiles = looseMembers.filter((m) => CLIENT_LOOSE_ROLES.has(m.role));
  if (clientFiles.length === 0) {
    throw new HmdError({
      exit: 2,
      code: "PACKAGING_NO_CLIENT_MEMBERS",
      stage: "packaging",
      message: "Cannot stage client MPQ: build contains no client loose members.",
      path: BUNDLE_PATHS.clientMpq,
      span: null,
      profile: null,
      expected: ">= 1 client loose member",
      observed: 0,
      retryable: false,
    });
  }

  const seenLogical = new Set<string>();
  const archiveMembers: ArchiveMemberEntry[] = [];
  const mpqInputs: FileData[] = [];

  for (const m of [...clientFiles].sort((a, c) => compareAscii(a.path, c.path))) {
    const logical = logicalArchivePath(m.path, m.logicalPath);
    const key = logical.toUpperCase();
    if (seenLogical.has(key)) {
      throw new HmdError({
        exit: 2,
        code: "DUPLICATE_LOGICAL_PATH",
        stage: "packaging",
        message: `Duplicate logical archive path (case-insensitive): "${logical}".`,
        path: m.path,
        span: null,
        profile: null,
        expected: "unique case-insensitive logical archive path",
        observed: logical,
        retryable: false,
      });
    }
    seenLogical.add(key);
    mpqInputs.push({ path: member(logical), bytes: m.bytes });
    archiveMembers.push({
      logicalPath: logical,
      loosePath: m.path,
      sha256: m.sha256,
      byteCount: m.byteCount,
    });
  }

  const spec: Spec = {
    ctx: b.scene.input.ctx,
    table: null,
    siblings: [],
  };
  const mpqBytes = pack(mpqInputs, spec);
  const mpqSha = sha256(mpqBytes);

  const mpqMember: Member = {
    path: BUNDLE_PATHS.clientMpq,
    bytes: mpqBytes,
    sha256: mpqSha,
    byteCount: mpqBytes.byteLength,
    role: "client-mpq",
    logicalPath: null,
    pairId: null,
  };

  const indexLines = [
    "# logicalPath\tloosePath\tbyteCount\tsha256",
    ...archiveMembers.map(
      (entry) =>
        `${entry.logicalPath}\t${entry.loosePath}\t${entry.byteCount}\t${entry.sha256}`,
    ),
    "",
  ];
  const indexBytes = utf8Encoder.encode(indexLines.join("\n"));
  const archiveIndexMember: Member = {
    path: BUNDLE_PATHS.clientArchiveIndex,
    bytes: indexBytes,
    sha256: sha256(indexBytes),
    byteCount: indexBytes.byteLength,
    role: "client-archive-index",
    logicalPath: null,
    pairId: null,
  };

  const target = b.scene.input.ctx.target;
  const notesLines = [
    "# Client Install Notes (Placeholder Slot Only)",
    "",
    `- Project: \`${b.scene.input.blueprint.projectId}\``,
    `- Target Profile: \`${target.profileId}\` (build \`${target.client.build}\`, locale \`${target.client.locale}\`)`,
    `- Evidence Mode: \`${target.evidenceMode}\``,
    `- Archive Path: \`${BUNDLE_PATHS.clientMpq}\``,
    `- Archive SHA-256: \`${mpqSha}\``,
    `- Archive Byte Count: \`${mpqBytes.byteLength}\``,
    `- Packed Member Count: \`${archiveMembers.length}\``,
    "",
    "## Patch Slot Disclaimer",
    "",
    "NO REAL CLIENT PATCH SLOT IS ASSIGNED BY THIS BUNDLE.",
    "`patch-x.mpq` is an inert placeholder filename only. Archive precedence",
    "and slot selection must be verified and authorized by the operator under",
    "future gates G3/G5 against an isolated test client before installation.",
    "",
    "## Policy",
    "",
    "- Offline scaffold output only; do not apply to public or production realms.",
    "- Verify `bundle-manifest.json` against the external publication receipt",
    "  before copying any archive into a test client Data directory.",
    "",
  ];
  const notesBytes = utf8Encoder.encode(notesLines.join("\n"));
  const installNotesMember: Member = {
    path: BUNDLE_PATHS.clientInstallNotes,
    bytes: notesBytes,
    sha256: sha256(notesBytes),
    byteCount: notesBytes.byteLength,
    role: "client-install-notes",
    logicalPath: null,
    pairId: null,
  };

  return {
    mpqMember,
    archiveIndexMember,
    installNotesMember,
    archiveMembers,
  };
}
