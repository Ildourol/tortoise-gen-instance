import { member } from "../core/fs-safe.ts";
import type { ArtifactRoleV2, Path } from "../core/types.ts";

export const BUNDLE_PATHS = {
  clientMpq: member("client/patch/patch-x.mpq"),
  clientArchiveIndex: member("client/archive-index.txt"),
  clientInstallNotes: member("client/install-notes.md"),
  clientLoosePrefix: "client/loose/",
  previewPng: member("preview.png"),
  idAllocation: member("server/id-allocation.json"),
  ownership: member("server/ownership.json"),
  serverSqlPrefix: "server/sql/",
  serverModulePrefix: "server/module/",
  serverExtractorsPrefix: "server/extractors/",
  extractorChecklist: member("server/extractors/verification.md"),
  playtestDungeonsPrefix: "playtest/dungeons/",
  diagnostics: member("diagnostics.json"),
  validationReport: member("validation-report.json"),
  manifest: member("bundle-manifest.json"),
} as const;

export const CLIENT_LOOSE_ROLES: ReadonlySet<string> = new Set<ArtifactRoleV2>([
  "client-adt",
  "client-wdt",
  "client-wdl",
  "client-dbc",
  "client-blp",
  "client-minimap-index",
]);

export function sqlForwardPath(pairId: string): Path {
  return member(`${BUNDLE_PATHS.serverSqlPrefix}${pairId}.forward.sql`);
}

export function sqlRollbackPath(pairId: string): Path {
  return member(`${BUNDLE_PATHS.serverSqlPrefix}${pairId}.rollback.sql`);
}

export function extractorScriptPath(slot: string): Path {
  return member(`${BUNDLE_PATHS.serverExtractorsPrefix}${slot}.sh`);
}

export function playtestDungeonPath(slug: string): Path {
  return member(`${BUNDLE_PATHS.playtestDungeonsPrefix}${slug}.json`);
}

export function logicalArchivePath(bundlePath: string, explicit: string | null): string {
  if (explicit !== null && explicit.length > 0) {
    return explicit.replaceAll("\\", "/");
  }
  if (bundlePath.startsWith(BUNDLE_PATHS.clientLoosePrefix)) {
    return bundlePath.slice(BUNDLE_PATHS.clientLoosePrefix.length);
  }
  return bundlePath;
}
