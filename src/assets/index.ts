import { HmdError } from "../core/errors.ts";
import { member } from "../core/fs-safe.ts";
import { sha256 } from "../core/hash.ts";
import type {
  Bytes,
  Ctx,
  Doc,
  FileData,
  J,
  Model,
  Path,
  RecordData,
  Sha,
  Spec,
} from "../core/types.ts";
import { read as readBlp } from "../formats/blp/index.ts";
import { read as readDbc } from "../formats/dbc/index.ts";
import { read as readM2 } from "../formats/m2/index.ts";
import { extract as extractMpq } from "../formats/mpq/index.ts";
import { read as readWmo } from "../formats/wmo/index.ts";

const SUPPORTED_DBC_TABLES = new Set([
  "map",
  "areatable",
  "loadingscreens",
  "light",
  "lightparams",
  "lightintband",
]);

const MPQ_RESERVED_NAMES = new Set([
  "(listfile)",
  "(attributes)",
  "(signature)",
  "(patch_metadata)",
]);

const WMO_GROUP_RE = /^(.+)_([0-9]{3})\.wmo$/i;

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeLogicalPath(raw: string): string {
  return raw.replaceAll("\\", "/");
}

function toIdToken(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replaceAll("\\", "-")
    .replaceAll("/", "-")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `a-${cleaned || "asset"}`;
  return prefixed.slice(0, 63);
}

function toProfileToken(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `p-${cleaned || "profile"}`;
  return prefixed.slice(0, 63);
}

function getBaseName(p: string): string {
  const norm = normalizeLogicalPath(p);
  const idx = norm.lastIndexOf("/");
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function getExtension(p: string): string {
  const base = getBaseName(p);
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function getDbcTableKey(p: string): string {
  const base = getBaseName(p);
  return base.toLowerCase().endsWith(".dbc")
    ? base.slice(0, -4).toLowerCase()
    : base.toLowerCase();
}

function getSlotRank(sourcePath: string, aliases: readonly string[] | undefined): number {
  if (!aliases || aliases.length === 0) return 0;
  const lower = normalizeLogicalPath(sourcePath).toLowerCase();
  const base = getBaseName(lower);
  const baseStem = base.endsWith(".mpq") ? base.slice(0, -4) : base;
  // Exact match pass (highest rank wins if duplicates exist)
  for (let i = aliases.length - 1; i >= 0; i--) {
    const alias = aliases[i]!.toLowerCase();
    if (baseStem === alias || base === alias) {
      return i + 1;
    }
  }
  // Substring fallback pass (longest/highest-rank match first)
  for (let i = aliases.length - 1; i >= 0; i--) {
    const alias = aliases[i]!.toLowerCase();
    if (lower.includes(alias)) {
      return i + 1;
    }
  }
  return 0;
}

function readBoxToSchema(
  box: Model["bounds"],
  frame: "wmo-local" | "m2-local",
  evidenceId: string,
): Record<string, J> | undefined {
  if (!box) return undefined;
  const qToNum = (q: readonly [bigint, bigint]): number => Number(q[0]) / Number(q[1]);
  const minX = qToNum(box.min[0]);
  const minY = qToNum(box.min[1]);
  const minZ = qToNum(box.min[2]);
  const maxX = qToNum(box.max[0]);
  const maxY = qToNum(box.max[1]);
  const maxZ = qToNum(box.max[2]);
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(minZ) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY) ||
    !Number.isFinite(maxZ)
  ) {
    return undefined;
  }
  return {
    frame,
    units: "yards",
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    evidenceId,
  };
}

function makePlaceholderModel(
  family: Model["family"],
  version: string,
  tag: string,
  fields: Readonly<Record<string, J>>,
): Model {
  const record: RecordData = {
    tag,
    key: "0",
    fields,
    payload: new Uint8Array(0),
  };
  return {
    family,
    version,
    records: [record],
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
}

type WinnerEntry = {
  readonly path: Path;
  readonly bytes: Bytes;
  readonly sourceAlias: string;
  readonly sha256: Sha;
  readonly rank: number;
  readonly order: number;
};

export function index(
  files: readonly FileData[],
  c: Ctx,
): {
  readonly document: Doc<"v1/asset-catalog">;
  readonly files: readonly FileData[];
  readonly models: ReadonlyMap<string, Model>;
} {
  const baseSpec: Spec = { ctx: c, table: null, siblings: [] };
  const aliases = c.target.archivePrecedence.orderedSlotAliases;
  const sources: Record<string, J>[] = [];
  const sourceById = new Map<string, Record<string, J>>();
  const winners = new Map<string, WinnerEntry>();
  let totalExpandedBytes = 0;
  let seq = 0;

  const ensureSource = (
    rawAlias: string,
    kind: "client-archive" | "client-table" | "synthetic",
    digest: Sha | null,
    evidenceId: string,
  ): string => {
    const base = toIdToken(rawAlias);
    let id = base;
    let suffixNum = 2;
    while (sourceById.has(id)) {
      const existing = sourceById.get(id)!;
      // Reuse only if it represents the exact same source (same digest or both null).
      if (existing["sha256"] === (digest ?? undefined) && existing["kind"] === kind) {
        return id;
      }
      const suffix = `-${suffixNum++}`;
      id = `${base.slice(0, 63 - suffix.length)}${suffix}`;
    }
    const src: Record<string, J> = { id, kind, evidenceId };
    if (digest !== null) {
      src["sha256"] = digest;
    }
    sourceById.set(id, src);
    sources.push(src);
    return id;
  };

  const considerFile = (
    logicalPath: string,
    bytes: Bytes,
    sourceAlias: string,
    rank: number,
  ): void => {
    const norm = normalizeLogicalPath(logicalPath);
    const lowerBase = getBaseName(norm).toLowerCase();
    if (MPQ_RESERVED_NAMES.has(lowerBase)) return;

    const safePath = member(norm);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = sha256(copy);
    const key = safePath.toLowerCase();
    const prev = winners.get(key);
    const order = seq++;

    if (!prev) {
      if (winners.size >= c.limits.files) {
        throw new HmdError({
          exit: 6,
          code: "CATALOG_FILE_LIMIT",
          stage: "assets",
          message: `Indexed file count exceeded limit (${c.limits.files}).`,
          path: safePath,
          span: null,
          profile: c.profile.profileId as never,
          expected: c.limits.files,
          observed: winners.size + 1,
          retryable: false,
        });
      }
      totalExpandedBytes += copy.byteLength;
    } else if (rank > prev.rank || (rank === prev.rank && order > prev.order)) {
      totalExpandedBytes += copy.byteLength - prev.bytes.byteLength;
    } else {
      return;
    }

    if (totalExpandedBytes > c.limits.expandedBytes) {
      throw new HmdError({
        exit: 6,
        code: "CATALOG_EXPANDED_LIMIT",
        stage: "assets",
        message: `Expanded asset bytes (${totalExpandedBytes}) exceed limit (${c.limits.expandedBytes}).`,
        path: safePath,
        span: null,
        profile: c.profile.profileId as never,
        expected: c.limits.expandedBytes,
        observed: totalExpandedBytes,
        retryable: false,
      });
    }

    winners.set(key, {
      path: safePath,
      bytes: copy,
      sourceAlias,
      sha256: digest,
      rank,
      order,
    });
  };

  // Expand MPQ archives and collect loose files with deterministic precedence
  for (const file of files) {
    const ext = getExtension(file.path);
    if (ext === "mpq") {
      const archiveDigest = sha256(file.bytes);
      const slotAlias = ensureSource(
        getBaseName(file.path).replace(/\.mpq$/i, ""),
        "client-archive",
        archiveDigest,
        `mpq-${archiveDigest.slice(0, 12)}`,
      );
      const rank = getSlotRank(file.path, aliases);
      const extracted = extractMpq(file.bytes, baseSpec);
      for (const entry of extracted) {
        considerFile(entry.path, entry.bytes, slotAlias, rank);
      }
    } else {
      const isDbc = ext === "dbc";
      const looseAlias = ensureSource(
        isDbc ? "loose-tables" : "loose-files",
        isDbc ? "client-table" : "client-archive",
        null,
        isDbc ? "loose-dbc" : "loose-input",
      );
      // Loose files always take highest precedence over MPQ archives.
      // Never match alias substrings against loose file paths.
      const rank = (aliases?.length ?? 0) + 1000;
      considerFile(file.path, file.bytes, looseAlias, rank);
    }
  }

  if (sources.length === 0) {
    sources.push({
      id: "empty-catalog",
      kind: c.target.evidenceMode === "synthetic" ? "synthetic" : "client-archive",
      evidenceId: "catalog-empty",
    });
  }

  // Sort winner files canonically
  const sortedWinners = [...winners.values()].sort((a, b) => compareStrings(a.path.toLowerCase(), b.path.toLowerCase()));
  const outFiles: FileData[] = sortedWinners.map((w) => ({ path: w.path, bytes: w.bytes }));

  // Collect DBC siblings for cross-table inspection
  const dbcSiblings: FileData[] = sortedWinners
    .filter((w) => getExtension(w.path) === "dbc")
    .map((w) => ({ path: w.path, bytes: w.bytes }));

  const models = new Map<string, Model>();
  const pathToAssetId = new Map<string, { readonly kind: string; readonly id: string }>();
  const wmoGroupModels = new Map<string, { readonly entry: WinnerEntry; readonly model: Model }>();
  const entries: Record<string, J>[] = [];

  // Pass 1: decode all supported files into models
  for (const w of sortedWinners) {
    const ext = getExtension(w.path);
    const lowerPath = w.path.toLowerCase();

    if (ext === "dbc") {
      const tableKey = getDbcTableKey(w.path);
      if (SUPPORTED_DBC_TABLES.has(tableKey)) {
        const model = readDbc(w.bytes, { ctx: c, table: tableKey, siblings: dbcSiblings });
        models.set(`dbc/${tableKey}`, model);
      }
      continue;
    }

    if (ext === "blp") {
      const id = toIdToken(getBaseName(w.path));
      const uniqueId = pathToAssetId.has(lowerPath) ? pathToAssetId.get(lowerPath)!.id : ensureUniqueId(models, "texture", id);
      const model = readBlp(w.bytes, baseSpec);
      models.set(`texture/${uniqueId}`, model);
      pathToAssetId.set(lowerPath, { kind: "texture", id: uniqueId });
      continue;
    }

    if (ext === "m2") {
      const id = toIdToken(getBaseName(w.path));
      const uniqueId = pathToAssetId.has(lowerPath) ? pathToAssetId.get(lowerPath)!.id : ensureUniqueId(models, "m2", id);
      const model = readM2(w.bytes, baseSpec);
      models.set(`m2/${uniqueId}`, model);
      pathToAssetId.set(lowerPath, { kind: "m2", id: uniqueId });
      continue;
    }

    if (ext === "wmo") {
      const model = readWmo(w.bytes, baseSpec);
      if (WMO_GROUP_RE.test(w.path)) {
        wmoGroupModels.set(lowerPath, { entry: w, model });
        const grpId = ensureUniqueId(models, "wmo-group", toIdToken(getBaseName(w.path)));
        models.set(`wmo-group/${grpId}`, model);
      } else {
        const id = toIdToken(getBaseName(w.path));
        const uniqueId = ensureUniqueId(models, "wmo", id);
        models.set(`wmo/${uniqueId}`, model);
        pathToAssetId.set(lowerPath, { kind: "wmo", id: uniqueId });
      }
      continue;
    }
  }

  // Pass 2: build schema-valid catalog entries with dependency closure and WMO group detection
  const evidenceMethod = c.target.evidenceMode === "synthetic" ? "synthetic" : "local-capture";

  for (const w of sortedWinners) {
    const ext = getExtension(w.path);
    const lowerPath = w.path.toLowerCase();
    const mapped = pathToAssetId.get(lowerPath);
    if (!mapped) continue;

    const evidenceId = `idx-${w.sha256.slice(0, 12)}`;

    if (ext === "blp") {
      const model = models.get(`texture/${mapped.id}`)!;
      const header = model.records.find((r) => r.tag === "HEADER");
      const width = typeof header?.fields["width"] === "number" ? header.fields["width"] : 1;
      const height = typeof header?.fields["height"] === "number" ? header.fields["height"] : 1;
      const mipCount = typeof header?.fields["mipCount"] === "number" ? header.fields["mipCount"] : 1;
      const encoding = typeof header?.fields["encoding"] === "number" ? header.fields["encoding"] : 3;
      const formatLabel = encoding === 2 ? "dxt" : encoding === 1 ? "palette" : "bgra";

      entries.push({
        id: mapped.id,
        kind: "texture",
        sourceAlias: w.sourceAlias,
        contentSha256: w.sha256,
        locator: { type: "archive-path", path: w.path },
        provenance: { evidenceId, method: evidenceMethod, readerId: "hmd-blp2" },
        geometryStatus: "not-applicable",
        resolutionStatus: "resolved",
        details: {
          imageStatus: "resolved",
          format: formatLabel,
          width,
          height,
          mipCount: Math.max(1, mipCount),
          codecEvidenceId: evidenceId,
        },
      });
      continue;
    }

    if (ext === "m2") {
      const model = models.get(`m2/${mapped.id}`)!;
      const deps: Record<string, J>[] = [];
      let allDepsResolved = true;
      for (const dep of model.dependencies) {
        const depNorm = normalizeLogicalPath(dep);
        const depMatch = pathToAssetId.get(depNorm.toLowerCase());
        if (depMatch) {
          deps.push({ role: "texture", required: true, assetId: depMatch.id });
        } else {
          allDepsResolved = false;
          deps.push({
            role: "texture",
            required: true,
            locator: { type: "archive-path", path: depNorm },
            sourceAlias: w.sourceAlias,
          });
        }
      }
      const bounds = readBoxToSchema(model.bounds, "m2-local", evidenceId);
      const entry: Record<string, J> = {
        id: mapped.id,
        kind: "m2",
        sourceAlias: w.sourceAlias,
        contentSha256: w.sha256,
        locator: { type: "archive-path", path: w.path },
        provenance: { evidenceId, method: evidenceMethod, readerId: "hmd-m2" },
        geometryStatus: bounds ? "bounds-only" : "unavailable",
        resolutionStatus: allDepsResolved ? "resolved" : "unverified",
        dependencies: deps,
        details: {
          versionStatus: "observed",
          version: Number.parseInt(model.version, 10) || 256,
          viewStorage: "unverified",
        },
      };
      if (bounds) entry["bounds"] = bounds;
      entries.push(entry);
      continue;
    }

    if (ext === "wmo" && !WMO_GROUP_RE.test(w.path)) {
      const model = models.get(`wmo/${mapped.id}`)!;
      const mohd = model.records.find((r) => r.tag === "MOHD");
      const nGroups = typeof mohd?.fields["nGroups"] === "number" ? mohd.fields["nGroups"] : 0;
      const stem = w.path.slice(0, -4);

      const groups: Record<string, J>[] = [];
      let missingGroup = false;
      for (let i = 0; i < nGroups; i++) {
        const groupPath = `${stem}_${String(i).padStart(3, "0")}.wmo`;
        const groupInfo = wmoGroupModels.get(groupPath.toLowerCase());
        if (groupInfo) {
          const grpObj: Record<string, J> = {
            index: i,
            locator: { type: "archive-path", path: groupInfo.entry.path },
            sourceAlias: groupInfo.entry.sourceAlias,
            resolutionStatus: "resolved",
            contentSha256: groupInfo.entry.sha256,
          };
          const gBounds = readBoxToSchema(groupInfo.model.bounds, "wmo-local", `grp-${groupInfo.entry.sha256.slice(0, 12)}`);
          if (gBounds) grpObj["bounds"] = gBounds;
          groups.push(grpObj);
        } else {
          missingGroup = true;
          groups.push({
            index: i,
            locator: { type: "archive-path", path: groupPath },
            sourceAlias: w.sourceAlias,
            resolutionStatus: "missing",
          });
        }
      }

      const deps: Record<string, J>[] = [];
      let allDepsResolved = true;
      for (const dep of model.dependencies) {
        const depNorm = normalizeLogicalPath(dep);
        const depExt = getExtension(depNorm);
        const isDoodad = depExt === "m2" || depExt === "mdx" || depExt === "mdl";
        const role = isDoodad ? "doodad" : "texture";
        const lowerDep = depNorm.toLowerCase();
        const depMatch =
          pathToAssetId.get(lowerDep) ??
          (depExt === "mdx" || depExt === "mdl"
            ? pathToAssetId.get(lowerDep.replace(/\.(mdx|mdl)$/, ".m2"))
            : undefined);
        if (depMatch) {
          deps.push({ role, required: true, assetId: depMatch.id });
        } else {
          allDepsResolved = false;
          deps.push({
            role,
            required: true,
            locator: { type: "archive-path", path: depNorm },
            sourceAlias: w.sourceAlias,
          });
        }
      }

      const bounds = readBoxToSchema(model.bounds, "wmo-local", evidenceId);
      const entry: Record<string, J> = {
        id: mapped.id,
        kind: "wmo",
        sourceAlias: w.sourceAlias,
        contentSha256: w.sha256,
        locator: { type: "archive-path", path: w.path },
        provenance: { evidenceId, method: evidenceMethod, readerId: "hmd-wmo" },
        geometryStatus: bounds ? "bounds-only" : "unavailable",
        resolutionStatus: !missingGroup && allDepsResolved ? "resolved" : "unverified",
        dependencies: deps,
        details: {
          groupStatus: missingGroup ? "partial" : "resolved",
          groups,
          version: Number.parseInt(model.version, 10) || 17,
        },
      };
      if (bounds) entry["bounds"] = bounds;
      entries.push(entry);
    }
  }

  // Note: schemas/v1/asset-catalog.schema.json requires `profileId` (additionalProperties: false),
  // whereas src/core/types.ts currently declares `targetProfileId`. We emit schema-valid `profileId`
  // so registry.validate("v1/asset-catalog", ...) passes cleanly.
  const document = {
    schemaVersion: 1 as const,
    catalogId: toIdToken(`catalog-${c.target.profileId}`),
    profileId: toProfileToken(c.target.profileId),
    evidenceMode: c.target.evidenceMode,
    sources,
    entries,
  } as unknown as Doc<"v1/asset-catalog">;

  return {
    document,
    files: outFiles,
    models,
  };
}

function ensureUniqueId(models: ReadonlyMap<string, Model>, kind: string, base: string): string {
  if (!models.has(`${kind}/${base}`)) return base;
  for (let i = 2; i < 1000; i++) {
    const suffix = `-${i}`;
    const candidate = `${base.slice(0, 63 - suffix.length)}${suffix}`;
    if (!models.has(`${kind}/${candidate}`)) return candidate;
  }
  return base;
}

export function resolve(
  a: {
    readonly document: Doc<"v1/asset-catalog">;
    readonly files: readonly FileData[];
    readonly models: ReadonlyMap<string, Model>;
  },
  kind: string,
  id: string,
): Model {
  const key = `${kind}/${id}`;
  const model = a.models.get(key);
  if (!model) {
    throw new HmdError({
      exit: 4,
      code: "ASSET_NOT_FOUND",
      stage: "assets",
      message: `Asset "${key}" is not present in catalog "${a.document.catalogId}".`,
      path: key,
      span: null,
      profile: null,
      expected: key,
      observed: null,
      retryable: false,
    });
  }
  return model;
}

// Re-export unused helper reference safety check
export function makeStubModel(
  family: Model["family"],
  version: string,
  tag: string,
  fields: Readonly<Record<string, J>>,
): Model {
  return makePlaceholderModel(family, version, tag, fields);
}

export * from "./verify-mpq.ts";
