import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HmdError } from "./errors.ts";
import { sha256 } from "./hash.ts";
import type { Doc, Docs, J, Parsed, Sha } from "./types.ts";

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
// Works both from src/core/registry.ts and dist/src/core/registry.js
const DIST_CORE_SUFFIX = `${path.sep}${path.join("dist", "src", "core")}`;
const REPO_ROOT = path.resolve(
  __dirname,
  __dirname.endsWith(DIST_CORE_SUFFIX) ? "../../.." : "../..",
);

const pinsBytes = readFileSync(path.join(REPO_ROOT, "contracts/pins.json"));
const pins = JSON.parse(pinsBytes.toString("utf8")) as PinsFile;

const ajvStrict = new Ajv2020({
  strict: true,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
  validateFormats: false,
  allErrors: true,
});

// Frozen v1/* schemas use conditional required/contains patterns that fail strictRequired/strictTypes.
// Keep them byte-pinned in schemas/v1/ and relax only those two checks on a dedicated instance.
const ajvV1 = new Ajv2020({
  strict: true,
  strictRequired: false,
  strictTypes: false,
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
      code: "SCHEMA_SIZE_DRIFT",
      stage: "registry",
      message: `Schema byteCount mismatch for "${key}".`,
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
      code: "SCHEMA_DIGEST_DRIFT",
      stage: "registry",
      message: `Schema digest mismatch for "${key}".`,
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
      code: "SCHEMA_ID_DRIFT",
      stage: "registry",
      message: `Schema $id mismatch for "${key}".`,
      path: entry.path,
      span: null,
      profile: null,
      expected: entry.id,
      observed: typeof docId === "string" ? docId : null,
      retryable: false,
    });
  }
  const inst = key.startsWith("v1/") ? ajvV1 : ajvStrict;
  try {
    inst.addSchema(doc as object, entry.id);
  } catch (err) {
    throw new HmdError({
      exit: 1,
      code: "SCHEMA_COMPILE_FAILED",
      stage: "registry",
      message: `Failed to register schema "${key}": ${err instanceof Error ? err.message : String(err)}`,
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

// Compile all 27 pinned schemas eagerly so cross-schema $refs and strictness errors fail at init.
for (const [key, entry] of Object.entries(pins.schemas)) {
  const inst = key.startsWith("v1/") ? ajvV1 : ajvStrict;
  let fn: ValidateFn | undefined;
  try {
    fn = inst.getSchema(entry.id);
  } catch (err) {
    throw new HmdError({
      exit: 1,
      code: "SCHEMA_COMPILE_FAILED",
      stage: "registry",
      message: `Failed to compile schema "${key}": ${err instanceof Error ? err.message : String(err)}`,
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
      code: "SCHEMA_COMPILE_MISSING",
      stage: "registry",
      message: `Compiled validator missing for "${entry.id}".`,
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

export function schema(k: keyof Docs): { id: string; document: J; sha256: Sha } {
  const entry = schemaCache.get(k);
  if (!entry) {
    throw new HmdError({
      exit: 4,
      code: "SCHEMA_NOT_FOUND",
      stage: "registry",
      message: `Schema key "${String(k)}" is not registered.`,
      path: null,
      span: null,
      profile: null,
      expected: "registered schema key",
      observed: String(k),
      retryable: false,
    });
  }
  return { id: entry.id, document: entry.document, sha256: entry.sha256 };
}

export function validate<K extends keyof Docs>(k: K, p: Parsed): Doc<K> {
  const entry = schema(k);
  const fn = validatorCache.get(k);
  if (!fn) {
    throw new HmdError({
      exit: 1,
      code: "SCHEMA_COMPILE_MISSING",
      stage: "registry",
      message: `Compiled validator missing for "${entry.id}".`,
      path: null,
      span: null,
      profile: null,
      expected: entry.id,
      observed: null,
      retryable: false,
    });
  }
  if (!fn(p.value)) {
    const first = fn.errors?.[0];
    throw new HmdError({
      exit: 2,
      code: "SCHEMA_VALIDATION_FAILED",
      stage: "validate",
      message: `Validation failed for "${String(k)}": ${first?.message ?? "invalid value"}.`,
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
  return p.value as Doc<K>;
}
