#!/usr/bin/env node
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { HmdError } from "../core/errors.ts";
import type { Output, Problem, Request } from "../core/types.ts";
import { parseArgs } from "./argv.ts";
import { dispatch } from "./commands/index.ts";
import { serialize } from "./envelope.ts";
import { project } from "./projection.ts";

function fallbackRequest(argv: readonly string[]): Request {
  const flags = new Map<string, string[]>();
  let wire: "agent" | "scaffold" = "agent";
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i]!;
    if (raw === "--") break;
    if (raw === "--pretty" || raw === "--pretty=true") {
      flags.set("pretty", ["true"]);
    } else if (raw === "--pretty=false") {
      flags.set("pretty", ["false"]);
    } else if (raw === "--compact" || raw === "--compact=true") {
      flags.set("compact", ["true"]);
    } else if (raw === "--compact=false") {
      flags.set("compact", ["false"]);
    } else if (raw === "--dry-run" || raw === "--dry-run=true") {
      flags.set("dry-run", ["true"]);
    } else if (raw === "--dry-run=false") {
      flags.set("dry-run", ["false"]);
    } else if (raw === "--dialect") {
      const next = argv[i + 1];
      if (next === "agent" || next === "scaffold") {
        wire = next;
        i++;
      }
    } else if (raw.startsWith("--dialect=")) {
      const val = raw.slice("--dialect=".length);
      if (val === "agent" || val === "scaffold") {
        wire = val;
      }
    }
  }
  return { verb: "unknown", args: [], flags, wire };
}

function toProblem(err: unknown, stage: string): Problem {
  if (err instanceof HmdError) {
    return err.problem;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return {
    exit: 1,
    code: "INTERNAL_ERROR",
    stage,
    message: msg,
    path: null,
    span: null,
    profile: null,
    expected: null,
    observed: null,
    retryable: false,
  };
}

export async function run(
  argv: readonly string[],
  signal: AbortSignal,
): Promise<Output> {
  let req: Request;
  try {
    req = parseArgs(argv);
  } catch (err) {
    return serialize(fallbackRequest(argv), toProblem(err, "argv"));
  }

  try {
    const reply = await dispatch(req, signal);
    const projected = project(req, reply);
    return serialize(req, projected);
  } catch (err) {
    return serialize(req, toProblem(err, req.verb));
  }
}

const isDirectExec = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(entry).toLowerCase();
  } catch {
    return false;
  }
})();

if (isDirectExec) {
  const ac = new AbortController();
  const out = await run(process.argv.slice(2), ac.signal);
  if (out.stdout.length > 0) {
    process.stdout.write(out.stdout);
  }
  if (out.stderr.length > 0) {
    process.stderr.write(out.stderr);
  }
  process.exitCode = out.exit;
}
