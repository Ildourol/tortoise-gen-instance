import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sha256 } from "../../core/hash.ts";
import type { Sha } from "../../core/types.ts";

export type BackendId = "offline-mock" | "turtle-agent" | "tortoisebots" | "combined";

export type BackendLicenseBoundary = {
  readonly spdx: string;
  readonly boundary: "in-process" | "external-subprocess" | "hybrid-external";
  readonly vendored: false;
  readonly loopbackOnly: true;
  readonly allowedHost: "127.0.0.1";
  readonly notes: string;
};

export type ToolProbe = {
  readonly name: string;
  readonly available: boolean;
  readonly version: string | null;
  readonly path: string | null;
  readonly error: string | null;
};

export type CheckoutProbe = {
  readonly path: string;
  readonly exists: boolean;
  readonly readOnly: boolean;
  readonly headSha: string | null;
  readonly expectedSha: string;
  readonly shaMatches: boolean;
  readonly licensePresent: boolean;
  readonly noticePresent: boolean;
};

export type BinaryProbe = {
  readonly path: string;
  readonly exists: boolean;
  readonly byteCount: number | null;
  readonly sha256: Sha | null;
};

export type HostCapabilityReport = {
  readonly probedAt: string;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  readonly nodeVersion: string;
  readonly tools: {
    readonly git: ToolProbe;
    readonly go: ToolProbe;
    readonly cpp17: ToolProbe;
    readonly wsl2: ToolProbe;
  };
  readonly checkouts: {
    readonly managedTurtleAgent: CheckoutProbe;
    readonly referenceTurtleAgent: CheckoutProbe;
  };
  readonly optionalBinary: BinaryProbe | null;
};

export type BackendDescriptor = {
  readonly id: BackendId;
  readonly displayName: string;
  readonly description: string;
  readonly status: "ready" | "blocked" | "unavailable";
  readonly enabledByDefault: boolean;
  readonly supportsRealServer: boolean;
  readonly supportsFaultInjection: boolean;
  readonly supportsCgoNavmesh: boolean;
  readonly license: BackendLicenseBoundary;
  readonly blockers: readonly string[];
  readonly capabilities: readonly string[];
};

export type BackendRegistrySnapshot = {
  readonly host: HostCapabilityReport;
  readonly backends: readonly BackendDescriptor[];
};

export const PINNED_TURTLE_AGENT_COMMIT = "b52ca58c297e00ecfc3ca741b9412360f5195e7d";
export const REQUIRED_GO_VERSION = "1.27.1";

function runProbe(cmd: string, args: readonly string[], timeoutMs = 4000): {
  readonly ok: boolean;
  readonly stdout: string;
  readonly error: string | null;
} {
  try {
    const out = execFileSync(cmd, [...args], {
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    return { ok: true, stdout: out.trim(), error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, stdout: "", error: msg.split(/\r?\n/)[0] ?? msg };
  }
}

function probeGit(): ToolProbe {
  const res = runProbe("git", ["--version"]);
  return {
    name: "git",
    available: res.ok,
    version: res.ok ? res.stdout : null,
    path: res.ok ? "git" : null,
    error: res.ok ? null : res.error,
  };
}

function probeGo(workspaceRoot?: string): ToolProbe {
  const res = runProbe("go", ["version"]);
  if (res.ok) {
    return {
      name: "go",
      available: true,
      version: res.stdout,
      path: "go",
      error: null,
    };
  }
  if (workspaceRoot) {
    const exeName = process.platform === "win32" ? "go.exe" : "go";
    const localGo = path.join(workspaceRoot, "tools", "local", "go", "bin", exeName);
    if (fs.existsSync(localGo)) {
      const localRes = runProbe(localGo, ["version"]);
      if (localRes.ok) {
        return {
          name: "go",
          available: true,
          version: localRes.stdout,
          path: localGo,
          error: null,
        };
      }
      return {
        name: "go",
        available: false,
        version: null,
        path: localGo,
        error: localRes.error ?? res.error,
      };
    }
  }
  return {
    name: "go",
    available: false,
    version: null,
    path: null,
    error: res.error,
  };
}

function probeCpp17(): ToolProbe {
  const candidates: readonly { readonly cmd: string; readonly args: readonly string[] }[] = [
    { cmd: "g++", args: ["--version"] },
    { cmd: "clang++", args: ["--version"] },
    { cmd: "cl", args: [] },
  ];
  let lastError: string | null = "No C++17 compiler (g++, clang++, or cl) found on PATH.";
  for (const c of candidates) {
    const res = runProbe(c.cmd, c.args);
    if (res.ok) {
      const firstLine = res.stdout.split(/\r?\n/)[0]?.trim() || c.cmd;
      return {
        name: "c++17",
        available: true,
        version: firstLine,
        path: c.cmd,
        error: null,
      };
    }
    lastError = res.error ?? lastError;
  }
  return {
    name: "c++17",
    available: false,
    version: null,
    path: null,
    error: lastError,
  };
}

function probeWsl2(): ToolProbe {
  if (process.platform !== "win32") {
    return {
      name: "wsl2",
      available: false,
      version: null,
      path: null,
      error: `WSL2 is Windows-only; running on ${process.platform}.`,
    };
  }
  const res = runProbe("wsl.exe", ["--status"]);
  if (!res.ok) {
    return {
      name: "wsl2",
      available: false,
      version: null,
      path: null,
      error: res.error ?? "wsl.exe --status failed",
    };
  }
  const cleaned = res.stdout.replace(/\0/g, "").trim();
  const firstLine = cleaned.split(/\r?\n/)[0]?.trim() || "WSL2 available";
  return {
    name: "wsl2",
    available: true,
    version: firstLine,
    path: "wsl.exe",
    error: null,
  };
}

function probeCheckout(absPath: string, readOnly: boolean, expectedSha: string): CheckoutProbe {
  const exists = fs.existsSync(absPath);
  if (!exists) {
    return {
      path: absPath,
      exists: false,
      readOnly,
      headSha: null,
      expectedSha,
      shaMatches: false,
      licensePresent: false,
      noticePresent: false,
    };
  }
  const headRes = runProbe("git", ["--no-optional-locks", "-C", absPath, "rev-parse", "HEAD"]);
  const headSha = headRes.ok ? headRes.stdout.trim() : null;
  return {
    path: absPath,
    exists: true,
    readOnly,
    headSha,
    expectedSha,
    shaMatches: headSha === expectedSha,
    licensePresent: fs.existsSync(path.join(absPath, "LICENSE")),
    noticePresent: fs.existsSync(path.join(absPath, "NOTICE")),
  };
}

function probeOptionalBinary(
  binaryPath: string | undefined,
  workspaceRoot?: string,
): BinaryProbe | null {
  let candidatePath: string | undefined = binaryPath;
  if (!candidatePath && workspaceRoot) {
    const binDir = path.join(workspaceRoot, "tools", "local", "bin");
    const defaultCandidates =
      process.platform === "win32"
        ? ["turtle-agent.exe"]
        : ["turtle-agent-linux-amd64", "turtle-agent"];
    for (const name of defaultCandidates) {
      const full = path.join(binDir, name);
      if (fs.existsSync(full)) {
        try {
          if (fs.statSync(full).isFile()) {
            candidatePath = full;
            break;
          }
        } catch {
          // ignore unreadable candidate
        }
      }
    }
  }
  if (!candidatePath) return null;
  const resolved = path.resolve(candidatePath);
  if (!fs.existsSync(resolved)) {
    return {
      path: resolved,
      exists: false,
      byteCount: null,
      sha256: null,
    };
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    return {
      path: resolved,
      exists: false,
      byteCount: null,
      sha256: null,
    };
  }
  const buf = fs.readFileSync(resolved);
  return {
    path: resolved,
    exists: true,
    byteCount: buf.byteLength,
    sha256: sha256(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)),
  };
}

function parseGoSemver(goVersionOutput: string | null): string | null {
  if (!goVersionOutput) return null;
  const m = /\bgo(\d+\.\d+(?:\.\d+)?)\b/.exec(goVersionOutput);
  return m?.[1] ?? null;
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((s) => Number(s));
  const pb = b.split(".").map((s) => Number(s));
  for (let i = 0; i < 3; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function probeHostCapabilities(options: {
  readonly workspaceRoot: string;
  readonly optionalBinaryPath?: string;
} = { workspaceRoot: process.cwd() }): HostCapabilityReport {
  const root = path.resolve(options.workspaceRoot);
  return {
    probedAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    tools: {
      git: probeGit(),
      go: probeGo(root),
      cpp17: probeCpp17(),
      wsl2: probeWsl2(),
    },
    checkouts: {
      managedTurtleAgent: probeCheckout(
        path.join(root, "tools", "external", "turtle-agent"),
        true,
        PINNED_TURTLE_AGENT_COMMIT,
      ),
      referenceTurtleAgent: probeCheckout(
        path.join(root, "references", "turtle-agent"),
        true,
        PINNED_TURTLE_AGENT_COMMIT,
      ),
    },
    optionalBinary: probeOptionalBinary(options.optionalBinaryPath, root),
  };
}

export function evaluateTurtleAgentBlockers(host: HostCapabilityReport): readonly string[] {
  const blockers: string[] = [];
  if (!host.checkouts.managedTurtleAgent.exists) {
    blockers.push("Managed checkout tools/external/turtle-agent is missing.");
  } else if (!host.checkouts.managedTurtleAgent.shaMatches) {
    blockers.push(
      `Managed checkout HEAD (${host.checkouts.managedTurtleAgent.headSha ?? "unknown"}) does not match pinned commit ${PINNED_TURTLE_AGENT_COMMIT}.`,
    );
  }
  if (!host.tools.go.available) {
    blockers.push(
      `Go ${REQUIRED_GO_VERSION} toolchain is not installed on PATH or in tools/local/go/bin.`,
    );
  } else {
    const detected = parseGoSemver(host.tools.go.version);
    if (!detected || compareSemver(detected, REQUIRED_GO_VERSION) < 0) {
      blockers.push(
        `Go toolchain version (${detected ?? host.tools.go.version ?? "unknown"}) is older than required go ${REQUIRED_GO_VERSION}.`,
      );
    }
  }
  const hasNativeWinBinary =
    host.platform === "win32" &&
    host.optionalBinary !== null &&
    host.optionalBinary.exists &&
    path.basename(host.optionalBinary.path).toLowerCase().endsWith(".exe");

  if (host.platform === "win32" && !hasNativeWinBinary) {
    blockers.push(
      "No native Windows turtle-agent.exe present; upstream turtle-agent source contains POSIX/Unix syscalls (syscall.Kill, syscall.Flock, Setsid, Setpgid) and slot_other.go stubs. Build native turtle-agent.exe (nocgo) using a Windows-compatible fork/patch or tools/local/go/bin/go.exe.",
    );
  }
  if (!host.optionalBinary || !host.optionalBinary.exists) {
    blockers.push(
      host.platform === "win32"
        ? "No native Windows turtle-agent.exe binary provided or verified in tools/local/bin/turtle-agent.exe."
        : "No built turtle-agent binary provided or verified.",
    );
  } else {
    const binaryName = path.basename(host.optionalBinary.path);
    if (host.platform === "win32" && !binaryName.toLowerCase().endsWith(".exe")) {
      blockers.push(
        `Built binary present (${binaryName}), but it is not a native Windows .exe executable; provide tools/local/bin/turtle-agent.exe for Windows-native execution.`,
      );
    }
    blockers.push(
      `Binary present (${binaryName}), but live server playtest still requires AUTH-05 isolated realm approval, active runtime slot leases, and a C++17 toolchain for optional cgo-detour navmesh support if full pathfinding is needed.`,
    );
  }
  return blockers;
}

export function buildBackendRegistry(options: {
  readonly workspaceRoot?: string;
  readonly optionalBinaryPath?: string;
  readonly tortoiseBotsConfigured?: boolean;
} = {}): BackendRegistrySnapshot {
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const host = probeHostCapabilities(
    options.optionalBinaryPath !== undefined
      ? { workspaceRoot, optionalBinaryPath: options.optionalBinaryPath }
      : { workspaceRoot },
  );

  const taBlockers = evaluateTurtleAgentBlockers(host);
  const taReady = taBlockers.length === 0;
  const cgoAvailable =
    (host.platform === "linux" || host.platform === "win32" || host.tools.wsl2.available) &&
    host.tools.cpp17.available;

  const tbBlockers: string[] = [];
  if (!options.tortoiseBotsConfigured) {
    tbBlockers.push("No isolated TortoiseBots server runtime or explicit owner G5 approval configured.");
  }

  const combinedBlockers = [...taBlockers, ...tbBlockers];

  const backends: BackendDescriptor[] = [
    {
      id: "offline-mock",
      displayName: "Offline Loopback Mock Runner",
      description:
        "In-process 127.0.0.1 HTTP JSON-RPC mock backend with deterministic fault injection and lifecycle testing.",
      status: "ready",
      enabledByDefault: true,
      supportsRealServer: false,
      supportsFaultInjection: true,
      supportsCgoNavmesh: false,
      license: {
        spdx: "UNLICENSED-INTERNAL",
        boundary: "in-process",
        vendored: false,
        loopbackOnly: true,
        allowedHost: "127.0.0.1",
        notes: "Project-local synthetic test harness; never contacts public or production realms.",
      },
      blockers: [],
      capabilities: [
        "loopback-http-jsonrpc",
        "fault-injection",
        "lifecycle-verification",
        "scenario-rehearsal",
        "telemetry-normalization",
      ],
    },
    {
      id: "turtle-agent",
      displayName: "Managed Optional turtle-agent (External Subprocess)",
      description:
        "External AGPL-3.0-or-later Go client/bot runner invoked strictly via literal 127.0.0.1 loopback RPC.",
      status: taReady ? "ready" : "blocked",
      enabledByDefault: false,
      supportsRealServer: true,
      supportsFaultInjection: false,
      supportsCgoNavmesh: cgoAvailable,
      license: {
        spdx: "AGPL-3.0-or-later",
        boundary: "external-subprocess",
        vendored: false,
        loopbackOnly: true,
        allowedHost: "127.0.0.1",
        notes:
          "Strictly separated external subprocess; never vendored, linked, or bundled into hmd outputs.",
      },
      blockers: taBlockers,
      capabilities: taReady
        ? [
            "loopback-http-jsonrpc",
            "dungeon-plan-execution",
            "event-streaming",
            ...(cgoAvailable ? ["cgo-detour-navmesh"] : ["nocgo-mode"]),
          ]
        : [],
    },
    {
      id: "tortoisebots",
      displayName: "TortoiseBots Server-Side Companion",
      description:
        "Optional server-side bot/GM companion for isolated local test servers only (requires G5 approval).",
      status: tbBlockers.length === 0 ? "ready" : "unavailable",
      enabledByDefault: false,
      supportsRealServer: true,
      supportsFaultInjection: false,
      supportsCgoNavmesh: false,
      license: {
        spdx: "UNKNOWN-EXTERNAL",
        boundary: "external-subprocess",
        vendored: false,
        loopbackOnly: true,
        allowedHost: "127.0.0.1",
        notes:
          "Server-side integration requires explicit isolated environment ownership and G5 sign-off.",
      },
      blockers: tbBlockers,
      capabilities: tbBlockers.length === 0 ? ["isolated-server-companion", "gm-assisted-checks"] : [],
    },
    {
      id: "combined",
      displayName: "Combined turtle-agent + TortoiseBots",
      description:
        "Coordinated client-side turtle-agent runner with isolated server-side TortoiseBots telemetry.",
      status: combinedBlockers.length === 0 ? "ready" : "blocked",
      enabledByDefault: false,
      supportsRealServer: true,
      supportsFaultInjection: false,
      supportsCgoNavmesh: cgoAvailable,
      license: {
        spdx: "AGPL-3.0-or-later+EXTERNAL",
        boundary: "hybrid-external",
        vendored: false,
        loopbackOnly: true,
        allowedHost: "127.0.0.1",
        notes:
          "Both external components remain strictly separate from hmd and require independent G5 approvals.",
      },
      blockers: combinedBlockers,
      capabilities:
        combinedBlockers.length === 0
          ? ["loopback-http-jsonrpc", "dungeon-plan-execution", "isolated-server-companion"]
          : [],
    },
  ];

  return { host, backends };
}

export function getBackendDescriptor(
  snapshot: BackendRegistrySnapshot,
  id: BackendId,
): BackendDescriptor {
  const found = snapshot.backends.find((b) => b.id === id);
  if (!found) {
    throw new Error(`Unknown backend id: ${id}`);
  }
  return found;
}
