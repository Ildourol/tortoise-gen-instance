import { HmdError } from "../core/errors.ts";
import type {
  Allocation,
  AllocationEntry,
  AllocationNamespace,
  Inputs,
  J,
  Ledger,
} from "../core/types.ts";

export type IdRequestKind =
  | "mapId"
  | "areaId"
  | "creatureEntry"
  | "creatureGuid"
  | "gameobjectEntry"
  | "gameobjectGuid"
  | "itemEntry"
  | "questEntry"
  | "areatriggerId"
  | "lootId"
  | "waypointPathId";

export type IdRequest = {
  readonly kind: IdRequestKind;
  readonly id: string;
  readonly owner: string;
  readonly targetTable?: string;
  readonly dbcTable?: string;
  readonly physicalDomain?: string;
  readonly fixedValue?: number;
  readonly originPointer: string;
  readonly linkedIds?: readonly {
    readonly namespace: AllocationNamespace;
    readonly id: string;
    readonly relation: "equal" | "references" | "owned-by";
  }[];
};

type KindSpec = {
  readonly namespace: AllocationNamespace;
  readonly physicalDomain: string;
  readonly minId: number;
  readonly maxId: number;
  readonly targetTable?: string;
  readonly dbcTable?: string;
};

export const ID_KIND_SPECS: Readonly<Record<IdRequestKind, KindSpec>> = {
  mapId: {
    namespace: "map",
    physicalDomain: "map",
    minId: 60001,
    maxId: 60999,
    targetTable: "instance_template",
    dbcTable: "Map",
  },
  areaId: {
    namespace: "area",
    physicalDomain: "area",
    minId: 66001,
    maxId: 66999,
    dbcTable: "AreaTable",
  },
  creatureEntry: {
    namespace: "creature-template",
    physicalDomain: "creature_template",
    minId: 61001,
    maxId: 61999,
    targetTable: "creature_template",
  },
  creatureGuid: {
    namespace: "creature-spawn",
    physicalDomain: "creature",
    minId: 71001,
    maxId: 71999,
    targetTable: "creature",
  },
  gameobjectEntry: {
    namespace: "gameobject",
    physicalDomain: "gameobject_template",
    minId: 62001,
    maxId: 62999,
    targetTable: "gameobject_template",
  },
  gameobjectGuid: {
    namespace: "gameobject-spawn",
    physicalDomain: "gameobject",
    minId: 72001,
    maxId: 72999,
    targetTable: "gameobject",
  },
  itemEntry: {
    namespace: "item",
    physicalDomain: "item_template",
    minId: 64001,
    maxId: 64999,
    targetTable: "item_template",
  },
  questEntry: {
    namespace: "quest",
    physicalDomain: "quest_template",
    minId: 67001,
    maxId: 67999,
    targetTable: "quest_template",
  },
  areatriggerId: {
    namespace: "trigger",
    physicalDomain: "areatrigger",
    minId: 65001,
    maxId: 65999,
    targetTable: "areatrigger_teleport",
  },
  lootId: {
    namespace: "loot",
    physicalDomain: "loot_template",
    minId: 63001,
    maxId: 63999,
    targetTable: "creature_loot_template",
  },
  waypointPathId: {
    namespace: "creature-spawn",
    physicalDomain: "creature_movement",
    minId: 68001,
    maxId: 68999,
    targetTable: "creature_movement",
  },
};

export const ID_REQUEST_KINDS: readonly IdRequestKind[] = Object.keys(
  ID_KIND_SPECS,
) as readonly IdRequestKind[];

const ID_TOKEN_RE = /^[a-z][a-z0-9-]{0,62}$/;
const MAX_UINT32 = 4294967295;

const UNAMBIGUOUS_DOMAIN_MAP: Readonly<Record<string, string>> = {
  map: "map",
  area: "area",
  trigger: "areatrigger",
  areatrigger: "areatrigger",
  areatrigger_teleport: "areatrigger",
  "creature-template": "creature_template",
  creature_template: "creature_template",
  "creature-spawn": "creature",
  creature: "creature",
  gameobject_template: "gameobject_template",
  "gameobject-spawn": "gameobject",
  loot: "loot_template",
  loot_template: "loot_template",
  item: "item_template",
  item_template: "item_template",
  quest: "quest_template",
  quest_template: "quest_template",
  creature_movement: "creature_movement",
  waypoint: "creature_movement",
};

const UNDERSCORED_STYLE_DOMAINS: ReadonlySet<string> = new Set([
  "areatrigger",
  "areatrigger_teleport",
  "creature_template",
  "creature",
  "gameobject_template",
  "loot_template",
  "item_template",
  "quest_template",
  "creature_movement",
]);

type DomainStyle = "hyphenated" | "underscored";

export function canonicalDomain(raw: string, style: DomainStyle): string {
  if (raw === "gameobject") {
    return style === "underscored" ? "gameobject" : "gameobject_template";
  }
  return UNAMBIGUOUS_DOMAIN_MAP[raw] ?? raw;
}

function resolveGrantStyle(
  grants: readonly { readonly grantId: string; readonly physicalDomain: string }[],
): DomainStyle {
  const hasGoTemplate = grants.some((g) => g.physicalDomain === "gameobject_template");
  const hasGoSpawn = grants.some((g) => g.physicalDomain === "gameobject-spawn");
  const hasBareGo = grants.some((g) => g.physicalDomain === "gameobject");

  if (hasGoTemplate && hasGoSpawn && hasBareGo) {
    throw new HmdError({
      exit: 2,
      code: "ID_GRANT_INVALID",
      stage: "id-allocator",
      message:
        'Ambiguous grant domain "gameobject" cannot be combined with both "gameobject_template" and "gameobject-spawn".',
      path: null,
      span: null,
      profile: null,
      expected: "consistent hyphenated or underscored domain naming",
      observed: ["gameobject", "gameobject_template", "gameobject-spawn"],
      retryable: false,
    });
  }
  if (hasGoTemplate && !hasGoSpawn) return "underscored";
  if (hasGoSpawn && !hasGoTemplate) return "hyphenated";
  if (grants.some((g) => UNDERSCORED_STYLE_DOMAINS.has(g.physicalDomain))) {
    return "underscored";
  }
  return "hyphenated";
}

function effectiveRequestId(kind: IdRequestKind, rawId: string): string {
  if (kind !== "waypointPathId") return rawId;
  const suffixed = rawId.endsWith("-wp") ? rawId : `${rawId}-wp`;
  if (!ID_TOKEN_RE.test(suffixed)) {
    throw new HmdError({
      exit: 2,
      code: "ID_INVALID_TOKEN",
      stage: "id-allocator",
      message: `Waypoint ID "${rawId}" cannot be suffixed with "-wp" within 63 characters.`,
      path: null,
      span: null,
      profile: null,
      expected: "^[a-z][a-z0-9-]{0,62}$",
      observed: suffixed,
      retryable: false,
    });
  }
  return suffixed;
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function normalizeIdToken(raw: string): string {
  const lower = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefixed = /^[a-z]/.test(lower) ? lower : `id-${lower || "item"}`;
  const clipped = prefixed.slice(0, 63).replace(/-+$/g, "");
  if (!ID_TOKEN_RE.test(clipped)) {
    throw new HmdError({
      exit: 2,
      code: "ID_INVALID_TOKEN",
      stage: "id-allocator",
      message: `Cannot normalize "${raw}" into a valid allocation ID token.`,
      path: null,
      span: null,
      profile: null,
      expected: "^[a-z][a-z0-9-]{0,62}$",
      observed: raw,
      retryable: false,
    });
  }
  return clipped;
}

function assertValidRange(
  domain: string,
  minId: number,
  maxId: number,
  grantId: string,
): void {
  if (
    !Number.isSafeInteger(minId) ||
    !Number.isSafeInteger(maxId) ||
    minId < 1 ||
    maxId > MAX_UINT32 ||
    minId > maxId
  ) {
    throw new HmdError({
      exit: 2,
      code: "ID_GRANT_INVALID",
      stage: "id-allocator",
      message: `Invalid ID range [${minId}, ${maxId}] for grant "${grantId}" in domain "${domain}".`,
      path: grantId,
      span: null,
      profile: null,
      expected: "1 <= minId <= maxId <= 4294967295",
      observed: { minId, maxId, domain },
      retryable: false,
    });
  }
}

type RangeInterval = { readonly minId: number; readonly maxId: number };

function resolveGrants(i: Inputs): Map<string, RangeInterval[]> {
  const result = new Map<string, RangeInterval[]>();
  const grants = i.server?.grants;
  if (!grants || grants.length === 0) return result;

  const style = resolveGrantStyle(grants);
  const seenGrantIds = new Set<string>();
  for (const g of grants) {
    if (seenGrantIds.has(g.grantId)) {
      throw new HmdError({
        exit: 2,
        code: "ID_GRANT_DUPLICATE",
        stage: "id-allocator",
        message: `Duplicate grantId "${g.grantId}".`,
        path: g.grantId,
        span: null,
        profile: null,
        expected: "unique grantId",
        observed: g.grantId,
        retryable: false,
      });
    }
    seenGrantIds.add(g.grantId);
    const domain = canonicalDomain(g.physicalDomain, style);
    assertValidRange(domain, g.minId, g.maxId, g.grantId);
    const list = result.get(domain) ?? [];
    for (const existing of list) {
      if (!(g.maxId < existing.minId || g.minId > existing.maxId)) {
        throw new HmdError({
          exit: 2,
          code: "ID_GRANT_OVERLAP",
          stage: "id-allocator",
          message: `Overlapping grants in domain "${domain}": [${existing.minId}, ${existing.maxId}] vs [${g.minId}, ${g.maxId}].`,
          path: g.grantId,
          span: null,
          profile: null,
          expected: "disjoint grant intervals",
          observed: { existing, incoming: { minId: g.minId, maxId: g.maxId } },
          retryable: false,
        });
      }
    }
    list.push({ minId: g.minId, maxId: g.maxId });
    list.sort((a, b) => a.minId - b.minId);
    result.set(domain, list);
  }
  return result;
}

function domainForEntry(entry: AllocationEntry): string {
  if (entry.scope?.physicalDomain) {
    return canonicalDomain(entry.scope.physicalDomain, "underscored");
  }
  return canonicalDomain(entry.namespace, "hyphenated");
}

function pickSmallestFree(
  intervals: readonly RangeInterval[],
  occupied: ReadonlySet<number>,
): number | null {
  for (const interval of intervals) {
    for (let candidate = interval.minId; candidate <= interval.maxId; candidate++) {
      if (!occupied.has(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function isInIntervals(
  value: number,
  intervals: readonly RangeInterval[],
): boolean {
  for (const interval of intervals) {
    if (value >= interval.minId && value <= interval.maxId) {
      return true;
    }
  }
  return false;
}

function extractRequestsFromBlueprint(i: Inputs): IdRequest[] {
  const bp = i.blueprint;
  const requests: (IdRequest & { readonly rawId: string })[] = [];
  const owner = bp.projectId;

  // Map ID
  const mapObj = bp.map;
  const rawMapId = typeof mapObj["id"] === "string" ? mapObj["id"] : bp.projectId;
  const mapSym = normalizeIdToken(rawMapId);
  const mapNumeric = mapObj["mapId"];
  requests.push({
    kind: "mapId",
    id: mapSym,
    rawId: rawMapId,
    owner,
    originPointer: "/map",
    ...(typeof mapNumeric === "number" && Number.isSafeInteger(mapNumeric)
      ? { fixedValue: mapNumeric }
      : {}),
  });

  // Areas
  const areas = bp.areas ?? [];
  for (let idx = 0; idx < areas.length; idx++) {
    const area = areas[idx]!;
    const rawId = typeof area["id"] === "string" ? area["id"] : `area-${idx}`;
    const fixed = area["areaId"];
    requests.push({
      kind: "areaId",
      id: normalizeIdToken(rawId),
      rawId,
      owner,
      originPointer: `/areas/${idx}`,
      ...(typeof fixed === "number" && Number.isSafeInteger(fixed)
        ? { fixedValue: fixed }
        : {}),
    });
  }

  // Portals / areatriggers
  for (let idx = 0; idx < bp.portals.length; idx++) {
    const portal = bp.portals[idx]!;
    const rawId = typeof portal["id"] === "string" ? portal["id"] : `portal-${idx}`;
    const fixed = portal["areatriggerId"];
    requests.push({
      kind: "areatriggerId",
      id: normalizeIdToken(rawId),
      rawId,
      owner,
      originPointer: `/portals/${idx}`,
      ...(typeof fixed === "number" && Number.isSafeInteger(fixed)
        ? { fixedValue: fixed }
        : {}),
    });
  }

  // Loot tables
  for (let idx = 0; idx < bp.lootTables.length; idx++) {
    const lt = bp.lootTables[idx]!;
    const rawId = typeof lt["id"] === "string" ? lt["id"] : `loot-${idx}`;
    const fixed = lt["lootId"];
    const targetTable =
      typeof lt["targetTable"] === "string"
        ? lt["targetTable"]
        : "creature_loot_template";
    requests.push({
      kind: "lootId",
      id: normalizeIdToken(rawId),
      rawId,
      owner,
      targetTable,
      originPointer: `/lootTables/${idx}`,
      ...(typeof fixed === "number" && Number.isSafeInteger(fixed)
        ? { fixedValue: fixed }
        : {}),
    });
    const entries = lt["entries"];
    if (Array.isArray(entries)) {
      for (let eIdx = 0; eIdx < entries.length; eIdx++) {
        const row = entries[eIdx];
        if (row && typeof row === "object" && !Array.isArray(row)) {
          const rec = row as Readonly<Record<string, J>>;
          const itemRef =
            typeof rec["itemId"] === "string"
              ? rec["itemId"]
              : typeof rec["itemIdRef"] === "string"
                ? rec["itemIdRef"]
                : null;
          if (itemRef !== null) {
            requests.push({
              kind: "itemEntry",
              id: normalizeIdToken(itemRef),
              rawId: itemRef,
              owner,
              originPointer: `/lootTables/${idx}/entries/${eIdx}/itemId`,
            });
          }
        }
      }
    }
  }

  // Encounters (creature templates + spawns + optional quest / waypointPath)
  for (let idx = 0; idx < bp.encounters.length; idx++) {
    const enc = bp.encounters[idx]!;
    const rawId = typeof enc["id"] === "string" ? enc["id"] : `encounter-${idx}`;
    const encSym = normalizeIdToken(rawId);
    const entryNum = enc["creatureEntry"];
    requests.push({
      kind: "creatureEntry",
      id: encSym,
      rawId,
      owner,
      originPointer: `/encounters/${idx}`,
      ...(typeof entryNum === "number" && Number.isSafeInteger(entryNum)
        ? { fixedValue: entryNum }
        : {}),
    });
    const spawnNum = enc["creatureGuid"];
    requests.push({
      kind: "creatureGuid",
      id: normalizeIdToken(`${encSym}-spawn`),
      rawId: `${rawId}-spawn`,
      owner,
      originPointer: `/encounters/${idx}`,
      linkedIds: [
        { namespace: "creature-template", id: encSym, relation: "references" },
      ],
      ...(typeof spawnNum === "number" && Number.isSafeInteger(spawnNum)
        ? { fixedValue: spawnNum }
        : {}),
    });
    const questRef = enc["questId"];
    if (typeof questRef === "string") {
      requests.push({
        kind: "questEntry",
        id: normalizeIdToken(questRef),
        rawId: questRef,
        owner,
        originPointer: `/encounters/${idx}/questId`,
      });
    }
  }

  // Chests (gameobject templates + spawns)
  for (let idx = 0; idx < bp.chests.length; idx++) {
    const chest = bp.chests[idx]!;
    const rawId = typeof chest["id"] === "string" ? chest["id"] : `chest-${idx}`;
    const chestSym = normalizeIdToken(rawId);
    const entryNum = chest["gameobjectEntry"];
    requests.push({
      kind: "gameobjectEntry",
      id: chestSym,
      rawId,
      owner,
      originPointer: `/chests/${idx}`,
      ...(typeof entryNum === "number" && Number.isSafeInteger(entryNum)
        ? { fixedValue: entryNum }
        : {}),
    });
    const spawnNum = chest["gameobjectGuid"];
    requests.push({
      kind: "gameobjectGuid",
      id: normalizeIdToken(`${chestSym}-spawn`),
      rawId: `${rawId}-spawn`,
      owner,
      originPointer: `/chests/${idx}`,
      linkedIds: [
        { namespace: "gameobject", id: chestSym, relation: "references" },
      ],
      ...(typeof spawnNum === "number" && Number.isSafeInteger(spawnNum)
        ? { fixedValue: spawnNum }
        : {}),
    });
  }

  // Deduplicate only exact shared references (item/quest with identical rawId);
  // reject colliding normalized IDs (e.g. "boss_1" vs "boss-1") and duplicate definitions.
  const deduped: IdRequest[] = [];
  const seen = new Map<string, { readonly rawId: string; readonly pointer: string; readonly kind: IdRequestKind }>();
  for (const { rawId, ...req } of requests) {
    const spec = ID_KIND_SPECS[req.kind];
    const effId = effectiveRequestId(req.kind, req.id);
    const key = `${spec.namespace}/${effId}`;
    const prev = seen.get(key);
    if (prev !== undefined) {
      const isSharedRef =
        (req.kind === "itemEntry" || req.kind === "questEntry") &&
        prev.kind === req.kind &&
        prev.rawId === rawId;
      if (isSharedRef) {
        continue;
      }
      throw new HmdError({
        exit: 2,
        code: "ID_DUPLICATE_SYMBOL",
        stage: "id-allocator",
        message: `Blueprint ID "${rawId}" at ${req.originPointer} collides with "${prev.rawId}" at ${prev.pointer} on normalized key "${key}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: "unique normalized allocation ID",
        observed: { key, firstRawId: prev.rawId, secondRawId: rawId },
        retryable: false,
      });
    }
    seen.set(key, { rawId, pointer: req.originPointer, kind: req.kind });
    deduped.push(req);
  }
  return deduped;
}

export function allocateRequests(
  i: Inputs,
  requests: readonly IdRequest[],
): Allocation {
  const grants = resolveGrants(i);
  const existingEntries: AllocationEntry[] = [];
  const ids = new Map<string, number>();
  const byKey = new Map<string, AllocationEntry>();
  const occupiedByDomain = new Map<string, Set<number>>();

  // 1. Ingest and validate existing ledger entries for duplicates and occupancy collisions
  for (const entry of i.ledger.entries) {
    if (!ID_TOKEN_RE.test(entry.id)) {
      throw new HmdError({
        exit: 2,
        code: "ID_INVALID_TOKEN",
        stage: "id-allocator",
        message: `Existing ledger entry has invalid id token "${entry.id}".`,
        path: `${entry.namespace}/${entry.id}`,
        span: null,
        profile: null,
        expected: "^[a-z][a-z0-9-]{0,62}$",
        observed: entry.id,
        retryable: false,
      });
    }
    if (
      !Number.isSafeInteger(entry.numericId) ||
      entry.numericId < 1 ||
      entry.numericId > MAX_UINT32
    ) {
      throw new HmdError({
        exit: 2,
        code: "ID_OUT_OF_RANGE",
        stage: "id-allocator",
        message: `Existing ledger entry "${entry.namespace}/${entry.id}" has out-of-range numericId ${entry.numericId}.`,
        path: `${entry.namespace}/${entry.id}`,
        span: null,
        profile: null,
        expected: `1..${MAX_UINT32}`,
        observed: entry.numericId,
        retryable: false,
      });
    }

    const key = `${entry.namespace}/${entry.id}`;
    if (byKey.has(key)) {
      throw new HmdError({
        exit: 2,
        code: "ID_DUPLICATE_SYMBOL",
        stage: "id-allocator",
        message: `Duplicate symbolic ID "${key}" in existing ledger.`,
        path: key,
        span: null,
        profile: null,
        expected: "unique namespace/id",
        observed: key,
        retryable: false,
      });
    }

    const domain = domainForEntry(entry);
    const domainOcc = occupiedByDomain.get(domain) ?? new Set<number>();
    if (domainOcc.has(entry.numericId)) {
      throw new HmdError({
        exit: 2,
        code: "ID_OCCUPANCY_COLLISION",
        stage: "id-allocator",
        message: `Numeric ID ${entry.numericId} collides in physical domain "${domain}" for "${key}".`,
        path: key,
        span: null,
        profile: null,
        expected: "unique numericId per physicalDomain",
        observed: { domain, numericId: entry.numericId, key },
        retryable: false,
      });
    }
    domainOcc.add(entry.numericId);
    occupiedByDomain.set(domain, domainOcc);

    byKey.set(key, entry);
    ids.set(key, entry.numericId);
    existingEntries.push(entry);
  }

  // 2. Partition requests into fixed and flexible; reject duplicate request symbols
  const requestKeys = new Set<string>();
  const fixedRequests: IdRequest[] = [];
  const flexRequests: IdRequest[] = [];

  for (const rawReq of requests) {
    const spec = ID_KIND_SPECS[rawReq.kind];
    if (!ID_TOKEN_RE.test(rawReq.id)) {
      throw new HmdError({
        exit: 2,
        code: "ID_INVALID_TOKEN",
        stage: "id-allocator",
        message: `Invalid request ID token "${rawReq.id}" for kind "${rawReq.kind}".`,
        path: rawReq.originPointer,
        span: null,
        profile: null,
        expected: "^[a-z][a-z0-9-]{0,62}$",
        observed: rawReq.id,
        retryable: false,
      });
    }
    const effId = effectiveRequestId(rawReq.kind, rawReq.id);
    const req: IdRequest = effId === rawReq.id ? rawReq : { ...rawReq, id: effId };
    const key = `${spec.namespace}/${req.id}`;
    if (requestKeys.has(key)) {
      throw new HmdError({
        exit: 2,
        code: "ID_DUPLICATE_SYMBOL",
        stage: "id-allocator",
        message: `Duplicate allocation request for "${key}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: "unique namespace/id request",
        observed: key,
        retryable: false,
      });
    }
    requestKeys.add(key);

    if (req.fixedValue !== undefined) {
      fixedRequests.push(req);
    } else {
      flexRequests.push(req);
    }
  }

  // Sort deterministically by (canonical domain, namespace, id)
  const sortReq = (a: IdRequest, b: IdRequest): number => {
    const sa = ID_KIND_SPECS[a.kind];
    const sb = ID_KIND_SPECS[b.kind];
    const da = canonicalDomain(a.physicalDomain ?? sa.physicalDomain, "underscored");
    const db = canonicalDomain(b.physicalDomain ?? sb.physicalDomain, "underscored");
    if (da !== db) return compareAscii(da, db);
    if (sa.namespace !== sb.namespace) return compareAscii(sa.namespace, sb.namespace);
    return compareAscii(a.id, b.id);
  };
  fixedRequests.sort(sortReq);
  flexRequests.sort(sortReq);

  const delta: AllocationEntry[] = [];
  const evidenceMode = i.ledger.evidenceMode;

  function intervalsFor(req: IdRequest): readonly RangeInterval[] {
    const spec = ID_KIND_SPECS[req.kind];
    const domain = canonicalDomain(req.physicalDomain ?? spec.physicalDomain, "underscored");
    const granted = grants.get(domain);
    if (granted && granted.length > 0) {
      return granted;
    }
    if (evidenceMode === "observed") {
      throw new HmdError({
        exit: 3,
        code: "ID_GRANT_MISSING",
        stage: "id-allocator",
        message: `Observed allocation requires an explicit range grant for domain "${domain}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: `server.grants entry for ${domain}`,
        observed: null,
        retryable: false,
      });
    }
    return [{ minId: spec.minId, maxId: spec.maxId }];
  }

  function buildEntry(req: IdRequest, numericId: number): AllocationEntry {
    const spec = ID_KIND_SPECS[req.kind];
    const domain = canonicalDomain(req.physicalDomain ?? spec.physicalDomain, "underscored");
    const targetTable = req.targetTable ?? spec.targetTable;
    const dbcTable = req.dbcTable ?? spec.dbcTable;
    const sortedLinks = req.linkedIds
      ? [...req.linkedIds].sort((a, b) => {
          if (a.relation !== b.relation) return compareAscii(a.relation, b.relation);
          if (a.namespace !== b.namespace) return compareAscii(a.namespace, b.namespace);
          return compareAscii(a.id, b.id);
        })
      : undefined;

    return {
      namespace: spec.namespace,
      id: req.id,
      numericId,
      state: evidenceMode === "synthetic" ? "synthetic" : "proposed",
      ownership: evidenceMode === "synthetic" ? "fixture-only" : "bundle-owned",
      scope: {
        physicalDomain: domain,
        ...(targetTable !== undefined ? { targetTable } : {}),
        ...(dbcTable !== undefined ? { dbcTable } : {}),
      },
      ...(sortedLinks && sortedLinks.length > 0 ? { linkedIds: sortedLinks } : {}),
      provenance: {
        evidenceId:
          evidenceMode === "synthetic"
            ? "synthetic-allocator"
            : i.server?.registryRevision ?? "local-capture",
        method: evidenceMode === "synthetic" ? "synthetic" : "local-capture",
        collisionCheckStatus: "clear",
      },
    };
  }

  // 3. Place fixed bindings first, rejecting collisions and out-of-grant values explicitly
  for (const req of fixedRequests) {
    const spec = ID_KIND_SPECS[req.kind];
    const domain = canonicalDomain(req.physicalDomain ?? spec.physicalDomain, "underscored");
    const key = `${spec.namespace}/${req.id}`;
    const fixed = req.fixedValue!;

    if (!Number.isSafeInteger(fixed) || fixed < 1 || fixed > MAX_UINT32) {
      throw new HmdError({
        exit: 2,
        code: "ID_OUT_OF_RANGE",
        stage: "id-allocator",
        message: `Fixed ID ${fixed} for "${key}" is outside 1..${MAX_UINT32}.`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: `1..${MAX_UINT32}`,
        observed: fixed,
        retryable: false,
      });
    }

    const existing = byKey.get(key);
    if (existing) {
      if (existing.numericId !== fixed) {
        throw new HmdError({
          exit: 2,
          code: "ID_OCCUPANCY_COLLISION",
          stage: "id-allocator",
          message: `Fixed ID ${fixed} for "${key}" conflicts with existing binding ${existing.numericId}.`,
          path: req.originPointer,
          span: null,
          profile: null,
          expected: existing.numericId,
          observed: fixed,
          retryable: false,
        });
      }
      continue;
    }

    const granted = grants.get(domain);
    if (granted && granted.length > 0) {
      if (!isInIntervals(fixed, granted)) {
        throw new HmdError({
          exit: 2,
          code: "ID_OUT_OF_RANGE",
          stage: "id-allocator",
          message: `Fixed ID ${fixed} for "${key}" is outside granted intervals for domain "${domain}".`,
          path: req.originPointer,
          span: null,
          profile: null,
          expected: granted.map((r) => [r.minId, r.maxId]),
          observed: fixed,
          retryable: false,
        });
      }
    } else if (evidenceMode === "observed") {
      throw new HmdError({
        exit: 3,
        code: "ID_GRANT_MISSING",
        stage: "id-allocator",
        message: `Observed fixed allocation for "${key}" requires an explicit range grant for domain "${domain}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: `server.grants entry for ${domain}`,
        observed: fixed,
        retryable: false,
      });
    }

    const domainOcc = occupiedByDomain.get(domain) ?? new Set<number>();
    if (domainOcc.has(fixed)) {
      throw new HmdError({
        exit: 2,
        code: "ID_OCCUPANCY_COLLISION",
        stage: "id-allocator",
        message: `Fixed ID ${fixed} for "${key}" is already occupied in domain "${domain}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: "unoccupied numericId",
        observed: { domain, numericId: fixed, key },
        retryable: false,
      });
    }

    domainOcc.add(fixed);
    occupiedByDomain.set(domain, domainOcc);
    const entry = buildEntry(req, fixed);
    byKey.set(key, entry);
    ids.set(key, fixed);
    delta.push(entry);
  }

  // 4. Allocate flexible requests using smallest free number in allowed interval
  for (const req of flexRequests) {
    const spec = ID_KIND_SPECS[req.kind];
    const domain = canonicalDomain(req.physicalDomain ?? spec.physicalDomain, "underscored");
    const key = `${spec.namespace}/${req.id}`;

    if (byKey.has(key)) {
      continue;
    }

    const intervals = intervalsFor(req);
    const domainOcc = occupiedByDomain.get(domain) ?? new Set<number>();
    const chosen = pickSmallestFree(intervals, domainOcc);
    if (chosen === null) {
      throw new HmdError({
        exit: 2,
        code: "ID_RANGE_EXHAUSTED",
        stage: "id-allocator",
        message: `No free numeric ID available for "${key}" in domain "${domain}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: intervals.map((r) => [r.minId, r.maxId]),
        observed: { domain, occupiedCount: domainOcc.size },
        retryable: false,
      });
    }

    if (!isInIntervals(chosen, intervals)) {
      throw new HmdError({
        exit: 2,
        code: "ID_OUT_OF_RANGE",
        stage: "id-allocator",
        message: `Allocated ID ${chosen} outside allowed range for "${key}".`,
        path: req.originPointer,
        span: null,
        profile: null,
        expected: intervals.map((r) => [r.minId, r.maxId]),
        observed: chosen,
        retryable: false,
      });
    }

    domainOcc.add(chosen);
    occupiedByDomain.set(domain, domainOcc);
    const entry = buildEntry(req, chosen);
    byKey.set(key, entry);
    ids.set(key, chosen);
    delta.push(entry);
  }

  // 5. Emit sorted ledger entries (namespace, id)
  const merged = [...existingEntries, ...delta].sort((a, b) => {
    if (a.namespace !== b.namespace) return compareAscii(a.namespace, b.namespace);
    return compareAscii(a.id, b.id);
  });

  const ledger: Ledger = {
    schemaVersion: 1,
    allocationId: i.ledger.allocationId,
    profileId: i.ledger.profileId,
    dialectId: i.ledger.dialectId,
    evidenceMode: i.ledger.evidenceMode,
    entries: merged,
  };

  return {
    ledger,
    delta,
    ids,
  };
}

export function allocate(i: Inputs): Allocation {
  const requests = extractRequestsFromBlueprint(i);
  return allocateRequests(i, requests);
}
