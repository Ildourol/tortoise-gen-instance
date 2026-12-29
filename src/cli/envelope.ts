import type { AgentWireDoc, Exit, J, Output, Problem, Reply, Request } from "../core/types.ts";
import { getProjectionMeta } from "./projection.ts";

const TOOL_VERSION = "0.1.0";

function isProblem(r: Reply | Problem): r is Problem {
  return "exit" in r && "code" in r && "stage" in r;
}

function formatJson(value: unknown, pretty: boolean): string {
  return (pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value)) + "\n";
}

function safeMessage(msg: string, maxLen: number): string {
  return msg.length <= maxLen ? msg : msg.slice(0, maxLen - 3) + "...";
}

export function serialize(q: Request, r: Reply | Problem): Output {
  const wantPretty = q.flags.get("pretty")?.at(-1) === "true";
  const wantCompact = q.flags.get("compact")?.at(-1) === "true";
  const pretty = wantPretty && !wantCompact;
  const dryRun = q.flags.get("dry-run")?.at(-1) === "true";

  if (isProblem(r)) {
    const exit: Exit = r.exit;
    if (q.wire === "scaffold") {
      const scaffoldErr = {
        schema_version: "1",
        ok: false,
        command: q.verb,
        error: {
          code: r.code,
          message: safeMessage(r.message, 1024),
          stage: r.stage,
          path: r.path,
        },
      };
      return {
        exit,
        stdout: formatJson(scaffoldErr, pretty),
        stderr: "",
      };
    }

    const details: Record<string, J> = {
      exit: r.exit,
      stage: r.stage,
      path: r.path,
      expected: r.expected,
      observed: r.observed,
      retryable: r.retryable,
    };
    const doc: AgentWireDoc = {
      provider: "hmd",
      schema_version: "1",
      ok: false,
      command: q.verb,
      data: {},
      error: {
        code: r.code,
        message: safeMessage(r.message, 1024),
        details,
      },
      warnings: [],
      meta: {
        dialect: "agent",
        kind: "error",
        query: null,
        provenance: {
          fields_missing: [],
          compacted_paths: [],
          projected: false,
          toolVersion: TOOL_VERSION,
        },
        dryRun,
      },
    };
    return {
      exit,
      stdout: formatJson(doc, pretty),
      stderr: "",
    };
  }

  if (q.wire === "scaffold") {
    const scaffoldOk = {
      schema_version: "1",
      ok: true,
      command: q.verb,
      data: r.data,
      warnings: r.warnings,
    };
    return {
      exit: 0,
      stdout: formatJson(scaffoldOk, pretty),
      stderr: "",
    };
  }

  const projMeta = getProjectionMeta(r);
  const queryFields = q.flags.get("fields");
  const queryObj: Record<string, J> | null = queryFields
    ? { fields: queryFields.join(",") }
    : null;

  const doc: AgentWireDoc = {
    provider: "hmd",
    schema_version: "1",
    ok: true,
    command: q.verb,
    data: r.data,
    error: null,
    warnings: r.warnings.map((w) => ({
      code: w.code,
      message: safeMessage(w.message, 512),
      ...(w.instancePath !== undefined ? { instancePath: w.instancePath } : {}),
    })),
    meta: {
      dialect: "agent",
      kind: r.kind,
      query: queryObj,
      provenance: {
        fields_missing: projMeta.fields_missing,
        compacted_paths: projMeta.compacted_paths,
        projected: projMeta.projected,
        toolVersion: TOOL_VERSION,
      },
      dryRun,
    },
  };

  return {
    exit: 0,
    stdout: formatJson(doc, pretty),
    stderr: "",
  };
}
