import { canonical, sha256 } from "../core/hash.ts";
import type {
  J,
  Member,
  Path,
  Scene,
  ServerSet,
  Verified,
} from "../core/types.ts";
import { generateCppModule } from "./cpp-module.ts";
import { buildSqlPlan, renderForwardSql } from "./sql-forward.ts";
import { renderRollbackSql } from "./sql-rollback.ts";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function generate(s: Scene): ServerSet {
  const plan = buildSqlPlan(s);
  const forwardSql = renderForwardSql(plan);
  const rollbackSql = renderRollbackSql(plan);
  const forwardBytes = utf8Encoder.encode(forwardSql);
  const rollbackBytes = utf8Encoder.encode(rollbackSql);
  const ownershipBytes = canonical(plan.ownership as unknown as J);
  const cppMembers = generateCppModule(s);

  const forwardPath = `server/sql/${plan.pairId}.forward.sql` as Path;
  const rollbackPath = `server/sql/${plan.pairId}.rollback.sql` as Path;
  const ownershipPath = `server/ownership/${plan.ownershipRef}.json` as Path;

  const members: Member[] = [
    {
      path: ownershipPath,
      bytes: ownershipBytes,
      sha256: sha256(ownershipBytes),
      byteCount: ownershipBytes.byteLength,
      role: "server-ownership",
      logicalPath: null,
      pairId: null,
    },
    {
      path: forwardPath,
      bytes: forwardBytes,
      sha256: sha256(forwardBytes),
      byteCount: forwardBytes.byteLength,
      role: "server-forward-sql",
      logicalPath: null,
      pairId: plan.pairId,
    },
    {
      path: rollbackPath,
      bytes: rollbackBytes,
      sha256: sha256(rollbackBytes),
      byteCount: rollbackBytes.byteLength,
      role: "server-rollback-sql",
      logicalPath: null,
      pairId: plan.pairId,
    },
    ...cppMembers,
  ].sort((a, b) => compareAscii(a.path, b.path));

  const pairs = [
    {
      id: plan.pairId,
      forwardPath,
      rollbackPath,
      dialectId: plan.dialectId,
      serverSchemaSha256: plan.serverSchemaSha256,
      serverFingerprintSha256: plan.serverFingerprintSha256,
      ownershipRef: plan.ownershipRef,
      ownershipPath,
    },
  ];

  return {
    members,
    pairs,
    ownership: plan.ownership,
  };
}

const ACTION_LINE_RE = /^-- action (\d+): ([A-Za-z0-9_.:/-]+) ([A-Za-z0-9_.:/-]+) ([0-9a-f]{16})$/;

type ParsedAction = {
  readonly ordinal: number;
  readonly table: string;
  readonly symbol: string;
  readonly keyHash: string;
};

function parseActions(text: string): ParsedAction[] {
  const out: ParsedAction[] = [];
  for (const line of text.split("\n")) {
    const m = ACTION_LINE_RE.exec(line);
    if (m) {
      out.push({
        ordinal: Number(m[1]),
        table: m[2]!,
        symbol: m[3]!,
        keyHash: m[4]!,
      });
    }
  }
  return out;
}

function parseHeader(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (!line.startsWith("-- ")) break;
    const colon = line.indexOf(": ");
    if (colon > 3) {
      map.set(line.slice(3, colon), line.slice(colon + 2));
    }
  }
  return map;
}

const FORBIDDEN_DDL_RE = /(?:^|[\s;])(?:DROP|TRUNCATE|ALTER)\b/i;

function parseSqlStatements(text: string): readonly string[] {
  const stmts: string[] = [];
  let buf = "";
  let inSingle = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        if (next === "'") {
          // ANSI doubled quote — stay inside string literal
          i++;
        } else {
          inSingle = false;
        }
      }
      // Replace literal contents with placeholder space so DDL/operator checks ignore string data
      continue;
    }
    if (inBacktick) {
      buf += ch;
      if (ch === "`") {
        if (next === "`") {
          buf += next;
          i++;
        } else {
          inBacktick = false;
        }
      }
      continue;
    }

    if (ch === "-" && next === "-") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      buf += "''";
      continue;
    }
    if (ch === "`") {
      inBacktick = true;
      buf += ch;
      continue;
    }
    if (ch === ";") {
      const trimmed = buf.trim();
      if (trimmed.length > 0) {
        stmts.push(trimmed);
      }
      buf = "";
      continue;
    }
    buf += ch;
  }

  const tail = buf.trim();
  if (tail.length > 0) {
    stmts.push(tail);
  }
  return stmts;
}

function validateSqlBody(
  direction: "forward" | "rollback",
  stmts: readonly string[],
  expectedActionCount: number,
  prerequisites: string[],
): void {
  const hasStart = stmts.some((s) => /^START\s+TRANSACTION$/i.test(s));
  const hasCommit = stmts.some((s) => /^COMMIT$/i.test(s));
  if (!hasStart || !hasCommit) {
    prerequisites.push(`missing-transaction:${direction}`);
  }

  let dmlCount = 0;
  for (const stmt of stmts) {
    if (FORBIDDEN_DDL_RE.test(stmt)) {
      if (!prerequisites.includes(`forbidden-ddl:${direction}`)) {
        prerequisites.push(`forbidden-ddl:${direction}`);
      }
    }
    if (/^(?:INSERT|UPDATE|DELETE)\b/i.test(stmt)) {
      dmlCount++;
      if (direction === "rollback" && /^DELETE\b/i.test(stmt) && !stmt.includes("<=>")) {
        if (!prerequisites.includes("rollback-delete-missing-null-safe-predicate")) {
          prerequisites.push("rollback-delete-missing-null-safe-predicate");
        }
      }
    }
  }

  if (dmlCount !== expectedActionCount) {
    prerequisites.push(`${direction}-statement-count-mismatch`);
  }
}

export function checkPairs(
  v: Verified,
  pair: string | null,
): readonly {
  readonly id: string;
  readonly inverseCount: number;
  readonly markers: boolean;
  readonly prerequisites: readonly string[];
}[] {
  const byPath = new Map<string, Member>();
  for (const m of v.members) {
    byPath.set(m.path, m);
  }

  const results: {
    id: string;
    inverseCount: number;
    markers: boolean;
    prerequisites: string[];
  }[] = [];

  for (const p of v.manifest.rollbackPairs) {
    if (pair !== null && p.id !== pair) continue;

    const prerequisites: string[] = [];
    const fwd = byPath.get(p.forwardPath);
    const rev = byPath.get(p.rollbackPath);

    if (!fwd) prerequisites.push(`missing:${p.forwardPath}`);
    if (!rev) prerequisites.push(`missing:${p.rollbackPath}`);

    if ("ownershipPath" in p && typeof p.ownershipPath === "string") {
      if (!byPath.has(p.ownershipPath)) {
        prerequisites.push(`missing:${p.ownershipPath}`);
      }
    }

    if (!fwd || !rev) {
      results.push({ id: p.id, inverseCount: 0, markers: false, prerequisites });
      continue;
    }

    const fwdText = utf8Decoder.decode(fwd.bytes);
    const revText = utf8Decoder.decode(rev.bytes);
    const fwdHdr = parseHeader(fwdText);
    const revHdr = parseHeader(revText);

    const schemaOk =
      p.serverSchemaSha256 === undefined ||
      (fwdHdr.get("serverSchemaSha256") === p.serverSchemaSha256 &&
        revHdr.get("serverSchemaSha256") === p.serverSchemaSha256);

    const markers =
      fwdHdr.get("direction") === "forward" &&
      revHdr.get("direction") === "rollback" &&
      fwdHdr.get("pairId") === p.id &&
      revHdr.get("pairId") === p.id &&
      fwdHdr.get("ownershipRef") === p.ownershipRef &&
      revHdr.get("ownershipRef") === p.ownershipRef &&
      fwdHdr.get("dialectId") === p.dialectId &&
      revHdr.get("dialectId") === p.dialectId &&
      schemaOk;

    if (!markers) {
      prerequisites.push("header-marker-mismatch");
    }

    const fwdActions = parseActions(fwdText);
    const revActions = parseActions(revText);
    const fwdStmts = parseSqlStatements(fwdText);
    const revStmts = parseSqlStatements(revText);

    validateSqlBody("forward", fwdStmts, fwdActions.length, prerequisites);
    validateSqlBody("rollback", revStmts, revActions.length, prerequisites);

    let inverseCount = 0;

    if (fwdActions.length === revActions.length) {
      let exactReverse = true;
      for (let i = 0; i < fwdActions.length; i++) {
        const fa = fwdActions[i]!;
        const ra = revActions[revActions.length - 1 - i]!;
        if (
          fa.ordinal === ra.ordinal &&
          fa.table === ra.table &&
          fa.symbol === ra.symbol &&
          fa.keyHash === ra.keyHash
        ) {
          inverseCount++;
        } else {
          exactReverse = false;
        }
      }
      if (!exactReverse) {
        prerequisites.push("rollback-order-mismatch");
      }
    } else {
      prerequisites.push("action-count-mismatch");
    }

    results.push({
      id: p.id,
      inverseCount,
      markers,
      prerequisites,
    });
  }

  return results;
}
