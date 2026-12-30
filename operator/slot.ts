import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { HmdError } from "../src/core/errors.ts";
import { sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import { validate } from "../src/core/registry.ts";
import { parseResultOrEnvelope } from "../src/playtest/rpc-client.ts";
import type { Ctx, Doc, J, Run, Verified } from "../src/core/types.ts";

export type AttachOptions = {
  readonly binaryPath?: string;
  readonly expectedBinarySha256?: string;
  readonly slotDir?: string;
  readonly platform?: NodeJS.Platform;
  readonly coreRevisionSha256?: string;
  readonly serverSchemaSha256?: string;
  readonly navigationSha256?: string;
};

const execFileAsync = promisify(execFile);
const MAX_OUTPUT_BYTES = 1024 * 1024;
const PROXY_ENV_KEYS = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
] as const;

function asRec(v: unknown): Readonly<Record<string, J>> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Readonly<Record<string, J>>)
    : null;
}

function asStr(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function asNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export async function attach(
  v: Verified,
  r: Doc<"v1/attached-runner-config">,
  approval: string,
  c: Ctx,
  options?: AttachOptions,
): Promise<Run> {
  // Validate runner config against closed Draft 2020-12 schema
  const cfgBytes = new TextEncoder().encode(JSON.stringify(r));
  validate("v1/attached-runner-config", parse(cfgBytes, c.limits));

  // Strict G5 consent and isolation guards (disabled by default)
  if (r["enabled"] !== true) {
    throw new HmdError({
      exit: 3,
      code: "ATTACH_DISABLED",
      stage: "operator",
      message: "Attached playtest runner is disabled by default (enabled must be true under G5 authorization).",
      path: "/enabled",
      span: null,
      profile: null,
      expected: true,
      observed: r["enabled"] ?? null,
      retryable: false,
    });
  }
  if (r["evidenceMode"] !== "observed" || v.manifest.evidenceMode !== "observed") {
    throw new HmdError({
      exit: 3,
      code: "ATTACH_SYNTHETIC_REFUSED",
      stage: "operator",
      message: "Attached playtest refuses synthetic bundles or synthetic runner configs even on loopback.",
      path: "/evidenceMode",
      span: null,
      profile: null,
      expected: "observed",
      observed: { runner: r["evidenceMode"] ?? null, bundle: v.manifest.evidenceMode },
      retryable: false,
    });
  }
  if (r["testEnvironment"] !== "isolated-test") {
    throw new HmdError({
      exit: 3,
      code: "ATTACH_ENV_REFUSED",
      stage: "operator",
      message: "Attached playtest is restricted to testEnvironment='isolated-test'.",
      path: "/testEnvironment",
      span: null,
      profile: null,
      expected: "isolated-test",
      observed: r["testEnvironment"] ?? null,
      retryable: false,
    });
  }
  const requiredApprovalRef = asStr(r["approvalRef"]);
  if (!approval || approval.trim().length === 0 || approval !== requiredApprovalRef) {
    throw new HmdError({
      exit: 3,
      code: "ATTACH_CONSENT_MISSING",
      stage: "operator",
      message: "Missing or mismatched G5 approval reference for attached playtest.",
      path: "/approvalRef",
      span: null,
      profile: null,
      expected: requiredApprovalRef,
      observed: approval || null,
      retryable: false,
    });
  }

  const rpc = asRec(r["rpc"])!;
  if (rpc["host"] !== "127.0.0.1") {
    throw new HmdError({
      exit: 3,
      code: "RPC_NON_LOOPBACK",
      stage: "operator",
      message: `Attached RPC host must be literal "127.0.0.1"; rejected "${String(rpc["host"])}".`,
      path: "/rpc/host",
      span: null,
      profile: null,
      expected: "127.0.0.1",
      observed: rpc["host"] ?? null,
      retryable: false,
    });
  }
  if (rpc["auth"] !== "required") {
    throw new HmdError({
      exit: 3,
      code: "RPC_AUTH_REQUIRED",
      stage: "operator",
      message: "Attached RPC requires auth='required'.",
      path: "/rpc/auth",
      span: null,
      profile: null,
      expected: "required",
      observed: rpc["auth"] ?? null,
      retryable: false,
    });
  }
  if (rpc["transport"] !== "upstream-slot-cli") {
    throw new HmdError({
      exit: 3,
      code: "RPC_TRANSPORT_REFUSED",
      stage: "operator",
      message: "Attached RPC transport must be 'upstream-slot-cli'.",
      path: "/rpc/transport",
      span: null,
      profile: null,
      expected: "upstream-slot-cli",
      observed: rpc["transport"] ?? null,
      retryable: false,
    });
  }

  for (const key of PROXY_ENV_KEYS) {
    const val = process.env[key];
    if (typeof val === "string" && val.trim().length > 0) {
      throw new HmdError({
        exit: 3,
        code: "ATTACH_PROXY_REFUSED",
        stage: "operator",
        message: `Proxy environment variable "${key}" must be unset for isolated loopback playtest.`,
        path: null,
        span: null,
        profile: null,
        expected: "unset",
        observed: key,
        retryable: false,
      });
    }
  }

  if (c.signal.aborted) {
    throw new HmdError({
      exit: 5,
      code: "CANCELLED",
      stage: "operator",
      message: "Attached playtest cancelled before spawning helper subprocess.",
      path: null,
      span: null,
      profile: null,
      expected: "active signal",
      observed: "aborted",
      retryable: false,
    });
  }

  // Allow Linux and native Windows 11 (turtle-agent.exe with stdlib Windows slot-lease shims)
  const platform = options?.platform ?? process.platform;
  if (platform !== "linux" && platform !== "win32") {
    throw new HmdError({
      exit: 6,
      code: "ATTACH_UNSUPPORTED_PLATFORM",
      stage: "operator",
      message: `Attached slot playtest requires Linux or Windows 11 (native slot leases); refused on platform "${platform}".`,
      path: null,
      span: null,
      profile: null,
      expected: "linux | win32",
      observed: platform,
      retryable: false,
    });
  }

  // Require explicit absolute binary path instead of bare PATH lookup
  const binaryPath = options?.binaryPath ?? process.env["HMD_TURTLE_AGENT_BIN"] ?? "";
  if (!binaryPath || !path.isAbsolute(binaryPath)) {
    throw new HmdError({
      exit: 2,
      code: "AGENT_BINARY_NOT_ABSOLUTE",
      stage: "operator",
      message: `Attached turtle-agent binary path must be an absolute path; got "${binaryPath}".`,
      path: "/binaryRef",
      span: null,
      profile: null,
      expected: "absolute path to turtle-agent binary",
      observed: binaryPath || null,
      retryable: false,
    });
  }

  // Require slot dir containing slot.json
  const slotRef = asStr(r["slotRef"]) ?? "slot-0";
  const slotDir = options?.slotDir ?? "";
  const slotManifestPath = slotDir ? path.join(slotDir, "slot.json") : "";
  if (
    !slotDir ||
    !existsSync(slotManifestPath) ||
    !statSync(slotManifestPath).isFile()
  ) {
    throw new HmdError({
      exit: 2,
      code: "AGENT_SLOT_MANIFEST_MISSING",
      stage: "operator",
      message: `Slot directory "${slotDir}" must contain a regular slot.json manifest.`,
      path: "/slotRef",
      span: null,
      profile: null,
      expected: "directory containing slot.json",
      observed: slotDir || null,
      retryable: false,
    });
  }

  // Verify binary exists as a regular file and check optional expected digest BEFORE exec
  if (!existsSync(binaryPath) || !statSync(binaryPath).isFile()) {
    throw new HmdError({
      exit: 6,
      code: "AGENT_UNAVAILABLE",
      stage: "operator",
      message: `External turtle-agent helper binary not found or not a regular file at "${binaryPath}".`,
      path: null,
      span: null,
      profile: null,
      expected: "regular file at installed turtle-agent binary path",
      observed: binaryPath,
      retryable: false,
    });
  }
  const binarySha256 = sha256(readFileSync(binaryPath));
  if (
    options?.expectedBinarySha256 !== undefined &&
    binarySha256 !== options.expectedBinarySha256
  ) {
    throw new HmdError({
      exit: 3,
      code: "AGENT_BINARY_DIGEST_MISMATCH",
      stage: "operator",
      message: `External turtle-agent binary SHA-256 mismatch: expected "${options.expectedBinarySha256}", observed "${binarySha256}".`,
      path: "/binaryRef",
      span: null,
      profile: null,
      expected: options.expectedBinarySha256,
      observed: binarySha256,
      retryable: false,
    });
  }

  // Minimal environment — never forwards credentials or proxy variables
  const budgets = asRec(r["budgets"]) ?? {};
  const rpcTimeoutMs = asNum(budgets["rpcTimeoutMs"]) ?? 5000;
  const minimalEnv: Record<string, string> = {};
  if (process.env["PATH"]) minimalEnv["PATH"] = process.env["PATH"];

  // Shell-free invocation of separately installed turtle-agent helper
  let rpcStdout = "";
  try {
    const out = await execFileAsync(
      binaryPath,
      ["rpc", "--raw", slotDir, "status", "{}"],
      {
        env: minimalEnv,
        timeout: rpcTimeoutMs,
        maxBuffer: MAX_OUTPUT_BYTES,
        signal: c.signal,
        windowsHide: true,
      },
    );
    rpcStdout = String(out.stdout ?? "");
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code === "ENOENT") {
      throw new HmdError({
        exit: 6,
        code: "AGENT_UNAVAILABLE",
        stage: "operator",
        message: `External turtle-agent helper binary not found at "${binaryPath}".`,
        path: null,
        span: null,
        profile: null,
        expected: "installed turtle-agent binary under G5 scope",
        observed: "ENOENT",
        retryable: false,
      });
    }
    throw new HmdError({
      exit: 5,
      code: "AGENT_RPC_FAILED",
      stage: "operator",
      message: `External turtle-agent helper failed: ${nodeErr.message}`,
      path: null,
      span: null,
      profile: null,
      expected: "exit 0 from turtle-agent",
      observed: nodeErr.code ?? "error",
      retryable: false,
    });
  }

  // Parse and validate RPC stdout (never ignore it)
  const trimmedStdout = rpcStdout.trim();
  if (!trimmedStdout) {
    throw new HmdError({
      exit: 5,
      code: "AGENT_RPC_BAD_REPLY",
      stage: "operator",
      message: "External turtle-agent helper returned empty RPC stdout.",
      path: null,
      span: null,
      profile: null,
      expected: "JSON-RPC 2.0 response or status JSON object",
      observed: "",
      retryable: false,
    });
  }
  const stdoutBytes = new TextEncoder().encode(trimmedStdout);
  let statusObj: Readonly<Record<string, J>> | null = null;
  try {
    // Upstream `turtle-agent rpc` emits either a JSON-RPC 2.0 envelope or an unwrapped result object.
    const rawVal = parse(stdoutBytes, c.limits).value;
    const rawRec = asRec(rawVal);
    const expectedId =
      rawRec && (typeof rawRec["id"] === "number" || typeof rawRec["id"] === "string")
        ? rawRec["id"]
        : 1;
    statusObj = asRec(parseResultOrEnvelope(stdoutBytes, expectedId));
  } catch (err) {
    if (err instanceof HmdError) throw err;
    throw new HmdError({
      exit: 5,
      code: "AGENT_RPC_BAD_REPLY",
      stage: "operator",
      message: "External turtle-agent helper returned invalid JSON on stdout.",
      path: null,
      span: null,
      profile: null,
      expected: "valid JSON status payload",
      observed: trimmedStdout.slice(0, 200),
      retryable: false,
    });
  }
  if (!statusObj) {
    throw new HmdError({
      exit: 5,
      code: "AGENT_RPC_BAD_REPLY",
      stage: "operator",
      message: "External turtle-agent helper status reply must be a JSON object.",
      path: null,
      span: null,
      profile: null,
      expected: "JSON object",
      observed: null,
      retryable: false,
    });
  }

  const pt = v.manifest.playtest;
  const planMember = pt ? v.members.find((m) => m.path === pt.planPath) : undefined;
  if (!pt || !planMember) {
    throw new HmdError({
      exit: 2,
      code: "PLAYTEST_PLAN_MISSING",
      stage: "operator",
      message: "Bundle manifest is missing the verified playtest plan member.",
      path: "/playtest/planPath",
      span: null,
      profile: null,
      expected: "present playtest plan member",
      observed: pt?.planPath ?? null,
      retryable: false,
    });
  }

  // Compute real SHA-256 digests; never fabricate zeroed digests
  const isSha64 = (s: string | null | undefined): s is string =>
    typeof s === "string" && /^[0-9a-f]{64}$/.test(s) && s !== "0".repeat(64);
  const coreRevisionSha256 = options?.coreRevisionSha256 ?? asStr(statusObj["coreRevisionSha256"]);
  const serverSchemaSha256 = options?.serverSchemaSha256 ?? asStr(statusObj["serverSchemaSha256"]);
  const navigationSha256 = options?.navigationSha256 ?? asStr(statusObj["navigationSha256"]);

  if (
    !isSha64(coreRevisionSha256) ||
    !isSha64(serverSchemaSha256) ||
    !isSha64(navigationSha256)
  ) {
    throw new HmdError({
      exit: 2,
      code: "ATTACH_MISSING_DIGEST",
      stage: "operator",
      message:
        "Refused: coreRevisionSha256, serverSchemaSha256, and navigationSha256 must be real 64-hex SHA-256 digests (zeroed placeholder digests are forbidden). Note: upstream turtle-agent session.StatusInfo does NOT emit these three fields, so callers must supply real 64-hex digests via options.",
      path: "/target",
      span: null,
      profile: null,
      expected: "real 64-hex SHA-256 digests",
      observed: {
        coreRevisionSha256: coreRevisionSha256 ?? null,
        serverSchemaSha256: serverSchemaSha256 ?? null,
        navigationSha256: navigationSha256 ?? null,
      },
      retryable: false,
    });
  }

  const nowIso = new Date().toISOString().slice(0, 19) + "Z";
  const run: Run = {
    schemaVersion: 1,
    runId: `run-${v.manifest.bundleId}`,
    evidenceMode: "observed",
    subject: {
      bundleId: v.manifest.bundleId,
      bundleManifestSha256: v.receipt.manifestSha256,
      blueprintSha256: v.manifest.subject.blueprintSha256,
      targetProfileId: v.manifest.subject.targetProfileId,
      targetProfileSha256: v.manifest.subject.targetProfileSha256,
      planPath: pt.planPath,
      planName: pt.planName,
      planVersion: 1,
      planSha256: planMember.sha256,
    },
    runner: {
      agentRevision: asStr(r["agentRevision"]) ?? "",
      binarySha256,
      loginBuild: c.target.client.build,
      worldBuild: c.target.client.build,
      slotAlias: slotRef,
      leaseAlias: asStr(statusObj["leaseAlias"]) ?? "lease-pending",
      processRef: asStr(statusObj["processRef"]) ?? "proc-external",
      mode: r["mode"] === "commander" ? "commander" : "leader",
      cgoNavmesh: statusObj["cgoNavmesh"] === true,
      features: [],
    },
    target: {
      serverAlias: asStr(r["serverAlias"]) ?? "isolated-test",
      coreRevisionSha256,
      serverSchemaSha256,
      mapId: pt.mapId,
      navigationSha256,
      instanceAlias: asStr(statusObj["instanceAlias"]) ?? "instance-pending",
    },
    approval: {
      approvalId: approval,
      scopeRef: asStr(r["settingsRef"]) ?? "scope-pending",
      status: "approved",
      expiresAt: null,
    },
    budgets: {
      rpcTimeoutMs: asNum(budgets["rpcTimeoutMs"]) ?? 5000,
      navTimeoutMs: asNum(budgets["navTimeoutMs"]) ?? 60000,
      combatTimeoutMs: asNum(budgets["combatTimeoutMs"]) ?? 180000,
      runTimeoutMs: asNum(budgets["runTimeoutMs"]) ?? 900000,
      maxEventPages: asNum(budgets["maxEventPages"]) ?? 128,
    },
    checkpoints: {
      offlineCheck: { status: "passed", timestamp: nowIso },
      staged: { status: "pending", timestamp: null },
      attached: { status: "passed", timestamp: nowIso },
      ready: { status: "pending", timestamp: null },
      mapped: { status: "pending", timestamp: null },
      combat: { status: "pending", timestamp: null },
      terminal: { status: "pending", timestamp: null },
      cleanup: { status: "pending", timestamp: null },
    },
    outcome: "pending",
    cleanup: "pending",
    reports: {},
  };

  validate("v1/playtest-run-manifest", parse(new TextEncoder().encode(JSON.stringify(run)), c.limits));
  return run;
}
