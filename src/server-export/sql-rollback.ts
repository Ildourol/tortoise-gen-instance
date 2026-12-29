import { HmdError } from "../core/errors.ts";
import {
  actionKeyDigest,
  sqlCommentToken,
  sqlHeaderComments,
  sqlIdent,
  sqlLiteral,
} from "./sql-forward.ts";
import type { SqlPlan } from "./sql-forward.ts";

export function renderRollbackSql(plan: SqlPlan): string {
  const lines: string[] = [
    ...sqlHeaderComments("rollback", plan),
    "",
    "-- InnoDB storage engine is required for transactional rollback atomicity.",
    "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;",
    "START TRANSACTION;",
    "",
  ];

  // Reverse the exact frozen forward action list (never re-sort independently)
  const reversed = [...plan.actions].reverse();
  for (const action of reversed) {
    const keyHash = actionKeyDigest(action);
    lines.push(
      `-- action ${action.ordinal}: ${sqlCommentToken(action.table)} ${sqlCommentToken(action.symbol)} ${keyHash}`,
    );
    if (action.table === "game_tele") {
      lines.push(
        "-- PK note: game_tele rollback matches key name and full <=> column image (no reliance on auto_increment id).",
      );
    }
    const tableSql = sqlIdent(action.table);
    const whereParts: string[] = [];

    for (const k of Object.keys(action.key)) {
      whereParts.push(`${sqlIdent(k)} = ${sqlLiteral(action.key[k]!)}`);
    }
    for (const c of Object.keys(action.after)) {
      if (!(c in action.key)) {
        whereParts.push(`${sqlIdent(c)} <=> ${sqlLiteral(action.after[c]!)}`);
      }
    }

    if (action.ownershipClass === "bundle-owned-new") {
      lines.push(`DELETE FROM ${tableSql} WHERE ${whereParts.join(" AND ")};`);
    } else if (action.before !== null) {
      const setList = Object.keys(action.before)
        .map((c) => `${sqlIdent(c)} = ${sqlLiteral(action.before![c]!)}`)
        .join(", ");
      lines.push(
        `UPDATE ${tableSql} SET ${setList} WHERE ${whereParts.join(" AND ")};`,
      );
    } else {
      throw new HmdError({
        exit: 2,
        code: "SQL_MISSING_BEFORE_IMAGE",
        stage: "sql-rollback",
        message: `Rollback action "${action.table}:${action.symbol}" (${action.ownershipClass}) is missing required before-image.`,
        path: action.originPointer,
        span: null,
        profile: null,
        expected: "non-null before record for non-insert rollback",
        observed: null,
        retryable: false,
      });
    }
    lines.push("");
  }

  lines.push("COMMIT;");
  return lines.join("\n") + "\n";
}
