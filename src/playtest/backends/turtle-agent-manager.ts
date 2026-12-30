import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { HmdError } from "../../core/errors.ts";
import { canonical, sha256 } from "../../core/hash.ts";
import type { J, Sha } from "../../core/types.ts";
import {
  PINNED_TURTLE_AGENT_COMMIT,
  REQUIRED_GO_VERSION,
  evaluateTurtleAgentBlockers,
  probeHostCapabilities,
  type HostCapabilityReport,
} from "./backend-registry.ts";

export type ManagedCheckoutInspection = {
  readonly path: string;
  readonly exists: boolean;
  readonly headSha: string | null;
  readonly pinnedSha: string;
  readonly shaMatches: boolean;
  readonly isClean: boolean | null;
  readonly originUrl: string | null;
  readonly goModVersion: string | null;
  readonly licensePresent: boolean;
  readonly noticePresent: boolean;
  readonly errors: readonly string[];
};

export type ArgvCommand = {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly envOverrides: Readonly<Record<string, string>>;
  readonly shell: false;
  readonly description: string;
};

export type ExecutionPlan = {
  readonly action: "install" | "build";
  readonly mode: "nocgo" | "cgo-detour";
  readonly executable: boolean;
  readonly pinnedCommit: string;
  readonly targetPath: string;
  readonly blockers: readonly string[];
  readonly commands: readonly ArgvCommand[];
  readonly notes: readonly string[];
};

export type BinaryProvenanceRecord = {
  readonly schemaVersion: 1;
  readonly tool: "turtle-agent";
  readonly license: "AGPL-3.0-or-later";
  readonly commitSha: string;
  readonly buildMode: "nocgo" | "cgo-detour";
  readonly binaryPath: string;
  readonly binarySha256: Sha;
  readonly binaryByteCount: number;
  readonly builtAt: string;
  readonly goVersion: string | null;
  readonly hostPlatform: NodeJS.Platform;
  readonly hostArch: string;
  readonly previousBinaryPath: string | null;
  readonly previousBinarySha256: Sha | null;
};

export type RollbackBinaryPlan = {
  readonly action: "rollback-binary";
  readonly available: boolean;
  readonly currentBinaryPath: string;
  readonly currentBinarySha256: Sha;
  readonly restoreBinaryPath: string | null;
  readonly restoreBinarySha256: Sha | null;
  readonly reason: string;
  readonly steps: readonly string[];
};

function runGitReadOnly(cwd: string, args: readonly string[]): {
  readonly ok: boolean;
  readonly stdout: string;
  readonly error: string | null;
} {
  try {
    const stdout = execFileSync("git", ["--no-optional-locks", "-C", cwd, ...args], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    }).trim();
    return { ok: true, stdout, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, stdout: "", error: msg.split(/\r?\n/)[0] ?? msg };
  }
}

export function resolveManagedTurtleAgentDir(workspaceRoot = process.cwd()): string {
  return path.resolve(workspaceRoot, "tools", "external", "turtle-agent");
}

function parseGoModVersion(goModPath: string): string | null {
  if (!fs.existsSync(goModPath)) return null;
  const text = fs.readFileSync(goModPath, "utf8");
  const m = /^go\s+(\S+)\s*$/m.exec(text);
  return m?.[1] ?? null;
}

export function inspectManagedCheckout(options: {
  readonly workspaceRoot?: string;
  readonly checkoutPath?: string;
  readonly pinnedCommit?: string;
} = {}): ManagedCheckoutInspection {
  const checkoutPath = options.checkoutPath
    ? path.resolve(options.checkoutPath)
    : resolveManagedTurtleAgentDir(options.workspaceRoot);
  const pinnedSha = options.pinnedCommit ?? PINNED_TURTLE_AGENT_COMMIT;

  if (!fs.existsSync(checkoutPath)) {
    return {
      path: checkoutPath,
      exists: false,
      headSha: null,
      pinnedSha,
      shaMatches: false,
      isClean: null,
      originUrl: null,
      goModVersion: null,
      licensePresent: false,
      noticePresent: false,
      errors: [`Managed checkout directory does not exist: ${checkoutPath}`],
    };
  }

  const errors: string[] = [];
  const headRes = runGitReadOnly(checkoutPath, ["rev-parse", "HEAD"]);
  const headSha = headRes.ok ? headRes.stdout : null;
  if (!headRes.ok) errors.push(`git rev-parse HEAD failed: ${headRes.error}`);

  const statusRes = runGitReadOnly(checkoutPath, ["status", "--porcelain"]);
  const isClean = statusRes.ok ? statusRes.stdout.length === 0 : null;
  if (!statusRes.ok) errors.push(`git status --porcelain failed: ${statusRes.error}`);

  const originRes = runGitReadOnly(checkoutPath, ["config", "--get", "remote.origin.url"]);
  const originUrl = originRes.ok ? originRes.stdout : null;

  const goModVersion = parseGoModVersion(path.join(checkoutPath, "go.mod"));
  const licensePresent = fs.existsSync(path.join(checkoutPath, "LICENSE"));
  const noticePresent = fs.existsSync(path.join(checkoutPath, "NOTICE"));

  if (!licensePresent) errors.push("LICENSE file missing in managed checkout.");
  if (!noticePresent) errors.push("NOTICE file missing in managed checkout.");
  if (headSha && headSha !== pinnedSha) {
    errors.push(`HEAD ${headSha} does not match pinned commit ${pinnedSha}.`);
  }

  return {
    path: checkoutPath,
    exists: true,
    headSha,
    pinnedSha,
    shaMatches: headSha === pinnedSha,
    isClean,
    originUrl,
    goModVersion,
    licensePresent,
    noticePresent,
    errors,
  };
}

export function planInstall(options: {
  readonly workspaceRoot?: string;
  readonly repoUrl?: string;
  readonly pinnedCommit?: string;
  readonly host?: HostCapabilityReport;
} = {}): ExecutionPlan {
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const targetPath = resolveManagedTurtleAgentDir(workspaceRoot);
  const pinnedCommit = options.pinnedCommit ?? PINNED_TURTLE_AGENT_COMMIT;
  const repoUrl = options.repoUrl ?? "https://gitlab.com/tortoisebots/turtle-agent.git";
  const host = options.host ?? probeHostCapabilities({ workspaceRoot });

  const blockers: string[] = [];
  if (!host.tools.git.available) {
    blockers.push("git is not available on PATH.");
  }

  const commands: ArgvCommand[] = [];
  if (!fs.existsSync(targetPath)) {
    commands.push({
      program: "git",
      args: ["clone", "--no-checkout", repoUrl, targetPath],
      cwd: workspaceRoot,
      envOverrides: {},
      shell: false,
      description: "Clone turtle-agent into project-local tools/external/turtle-agent without checkout.",
    });
    commands.push({
      program: "git",
      args: ["-C", targetPath, "checkout", "--detach", pinnedCommit],
      cwd: workspaceRoot,
      envOverrides: {},
      shell: false,
      description: `Detach HEAD at pinned commit ${pinnedCommit}.`,
    });
  } else {
    commands.push({
      program: "git",
      args: ["--no-optional-locks", "-C", targetPath, "rev-parse", "HEAD"],
      cwd: workspaceRoot,
      envOverrides: {},
      shell: false,
      description: `Verify existing managed checkout is pinned at ${pinnedCommit}.`,
    });
  }

  return {
    action: "install",
    mode: "nocgo",
    executable: blockers.length === 0,
    pinnedCommit,
    targetPath,
    blockers,
    commands,
    notes: [
      "Zero shell interpolation: commands are explicit argv arrays with shell: false.",
      "Never modifies references/turtle-agent or installs system-wide packages.",
    ],
  };
}

export function planBuild(options: {
  readonly workspaceRoot?: string;
  readonly mode?: "nocgo" | "cgo-detour";
  readonly outputBinaryPath?: string;
  readonly pinnedCommit?: string;
  readonly host?: HostCapabilityReport;
} = {}): ExecutionPlan {
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const targetPath = resolveManagedTurtleAgentDir(workspaceRoot);
  const mode = options.mode ?? "nocgo";
  const pinnedCommit = options.pinnedCommit ?? PINNED_TURTLE_AGENT_COMMIT;
  const host = options.host ?? probeHostCapabilities({ workspaceRoot });
  const defaultBinaryName = host.platform === "win32" ? "turtle-agent.exe" : "turtle-agent";
  const outputBinaryPath = options.outputBinaryPath
    ? path.resolve(options.outputBinaryPath)
    : path.join(workspaceRoot, "local-data", "turtle-agent", "bin", defaultBinaryName);

  const blockers = [...evaluateTurtleAgentBlockers(host).filter((b) => !b.includes("No built turtle-agent binary") && !b.includes("No native Windows turtle-agent.exe binary"))];
  if (mode === "cgo-detour" && !host.tools.cpp17.available) {
    blockers.push("cgo-detour build requires a C++17 compiler (g++, clang++, or cl), which is missing.");
  }

  const goProgram = host.tools.go.available && host.tools.go.path ? host.tools.go.path : "go";
  const cgoVal = mode === "cgo-detour" ? "1" : "0";
  const commands: ArgvCommand[] = [
    {
      program: goProgram,
      args: ["build", "-trimpath", "-o", outputBinaryPath, "./cmd/turtle-agent"],
      cwd: targetPath,
      envOverrides: {
        CGO_ENABLED: cgoVal,
        GOTOOLCHAIN: "local",
      },
      shell: false,
      description:
        mode === "cgo-detour"
          ? "Build turtle-agent with cgo Detour navmesh support (path_to / walk_path enabled; requires C++17 compiler)."
          : "Build turtle-agent without cgo (CGO_ENABLED=0; path_to / walk_path return navmesh.ErrNoEngine).",
    },
  ];

  return {
    action: "build",
    mode,
    executable: blockers.length === 0,
    pinnedCommit,
    targetPath,
    blockers,
    commands,
    notes: [
      `Requires go ${REQUIRED_GO_VERSION} (uses tools/local/go/bin/go.exe on Windows when available) with GOTOOLCHAIN=local.`,
      host.platform === "win32"
        ? "Targets native Windows turtle-agent.exe; WSL2/Linux is not required for nocgo builds."
        : "Targets native platform binary.",
      "Zero shell interpolation: commands use explicit argv arrays with shell: false.",
      "Binary output is kept outside published hmd bundles and outside references/.",
    ],
  };
}

export function buildConfigTemplate(options: {
  readonly port?: number;
  readonly slotRef?: string;
  readonly realmRef?: string;
  readonly accountRef?: string;
  readonly mmapsDir?: string;
  readonly planDir?: string;
} = {}): Readonly<Record<string, J>> {
  const port = options.port ?? 18080;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new HmdError({
      exit: 2,
      code: "RPC_INVALID_PORT",
      stage: "turtle-agent-manager",
      message: `Template RPC port must be 1..65535; got ${String(port)}.`,
      path: "/rpc/port",
      span: null,
      profile: null,
      expected: "1..65535",
      observed: port,
      retryable: false,
    });
  }
  return {
    schema_note: "REDACTED TEMPLATE - DO NOT COMMIT REAL CREDENTIALS OR TOKENS",
    realm: {
      host: "127.0.0.1",
      port_ref: "<SET_ISOLATED_TEST_REALM_PORT>",
      name_ref: options.realmRef ?? "<ISOLATED_TEST_REALM_ALIAS>",
    },
    account: {
      username_ref: options.accountRef ?? "<SLOT_ACCOUNT_ALIAS>",
      password_ref: "<OPERATOR_VAULT_SECRET_REF>",
    },
    rpc: {
      host: "127.0.0.1",
      port,
      rpc_auth: "on",
      token_ref: "<OPERATOR_SLOT_CLI_TOKEN_REF>",
    },
    slot: options.slotRef ?? "slot-0",
    paths: {
      mmaps: options.mmapsDir ?? "<ISOLATED_TEST_MMAPS_DIR>",
      dungeons: options.planDir ?? "<HMD_BUNDLE_PLAYTEST_DIR>",
    },
  };
}

function assertOutsideProtectedTrees(filePath: string, workspaceRoot: string): void {
  const resolved = path.resolve(filePath);
  const refsDir = path.resolve(workspaceRoot, "references");
  const promptsDir = path.resolve(workspaceRoot, "docs", "prompts");
  const extClone = resolveManagedTurtleAgentDir(workspaceRoot);
  const lower = resolved.toLowerCase();
  if (
    lower.startsWith(refsDir.toLowerCase() + path.sep) ||
    lower === refsDir.toLowerCase() ||
    lower.startsWith(promptsDir.toLowerCase() + path.sep) ||
    lower === promptsDir.toLowerCase() ||
    lower.startsWith(extClone.toLowerCase() + path.sep) ||
    lower === extClone.toLowerCase()
  ) {
    throw new HmdError({
      exit: 3,
      code: "PROVENANCE_PROTECTED_PATH",
      stage: "turtle-agent-manager",
      message: `Refusing to write provenance metadata inside protected directory: ${resolved}`,
      path: resolved,
      span: null,
      profile: null,
      expected: "path outside references/, docs/prompts/, and tools/external/turtle-agent/",
      observed: resolved,
      retryable: false,
    });
  }
}

export function recordBuildProvenance(options: {
  readonly binaryPath: string;
  readonly metadataPath: string;
  readonly commitSha?: string;
  readonly buildMode: "nocgo" | "cgo-detour";
  readonly goVersion: string | null;
  readonly previous?: BinaryProvenanceRecord | null;
  readonly workspaceRoot?: string;
}): BinaryProvenanceRecord {
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const binaryPath = path.resolve(options.binaryPath);
  const metadataPath = path.resolve(options.metadataPath);
  assertOutsideProtectedTrees(metadataPath, workspaceRoot);

  if (!fs.existsSync(binaryPath) || !fs.statSync(binaryPath).isFile()) {
    throw new HmdError({
      exit: 4,
      code: "BINARY_NOT_FOUND",
      stage: "turtle-agent-manager",
      message: `Cannot record provenance: binary not found at ${binaryPath}`,
      path: binaryPath,
      span: null,
      profile: null,
      expected: "existing regular file",
      observed: "missing",
      retryable: false,
    });
  }

  const buf = fs.readFileSync(binaryPath);
  const digest = sha256(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  const record: BinaryProvenanceRecord = {
    schemaVersion: 1,
    tool: "turtle-agent",
    license: "AGPL-3.0-or-later",
    commitSha: options.commitSha ?? PINNED_TURTLE_AGENT_COMMIT,
    buildMode: options.buildMode,
    binaryPath,
    binarySha256: digest,
    binaryByteCount: buf.byteLength,
    builtAt: new Date().toISOString(),
    goVersion: options.goVersion,
    hostPlatform: process.platform,
    hostArch: process.arch,
    previousBinaryPath: options.previous?.binaryPath ?? null,
    previousBinarySha256: options.previous?.binarySha256 ?? null,
  };

  fs.mkdirSync(path.dirname(metadataPath), { recursive: true });
  const bytes = canonical(record as unknown as J);
  fs.writeFileSync(metadataPath, bytes);
  return record;
}

export function rollbackBinaryPlan(record: BinaryProvenanceRecord): RollbackBinaryPlan {
  if (!record.previousBinaryPath || !record.previousBinarySha256) {
    return {
      action: "rollback-binary",
      available: false,
      currentBinaryPath: record.binaryPath,
      currentBinarySha256: record.binarySha256,
      restoreBinaryPath: null,
      restoreBinarySha256: null,
      reason: "No previous verified binary is recorded in provenance metadata.",
      steps: [],
    };
  }
  const prevExists = fs.existsSync(record.previousBinaryPath);
  if (!prevExists) {
    return {
      action: "rollback-binary",
      available: false,
      currentBinaryPath: record.binaryPath,
      currentBinarySha256: record.binarySha256,
      restoreBinaryPath: record.previousBinaryPath,
      restoreBinarySha256: record.previousBinarySha256,
      reason: `Recorded previous binary no longer exists at ${record.previousBinaryPath}.`,
      steps: [],
    };
  }
  const buf = fs.readFileSync(record.previousBinaryPath);
  const actualSha = sha256(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  if (actualSha !== record.previousBinarySha256) {
    return {
      action: "rollback-binary",
      available: false,
      currentBinaryPath: record.binaryPath,
      currentBinarySha256: record.binarySha256,
      restoreBinaryPath: record.previousBinaryPath,
      restoreBinarySha256: record.previousBinarySha256,
      reason: `Previous binary SHA-256 drift detected: expected ${record.previousBinarySha256}, observed ${actualSha}.`,
      steps: [],
    };
  }
  return {
    action: "rollback-binary",
    available: true,
    currentBinaryPath: record.binaryPath,
    currentBinarySha256: record.binarySha256,
    restoreBinaryPath: record.previousBinaryPath,
    restoreBinarySha256: record.previousBinarySha256,
    reason: "Previous verified binary exists and SHA-256 matches provenance record.",
    steps: [
      `Stop any running turtle-agent process and verify no orphan PID remains.`,
      `Repoint runner binaryPath to ${record.previousBinaryPath} (sha256 ${record.previousBinarySha256}).`,
      `Run loopback readiness check (status RPC) before resuming any playtest.`,
    ],
  };
}
