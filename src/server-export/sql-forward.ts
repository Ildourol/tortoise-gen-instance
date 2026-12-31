import { HmdError } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type {
  EvidenceMode,
  J,
  OwnershipDoc,
  Scene,
  Sha,
} from "../core/types.ts";

export const SQL_FORMAT_REVISION = "hmd-sql-pair-1";
export const EMITTER_REVISION = "hmd-server-export-1";

export type DialectTag = "vmangos-1.12.1" | "turtle-1.18.1" | "vmangos-unverified";

export const DIALECT_TAG_TO_ID: Readonly<Record<DialectTag, string>> = {
  "vmangos-1.12.1": "vmangos-1-12-1",
  "turtle-1.18.1": "turtle-1-18-1",
  "vmangos-unverified": "vmangos-unverified",
};

export const TABLE_ORDER_RANK: Readonly<Record<string, number>> = {
  item_template: 10,
  creature_template: 20,
  gameobject_template: 30,
  reference_loot_template: 40,
  creature_loot_template: 50,
  gameobject_loot_template: 60,
  instance_template: 70,
  areatrigger_teleport: 80,
  game_tele: 90,
  creature: 100,
  creature_movement: 110,
  creature_addon: 120,
  gameobject: 130,
  quest_template: 140,
};

export type SqlAction = OwnershipDoc["actions"][number];

export type SqlPlan = {
  readonly pairId: string;
  readonly ownershipRef: string;
  readonly ownershipSha256: Sha;
  readonly ownership: OwnershipDoc;
  readonly allocationSha256: Sha;
  readonly subjectSha256: Sha;
  readonly dialectTag: DialectTag;
  readonly dialectId: string;
  readonly serverSchemaSha256: Sha;
  readonly serverFingerprintSha256: Sha;
  readonly evidenceMode: EvidenceMode;
  readonly actions: readonly SqlAction[];
  readonly references: OwnershipDoc["references"];
  readonly inboundChecks: OwnershipDoc["inboundChecks"];
};

const IDENT_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const COMMENT_TOKEN_RE = /^[A-Za-z0-9_.:/-]{1,128}$/;

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sqlIdent(name: string): string {
  if (!IDENT_RE.test(name)) {
    throw new HmdError({
      exit: 2,
      code: "SQL_INVALID_IDENTIFIER",
      stage: "sql-forward",
      message: `Invalid SQL identifier "${name}".`,
      path: name,
      span: null,
      profile: null,
      expected: "^[A-Za-z][A-Za-z0-9_]{0,63}$",
      observed: name,
      retryable: false,
    });
  }
  return `\`${name}\``;
}

export function sqlCommentToken(value: string): string {
  if (!COMMENT_TOKEN_RE.test(value)) {
    throw new HmdError({
      exit: 2,
      code: "SQL_INVALID_COMMENT_TOKEN",
      stage: "sql-forward",
      message: `Unsafe SQL comment token rejected: "${value}".`,
      path: null,
      span: null,
      profile: null,
      expected: "^[A-Za-z0-9_.:/-]{1,128}$",
      observed: value,
      retryable: false,
    });
  }
  return value;
}

export function sqlLiteral(v: J): string {
  if (v === null) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) {
      throw new HmdError({
        exit: 2,
        code: "SQL_NONFINITE_NUMBER",
        stage: "sql-forward",
        message: `Nonfinite number cannot be serialized to SQL: ${String(v)}.`,
        path: null,
        span: null,
        profile: null,
        expected: "finite number",
        observed: String(v),
        retryable: false,
      });
    }
    return Object.is(v, -0) ? "0" : String(v);
  }
  if (typeof v === "string") {
    if (v.includes("\0")) {
      throw new HmdError({
        exit: 2,
        code: "SQL_NUL_BYTE",
        stage: "sql-forward",
        message: "NUL byte rejected in SQL string literal.",
        path: null,
        span: null,
        profile: null,
        expected: "string without NUL",
        observed: v.length,
        retryable: false,
      });
    }
    let out = "'";
    for (let i = 0; i < v.length; i++) {
      const ch = v[i]!;
      switch (ch) {
        case "'":
          out += "''";
          break;
        case "\n":
          out += "\\n";
          break;
        case "\r":
          out += "\\r";
          break;
        case "\t":
          out += "\\t";
          break;
        case "\x1a":
          out += "\\Z";
          break;
        default:
          out += ch;
          break;
      }
    }
    out += "'";
    return out;
  }
  throw new HmdError({
    exit: 2,
    code: "SQL_UNSUPPORTED_LITERAL",
    stage: "sql-forward",
    message: "Unsupported compound value in SQL literal.",
    path: null,
    span: null,
    profile: null,
    expected: "null | boolean | number | string",
    observed: typeof v,
    retryable: false,
  });
}

export function sqlHeaderComments(
  direction: "forward" | "rollback",
  plan: SqlPlan,
): string[] {
  return [
    `-- format-revision: ${sqlCommentToken(SQL_FORMAT_REVISION)}`,
    `-- direction: ${direction}`,
    `-- pairId: ${sqlCommentToken(plan.pairId)}`,
    `-- dialectTag: ${sqlCommentToken(plan.dialectTag)}`,
    `-- dialectId: ${sqlCommentToken(plan.dialectId)}`,
    `-- serverSchemaSha256: ${sqlCommentToken(plan.serverSchemaSha256)}`,
    `-- serverFingerprintSha256: ${sqlCommentToken(plan.serverFingerprintSha256)}`,
    `-- ownershipRef: ${sqlCommentToken(plan.ownershipRef)}`,
    `-- ownershipSha256: ${sqlCommentToken(plan.ownershipSha256)}`,
    `-- allocationSha256: ${sqlCommentToken(plan.allocationSha256)}`,
    `-- isolation: serializable-transaction-required`,
    `-- sql-mode: NO_BACKSLASH_ESCAPES`,
    `-- storage-engine: InnoDB-required-for-rollback-atomicity`,
    `-- evidenceMode: ${sqlCommentToken(plan.evidenceMode)}`,
  ];
}

export function actionKeyDigest(action: SqlAction): string {
  return sha256(canonical(action.key as J)).slice(0, 16);
}

function compareKeys(a: Readonly<Record<string, J>>, b: Readonly<Record<string, J>>): number {
  const ak = Object.keys(a).sort(compareAscii);
  const bk = Object.keys(b).sort(compareAscii);
  const n = Math.min(ak.length, bk.length);
  for (let i = 0; i < n; i++) {
    const k = ak[i]!;
    const otherK = bk[i]!;
    if (k !== otherK) return compareAscii(k, otherK);
    const av = a[k]!;
    const bv = b[k]!;
    if (typeof av === "number" && typeof bv === "number") {
      if (av !== bv) return av - bv;
    } else {
      const as = String(av);
      const bs = String(bv);
      if (as !== bs) return compareAscii(as, bs);
    }
  }
  return ak.length - bk.length;
}

type RawRow = Omit<SqlAction, "ordinal">;

export function orderActionsKahn(rawRows: readonly RawRow[]): readonly SqlAction[] {
  const bySymbol = new Map<string, number>();
  for (let i = 0; i < rawRows.length; i++) {
    const sym = `${rawRows[i]!.table}:${rawRows[i]!.symbol}`;
    if (bySymbol.has(sym)) {
      throw new HmdError({
        exit: 2,
        code: "SQL_DUPLICATE_ACTION",
        stage: "sql-forward",
        message: `Duplicate SQL action symbol "${sym}".`,
        path: rawRows[i]!.originPointer,
        span: null,
        profile: null,
        expected: "unique table:symbol",
        observed: sym,
        retryable: false,
      });
    }
    bySymbol.set(sym, i);
  }

  const indegree = new Array<number>(rawRows.length).fill(0);
  const dependents: number[][] = rawRows.map(() => []);

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i]!;
    for (const dep of row.dependencies) {
      const depIdx = bySymbol.get(dep);
      if (depIdx === undefined) {
        continue;
      }
      dependents[depIdx]!.push(i);
      indegree[i] = indegree[i]! + 1;
    }
  }

  const compareIdx = (ia: number, ib: number): number => {
    const a = rawRows[ia]!;
    const b = rawRows[ib]!;
    const ra = TABLE_ORDER_RANK[a.table] ?? 999;
    const rb = TABLE_ORDER_RANK[b.table] ?? 999;
    if (ra !== rb) return ra - rb;
    if (a.table !== b.table) return compareAscii(a.table, b.table);
    const kc = compareKeys(a.key, b.key);
    if (kc !== 0) return kc;
    return compareAscii(a.symbol, b.symbol);
  };

  const ready: number[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    if (indegree[i] === 0) ready.push(i);
  }

  const ordered: SqlAction[] = [];
  while (ready.length > 0) {
    ready.sort(compareIdx);
    const idx = ready.shift()!;
    const r = rawRows[idx]!;
    ordered.push({
      ordinal: ordered.length,
      table: r.table,
      symbol: r.symbol,
      ownershipClass: r.ownershipClass,
      key: r.key,
      before: r.before,
      after: r.after,
      dependencies: [...r.dependencies].sort(compareAscii),
      originPointer: r.originPointer,
    });
    for (const nextIdx of dependents[idx]!) {
      indegree[nextIdx] = indegree[nextIdx]! - 1;
      if (indegree[nextIdx] === 0) {
        ready.push(nextIdx);
      }
    }
  }

  if (ordered.length !== rawRows.length) {
    throw new HmdError({
      exit: 2,
      code: "SQL_DEPENDENCY_CYCLE",
      stage: "sql-forward",
      message: "Cyclic dependency detected in SQL row graph.",
      path: null,
      span: null,
      profile: null,
      expected: "acyclic DAG",
      observed: { total: rawRows.length, ordered: ordered.length },
      retryable: false,
    });
  }

  return ordered;
}

function readNum(obj: Readonly<Record<string, J>>, key: string, fallback: number): number {
  const v = obj[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function readStr(obj: Readonly<Record<string, J>>, key: string, fallback: string): string {
  const v = obj[key];
  return typeof v === "string" ? v : fallback;
}

function isRecord(v: J | undefined): v is Readonly<Record<string, J>> {
  return v !== undefined && v !== null && typeof v === "object" && !Array.isArray(v);
}

type Coord = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly orientation: number;
};

function readOrientation(obj: Readonly<Record<string, J>>, fallback: number): number {
  if (typeof obj["orientation"] === "number" && Number.isFinite(obj["orientation"])) {
    return obj["orientation"];
  }
  if (typeof obj["yaw"] === "number" && Number.isFinite(obj["yaw"])) {
    return obj["yaw"];
  }
  if (typeof obj["yawRad"] === "number" && Number.isFinite(obj["yawRad"])) {
    return obj["yawRad"];
  }
  if (typeof obj["yawDeg"] === "number" && Number.isFinite(obj["yawDeg"])) {
    return (obj["yawDeg"] * Math.PI) / 180;
  }
  return fallback;
}

function tryReadCoordObj(obj: Readonly<Record<string, J>>, fallbackOrientation = 0): Coord | null {
  const hasX = typeof obj["x"] === "number" && Number.isFinite(obj["x"]);
  const hasY = typeof obj["y"] === "number" && Number.isFinite(obj["y"]);
  const hasZ = typeof obj["z"] === "number" && Number.isFinite(obj["z"]);
  if (hasX || hasY || hasZ) {
    return {
      x: hasX ? (obj["x"] as number) : 0,
      y: hasY ? (obj["y"] as number) : 0,
      z: hasZ ? (obj["z"] as number) : 0,
      orientation: readOrientation(obj, fallbackOrientation),
    };
  }
  return null;
}

function extractCoord(
  candidates: readonly (Readonly<Record<string, J>> | undefined)[],
  fallback: Coord,
): Coord {
  for (const cand of candidates) {
    if (!cand) continue;
    const baseOri = readOrientation(cand, fallback.orientation);
    const direct = tryReadCoordObj(cand, baseOri);
    if (direct) return direct;
    for (const key of ["position", "anchor", "location", "target", "targetPosition"]) {
      const nested = cand[key];
      if (isRecord(nested)) {
        const c = tryReadCoordObj(nested, readOrientation(nested, baseOri));
        if (c) return c;
      }
    }
  }
  return fallback;
}

const SCRIPT_SLUG_RE = /^[a-z][a-z0-9]{0,39}$/;

export function scriptSlug(raw: string, fallback: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `${fallback}${cleaned}`;
  const slug = prefixed.slice(0, 40);
  if (!SCRIPT_SLUG_RE.test(slug)) {
    throw new HmdError({
      exit: 2,
      code: "SQL_INVALID_SLUG",
      stage: "sql-forward",
      message: `Cannot derive a valid script slug from "${raw}".`,
      path: null,
      span: null,
      profile: null,
      expected: "^[a-z][a-z0-9]{0,39}$",
      observed: raw,
      retryable: false,
    });
  }
  return slug;
}

function lookupId(
  ids: ReadonlyMap<string, number>,
  namespace: string,
  symbol: string,
  originPointer: string,
): number {
  const norm = symbol
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const exact = ids.get(`${namespace}/${symbol}`);
  if (exact !== undefined) return exact;
  const normalized = ids.get(`${namespace}/${norm}`);
  if (normalized !== undefined) return normalized;
  const prefixed = /^[a-z]/.test(norm) ? null : `id-${norm || "item"}`;
  if (prefixed !== null) {
    const idPrefixed = ids.get(`${namespace}/${prefixed}`);
    if (idPrefixed !== undefined) return idPrefixed;
  }
  throw new HmdError({
    exit: 2,
    code: "ID_LEDGER_MISSING_SYMBOL",
    stage: "sql-forward",
    message: `Allocation ledger is missing required ID binding "${namespace}/${symbol}".`,
    path: originPointer,
    span: null,
    profile: null,
    expected: `allocated entry for ${namespace}/${norm}`,
    observed: null,
    retryable: false,
  });
}

function resolveDialect(s: Scene): { readonly dialectTag: DialectTag; readonly dialectId: string } {
  const server = s.input.server;
  if (server) {
    const expectedId = DIALECT_TAG_TO_ID[server.dialectTag];
    if (server.dialectId !== expectedId) {
      throw new HmdError({
        exit: 2,
        code: "SQL_DIALECT_MISMATCH",
        stage: "sql-forward",
        message: `Server dialectTag "${server.dialectTag}" does not match dialectId "${server.dialectId}".`,
        path: "server.dialectId",
        span: null,
        profile: null,
        expected: expectedId,
        observed: server.dialectId,
        retryable: false,
      });
    }
    return { dialectTag: server.dialectTag, dialectId: server.dialectId };
  }
  const ledgerDialect = s.allocation.ledger.dialectId;
  for (const [tag, id] of Object.entries(DIALECT_TAG_TO_ID) as [DialectTag, string][]) {
    if (id === ledgerDialect) {
      return { dialectTag: tag, dialectId: id };
    }
  }
  return { dialectTag: "vmangos-unverified", dialectId: "vmangos-unverified" };
}

export function buildSqlPlan(s: Scene): SqlPlan {
  const bp = s.input.blueprint;
  const ids = s.allocation.ids;
  const { dialectTag, dialectId } = resolveDialect(s);
  const evidenceMode = s.allocation.ledger.evidenceMode;
  const slug = scriptSlug(bp.projectId, "inst");

  const serverSchemaSha256 = (s.input.server?.serverSchemaSha256 ??
    sha256(canonical({ dialectId, schema: "synthetic-placeholder-v1" }))) as Sha;
  const serverFingerprintSha256 = (s.input.server?.serverFingerprintSha256 ??
    sha256(canonical({ dialectId, schema: serverSchemaSha256, mode: evidenceMode }))) as Sha;
  const allocationSha256 = sha256(canonical(s.allocation.ledger as unknown as J));
  const subjectSha256 = s.input.source.raw;

  const mapRawId = readStr(bp.map, "id", bp.projectId);
  const mapId = lookupId(ids, "map", mapRawId, "/map");
  const mapName = readStr(bp.map, "name", bp.projectId);
  const mapAnchor = extractCoord([bp.map], { x: 0, y: 0, z: 0, orientation: 0 });
  const instanceScript = `instance_${slug}`;

  // Index scene entity coordinates as fallback if a blueprint item omits inline coords
  const sceneCoordsById = new Map<string, Coord>();
  for (const ent of s.entities) {
    const [e, n, z] = ent.pose.anchor;
    const toNum = (q: readonly [bigint, bigint]): number =>
      q[1] === 0n ? 0 : Number(q[0]) / Number(q[1]);
    sceneCoordsById.set(ent.id, {
      x: toNum(e),
      y: toNum(n),
      z: toNum(z),
      orientation: toNum(ent.pose.yaw),
    });
  }

  const rawRows: RawRow[] = [];
  const references: OwnershipDoc["references"][number][] = [];
  const inboundChecks: OwnershipDoc["inboundChecks"][number][] = [];

  // 1. instance_template
  rawRows.push({
    table: "instance_template",
    symbol: mapRawId,
    ownershipClass: "bundle-owned-new",
    key: { map: mapId },
    before: null,
    after: {
      map: mapId,
      parent: readNum(bp.map, "parentMapId", 0),
      levelMin: readNum(bp.map, "levelMin", 60),
      levelMax: readNum(bp.map, "levelMax", 60),
      maxPlayers: readNum(bp.map, "maxPlayers", 5),
      reset_delay: readNum(bp.map, "resetDelaySec", 0),
      script_name: instanceScript,
    },
    dependencies: [],
    originPointer: "/map",
  });

  // 2. portals -> areatrigger_teleport & game_tele
  const firstEntranceCoord =
    bp.portals.length > 0
      ? extractCoord(
          [
            isRecord(bp.portals[0]!["destination"])
              ? (bp.portals[0]!["destination"] as Readonly<Record<string, J>>)
              : undefined,
            bp.portals[0],
          ],
          mapAnchor,
        )
      : mapAnchor;

  for (let i = 0; i < bp.portals.length; i++) {
    const p = bp.portals[i]!;
    const pId = readStr(p, "id", `portal-${i}`);
    const triggerId = lookupId(ids, "trigger", pId, `/portals/${i}`);
    const roleStr = readStr(p, "role", "").toLowerCase();
    const isExit = roleStr === "exit" || pId.toLowerCase().includes("exit");
    const destObj = isRecord(p["destination"]) ? p["destination"] : undefined;
    const exitDestObj = isRecord(p["exitDestination"]) ? p["exitDestination"] : undefined;
    const targetObj = isRecord(p["target"]) ? p["target"] : undefined;
    const returnObj = isRecord(p["returnPosition"]) ? p["returnPosition"] : undefined;
    const sourceObj = isRecord(p["source"]) ? p["source"] : undefined;

    const fallbackExitCoord: Coord = {
      x: firstEntranceCoord.x + 12,
      y: firstEntranceCoord.y,
      z: firstEntranceCoord.z,
      orientation: (firstEntranceCoord.orientation + Math.PI) % (2 * Math.PI),
    };
    const sceneCoord = sceneCoordsById.get(pId);
    const destCoord = isExit
      ? extractCoord(
          [exitDestObj, destObj, targetObj, returnObj, sourceObj, p, sceneCoord],
          fallbackExitCoord,
        )
      : extractCoord(
          [destObj, targetObj, p, sceneCoord],
          mapAnchor,
        );

    const targetMapId = isExit
      ? readNum(
          exitDestObj ?? destObj ?? targetObj ?? p,
          "targetMapId",
          readNum(exitDestObj ?? destObj ?? targetObj ?? p, "mapId", mapId),
        )
      : readNum(destObj ?? targetObj ?? p, "targetMapId", readNum(destObj ?? targetObj ?? p, "mapId", mapId));

    const defaultPortalName = isExit ? `${mapName} Exit` : `${mapName} Entrance`;
    const portalName = readStr(p, "name", defaultPortalName);
    const teleName = `hmd_${slug}_${scriptSlug(pId, `p${i}`)}`;

    rawRows.push({
      table: "areatrigger_teleport",
      symbol: pId,
      ownershipClass: "bundle-owned-new",
      key: { id: triggerId },
      before: null,
      after: {
        id: triggerId,
        name: portalName,
        required_level: readNum(p, "requiredLevel", 60),
        required_item: 0,
        required_quest_done: 0,
        target_map: targetMapId,
        target_position_x: destCoord.x,
        target_position_y: destCoord.y,
        target_position_z: destCoord.z,
        target_orientation: destCoord.orientation,
      },
      dependencies: [`instance_template:${mapRawId}`],
      originPointer: `/portals/${i}`,
    });

    rawRows.push({
      table: "game_tele",
      symbol: `${pId}-tele`,
      ownershipClass: "bundle-owned-new",
      key: { name: teleName },
      before: null,
      after: {
        ...(typeof p["teleId"] === "number" && Number.isSafeInteger(p["teleId"])
          ? { id: p["teleId"] }
          : {}),
        position_x: destCoord.x,
        position_y: destCoord.y,
        position_z: destCoord.z,
        orientation: destCoord.orientation,
        map: targetMapId,
        name: teleName,
      },
      dependencies: [`instance_template:${mapRawId}`],
      originPointer: `/portals/${i}`,
    });
  }

  // 3. Determine which loot tables are referenced by chests vs encounters
  const chestLootRefs = new Set<string>();
  for (const ch of bp.chests) {
    const ref = readStr(ch, "lootTableId", "");
    if (ref) chestLootRefs.add(ref);
  }
  const encounterLootRefs = new Set<string>();
  for (const enc of bp.encounters) {
    const ref = readStr(enc, "lootTableId", "");
    if (ref) encounterLootRefs.add(ref);
  }

  // 4. lootTables -> item_template, creature_loot_template, gameobject_loot_template
  const seenItems = new Set<string>();
  const lootSymbols = new Map<string, { readonly tables: readonly string[]; readonly symbol: string; readonly id: number }>();

  for (let i = 0; i < bp.lootTables.length; i++) {
    const lt = bp.lootTables[i]!;
    const ltId = readStr(lt, "id", `loot-${i}`);
    const explicitTable =
      typeof lt["targetTable"] === "string" && lt["targetTable"].length > 0
        ? lt["targetTable"]
        : null;
    const targetTables = new Set<string>();
    if (explicitTable === "gameobject_loot_template" || explicitTable === "creature_loot_template") {
      targetTables.add(explicitTable);
    }
    if (chestLootRefs.has(ltId)) {
      targetTables.add("gameobject_loot_template");
    }
    if (encounterLootRefs.has(ltId)) {
      targetTables.add("creature_loot_template");
    }
    if (targetTables.size === 0) {
      targetTables.add("creature_loot_template");
    }

    const lootId = lookupId(ids, "loot", ltId, `/lootTables/${i}`);
    const sortedTables = [...targetTables].sort(compareAscii);
    lootSymbols.set(ltId, { tables: sortedTables, symbol: ltId, id: lootId });

    const entries = lt["entries"];
    if (Array.isArray(entries)) {
      for (let j = 0; j < entries.length; j++) {
        const e = entries[j];
        if (!e || typeof e !== "object" || Array.isArray(e)) continue;
        const row = e as Readonly<Record<string, J>>;
        const itemRef = readStr(row, "itemId", readStr(row, "itemIdRef", `item-${i}-${j}`));
        const itemEntry = lookupId(ids, "item", itemRef, `/lootTables/${i}/entries/${j}`);

        if (!seenItems.has(itemRef)) {
          seenItems.add(itemRef);
          rawRows.push({
            table: "item_template",
            symbol: itemRef,
            ownershipClass: "bundle-owned-new",
            key: { entry: itemEntry },
            before: null,
            after: {
              entry: itemEntry,
              class: readNum(row, "itemClass", 0),
              subclass: readNum(row, "itemSubclass", 0),
              name: readStr(row, "itemName", itemRef),
              displayid: readNum(row, "displayId", 1),
              Quality: readNum(row, "quality", 2),
              maxcount: 0,
              stackable: 1,
            },
            dependencies: [],
            originPointer: `/lootTables/${i}/entries/${j}`,
          });
        }

        const chanceBps = readNum(row, "chanceBps", 10000);
        for (const tbl of sortedTables) {
          const symSuffix = sortedTables.length > 1 ? `${tbl}-${j}` : `${j}`;
          rawRows.push({
            table: tbl,
            symbol: `${ltId}-${symSuffix}`,
            ownershipClass: "bundle-owned-new",
            key: { entry: lootId, item: itemEntry },
            before: null,
            after: {
              entry: lootId,
              item: itemEntry,
              ChanceOrQuestChance: chanceBps / 100,
              groupid: readNum(row, "groupId", 0),
              mincountOrRef: readNum(row, "minCount", 1),
              maxcount: readNum(row, "maxCount", 1),
            },
            dependencies: [`item_template:${itemRef}`],
            originPointer: `/lootTables/${i}/entries/${j}`,
          });
        }
      }
    }
  }

  // 5. encounters -> creature_template, creature, creature_addon, creature_movement, quest_template
  for (let i = 0; i < bp.encounters.length; i++) {
    const enc = bp.encounters[i]!;
    const encId = readStr(enc, "id", `encounter-${i}`);
    const entry = lookupId(ids, "creature-template", encId, `/encounters/${i}`);
    const guid = lookupId(ids, "creature-spawn", `${encId}-spawn`, `/encounters/${i}`);
    const bossScript = `boss_${scriptSlug(encId, `b${i}`)}`;
    const bossNested = isRecord(enc["boss"]) ? enc["boss"] : undefined;
    const coord = extractCoord(
      [enc, bossNested, sceneCoordsById.get(encId)],
      mapAnchor,
    );
    const lootRef = readStr(enc, "lootTableId", "");
    const lootBinding = lootRef ? lootSymbols.get(lootRef) : undefined;
    if (lootRef && !lootBinding) {
      throw new HmdError({
        exit: 2,
        code: "SQL_DANGLING_LOOT_REF",
        stage: "sql-forward",
        message: `Encounter "${encId}" references undefined lootTableId "${lootRef}".`,
        path: `/encounters/${i}/lootTableId`,
        span: null,
        profile: null,
        expected: "defined lootTables entry",
        observed: lootRef,
        retryable: false,
      });
    }
    const role = readStr(enc, "role", "boss");
    const isBoss = role === "boss";
    const defaultRespawn = isBoss ? 86400 : 7200;
    const rawRespawn = readNum(enc, "respawnSec", 0);
    const respawnMin = rawRespawn > 0 ? rawRespawn : defaultRespawn;
    const respawnMax = readNum(enc, "respawnMaxSec", respawnMin) > 0
      ? Math.max(respawnMin, readNum(enc, "respawnMaxSec", respawnMin))
      : respawnMin;

    const scale = readNum(enc, "scale", isBoss ? 1.5 : 1.0);
    const mingold = readNum(enc, "mingold", readNum(enc, "minGold", 0));
    const maxgold = Math.max(
      mingold,
      readNum(enc, "maxgold", readNum(enc, "maxGold", mingold)),
    );
    const waypoints = enc["waypoints"];
    const validWaypoints = Array.isArray(waypoints)
      ? waypoints.filter(
          (wp): wp is Readonly<Record<string, J>> =>
            wp !== null && typeof wp === "object" && !Array.isArray(wp),
        )
      : [];

    rawRows.push({
      table: "creature_template",
      symbol: encId,
      ownershipClass: "bundle-owned-new",
      key: { entry },
      before: null,
      after: {
        entry,
        name: readStr(enc, "name", encId),
        subname: readStr(enc, "title", ""),
        modelid1: readNum(enc, "displayId", 1),
        minlevel: readNum(enc, "minLevel", 60),
        maxlevel: readNum(enc, "maxLevel", 60),
        faction: readNum(enc, "faction", 14),
        rank: isBoss ? 3 : 0,
        scale,
        mingold,
        maxgold,
        lootid: lootBinding ? lootBinding.id : 0,
        script_name: bossScript,
      },
      dependencies: [],
      originPointer: `/encounters/${i}`,
    });

    rawRows.push({
      table: "creature",
      symbol: `${encId}-spawn`,
      ownershipClass: "bundle-owned-new",
      key: { guid },
      before: null,
      after: {
        guid,
        id: entry,
        map: mapId,
        position_x: coord.x,
        position_y: coord.y,
        position_z: coord.z,
        orientation: coord.orientation,
        spawntimesecsmin: respawnMin,
        spawntimesecsmax: respawnMax,
        wander_distance: readNum(enc, "wanderDistance", 0),
        movement_type: validWaypoints.length > 0 ? 2 : 0,
      },
      dependencies: [`creature_template:${encId}`, `instance_template:${mapRawId}`],
      originPointer: `/encounters/${i}`,
    });

    rawRows.push({
      table: "creature_addon",
      symbol: `${encId}-addon`,
      ownershipClass: "bundle-owned-new",
      key: { guid },
      before: null,
      after: {
        guid,
        mount: 0,
        bytes1: 0,
        b2_0_sheath: 1,
        b2_1_flags: 0,
        emote: 0,
        moveflags: 0,
        auras: null,
      },
      dependencies: [`creature:${encId}-spawn`],
      originPointer: `/encounters/${i}`,
    });

    for (let pIdx = 0; pIdx < validWaypoints.length; pIdx++) {
      const w = validWaypoints[pIdx]!;
      const wpCoord = extractCoord([w], coord);
      rawRows.push({
        table: "creature_movement",
        symbol: `${encId}-wp-${pIdx + 1}`,
        ownershipClass: "bundle-owned-new",
        key: { id: guid, point: pIdx + 1 },
        before: null,
        after: {
          id: guid,
          point: pIdx + 1,
          position_x: wpCoord.x,
          position_y: wpCoord.y,
          position_z: wpCoord.z,
          waittime: readNum(w, "waitMs", 0),
          orientation: wpCoord.orientation,
        },
        dependencies: [`creature:${encId}-spawn`],
        originPointer: `/encounters/${i}/waypoints/${pIdx}`,
      });
    }

    const questRef = enc["questId"];
    if (typeof questRef === "string") {
      const questEntry = lookupId(ids, "quest", questRef, `/encounters/${i}/questId`);
      rawRows.push({
        table: "quest_template",
        symbol: questRef,
        ownershipClass: "bundle-owned-new",
        key: { entry: questEntry },
        before: null,
        after: {
          entry: questEntry,
          MinLevel: readNum(enc, "minLevel", 60),
          QuestLevel: readNum(enc, "maxLevel", 60),
          Title: readStr(enc, "questTitle", `Defeat ${readStr(enc, "name", encId)}`),
          ReqCreatureOrGOId1: entry,
          ReqCreatureOrGOCount1: 1,
        },
        dependencies: [`creature_template:${encId}`],
        originPointer: `/encounters/${i}/questId`,
      });
    }
  }

  // 6. chests -> gameobject_template, gameobject
  for (let i = 0; i < bp.chests.length; i++) {
    const ch = bp.chests[i]!;
    const chId = readStr(ch, "id", `chest-${i}`);
    const entry = lookupId(ids, "gameobject", chId, `/chests/${i}`);
    const guid = lookupId(ids, "gameobject-spawn", `${chId}-spawn`, `/chests/${i}`);
    const coord = extractCoord([ch, sceneCoordsById.get(chId)], mapAnchor);
    const lootRef = readStr(ch, "lootTableId", "");
    const lootBinding = lootRef ? lootSymbols.get(lootRef) : undefined;
    if (lootRef && !lootBinding) {
      throw new HmdError({
        exit: 2,
        code: "SQL_DANGLING_LOOT_REF",
        stage: "sql-forward",
        message: `Chest "${chId}" references undefined lootTableId "${lootRef}".`,
        path: `/chests/${i}/lootTableId`,
        span: null,
        profile: null,
        expected: "defined lootTables entry",
        observed: lootRef,
        retryable: false,
      });
    }
    const rawChestRespawn = readNum(ch, "respawnSec", 0);
    const chestRespawnMin = rawChestRespawn > 0 ? rawChestRespawn : 86400;
    const chestRespawnMax =
      readNum(ch, "respawnMaxSec", chestRespawnMin) > 0
        ? Math.max(chestRespawnMin, readNum(ch, "respawnMaxSec", chestRespawnMin))
        : chestRespawnMin;

    rawRows.push({
      table: "gameobject_template",
      symbol: chId,
      ownershipClass: "bundle-owned-new",
      key: { entry },
      before: null,
      after: {
        entry,
        type: 3,
        displayId: readNum(ch, "displayId", 1),
        name: readStr(ch, "name", chId),
        flags: 0,
        data1: lootBinding ? lootBinding.id : 0,
      },
      dependencies: [],
      originPointer: `/chests/${i}`,
    });

    rawRows.push({
      table: "gameobject",
      symbol: `${chId}-spawn`,
      ownershipClass: "bundle-owned-new",
      key: { guid },
      before: null,
      after: {
        guid,
        id: entry,
        map: mapId,
        position_x: coord.x,
        position_y: coord.y,
        position_z: coord.z,
        orientation: coord.orientation,
        rotation0: 0,
        rotation1: 0,
        rotation2: 0,
        rotation3: 1,
        spawntimesecsmin: chestRespawnMin,
        spawntimesecsmax: chestRespawnMax,
        state: 1,
      },
      dependencies: [`gameobject_template:${chId}`, `instance_template:${mapRawId}`],
      originPointer: `/chests/${i}`,
    });
  }

  inboundChecks.push({
    table: "instance_template",
    column: "map",
    expectedCount: 1,
  });

  const actions = orderActionsKahn(rawRows);
  const ownership: OwnershipDoc = {
    schemaVersion: 1,
    scope: `hmd:${bp.projectId}:map-${mapId}`,
    registryRevision: s.input.server?.registryRevision ?? "synthetic-rev-1",
    allocationSha256,
    baselineEvidenceId: evidenceMode === "synthetic" ? "synthetic-empty-baseline" : "local-capture",
    recoveryOwner: "operator-g3",
    actions,
    references,
    inboundChecks,
  };

  const ownershipSha256 = sha256(canonical(ownership as unknown as J));
  const ownershipRef = `owner-${ownershipSha256.slice(0, 56)}`;
  const pairPreimage: J = [
    SQL_FORMAT_REVISION,
    subjectSha256,
    dialectId,
    serverSchemaSha256,
    serverFingerprintSha256,
    ownershipSha256,
    EMITTER_REVISION,
  ];
  const pairId = `pair-${sha256(canonical(pairPreimage)).slice(0, 56)}`;

  return {
    pairId,
    ownershipRef,
    ownershipSha256,
    ownership,
    allocationSha256,
    subjectSha256,
    dialectTag,
    dialectId,
    serverSchemaSha256,
    serverFingerprintSha256,
    evidenceMode,
    actions,
    references,
    inboundChecks,
  };
}

export function renderForwardSql(plan: SqlPlan): string {
  const lines: string[] = [
    ...sqlHeaderComments("forward", plan),
    "",
    "-- InnoDB storage engine is required for transactional rollback atomicity.",
    "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;",
    "START TRANSACTION;",
    "",
  ];

  for (const action of plan.actions) {
    const keyHash = actionKeyDigest(action);
    lines.push(
      `-- action ${action.ordinal}: ${sqlCommentToken(action.table)} ${sqlCommentToken(action.symbol)} ${keyHash}`,
    );
    if (action.table === "game_tele") {
      lines.push(
        "-- PK note: game_tele.id is auto-assigned when omitted; rollback deletes by name and full <=> column image.",
      );
    }
    const tableSql = sqlIdent(action.table);
    const cols = Object.keys(action.after);

    if (action.ownershipClass === "bundle-owned-new") {
      const colList = cols.map(sqlIdent).join(", ");
      const valList = cols.map((c) => sqlLiteral(action.after[c]!)).join(", ");
      lines.push(`INSERT INTO ${tableSql} (${colList}) VALUES (${valList});`);
    } else {
      const setList = cols
        .map((c) => `${sqlIdent(c)} = ${sqlLiteral(action.after[c]!)}`)
        .join(", ");
      const whereParts: string[] = [];
      for (const k of Object.keys(action.key)) {
        whereParts.push(`${sqlIdent(k)} = ${sqlLiteral(action.key[k]!)}`);
      }
      if (action.before) {
        for (const c of Object.keys(action.before)) {
          whereParts.push(`${sqlIdent(c)} <=> ${sqlLiteral(action.before[c]!)}`);
        }
      }
      lines.push(
        `UPDATE ${tableSql} SET ${setList} WHERE ${whereParts.join(" AND ")};`,
      );
    }
    lines.push("");
  }

  lines.push("COMMIT;");
  return lines.join("\n") + "\n";
}
