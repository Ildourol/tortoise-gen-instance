import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { synthetic } from "../assets/synthetic.ts";
import { HmdError } from "../core/errors.ts";
import { member, resolveRoot } from "../core/fs-safe.ts";
import { canonical, sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { validate } from "../core/registry.ts";
import type {
  Blueprint,
  Ctx,
  Doc,
  Docs,
  Inputs,
  J,
  Ledger,
  Limits,
  Parsed,
  ProfileDoc,
  Receipt,
  Request,
  Root,
  ServerDoc,
  Sha,
  TargetProfileDoc,
} from "../core/types.ts";

export const DEFAULT_SCHEMA_SHA = "a".repeat(64) as Sha;
export const DEFAULT_FP_SHA = "b".repeat(64) as Sha;
export const ZERO_SHA = "0".repeat(64) as Sha;

export const DEFAULT_LIMITS: Limits = Object.freeze({
  jsonBytes: 16 * 1024 * 1024,
  depth: 64,
  tiles: 4096,
  entities: 65536,
  visits: 65536,
  states: 65536,
  files: 4096,
  memberBytes: 64 * 1024 * 1024,
  expandedBytes: 256 * 1024 * 1024,
  pixels: 16 * 1024 * 1024,
  envelopeBytes: 16 * 1024 * 1024,
  workers: 1,
  cacheBytes: 64 * 1024 * 1024,
});

export function makeDefaultTarget(profileId = "fixture-turtle-7272"): TargetProfileDoc {
  const isTurtle = profileId.includes("turtle") || profileId.includes("7272");
  return {
    schemaVersion: 1,
    profileId,
    evidenceMode: "synthetic",
    client: isTurtle
      ? { family: "turtle", version: "1.18.1", build: 7272, locale: "enUS" }
      : { family: "vanilla", version: "1.12.1", build: 5875, locale: "enUS" },
    evidenceSource: { evidenceId: "syn-1", method: "synthetic" },
    capabilities: [
      {
        id: "synthetic-map-compile",
        operation: "emit",
        status: "supported",
        evidenceLevel: "synthetic",
        evidenceId: "syn-1",
      },
    ],
    archivePrecedence: { status: "synthetic", evidenceId: "syn-1" },
    dbcLayouts: [],
    serverDialect: {
      dialectId: isTurtle ? "turtle-1-18-1" : "vmangos-1-12-1",
      status: "synthetic",
      serverSchemaSha256: DEFAULT_SCHEMA_SHA,
      evidenceId: "syn-1",
    },
    limitations: [],
  };
}

export function makeDefaultProfile(profileId = "fixture-turtle-7272"): ProfileDoc {
  return {
    schemaVersion: 1,
    profileId,
    targetProfileId: profileId,
    evidenceMode: "synthetic",
    transform: {
      id: "synthetic-v1",
      originTileYards: "51200/3",
      tileYards: "1600/3",
      chunkYards: "100/3",
      yawConvention: "ccw-z-up",
      status: "synthetic",
    },
    movement: {
      radiusYards: 0.4,
      sideMarginYards: 0.2,
      heightYards: 2.0,
      headMarginYards: 0.2,
      maxStepYards: 0.5,
      maxGrade: 1.0,
    },
    features: {},
    descriptors: {},
  };
}

export function makeDefaultCtx(
  profileId = "fixture-turtle-7272",
  signal: AbortSignal = new AbortController().signal,
): Ctx {
  return {
    profile: makeDefaultProfile(profileId),
    target: makeDefaultTarget(profileId),
    limits: DEFAULT_LIMITS,
    signal,
  };
}

export function makeDefaultServer(profileId = "fixture-turtle-7272"): ServerDoc {
  const isTurtle = profileId.includes("turtle") || profileId.includes("7272");
  return {
    schemaVersion: 1,
    serverId: "syn-server",
    profileId,
    dialectTag: isTurtle ? "turtle-1.18.1" : "vmangos-1.12.1",
    dialectId: isTurtle ? "turtle-1-18-1" : "vmangos-1-12-1",
    evidenceMode: "synthetic",
    serverSchemaSha256: DEFAULT_SCHEMA_SHA,
    serverFingerprintSha256: DEFAULT_FP_SHA,
    registryRevision: "rev-1",
    guardPolicyId: "guard-1",
    grants: [
      { grantId: "g-map", physicalDomain: "map", minId: 60000, maxId: 60999, owner: "hmd" },
      { grantId: "g-creature-template", physicalDomain: "creature_template", minId: 61000, maxId: 61999, owner: "hmd" },
      { grantId: "g-gameobject-template", physicalDomain: "gameobject_template", minId: 62000, maxId: 62999, owner: "hmd" },
      { grantId: "g-loot", physicalDomain: "loot_template", minId: 63000, maxId: 63999, owner: "hmd" },
      { grantId: "g-item", physicalDomain: "item_template", minId: 64000, maxId: 64999, owner: "hmd" },
      { grantId: "g-areatrigger", physicalDomain: "areatrigger", minId: 65000, maxId: 65999, owner: "hmd" },
      { grantId: "g-area", physicalDomain: "area", minId: 66000, maxId: 66999, owner: "hmd" },
      { grantId: "g-quest", physicalDomain: "quest_template", minId: 67000, maxId: 67999, owner: "hmd" },
      { grantId: "g-creature-movement", physicalDomain: "creature_movement", minId: 68000, maxId: 68999, owner: "hmd" },
      { grantId: "g-creature", physicalDomain: "creature", minId: 71000, maxId: 71999, owner: "hmd" },
      { grantId: "g-gameobject", physicalDomain: "gameobject", minId: 72000, maxId: 72999, owner: "hmd" },
    ],
    toolSlots: [
      { slot: "ad", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
      { slot: "vmap_extractor", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
      { slot: "vmap_assembler", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
      { slot: "mmap_generator", descriptorRevision: "r1", executableSha256: ZERO_SHA, status: "synthetic" },
    ],
    baselines: [],
  };
}

export function makeDefaultLedger(profileId: string, dialectId: string): Ledger {
  return {
    schemaVersion: 1,
    allocationId: "alloc-hmd-pack",
    profileId,
    dialectId,
    evidenceMode: "synthetic",
    entries: [
      {
        namespace: "map",
        id: "baseline-map",
        numericId: 60000,
        state: "synthetic",
        ownership: "fixture-only",
        provenance: {
          evidenceId: "syn-1",
          method: "synthetic",
          collisionCheckStatus: "not-applicable",
        },
      },
    ],
  };
}

export function makeDefaultPack(
  projectId: string,
  targetProfileId: string,
  seed: number,
): Doc<"pack"> {
  return {
    schemaVersion: 1,
    projectId,
    targetProfileId,
    seed,
    templateRevision: "hmd-gen-1",
    limits: DEFAULT_LIMITS,
    inputs: {},
  };
}

export async function readFileBytes(filePath: string, maxBytes: number): Promise<Uint8Array> {
  const abs = path.resolve(filePath);
  let st;
  try {
    st = await stat(abs);
  } catch {
    throw new HmdError({
      exit: 4,
      code: "FILE_NOT_FOUND",
      stage: "io",
      message: `File not found: "${filePath}".`,
      path: filePath,
      span: null,
      profile: null,
      expected: "existing file",
      observed: null,
      retryable: false,
    });
  }
  if (!st.isFile()) {
    throw new HmdError({
      exit: 2,
      code: "NOT_A_FILE",
      stage: "io",
      message: `Expected regular file: "${filePath}".`,
      path: filePath,
      span: null,
      profile: null,
      expected: "regular file",
      observed: "non-file",
      retryable: false,
    });
  }
  if (st.size > maxBytes) {
    throw new HmdError({
      exit: 6,
      code: "FILE_SIZE_LIMIT",
      stage: "io",
      message: `File exceeds max byte limit (${maxBytes}): "${filePath}".`,
      path: filePath,
      span: null,
      profile: null,
      expected: maxBytes,
      observed: st.size,
      retryable: false,
    });
  }
  const buf = await readFile(abs);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function safeValidate<K extends keyof Docs>(
  k: K,
  p: Parsed,
  filePath?: string,
): Doc<K> {
  try {
    return validate(k, p);
  } catch (err) {
    if (
      err instanceof HmdError &&
      (err.problem.code === "SCHEMA_VALIDATION_FAILED" ||
        err.problem.code === "SCHEMA_DIGEST_DRIFT" ||
        err.problem.code === "SCHEMA_NOT_FOUND")
    ) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new HmdError({
      exit: 2,
      code: "SCHEMA_VALIDATION_FAILED",
      stage: "validate",
      message: `Schema validation failed for "${String(k)}": ${msg}`,
      path: filePath ?? null,
      span: null,
      profile: null,
      expected: String(k),
      observed: msg,
      retryable: false,
    });
  }
}

export async function fileExists(p: string): Promise<boolean> {
  try {
    const st = await stat(p);
    return st.isFile();
  } catch {
    return false;
  }
}

export async function resolveDirRoot(dirPath: string): Promise<Root> {
  const abs = path.resolve(dirPath);
  let real: string;
  try {
    real = await realpath(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new HmdError({
        exit: 4,
        code: "FILE_NOT_FOUND",
        stage: "io",
        message: `Directory not found: "${dirPath}".`,
        path: dirPath,
        span: null,
        profile: null,
        expected: "existing directory",
        observed: null,
        retryable: false,
      });
    }
    throw err;
  }
  return resolveRoot(real, [real]);
}

export async function readReceiptFile(
  receiptPath: string,
  limits: Limits = DEFAULT_LIMITS,
): Promise<Receipt> {
  const bytes = await readFileBytes(receiptPath, limits.jsonBytes);
  const parsed = parse(bytes, limits);
  return safeValidate("receipt", parsed, receiptPath);
}

export async function findPackDir(startDir: string): Promise<string | null> {
  let cur = path.resolve(startDir);
  for (let i = 0; i < 4; i++) {
    if (await fileExists(path.join(cur, "hmd.json"))) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

export type PackState = {
  ctx: Ctx;
  pack: Doc<"pack">;
  ledger: Ledger;
  server: ServerDoc;
  digests: Map<string, Sha>;
  packDir: string | null;
};

export async function loadPackState(
  packDir: string | null,
  profileOverride: string | undefined,
  signal: AbortSignal,
): Promise<PackState> {
  const requestedProfile = profileOverride ?? "fixture-turtle-7272";
  if (packDir === null) {
    const ctx = makeDefaultCtx(requestedProfile, signal);
    const server = makeDefaultServer(requestedProfile);
    const ledger = makeDefaultLedger(requestedProfile, ctx.target.serverDialect.dialectId);
    const pack = makeDefaultPack("hmd-pack", requestedProfile, 0);
    const digests = new Map<string, Sha>([
      ["target", sha256(canonical(ctx.target as unknown as J))],
      ["profile", sha256(canonical(ctx.profile as unknown as J))],
      ["ledger", sha256(canonical(ledger as unknown as J))],
      ["server", sha256(canonical(server as unknown as J))],
    ]);
    return { ctx, pack, ledger, server, digests, packDir: null };
  }

  const packPath = path.join(packDir, "hmd.json");
  const packBytes = await readFileBytes(packPath, DEFAULT_LIMITS.jsonBytes);
  const pack = safeValidate("pack", parse(packBytes, DEFAULT_LIMITS), packPath);
  const limits = pack.limits;

  const targetPath = path.join(packDir, "target-profile.json");
  const target = (await fileExists(targetPath))
    ? safeValidate("v1/target-profile", parse(await readFileBytes(targetPath, limits.jsonBytes), limits), targetPath)
    : makeDefaultTarget(profileOverride ?? pack.targetProfileId);

  const profilePath = path.join(packDir, "profile.json");
  const profile = (await fileExists(profilePath))
    ? safeValidate("profile", parse(await readFileBytes(profilePath, limits.jsonBytes), limits), profilePath)
    : makeDefaultProfile(profileOverride ?? target.profileId);

  const serverPath = path.join(packDir, "server.json");
  const server = (await fileExists(serverPath))
    ? safeValidate("server", parse(await readFileBytes(serverPath, limits.jsonBytes), limits), serverPath)
    : makeDefaultServer(target.profileId);

  const ledgerPath = path.join(packDir, "id-allocation.json");
  const ledger = (await fileExists(ledgerPath))
    ? safeValidate("v1/id-allocation", parse(await readFileBytes(ledgerPath, limits.jsonBytes), limits), ledgerPath)
    : makeDefaultLedger(target.profileId, target.serverDialect.dialectId);

  const ctx: Ctx = { profile, target, limits, signal };
  const digests = new Map<string, Sha>([
    ["target", sha256(canonical(target as unknown as J))],
    ["profile", sha256(canonical(profile as unknown as J))],
    ["ledger", sha256(canonical(ledger as unknown as J))],
    ["server", sha256(canonical(server as unknown as J))],
  ]);

  return { ctx, pack, ledger, server, digests, packDir };
}

export async function loadBundlePackState(
  bundleDir: string,
  q: Request,
  signal: AbortSignal,
): Promise<PackState> {
  const profileOverride = q.flags.get("profile")?.at(-1);
  const absBundle = path.resolve(bundleDir);
  const packDir =
    (await findPackDir(absBundle)) ?? (await findPackDir(process.cwd()));
  return loadPackState(packDir, profileOverride, signal);
}

export function buildPlaceholderInputs(state: PackState): Inputs {
  const catalog = synthetic(state.ctx);
  const digests = new Map(state.digests);
  digests.set("catalog", sha256(canonical(catalog.document as unknown as J)));

  const placeholderBp: Blueprint = {
    schemaVersion: 2,
    projectId: state.pack.projectId,
    targetProfileId: state.ctx.target.profileId,
    operation: "create-map",
    map: {
      id: state.pack.projectId,
      name: state.pack.projectId,
      directory: state.pack.projectId.replace(/-/g, "_"),
    },
    units: "yards",
    tiles: [{ tileX: 32, tileY: 32 }],
    placements: [],
    portals: [],
    encounters: [],
    chests: [],
    lootTables: [],
    validation: { tier: "preflight" },
    artifactRoles: ["client-adt"],
  };
  const source = parse(canonical(placeholderBp as unknown as J), state.ctx.limits);

  return {
    ctx: state.ctx,
    pack: state.pack,
    source,
    blueprint: placeholderBp,
    catalog,
    ledger: state.ledger,
    server: state.server,
    base: [],
    digests,
  };
}

export async function inputs(q: Request, signal: AbortSignal): Promise<Inputs> {
  const profileOverride = q.flags.get("profile")?.at(-1);
  const packDir = await findPackDir(process.cwd());
  const state = await loadPackState(packDir, profileOverride, signal);
  return buildPlaceholderInputs(state);
}

export async function loadBlueprintInputs(
  blueprintPath: string,
  q: Request,
  signal: AbortSignal,
): Promise<Inputs> {
  const absBp = path.resolve(blueprintPath);
  const bpDir = path.dirname(absBp);
  const profileOverride = q.flags.get("profile")?.at(-1);
  const packDir = (await findPackDir(bpDir)) ?? (await findPackDir(process.cwd()));
  const state = await loadPackState(packDir, profileOverride, signal);
  const catalog = synthetic(state.ctx);
  state.digests.set("catalog", sha256(canonical(catalog.document as unknown as J)));

  const bpBytes = await readFileBytes(absBp, state.ctx.limits.jsonBytes);
  const source = parse(bpBytes, state.ctx.limits);
  const rawObj = source.value;
  if (rawObj === null || typeof rawObj !== "object" || Array.isArray(rawObj)) {
    throw new HmdError({
      exit: 2,
      code: "BLUEPRINT_INVALID",
      stage: "input",
      message: "Blueprint file must be a JSON object.",
      path: blueprintPath,
      span: null,
      profile: null,
      expected: "JSON object",
      observed: typeof rawObj,
      retryable: false,
    });
  }
  const version = (rawObj as Record<string, J>)["schemaVersion"];
  const blueprint: Blueprint =
    version === 2
      ? safeValidate("blueprint", source, blueprintPath)
      : safeValidate("v1/blueprint", source, blueprintPath);

  return {
    ctx: state.ctx,
    pack: state.pack,
    source,
    blueprint,
    catalog,
    ledger: state.ledger,
    server: state.server,
    base: [],
    digests: state.digests,
  };
}

export function safeOutMember(name: string) {
  return member(name);
}
