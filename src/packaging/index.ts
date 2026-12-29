import { HmdError } from "../core/errors.ts";
import { member } from "../core/fs-safe.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type { Build, J, Member } from "../core/types.ts";
import { stageClient } from "./client.ts";
import { generateExtractors } from "./extractors.ts";
import { BUNDLE_PATHS } from "./layout.ts";

export { stageClient } from "./client.ts";
export type { ArchiveMemberEntry, ClientStageResult } from "./client.ts";
export { EXTRACTOR_SLOTS, generateExtractors } from "./extractors.ts";
export type { ExtractorSlot } from "./extractors.ts";
export {
  BUNDLE_PATHS,
  CLIENT_LOOSE_ROLES,
  extractorScriptPath,
  logicalArchivePath,
  playtestDungeonPath,
  sqlForwardPath,
  sqlRollbackPath,
} from "./layout.ts";
export { manifest } from "./manifest.ts";
export { copy, publish } from "./publish.ts";
export { verify } from "./verify.ts";

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function assemble(b: Build): readonly Member[] {
  const byCaseFold = new Map<string, { readonly path: string; readonly producer: string }>();
  const collected: Member[] = [];

  function pushMember(m: Member, producer: string): void {
    const safePath = member(m.path);
    if (safePath === BUNDLE_PATHS.manifest) {
      throw new HmdError({
        exit: 2,
        code: "DUPLICATE_PRODUCER",
        stage: "packaging",
        message: `Producer "${producer}" attempted to emit reserved path "${BUNDLE_PATHS.manifest}".`,
        path: safePath,
        span: null,
        profile: null,
        expected: "non-manifest member",
        observed: safePath,
        retryable: false,
      });
    }
    const key = safePath.toLowerCase();
    const prev = byCaseFold.get(key);
    if (prev !== undefined) {
      throw new HmdError({
        exit: 2,
        code: "DUPLICATE_PRODUCER",
        stage: "packaging",
        message: `Duplicate member path "${safePath}" emitted by "${producer}" (already produced by "${prev.producer}" as "${prev.path}").`,
        path: safePath,
        span: null,
        profile: null,
        expected: "unique bundle member path",
        observed: safePath,
        retryable: false,
      });
    }
    byCaseFold.set(key, { path: safePath, producer });
    collected.push({ ...m, path: safePath });
  }

  // 1. Loose members (client ADT/WDT/WDL/DBC/BLP/TRS, etc.)
  for (const m of b.members) {
    pushMember(m, "build.members");
  }

  // 2. Client MPQ + archive-index.txt + install-notes.md
  const client = stageClient(b, b.members);
  pushMember(client.mpqMember, "packaging.client");
  pushMember(client.archiveIndexMember, "packaging.client");
  pushMember(client.installNotesMember, "packaging.client");

  // 3. Preview PNG
  if (b.preview !== null) {
    const pngBytes = b.preview.png;
    pushMember(
      {
        path: BUNDLE_PATHS.previewPng,
        bytes: pngBytes,
        sha256: sha256(pngBytes),
        byteCount: pngBytes.byteLength,
        role: "preview-png",
        logicalPath: null,
        pairId: null,
      },
      "build.preview",
    );
  }

  // 4. ID allocation ledger
  const allocationBytes = canonical(b.scene.allocation.ledger as unknown as J);
  pushMember(
    {
      path: BUNDLE_PATHS.idAllocation,
      bytes: allocationBytes,
      sha256: sha256(allocationBytes),
      byteCount: allocationBytes.byteLength,
      role: "id-allocation",
      logicalPath: null,
      pairId: null,
    },
    "scene.allocation",
  );

  // 5. Server export set (ownership, forward/rollback SQL, C++ module)
  if (b.server !== null) {
    for (const m of b.server.members) {
      pushMember(m, "build.server");
    }
  }

  // 6. Operator-invoked extractor scripts + verification checklist
  for (const m of generateExtractors(b)) {
    pushMember(m, "packaging.extractors");
  }

  // 7. Playtest dungeon plan
  if (b.dungeon !== null) {
    pushMember(b.dungeon.member, "build.dungeon");
  }

  // 8. Diagnostics & validation report
  const diagBytes = canonical(b.review.report as unknown as J);
  pushMember(
    {
      path: BUNDLE_PATHS.diagnostics,
      bytes: diagBytes,
      sha256: sha256(diagBytes),
      byteCount: diagBytes.byteLength,
      role: "diagnostics",
      logicalPath: null,
      pairId: null,
    },
    "build.review.report",
  );

  const checkBytes = canonical(b.review.check as unknown as J);
  pushMember(
    {
      path: BUNDLE_PATHS.validationReport,
      bytes: checkBytes,
      sha256: sha256(checkBytes),
      byteCount: checkBytes.byteLength,
      role: "validation-report",
      logicalPath: null,
      pairId: null,
    },
    "build.review.check",
  );

  return collected.sort((a, c) => compareAscii(a.path, c.path));
}
