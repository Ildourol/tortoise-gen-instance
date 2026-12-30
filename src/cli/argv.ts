import { HmdError } from "../core/errors.ts";
import type { Request } from "../core/types.ts";

const BOOLEAN_FLAGS = new Set([
  "pretty",
  "compact",
  "fields-strict",
  "dry-run",
  "help",
  "version",
]);

const VALUE_FLAGS = new Set([
  "fields",
  "profile",
  "dialect",
  "out",
  "cache-dir",
  "seed",
  "tier",
  "plan-sha256",
  "iterations",
  "evaluations",
  "receipt",
  "config",
  "approval",
  "run",
  "telemetry",
  "pair",
  "table",
  "limit",
  "offset",
  "backend",
  "revision",
  "mode",
  "plan",
  "fault",
  "baseline",
  "candidate",
  "level",
  "theme",
]);

const SINGLE_VERBS = new Set([
  "doctor",
  "schema",
  "init",
  "plan",
  "validate",
  "compile",
  "preview",
  "pack-mpq",
  "inspect-mpq",
  "optimize",
  "export",
  "help",
]);

const MULTI_VERBS: Readonly<Record<string, ReadonlySet<string>>> = {
  new: new Set(["world", "area", "instance"]),
  inspect: new Set(["adt", "wdt", "wdl", "dbc", "mpq", "blp", "wmo", "m2"]),
  rollback: new Set(["check"]),
  reference: new Set(["ingest", "analyze", "coverage"]),
  blueprint: new Set(["propose", "compare"]),
  encounter: new Set(["infer"]),
  patrol: new Set(["infer"]),
  creative: new Set(["enhance"]),
  workflow: new Set(["plan"]),
  playtest: new Set([
    "plan",
    "validate",
    "dry-run",
    "attach",
    "analyze",
    "doctor",
    "install",
    "build",
    "configure",
    "run",
    "status",
    "stop",
    "report",
    "compare",
  ]),
};

function failArg(code: string, message: string, observed: string | null = null): never {
  throw new HmdError({
    exit: 2,
    code,
    stage: "argv",
    message,
    path: null,
    span: null,
    profile: null,
    expected: "valid hmd CLI arguments",
    observed,
    retryable: false,
  });
}

function pushFlag(map: Map<string, string[]>, key: string, value: string): void {
  const existing = map.get(key);
  if (existing) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

export function parseArgs(argv: readonly string[]): Request {
  const flags = new Map<string, string[]>();
  const positionals: string[] = [];
  let endOfFlags = false;

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i]!;
    if (endOfFlags) {
      positionals.push(raw);
      continue;
    }
    if (raw === "--") {
      endOfFlags = true;
      continue;
    }
    if (raw === "-h") {
      pushFlag(flags, "help", "true");
      continue;
    }
    if (raw === "-v" || raw === "-V") {
      pushFlag(flags, "version", "true");
      continue;
    }
    if (raw.startsWith("--")) {
      const eq = raw.indexOf("=");
      const name = eq >= 0 ? raw.slice(2, eq) : raw.slice(2);
      const inlineVal = eq >= 0 ? raw.slice(eq + 1) : null;

      if (BOOLEAN_FLAGS.has(name)) {
        if (inlineVal !== null) {
          if (inlineVal !== "true" && inlineVal !== "false") {
            failArg("INVALID_FLAG_VALUE", `Boolean flag --${name} expects true or false.`, raw);
          }
          pushFlag(flags, name, inlineVal);
        } else {
          pushFlag(flags, name, "true");
        }
        continue;
      }

      if (VALUE_FLAGS.has(name)) {
        if (inlineVal !== null) {
          pushFlag(flags, name, inlineVal);
        } else {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith("--")) {
            failArg("MISSING_FLAG_VALUE", `Flag --${name} requires a value.`, raw);
          }
          pushFlag(flags, name, next);
          i++;
        }
        continue;
      }

      failArg("INVALID_FLAG", `Unknown flag: --${name}.`, raw);
    }

    positionals.push(raw);
  }

  const wantPretty = flags.get("pretty")?.at(-1) === "true";
  const wantCompact = flags.get("compact")?.at(-1) === "true";
  if (wantPretty && wantCompact) {
    failArg("CONFLICTING_FLAGS", "Cannot specify both --pretty and --compact.");
  }

  let wire: "agent" | "scaffold" = "agent";
  const dialectVals = flags.get("dialect");
  if (dialectVals && dialectVals.length > 0) {
    const d = dialectVals[dialectVals.length - 1]!;
    if (d === "agent" || d === "scaffold") {
      wire = d;
    } else {
      failArg("INVALID_DIALECT", `Unsupported --dialect "${d}". Expected "agent" or "scaffold".`, d);
    }
  }

  const wantVersion = flags.get("version")?.at(-1) === "true";
  if (wantVersion && positionals.length === 0) {
    return { verb: "version", args: [], flags, wire };
  }

  const wantHelp = flags.get("help")?.at(-1) === "true";
  if (wantHelp && positionals.length === 0) {
    return { verb: "help", args: [], flags, wire };
  }

  if (positionals.length === 0) {
    failArg("MISSING_COMMAND", "No command supplied. Run 'hmd --help' for usage.");
  }

  const first = positionals[0]!;
  if (first === "preview" && positionals[1] === "html") {
    if (wantHelp) {
      return { verb: "help", args: ["preview html"], flags, wire };
    }
    return {
      verb: "preview html",
      args: positionals.slice(2),
      flags,
      wire,
    };
  }
  if (SINGLE_VERBS.has(first)) {
    if (wantHelp) {
      return { verb: "help", args: [first], flags, wire };
    }
    return {
      verb: first,
      args: positionals.slice(1),
      flags,
      wire,
    };
  }

  const subSet = MULTI_VERBS[first];
  if (subSet) {
    const second = positionals[1];
    if (second === undefined) {
      if (wantHelp) {
        return { verb: "help", args: [first], flags, wire };
      }
      failArg("MISSING_SUBCOMMAND", `Command "${first}" requires a subcommand (${[...subSet].join("|")}).`, first);
    }
    if (!subSet.has(second)) {
      failArg(
        "INVALID_SUBCOMMAND",
        `Unknown subcommand "${second}" for "${first}". Expected one of: ${[...subSet].join(", ")}.`,
        `${first} ${second}`,
      );
    }
    if (wantHelp) {
      return { verb: "help", args: [`${first} ${second}`], flags, wire };
    }
    return {
      verb: `${first} ${second}`,
      args: positionals.slice(2),
      flags,
      wire,
    };
  }

  failArg("UNKNOWN_COMMAND", `Unknown command: "${first}".`, first);
}
