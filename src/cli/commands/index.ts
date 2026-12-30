import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compile, evaluate, plan, starter } from "../../compiler/index.ts";
import { HmdError } from "../../core/errors.ts";
import { commit, member, scan } from "../../core/fs-safe.ts";
import { canonical, sha256 } from "../../core/hash.ts";
import { parse } from "../../core/json.ts";
import { schema } from "../../core/registry.ts";
import type {
  Doc,
  Docs,
  Inspection,
  J,
  Receipt,
  Reply,
  Request,
  Sha,
  Spec,
} from "../../core/types.ts";
import { inspect as inspectAdt } from "../../formats/adt/verify.ts";
import { inspect as inspectBlp } from "../../formats/blp/verify.ts";
import { inspect as inspectDbc } from "../../formats/dbc/verify.ts";
import { inspect as inspectM2 } from "../../formats/m2/index.ts";
import { pack as packMpq } from "../../formats/mpq/index.ts";
import { inspect as inspectMpq } from "../../formats/mpq/verify.ts";
import { inspect as inspectWdl } from "../../formats/wdl/verify.ts";
import { inspect as inspectWdt } from "../../formats/wdt/verify.ts";
import { inspect as inspectWmo } from "../../formats/wmo/index.ts";
import { defaultPolicy, optimize } from "../../optimizer/index.ts";
import { copy as copyBundle, publish as publishBundle } from "../../packaging/publish.ts";
import { verify as verifyBundle } from "../../packaging/verify.ts";
import { analyze as analyzePlaytest } from "../../playtest/feedback-analyzer.ts";
import { buildBackendRegistry, getBackendDescriptor } from "../../playtest/backends/backend-registry.ts";
import { check as checkPlaytest, rehearse as rehearsePlaytest } from "../../playtest/index.ts";
import { checkPairs } from "../../server-export/index.ts";
import { V42_SCHEMA_KEYS, v42Schema } from "../../v42/registry.ts";
import {
  DEFAULT_LIMITS,
  fileExists,
  inputs,
  loadBlueprintInputs,
  loadBundlePackState,
  makeDefaultCtx,
  makeDefaultLedger,
  makeDefaultPack,
  makeDefaultServer,
  readFileBytes,
  readReceiptFile,
  resolveDirRoot,
  safeValidate,
} from "../context.ts";
import { COMMAND_NAMES, EXIT_CODES, GLOBAL_FLAGS } from "../registry.ts";
import {
  handleBlueprintCompare,
  handleBlueprintPropose,
  handleCreativeEnhance,
  handleEncounterInfer,
  handlePatrolInfer,
  handlePlaytestBuild,
  handlePlaytestCompare,
  handlePlaytestConfigure,
  handlePlaytestDoctor,
  handlePlaytestInstall,
  handlePlaytestReport,
  handlePlaytestRun,
  handlePlaytestStatus,
  handlePlaytestStop,
  handlePreviewHtml,
  handleReferenceAnalyze,
  handleReferenceCoverage,
  handleReferenceIngest,
  handleWorkflowPlan,
} from "./v42.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(
  __dirname,
  __dirname.includes(`${path.sep}dist${path.sep}`) ? "../../../.." : "../../..",
);

const EXPECTED_CLONE_MANIFEST_SHA =
  "490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02";

const SCHEMA_KEYS: readonly (keyof Docs)[] = [
  "v1/asset-catalog",
  "v1/attached-runner-config",
  "v1/blueprint",
  "v1/build-plan",
  "v1/bundle-manifest",
  "v1/cli-envelope",
  "v1/diagnostics",
  "v1/id-allocation",
  "v1/playtest-feedback",
  "v1/playtest-run-manifest",
  "v1/playtest-telemetry",
  "v1/reference-audit",
  "v1/target-profile",
  "v1/turtle-agent-plan",
  "v1/validation-report",
  "pack",
  "profile",
  "server",
  "receipt",
  "blueprint",
  "build-plan",
  "bundle-manifest",
  "ownership",
  "agent",
  "policy",
  "trace",
  "patches",
];

function failCmd(
  exit: 2 | 3 | 4 | 5 | 6,
  code: string,
  stage: string,
  message: string,
  observed: J = null,
): never {
  throw new HmdError({
    exit,
    code,
    stage,
    message,
    path: null,
    span: null,
    profile: null,
    expected: null,
    observed,
    retryable: false,
  });
}

function getFlag(q: Request, name: string): string | undefined {
  return q.flags.get(name)?.at(-1);
}

function isDryRun(q: Request): boolean {
  return getFlag(q, "dry-run") === "true";
}

function requireArg(q: Request, idx: number, label: string): string {
  const val = q.args[idx];
  if (!val || val.length === 0) {
    failCmd(2, "MISSING_ARGUMENT", q.verb, `Missing required argument: <${label}>.`);
  }
  return val;
}

function parseIntFlag(q: Request, name: string, fallback: number, min: number, max: number): number {
  const raw = getFlag(q, name);
  if (raw === undefined) return fallback;
  if (!/^-?[0-9]+$/.test(raw)) {
    failCmd(2, "INVALID_INT_FLAG", q.verb, `Flag --${name} must be an integer.`, raw);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    failCmd(2, "FLAG_OUT_OF_RANGE", q.verb, `Flag --${name} must be in [${min}, ${max}].`, n);
  }
  return n;
}

function inspectionToData(insp: Inspection): Readonly<Record<string, J>> {
  return {
    family: insp.family,
    version: insp.version,
    sha256: insp.sha256,
    byteCount: insp.byteCount,
    spans: insp.spans.map((s) => ({
      tag: s.tag,
      start: s.start,
      size: s.size,
      parent: s.parent,
    })),
    counts: insp.counts as unknown as J,
    dependencies: [...insp.dependencies],
    bounds: insp.bounds
      ? {
          min: insp.bounds.min.map((q) => [q[0].toString(), q[1].toString()]),
          max: insp.bounds.max.map((q) => [q[0].toString(), q[1].toString()]),
        }
      : null,
    findings: insp.findings as unknown as J,
    coverage: insp.coverage,
    header: insp.header,
    members: insp.members.map((m) => ({
      path: m.path,
      sha256: m.sha256,
      byteCount: m.byteCount,
    })),
    unnamedBlocks: [...insp.unnamedBlocks],
  };
}

const TOOL_VERSION = "0.1.0";
const PINNED_TURTLE_AGENT_REV = "b52ca58c297e00ecfc3ca741b9412360f5195e7d";

function buildDefaultRunnerConfig(
  profileId: string,
  planPath = "playtest/dungeons/minimal-flat.json",
): Doc<"v1/attached-runner-config"> {
  const safePlanPath = /^playtest\/dungeons\/[a-z0-9_-]{1,40}\.json$/.test(planPath)
    ? planPath
    : "playtest/dungeons/minimal-flat.json";
  const safeProfileId = /^[a-z][a-z0-9-]{0,62}$/.test(profileId)
    ? profileId
    : "fixture-turtle-7272";
  return {
    schemaVersion: 1,
    configId: "offline-dry-run",
    evidenceMode: "synthetic",
    enabled: false,
    targetProfileId: safeProfileId,
    serverAlias: "fixture-isolated-server",
    testEnvironment: "isolated-test",
    agentRevision: PINNED_TURTLE_AGENT_REV,
    binaryRef: "placeholder.turtle-agent.binary",
    slotRef: "placeholder.slot.01",
    rpc: {
      host: "127.0.0.1",
      port: 8765,
      auth: "required",
      transport: "upstream-slot-cli",
    },
    planPath: safePlanPath,
    navigationRef: "placeholder.mmaps.offline",
    settingsRef: "placeholder.private.settings",
    approvalRef: "placeholder.approval.g5.pending",
    secretRefs: [],
    mode: "leader",
    budgets: {
      rpcTimeoutMs: 30000,
      navTimeoutMs: 120000,
      combatTimeoutMs: 180000,
      runTimeoutMs: 900000,
      maxEventPages: 200,
    },
  };
}

function filterCommandsForHelp(target: string): readonly string[] {
  const parts = target.trim().split(/\s+/);
  const verb = parts[0]!;
  const sub = parts[1];
  const matches = COMMAND_NAMES.filter((entry) => {
    if (entry === target || entry.startsWith(`${target} `)) return true;
    if (sub === undefined) {
      return entry === verb || entry.startsWith(`${verb} `) || entry.startsWith(`${verb}-`);
    }
    const eParts = entry.split(" ");
    if (eParts[0] === verb && eParts[1] !== undefined) {
      return eParts[1].split("|").includes(sub);
    }
    if (entry.startsWith(`${verb}-${sub}`)) return true;
    return false;
  });
  return matches.length > 0 ? matches : COMMAND_NAMES;
}

function handleHelp(q: Request): Reply {
  const target = q.args[0];
  const commands = target ? [...filterCommandsForHelp(target)] : [...COMMAND_NAMES];
  return {
    kind: "capabilities",
    data: {
      commands,
      globalFlags: [...GLOBAL_FLAGS],
      exitCodes: { ...EXIT_CODES },
    },
    warnings: [],
  };
}

async function handleDoctor(): Promise<Reply> {
  const checks: J[] = [];

  // 1. Node runtime compared against package.json engines.node
  let expectedNode = "26.14.0";
  try {
    const pkgRaw = JSON.parse(await readFile(path.join(REPO_ROOT, "package.json"), "utf8")) as {
      engines?: { node?: string };
    };
    if (typeof pkgRaw.engines?.node === "string" && pkgRaw.engines.node.length > 0) {
      expectedNode = pkgRaw.engines.node;
    }
  } catch {
    // keep fallback
  }
  const observedNode = process.versions.node;
  checks.push({
    name: "node",
    status: observedNode === expectedNode ? "pass" : "warn",
    observed: observedNode,
    expected: expectedNode,
  });

  // 2. Registered schemas
  let schemasOk = 0;
  let schemasFailed = 0;
  for (const key of SCHEMA_KEYS) {
    try {
      schema(key);
      schemasOk++;
    } catch {
      schemasFailed++;
    }
  }
  checks.push({
    name: "schemas",
    status: schemasFailed === 0 ? "pass" : "fail",
    observed: `${schemasOk}/${SCHEMA_KEYS.length}`,
    expected: `${SCHEMA_KEYS.length}/${SCHEMA_KEYS.length}`,
  });

  // 2b. Registered V4.2 contract schemas
  let v42SchemasOk = 0;
  let v42SchemasFailed = 0;
  for (const key of V42_SCHEMA_KEYS) {
    try {
      v42Schema(key);
      v42SchemasOk++;
    } catch {
      v42SchemasFailed++;
    }
  }
  checks.push({
    name: "v42-schemas",
    status: v42SchemasFailed === 0 ? "pass" : "fail",
    observed: `${v42SchemasOk}/${V42_SCHEMA_KEYS.length}`,
    expected: `${V42_SCHEMA_KEYS.length}/${V42_SCHEMA_KEYS.length}`,
  });

  // 3. Reference clone manifest SHA-256 pin (read-only)
  const cloneManifestPath = path.join(REPO_ROOT, "references", "clone-manifest.json");
  try {
    const raw = await readFile(cloneManifestPath);
    const actualSha = sha256(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
    checks.push({
      name: "reference-pins",
      status: actualSha === EXPECTED_CLONE_MANIFEST_SHA ? "pass" : "fail",
      observed: actualSha,
      expected: EXPECTED_CLONE_MANIFEST_SHA,
    });
  } catch {
    checks.push({
      name: "reference-pins",
      status: "unavailable",
      observed: "missing",
      expected: EXPECTED_CLONE_MANIFEST_SHA,
    });
  }

  // 4. Optional live attach capability (disabled in offline CLI)
  checks.push({
    name: "playtest-attach",
    status: "unavailable",
    observed: "offline-cli",
    expected: "isolated-operator-only",
  });

  // 5. Real turtle-agent backend capability probe
  const backendRegistry = buildBackendRegistry({ workspaceRoot: REPO_ROOT });
  const ta = getBackendDescriptor(backendRegistry, "turtle-agent");
  checks.push({
    name: "turtle-agent-backend",
    status: ta.status === "ready" ? "pass" : "unavailable",
    observed: {
      status: ta.status,
      blockers: [...ta.blockers],
      managedHead: backendRegistry.host.checkouts.managedTurtleAgent.headSha,
      referenceHead: backendRegistry.host.checkouts.referenceTurtleAgent.headSha,
      goAvailable: backendRegistry.host.tools.go.available,
      wsl2Available: backendRegistry.host.tools.wsl2.available,
      cpp17Available: backendRegistry.host.tools.cpp17.available,
    },
    expected: {
      status: "ready",
      pinnedCommit: backendRegistry.host.checkouts.managedTurtleAgent.expectedSha,
    },
  });

  return {
    kind: "capabilities",
    data: { checks },
    warnings: [],
  };
}

async function handleSchema(q: Request): Promise<Reply> {
  const key = requireArg(q, 0, "key");
  if (!SCHEMA_KEYS.includes(key as keyof Docs)) {
    failCmd(4, "SCHEMA_NOT_FOUND", "schema", `Schema key "${key}" is not registered.`, key);
  }
  const entry = schema(key as keyof Docs);
  return {
    kind: "schema",
    data: {
      document: entry.document,
      id: entry.id,
      sha256: entry.sha256,
    },
    warnings: [],
  };
}

async function handleInit(q: Request, signal: AbortSignal): Promise<Reply> {
  const dirArg = requireArg(q, 0, "dir");
  const absDir = path.resolve(dirArg);
  const projectId = path
    .basename(absDir)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const safeProjectId = /^[a-z]/.test(projectId) ? projectId.slice(0, 63) : `p-${projectId || "pack"}`.slice(0, 63);
  const profileId = getFlag(q, "profile") ?? "fixture-turtle-7272";
  const seed = parseIntFlag(q, "seed", 0, 0, 4294967295);

  const ctx = makeDefaultCtx(profileId, signal);
  const server = makeDefaultServer(profileId);
  const ledger = makeDefaultLedger(profileId, ctx.target.serverDialect.dialectId);

  const targetBytes = canonical(ctx.target as unknown as J);
  const profileBytes = canonical(ctx.profile as unknown as J);
  const serverBytes = canonical(server as unknown as J);
  const ledgerBytes = canonical(ledger as unknown as J);

  const packDoc: Doc<"pack"> = {
    ...makeDefaultPack(safeProjectId, profileId, seed),
    inputs: {
      target: {
        path: "target-profile.json",
        sha256: sha256(targetBytes),
        schemaId: schema("v1/target-profile").id,
      },
      profile: {
        path: "profile.json",
        sha256: sha256(profileBytes),
        schemaId: schema("profile").id,
      },
      server: {
        path: "server.json",
        sha256: sha256(serverBytes),
        schemaId: schema("server").id,
      },
      ledger: {
        path: "id-allocation.json",
        sha256: sha256(ledgerBytes),
        schemaId: schema("v1/id-allocation").id,
      },
    },
  };
  const packBytes = canonical(packDoc as unknown as J);
  const packSha = sha256(packBytes);

  const files = [
    { path: member("target-profile.json"), bytes: targetBytes },
    { path: member("profile.json"), bytes: profileBytes },
    { path: member("server.json"), bytes: serverBytes },
    { path: member("id-allocation.json"), bytes: ledgerBytes },
    { path: member("hmd.json"), bytes: packBytes },
  ];

  const warnings: { code: string; message: string }[] = [];
  if (getFlag(q, "out") !== undefined) {
    warnings.push({
      code: "UNUSED_FLAG",
      message: "Flag --out is unused by 'init'; pack directory is taken from positional <dir>.",
    });
  }

  if (isDryRun(q)) {
    return {
      kind: "pack",
      data: {
        ready: true,
        effects: [
          ...files.map((f) => ({ op: "write", path: f.path, byteCount: f.bytes.byteLength })),
          { op: "mkdir", path: "blueprints/" },
        ],
      },
      warnings,
    };
  }

  const parentDir = path.dirname(absDir);
  await mkdir(parentDir, { recursive: true });
  const parentRoot = await resolveDirRoot(parentDir);
  const destName = member(path.basename(absDir));

  await commit(
    parentRoot,
    destName,
    files,
    false,
    async () => undefined,
    signal,
  );
  await mkdir(path.join(absDir, "blueprints"), { recursive: true });

  return {
    kind: "pack",
    data: {
      inventory: [...files.map((f) => f.path), "blueprints/"],
      packSha256: packSha,
    },
    warnings,
  };
}

async function handleNew(
  mode: "world" | "area" | "instance",
  q: Request,
  signal: AbortSignal,
): Promise<Reply> {
  const slug = requireArg(q, 0, "slug");
  const seed = parseIntFlag(q, "seed", 0, 0, 4294967295);
  const inp = await inputs(q, signal);
  const bp = starter(mode, slug, seed, inp);
  const bytes = canonical(bp as unknown as J);
  const bpSha = sha256(bytes);

  const outFlag = getFlag(q, "out");
  const baseDir = outFlag ? path.resolve(outFlag) : path.join(process.cwd(), "blueprints");
  const targetPath = outFlag
    ? path.join(outFlag, `${bp.projectId}.json`)
    : `blueprints/${bp.projectId}.json`;

  if (isDryRun(q)) {
    return {
      kind: "blueprint",
      data: {
        ready: true,
        effects: [{ op: "write", path: targetPath, byteCount: bytes.byteLength }],
      },
      warnings: [],
    };
  }

  const schemaKey = bp.schemaVersion === 2 ? "blueprint" : "v1/blueprint";
  let validationOk = false;
  let validationError: string | null = null;
  try {
    safeValidate(schemaKey, parse(bytes, inp.ctx.limits), targetPath);
    validationOk = true;
  } catch (err) {
    validationError = err instanceof Error ? err.message : String(err);
  }
  const counts = {
    tiles: bp.tiles.length,
    placements: bp.placements.length,
    portals: bp.portals.length,
    encounters: bp.encounters.length,
    chests: bp.chests.length,
    lootTables: bp.lootTables.length,
  };

  await mkdir(baseDir, { recursive: true });
  const root = await resolveDirRoot(baseDir);
  const fileName = member(`${bp.projectId}.json`);
  await commit(root, fileName, [{ path: fileName, bytes }], true, async () => undefined, signal);

  const warnings: { code: string; message: string }[] = [];
  if (!validationOk && validationError !== null) {
    warnings.push({
      code: "BLUEPRINT_VALIDATION_FAILED",
      message: validationError,
    });
  }

  return {
    kind: "blueprint",
    data: {
      templateRevision: "hmd-gen-1",
      seed,
      sha256: bpSha,
      validation: {
        ok: validationOk,
        schemaVersion: bp.schemaVersion,
        counts,
        ...(validationError !== null ? { error: validationError } : {}),
      },
    },
    warnings,
  };
}

async function handlePlan(q: Request, signal: AbortSignal): Promise<Reply> {
  const bpPath = requireArg(q, 0, "blueprint");
  const inp = await loadBlueprintInputs(bpPath, q, signal);
  const buildPlan = await plan(inp);
  const planSha256 = sha256(canonical(buildPlan as unknown as J));
  return {
    kind: "build_plan",
    data: {
      ready: buildPlan.ready,
      blockers: buildPlan.blockers as unknown as J,
      plan: buildPlan as unknown as J,
      planSha256,
    },
    warnings: [],
  };
}

async function handleValidate(q: Request, signal: AbortSignal): Promise<Reply> {
  const bpPath = requireArg(q, 0, "blueprint");
  const tier = getFlag(q, "tier") ?? "preflight";
  if (tier !== "preflight" && tier !== "full") {
    failCmd(2, "INVALID_TIER", "validate", `Unsupported --tier "${tier}". Expected preflight or full.`, tier);
  }
  const inp = await loadBlueprintInputs(bpPath, q, signal);
  const build = await evaluate(inp, null);
  const isFull = tier === "full";
  const checksRun = isFull
    ? ["schema", "structure", "geometry", "assets", "emit", "preview", "playtest"]
    : ["schema", "structure", "geometry"];
  return {
    kind: "validation",
    data: {
      diagnostics: build.review.report as unknown as J,
      validationReport: build.review.check as unknown as J,
      subject: {
        projectId: inp.blueprint.projectId,
        targetProfileId: inp.ctx.target.profileId,
        blueprintSha256: inp.source.raw,
        tier,
        scope: isFull ? "full-artifact-verification" : "preflight-only",
        checksRun,
        previewVerified: isFull && build.preview !== null,
        playtestPlanVerified: isFull && build.dungeon !== null,
      },
    },
    warnings: [],
  };
}

async function handleCompile(q: Request, signal: AbortSignal): Promise<Reply> {
  const bpPath = requireArg(q, 0, "blueprint");
  const outArg = getFlag(q, "out") ?? "bundle";
  const inp = await loadBlueprintInputs(bpPath, q, signal);
  const buildPlan = await plan(inp);
  const computedPlanSha = sha256(canonical(buildPlan as unknown as J));
  const expectedPlanSha = (getFlag(q, "plan-sha256") ?? computedPlanSha) as Sha;

  if (expectedPlanSha !== computedPlanSha) {
    failCmd(
      2,
      "PLAN_SHA_MISMATCH",
      "compile",
      `Provided --plan-sha256 does not match computed plan digest.`,
      { expected: expectedPlanSha, observed: computedPlanSha },
    );
  }

  if (isDryRun(q)) {
    return {
      kind: "bundle",
      data: {
        ready: buildPlan.ready,
        effects: [
          { op: "publish-bundle", path: outArg, planSha256: computedPlanSha },
        ],
      },
      warnings: [],
    };
  }

  const build = await compile(inp, expectedPlanSha, null);
  const absOut = path.resolve(outArg);
  const parentDir = path.dirname(absOut);
  await mkdir(parentDir, { recursive: true });
  const parentRoot = await resolveDirRoot(parentDir);
  const destName = member(path.basename(absOut));
  const receipt = await publishBundle(build, parentRoot, destName);

  return {
    kind: "bundle",
    data: {
      bundleId: receipt.bundleId,
      manifestSha256: receipt.manifestSha256,
      manifestByteCount: receipt.manifestByteCount,
      roles: [...build.plan.requestedRoles],
      receipt: receipt as unknown as J,
    },
    warnings: [],
  };
}

async function handlePreview(q: Request, signal: AbortSignal): Promise<Reply> {
  const bpPath = requireArg(q, 0, "blueprint");
  const outArg = getFlag(q, "out") ?? "view";
  const inp = await loadBlueprintInputs(bpPath, q, signal);
  const build = await evaluate(inp, null);
  if (build.preview === null) {
    failCmd(2, "PREVIEW_UNAVAILABLE", "preview", "Preview was not produced for blueprint.");
  }
  const pngBytes = build.preview.png;
  const pngSha = sha256(pngBytes);

  if (isDryRun(q)) {
    return {
      kind: "preview",
      data: {
        ready: true,
        effects: [{ op: "write", path: path.join(outArg, "preview.png"), byteCount: pngBytes.byteLength }],
      },
      warnings: [],
    };
  }

  const absOut = path.resolve(outArg);
  await mkdir(absOut, { recursive: true });
  const root = await resolveDirRoot(absOut);
  const name = member("preview.png");
  await commit(root, name, [{ path: name, bytes: pngBytes }], true, async () => undefined, signal);

  return {
    kind: "preview",
    data: {
      summary: build.preview.summary as unknown as J,
      pixelSha256: build.preview.pixelSha256,
      sha256: pngSha,
      byteCount: pngBytes.byteLength,
    },
    warnings: [],
  };
}

async function handlePackMpq(q: Request, signal: AbortSignal): Promise<Reply> {
  const stagingArg = requireArg(q, 0, "staging-dir");
  const outFileArg = requireArg(q, 1, "out.mpq");
  const stagingRoot = await resolveDirRoot(stagingArg);
  const files = await scan(stagingRoot, DEFAULT_LIMITS);
  const ctx = makeDefaultCtx(getFlag(q, "profile") ?? "fixture-turtle-7272", signal);
  const spec: Spec = { ctx, table: null, siblings: [] };
  const mpqBytes = packMpq(files, spec);
  const mpqSha = sha256(mpqBytes);

  if (isDryRun(q)) {
    return {
      kind: "archive",
      data: {
        ready: true,
        effects: [{ op: "write", path: outFileArg, byteCount: mpqBytes.byteLength }],
      },
      warnings: [],
    };
  }

  const absOut = path.resolve(outFileArg);
  const parentDir = path.dirname(absOut);
  await mkdir(parentDir, { recursive: true });
  const parentRoot = await resolveDirRoot(parentDir);
  const name = member(path.basename(absOut));
  await commit(parentRoot, name, [{ path: name, bytes: mpqBytes }], true, async () => undefined, signal);

  return {
    kind: "archive",
    data: {
      sha256: mpqSha,
      byteCount: mpqBytes.byteLength,
      inventory: files.map((f) => f.path),
    },
    warnings: [],
  };
}

async function handleInspect(family: string, q: Request, signal: AbortSignal): Promise<Reply> {
  const filePath = requireArg(q, 0, "file");
  const bytes = await readFileBytes(filePath, DEFAULT_LIMITS.memberBytes);
  const ctx = makeDefaultCtx(getFlag(q, "profile") ?? "fixture-turtle-7272", signal);
  const tableFlag = getFlag(q, "table") ?? null;
  const spec: Spec = { ctx, table: tableFlag, siblings: [] };

  let insp: Inspection;
  switch (family) {
    case "adt":
      insp = inspectAdt(bytes, spec);
      break;
    case "wdt":
      insp = inspectWdt(bytes, spec);
      break;
    case "wdl":
      insp = inspectWdl(bytes, spec);
      break;
    case "dbc":
      insp = inspectDbc(bytes, spec);
      break;
    case "mpq":
      insp = inspectMpq(bytes, spec);
      break;
    case "blp":
      insp = inspectBlp(bytes, spec);
      break;
    case "wmo":
      insp = inspectWmo(bytes, spec);
      break;
    case "m2":
      insp = inspectM2(bytes, spec);
      break;
    default:
      failCmd(2, "INVALID_FAMILY", "inspect", `Unsupported format family "${family}".`, family);
  }

  return {
    kind: "inspection",
    data: inspectionToData(insp),
    warnings: [],
  };
}

async function handleOptimize(q: Request, signal: AbortSignal): Promise<Reply> {
  const bpPath = requireArg(q, 0, "blueprint");
  const outArg = getFlag(q, "out") ?? "review";
  const iterations = parseIntFlag(q, "iterations", 20, 1, 100);
  const evaluations = parseIntFlag(q, "evaluations", 256, 1, 4096);
  const inp = await loadBlueprintInputs(bpPath, q, signal);

  if (isDryRun(q)) {
    return {
      kind: "optimization",
      data: {
        ready: true,
        effects: [
          {
            op: "write",
            path: path.join(outArg, "optimization-trace.json"),
            iterations,
            evaluations,
          },
          {
            op: "write",
            path: path.join(outArg, "candidate.blueprint.json"),
            conditional: true,
          },
        ],
      },
      warnings: [],
    };
  }

  const policy = defaultPolicy();
  const result = await optimize(inp, policy, iterations, evaluations, null);

  const traceBytes = canonical(result.trace as unknown as J);
  const traceSha = sha256(traceBytes);

  const absOut = path.resolve(outArg);
  await mkdir(absOut, { recursive: true });
  const root = await resolveDirRoot(absOut);

  const traceName = member("optimization-trace.json");
  await commit(root, traceName, [{ path: traceName, bytes: traceBytes }], true, async () => undefined, signal);

  if (result.candidate !== null) {
    const candBytes = canonical(result.candidate as unknown as J);
    const candName = member("candidate.blueprint.json");
    await commit(root, candName, [{ path: candName, bytes: candBytes }], true, async () => undefined, signal);
  }

  return {
    kind: "optimization",
    data: {
      baseline: result.trace.baseline as unknown as J,
      best: result.trace.best as unknown as J,
      stopReason: result.trace.stopReason,
      traceSha256: traceSha,
      eligible: result.trace.eligible,
    },
    warnings: [],
  };
}

async function handleExport(q: Request, signal: AbortSignal): Promise<Reply> {
  const bundleDir = requireArg(q, 0, "bundle");
  const receiptPath = getFlag(q, "receipt");
  const outArg = getFlag(q, "out");
  if (!receiptPath) failCmd(2, "MISSING_RECEIPT", "export", "Flag --receipt <file> is required.");
  if (!outArg) failCmd(2, "MISSING_OUT", "export", "Flag --out <dir> is required.");

  const packState = await loadBundlePackState(bundleDir, q, signal);
  const ctx = packState.ctx;
  const receipt: Receipt = await readReceiptFile(receiptPath, ctx.limits);
  const srcRoot = await resolveDirRoot(bundleDir);
  const verified = await verifyBundle(srcRoot, receipt, ctx);

  if (isDryRun(q)) {
    return {
      kind: "export",
      data: {
        ready: true,
        effects: [{ op: "copy-bundle", path: outArg, bundleId: verified.receipt.bundleId }],
      },
      warnings: [],
    };
  }

  const absOut = path.resolve(outArg);
  const parentDir = path.dirname(absOut);
  await mkdir(parentDir, { recursive: true });
  const parentRoot = await resolveDirRoot(parentDir);
  const destName = member(path.basename(absOut));
  const copied = await copyBundle(verified, parentRoot, destName, ctx);

  return {
    kind: "export",
    data: {
      receipt: copied as unknown as J,
    },
    warnings: [],
  };
}

async function handleRollbackCheck(q: Request, signal: AbortSignal): Promise<Reply> {
  const bundleDir = requireArg(q, 0, "bundle");
  const receiptPath = getFlag(q, "receipt");
  if (!receiptPath) failCmd(2, "MISSING_RECEIPT", "rollback check", "Flag --receipt <file> is required.");

  const packState = await loadBundlePackState(bundleDir, q, signal);
  const ctx = packState.ctx;
  const receipt = await readReceiptFile(receiptPath, ctx.limits);
  const srcRoot = await resolveDirRoot(bundleDir);
  const verified = await verifyBundle(srcRoot, receipt, ctx);
  const pairFilter = getFlag(q, "pair") ?? null;
  const pairs = checkPairs(verified, pairFilter);

  return {
    kind: "rollback_review",
    data: {
      pairs: pairs as unknown as J,
    },
    warnings: [],
  };
}

async function handlePlaytestPlan(q: Request, signal: AbortSignal): Promise<Reply> {
  const bpPath = requireArg(q, 0, "blueprint");
  const inp = await loadBlueprintInputs(bpPath, q, signal);
  const build = await evaluate(inp, null);
  if (!build.dungeon) {
    failCmd(2, "PLAYTEST_PLAN_UNAVAILABLE", "playtest plan", "No playtest dungeon plan emitted for blueprint.");
  }
  return {
    kind: "playtest_review",
    data: {
      document: build.dungeon.document as unknown as J,
      sha256: build.dungeon.member.sha256,
      bindings: build.dungeon.binding.bindings as unknown as J,
    },
    warnings: [],
  };
}

async function handlePlaytestValidate(q: Request, signal: AbortSignal): Promise<Reply> {
  const bundleDir = requireArg(q, 0, "bundle");
  const receiptPath = getFlag(q, "receipt");
  if (!receiptPath) failCmd(2, "MISSING_RECEIPT", "playtest validate", "Flag --receipt <file> is required.");

  const packState = await loadBundlePackState(bundleDir, q, signal);
  const ctx = packState.ctx;
  const receipt = await readReceiptFile(receiptPath, ctx.limits);
  const srcRoot = await resolveDirRoot(bundleDir);
  const verified = await verifyBundle(srcRoot, receipt, ctx);
  const findings = checkPlaytest(verified, ctx);
  const blockers = findings.filter((f) => f.severity === "error");

  return {
    kind: "playtest_review",
    data: {
      checks: findings as unknown as J,
      blockers: blockers as unknown as J,
    },
    warnings: [],
  };
}

async function handlePlaytestDryRun(q: Request, signal: AbortSignal): Promise<Reply> {
  const bundleDir = requireArg(q, 0, "bundle");
  const receiptPath = getFlag(q, "receipt");
  if (!receiptPath) failCmd(2, "MISSING_RECEIPT", "playtest dry-run", "Flag --receipt <file> is required.");

  const packState = await loadBundlePackState(bundleDir, q, signal);
  const ctx = packState.ctx;
  const receipt = await readReceiptFile(receiptPath, ctx.limits);
  const srcRoot = await resolveDirRoot(bundleDir);
  const verified = await verifyBundle(srcRoot, receipt, ctx);

  const configPath = getFlag(q, "config");
  const runnerConfig = configPath
    ? safeValidate(
        "v1/attached-runner-config",
        parse(await readFileBytes(configPath, ctx.limits.jsonBytes), ctx.limits),
        configPath,
      )
    : buildDefaultRunnerConfig(ctx.target.profileId, verified.manifest.playtest?.planPath);

  return rehearsePlaytest(verified, runnerConfig, ctx);
}

async function handlePlaytestAttach(q: Request): Promise<Reply> {
  const approval = getFlag(q, "approval");
  if (!approval || approval.trim().length === 0) {
    failCmd(
      3,
      "PLAYTEST_CONSENT_REQUIRED",
      "playtest attach",
      "Attached playtest requires explicit G5 owner approval (--approval <ref>) and isolated operator consent.",
    );
  }
  failCmd(
    6,
    "PLAYTEST_ATTACH_UNAVAILABLE",
    "playtest attach",
    "Live playtest attach is unavailable in the offline hmd CLI. Use the separate isolated operator entry under G5 authorization.",
  );
}

async function handlePlaytestAnalyze(q: Request, signal: AbortSignal): Promise<Reply> {
  const bundleDir = requireArg(q, 0, "bundle");
  const receiptPath = getFlag(q, "receipt");
  const runPath = getFlag(q, "run");
  const telemetryPath = getFlag(q, "telemetry");
  if (!receiptPath) failCmd(2, "MISSING_RECEIPT", "playtest analyze", "Flag --receipt <file> is required.");
  if (!runPath) failCmd(2, "MISSING_RUN", "playtest analyze", "Flag --run <file> is required.");
  if (!telemetryPath) failCmd(2, "MISSING_TELEMETRY", "playtest analyze", "Flag --telemetry <file> is required.");

  const packState = await loadBundlePackState(bundleDir, q, signal);
  const ctx = packState.ctx;
  const receipt = await readReceiptFile(receiptPath, ctx.limits);
  const srcRoot = await resolveDirRoot(bundleDir);
  const verified = await verifyBundle(srcRoot, receipt, ctx);

  const runDoc = safeValidate(
    "v1/playtest-run-manifest",
    parse(await readFileBytes(runPath, ctx.limits.jsonBytes), ctx.limits),
    runPath,
  );
  const rawTelemetryBytes = await readFileBytes(telemetryPath, ctx.limits.jsonBytes);
  const telemetryDoc = safeValidate(
    "v1/playtest-telemetry",
    parse(rawTelemetryBytes, ctx.limits),
    telemetryPath,
  );

  // Locate the bundle's blueprint if present in bundleDir or surrounding packDir
  const bpRef = Array.isArray(verified.manifest.inputs)
    ? verified.manifest.inputs.find((entry) => entry.kind === "blueprint")
    : undefined;
  const candidateBpPaths: string[] = [path.join(path.resolve(bundleDir), "blueprint.json")];
  if (packState.packDir !== null) {
    if (bpRef?.id) {
      candidateBpPaths.push(path.join(packState.packDir, "blueprints", `${bpRef.id}.json`));
    }
    if (verified.manifest.playtest?.planName) {
      candidateBpPaths.push(
        path.join(packState.packDir, "blueprints", `${verified.manifest.playtest.planName}.json`),
      );
    }
  }
  let resolvedBpPath: string | null = null;
  for (const cand of candidateBpPaths) {
    if (await fileExists(cand)) {
      resolvedBpPath = cand;
      break;
    }
  }
  if (resolvedBpPath === null) {
    failCmd(
      4,
      "BLUEPRINT_NOT_FOUND",
      "playtest analyze",
      `Could not locate bundle blueprint. Searched: ${candidateBpPaths.join(", ")}.`,
      candidateBpPaths,
    );
  }
  const inp = await loadBlueprintInputs(resolvedBpPath, q, signal);

  const result = analyzePlaytest(verified, inp, runDoc, telemetryDoc, rawTelemetryBytes);

  return {
    kind: "playtest_feedback",
    data: {
      feedback: result.feedback as unknown as J,
      patches: result.patches as unknown as J,
    },
    warnings: [],
  };
}

export async function dispatch(q: Request, signal: AbortSignal): Promise<Reply> {
  if (signal.aborted) {
    failCmd(5, "CANCELLED", q.verb, "Command cancelled before dispatch.");
  }

  switch (q.verb) {
    case "help":
      return handleHelp(q);
    case "version":
      return {
        kind: "capabilities",
        data: {
          name: "hmd",
          version: TOOL_VERSION,
        },
        warnings: [],
      };
    case "doctor":
      return handleDoctor();
    case "schema":
      return handleSchema(q);
    case "init":
      return handleInit(q, signal);
    case "new world":
      return handleNew("world", q, signal);
    case "new area":
      return handleNew("area", q, signal);
    case "new instance":
      return handleNew("instance", q, signal);
    case "plan":
      return handlePlan(q, signal);
    case "validate":
      return handleValidate(q, signal);
    case "compile":
      return handleCompile(q, signal);
    case "preview":
      return handlePreview(q, signal);
    case "pack-mpq":
      return handlePackMpq(q, signal);
    case "inspect-mpq":
      return handleInspect("mpq", q, signal);
    case "optimize":
      return handleOptimize(q, signal);
    case "export":
      return handleExport(q, signal);
    case "rollback check":
      return handleRollbackCheck(q, signal);
    case "playtest plan":
      return handlePlaytestPlan(q, signal);
    case "playtest validate":
      return handlePlaytestValidate(q, signal);
    case "playtest dry-run":
      return handlePlaytestDryRun(q, signal);
    case "playtest attach":
      return handlePlaytestAttach(q);
    case "playtest analyze":
      return handlePlaytestAnalyze(q, signal);
    case "reference ingest":
      return handleReferenceIngest(q);
    case "reference analyze":
      return handleReferenceAnalyze(q);
    case "reference coverage":
      return handleReferenceCoverage(q);
    case "blueprint propose":
      return handleBlueprintPropose(q);
    case "blueprint compare":
      return handleBlueprintCompare(q);
    case "encounter infer":
      return handleEncounterInfer(q);
    case "patrol infer":
      return handlePatrolInfer(q);
    case "creative enhance":
      return handleCreativeEnhance(q);
    case "workflow plan":
      return handleWorkflowPlan(q);
    case "preview html":
      return handlePreviewHtml(q, signal);
    case "playtest doctor":
      return handlePlaytestDoctor(q);
    case "playtest install":
      return handlePlaytestInstall(q);
    case "playtest build":
      return handlePlaytestBuild(q);
    case "playtest configure":
      return handlePlaytestConfigure(q, signal);
    case "playtest run":
      return handlePlaytestRun(q, signal);
    case "playtest status":
      return handlePlaytestStatus(q);
    case "playtest stop":
      return handlePlaytestStop(q, signal);
    case "playtest report":
      return handlePlaytestReport(q);
    case "playtest compare":
      return handlePlaytestCompare(q);
    default:
      if (q.verb.startsWith("inspect ")) {
        return handleInspect(q.verb.slice("inspect ".length), q, signal);
      }
      failCmd(2, "UNKNOWN_COMMAND", "dispatch", `Unknown command: "${q.verb}".`, q.verb);
  }
}
