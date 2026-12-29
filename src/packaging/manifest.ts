import { HmdError } from "../core/errors.ts";
import { inventory } from "../core/hash.ts";
import type {
  ArtifactRoleV2,
  Build,
  BundleManifestV2Doc,
  InputKindV2,
  InputRefV2,
  Manifest,
  Member,
} from "../core/types.ts";
import { CLIENT_LOOSE_ROLES, BUNDLE_PATHS, logicalArchivePath } from "./layout.ts";

const VALID_ID_TOKEN = /^[a-z][a-z0-9-]{0,62}$/;
const VALID_ROLES = new Set<string>([
  "client-adt",
  "client-wdt",
  "client-wdl",
  "client-dbc",
  "client-blp",
  "client-minimap-index",
  "client-archive-index",
  "client-mpq",
  "client-install-notes",
  "preview-png",
  "id-allocation",
  "server-ownership",
  "server-forward-sql",
  "server-rollback-sql",
  "server-instance-module",
  "server-extractor-script",
  "server-extractor-checklist",
  "diagnostics",
  "validation-report",
  "turtle-agent-plan",
]);

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toIdToken(raw: string, field: string): string {
  if (!VALID_ID_TOKEN.test(raw)) {
    throw new HmdError({
      exit: 2,
      code: "MANIFEST_INVALID_ID",
      stage: "packaging",
      message: `Invalid manifest ID token "${raw}" for field "${field}".`,
      path: field,
      span: null,
      profile: null,
      expected: "^[a-z][a-z0-9-]{0,62}$",
      observed: raw,
      retryable: false,
    });
  }
  return raw;
}

function buildBundleId(projectId: string, closed: readonly Member[]): string {
  const validProject = toIdToken(projectId, "subject.projectId");
  const hashSuffix = inventory(closed).slice(0, 12);
  const maxPrefixLen = 63 - 1 - hashSuffix.length;
  const prefix = validProject.slice(0, maxPrefixLen).replace(/-+$/g, "");
  const candidate = `${prefix}-${hashSuffix}`;
  if (!VALID_ID_TOKEN.test(candidate)) {
    throw new HmdError({
      exit: 2,
      code: "MANIFEST_INVALID_ID",
      stage: "packaging",
      message: `Derived bundleId "${candidate}" is invalid.`,
      path: "bundleId",
      span: null,
      profile: null,
      expected: "^[a-z][a-z0-9-]{0,62}$",
      observed: candidate,
      retryable: false,
    });
  }
  return candidate;
}

function buildInputRefs(b: Build): InputRefV2[] {
  const refs: InputRefV2[] = [];
  const digests = b.scene.input.digests;
  const bpSha = b.scene.input.source.raw;
  const profileId = toIdToken(b.scene.input.ctx.target.profileId, "subject.targetProfileId");
  const profileSha = digests.get("profile") ?? digests.get("target-profile") ?? bpSha;

  refs.push({
    kind: "blueprint",
    id: toIdToken(b.scene.input.blueprint.projectId, "inputs.blueprint.id"),
    sha256: bpSha,
    sourceAlias: "blueprint",
  });
  refs.push({
    kind: "profile",
    id: profileId,
    sha256: profileSha,
    sourceAlias: "target-profile",
  });

  const knownKinds: readonly { readonly key: string; readonly kind: InputKindV2 }[] = [
    { key: "catalog", kind: "catalog" },
    { key: "allocation", kind: "allocation" },
    { key: "server", kind: "server" },
    { key: "ownership", kind: "ownership" },
    { key: "pack", kind: "pack" },
  ];

  for (const item of knownKinds) {
    const sha = digests.get(item.key);
    if (sha) {
      refs.push({
        kind: item.kind,
        id: toIdToken(item.key, `inputs.${item.kind}.id`),
        sha256: sha,
        sourceAlias: item.key,
      });
    }
  }

  return refs;
}

export function manifest(
  b: Build,
  closed: readonly Member[],
  sourceRevision = "hmd-0.1.0",
): Manifest {
  const sorted = [...closed].sort((a, c) => compareAscii(a.path, c.path));

  // Reject bundle-manifest.json inside closed list (manifest cannot hash itself)
  for (const m of sorted) {
    if (m.path === BUNDLE_PATHS.manifest) {
      throw new HmdError({
        exit: 2,
        code: "MANIFEST_SELF_REFERENCE",
        stage: "packaging",
        message: "bundle-manifest.json must not be included in the closed member list.",
        path: m.path,
        span: null,
        profile: null,
        expected: "closed members excluding bundle-manifest.json",
        observed: m.path,
        retryable: false,
      });
    }
    if (!VALID_ROLES.has(m.role)) {
      throw new HmdError({
        exit: 2,
        code: "MANIFEST_UNSUPPORTED_ROLE",
        stage: "packaging",
        message: `Unsupported artifact role "${m.role}" for member "${m.path}".`,
        path: m.path,
        span: null,
        profile: null,
        expected: "valid ArtifactRoleV2",
        observed: m.role,
        retryable: false,
      });
    }
  }

  const roleSet = new Set<ArtifactRoleV2>();
  const archiveMembers = sorted
    .filter((m) => CLIENT_LOOSE_ROLES.has(m.role))
    .map((m) => ({
      logicalPath: logicalArchivePath(m.path, m.logicalPath),
      loosePath: m.path,
      sha256: m.sha256,
      byteCount: m.byteCount,
    }));

  const artifacts: BundleManifestV2Doc["artifacts"][number][] = sorted.map((m) => {
    const role = m.role as ArtifactRoleV2;
    roleSet.add(role);

    const entry: {
      path: string;
      role: ArtifactRoleV2;
      byteCount: number;
      sha256: string;
      pairId?: string;
      archiveMembers?: readonly {
        readonly logicalPath: string;
        readonly loosePath: string;
        readonly sha256: string;
        readonly byteCount: number;
      }[];
      preview?: NonNullable<Manifest["artifacts"][number]["preview"]>;
    } = {
      path: m.path,
      role,
      byteCount: m.byteCount,
      sha256: m.sha256,
    };

    if (m.pairId !== null) {
      entry.pairId = m.pairId;
    }
    if (role === "client-mpq" && archiveMembers.length > 0) {
      entry.archiveMembers = archiveMembers;
    }
    if (role === "preview-png" && b.preview !== null) {
      entry.preview = b.preview.summary;
    }
    return entry;
  });

  const requestedRoles = [...roleSet].sort(compareAscii);
  const hasErrors = b.review.report.findings.some((f) => f.severity === "error");
  const hasFailedChecks = b.review.check.checks.some((chk) => chk.status === "fail");
  const status: BundleManifestV2Doc["status"] =
    !hasErrors && !hasFailedChecks ? "complete" : "incomplete";

  const target = b.scene.input.ctx.target;
  const profileSha =
    b.scene.input.digests.get("profile") ??
    b.scene.input.digests.get("target-profile") ??
    b.scene.input.source.raw;

  const hasDiagnostics = sorted.some((m) => m.path === BUNDLE_PATHS.diagnostics);
  const hasValidationReport = sorted.some((m) => m.path === BUNDLE_PATHS.validationReport);
  const reports: { diagnosticsPath?: string; validationReportPath?: string } = {};
  if (hasDiagnostics) reports.diagnosticsPath = BUNDLE_PATHS.diagnostics;
  if (hasValidationReport) reports.validationReportPath = BUNDLE_PATHS.validationReport;

  const rollbackPairs = (b.server?.pairs ?? []).map((p) => {
    const schemaSha =
      p.serverSchemaSha256 ?? b.scene.input.server?.serverSchemaSha256 ?? "0".repeat(64);
    const fingerprintSha =
      "serverFingerprintSha256" in p && typeof p.serverFingerprintSha256 === "string"
        ? p.serverFingerprintSha256
        : b.scene.input.server?.serverFingerprintSha256 ?? "0".repeat(64);
    const ownershipPath =
      "ownershipPath" in p && typeof p.ownershipPath === "string"
        ? p.ownershipPath
        : BUNDLE_PATHS.ownership;
    return {
      id: p.id,
      forwardPath: p.forwardPath,
      rollbackPath: p.rollbackPath,
      dialectId: p.dialectId,
      serverSchemaSha256: schemaSha,
      serverFingerprintSha256: fingerprintSha,
      ownershipRef: p.ownershipRef,
      ownershipPath,
    };
  });

  const doc: BundleManifestV2Doc = {
    schemaVersion: 2,
    bundleId: buildBundleId(b.scene.input.blueprint.projectId, sorted),
    subject: {
      projectId: toIdToken(b.scene.input.blueprint.projectId, "subject.projectId"),
      blueprintSha256: b.scene.input.source.raw,
      targetProfileId: toIdToken(target.profileId, "subject.targetProfileId"),
      targetProfileSha256: profileSha,
      build: target.client.build,
      locale: target.client.locale,
    },
    generator: {
      name: "hmd",
      version: "0.1.0",
      sourceRevision,
    },
    status,
    evidenceMode: target.evidenceMode,
    requestedRoles,
    inputs: buildInputRefs(b),
    artifacts,
    rollbackPairs,
    ...(b.dungeon !== null ? { playtest: b.dungeon.binding } : {}),
    reports,
  };

  return doc;
}
