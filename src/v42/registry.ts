import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import type { J, Sha } from "../core/types.ts";

export const V42_SCHEMA_KEYS = [
  "reference-manifest",
  "observations",
  "video-coverage",
  "spatial-graph",
  "reconstruction-spec",
  "encounter-fsm",
  "patrol-graph",
  "fidelity-report",
  "playtest-backend",
  "authorization-register",
] as const;

export type V42SchemaKey = (typeof V42_SCHEMA_KEYS)[number];

type ValidateFn = ((data: unknown) => boolean) & {
  errors?: readonly { instancePath?: string; message?: string; keyword?: string }[] | null;
};

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020.js") as new (opts: Record<string, unknown>) => {
  addSchema: (schema: object, key?: string) => void;
  getSchema: (key: string) => ValidateFn | undefined;
};

type PinEntry = {
  readonly id: string;
  readonly path: string;
  readonly sha256: string;
  readonly byteCount: number;
};

type PinsFile = {
  readonly schemaVersion: 1;
  readonly schemas: Readonly<Record<string, PinEntry>>;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Works both from src/v42/registry.ts and dist/src/v42/registry.js
const DIST_V42_SUFFIX = `${path.sep}${path.join("dist", "src", "v42")}`;
const REPO_ROOT = path.resolve(
  __dirname,
  __dirname.endsWith(DIST_V42_SUFFIX) ? "../../.." : "../..",
);

const pinsBytes = readFileSync(path.join(REPO_ROOT, "contracts/v42/pins.json"));
const pins = JSON.parse(pinsBytes.toString("utf8")) as PinsFile;

const ajvStrict = new Ajv2020({
  strict: true,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
  validateFormats: false,
  allErrors: true,
});

const schemaCache = new Map<string, { readonly id: string; readonly document: J; readonly sha256: Sha }>();
const validatorCache = new Map<string, ValidateFn>();

for (const [key, entry] of Object.entries(pins.schemas)) {
  const fullPath = path.join(REPO_ROOT, entry.path);
  const raw = readFileSync(fullPath);
  if (raw.byteLength !== entry.byteCount) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_SIZE_DRIFT",
      stage: "v42-registry",
      message: `V4.2 schema byteCount mismatch for "${key}".`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.byteCount,
      observed: raw.byteLength,
      retryable: false,
    });
  }
  const actualSha = sha256(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
  if (actualSha !== entry.sha256) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_DIGEST_DRIFT",
      stage: "v42-registry",
      message: `V4.2 schema digest mismatch for "${key}".`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.sha256,
      observed: actualSha,
      retryable: false,
    });
  }
  const doc = JSON.parse(raw.toString("utf8")) as J;
  const docId =
    doc !== null && typeof doc === "object" && !Array.isArray(doc)
      ? (doc as Readonly<Record<string, J>>).$id
      : undefined;
  if (docId !== entry.id) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_ID_DRIFT",
      stage: "v42-registry",
      message: `V4.2 schema $id mismatch for "${key}".`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.id,
      observed: typeof docId === "string" ? docId : null,
      retryable: false,
    });
  }
  try {
    ajvStrict.addSchema(doc as object, entry.id);
  } catch (err) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_COMPILE_FAILED",
      stage: "v42-registry",
      message: `Failed to register V4.2 schema "${key}": ${err instanceof Error ? err.message : String(err)}`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.id,
      observed: err instanceof Error ? err.message : String(err),
      retryable: false,
    });
  }
  schemaCache.set(key, { id: entry.id, document: doc, sha256: actualSha });
}

for (const [key, entry] of Object.entries(pins.schemas)) {
  let fn: ValidateFn | undefined;
  try {
    fn = ajvStrict.getSchema(entry.id);
  } catch (err) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_COMPILE_FAILED",
      stage: "v42-registry",
      message: `Failed to compile V4.2 schema "${key}": ${err instanceof Error ? err.message : String(err)}`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.id,
      observed: err instanceof Error ? err.message : String(err),
      retryable: false,
    });
  }
  if (!fn) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_COMPILE_MISSING",
      stage: "v42-registry",
      message: `Compiled validator missing for V4.2 schema "${entry.id}".`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.id,
      observed: null,
      retryable: false,
    });
  }
  validatorCache.set(key, fn);
}

export function v42Schema(key: V42SchemaKey): { id: string; document: J; sha256: Sha } {
  const entry = schemaCache.get(key);
  if (!entry) {
    throw new HmdError({
      exit: 4,
      code: "V42_SCHEMA_NOT_FOUND",
      stage: "v42-registry",
      message: `V4.2 schema key "${String(key)}" is not registered.`,
      path: null,
      span: null,
      profile: null,
      expected: "registered V4.2 schema key",
      observed: String(key),
      retryable: false,
    });
  }
  return { id: entry.id, document: entry.document, sha256: entry.sha256 };
}

export function validateV42(key: V42SchemaKey, value: unknown): J {
  const entry = v42Schema(key);
  const fn = validatorCache.get(key);
  if (!fn) {
    throw new HmdError({
      exit: 1,
      code: "V42_SCHEMA_COMPILE_MISSING",
      stage: "v42-registry",
      message: `Compiled validator missing for V4.2 schema "${entry.id}".`,
      path: null,
      span: null,
      profile: null,
      expected: entry.id,
      observed: null,
      retryable: false,
    });
  }
  if (!fn(value)) {
    const first = fn.errors?.[0];
    throw new HmdError({
      exit: 2,
      code: "SCHEMA_VALIDATION_FAILED",
      stage: "validate-v42",
      message: `Validation failed for "${String(key)}": ${first?.message ?? "invalid value"}.`,
      path: first?.instancePath ?? "",
      span: null,
      profile: null,
      expected: entry.id,
      observed: (fn.errors ?? []).map((e) => ({
        instancePath: e.instancePath ?? "",
        keyword: e.keyword ?? "",
        message: e.message ?? "",
      })),
      retryable: false,
    });
  }
  return value as J;
}
