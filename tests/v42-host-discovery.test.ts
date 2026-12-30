import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { Sha } from "../src/core/types.ts";
import { probeMediaTools } from "../src/multimodal/ffmpeg.ts";
import {
  buildBackendRegistry,
  evaluateTurtleAgentBlockers,
  getBackendDescriptor,
  probeHostCapabilities,
} from "../src/playtest/backends/backend-registry.ts";

describe("V4.2 Windows host tool discovery", () => {
  it("probeMediaTools finds ffmpeg and ffprobe even when WinGet\\Links is stripped from PATH", async (t) => {
    const defaultProbe = await probeMediaTools();
    assert.equal(typeof defaultProbe.ffmpeg.available, "boolean");
    assert.equal(typeof defaultProbe.ffprobe.available, "boolean");
    assert.equal(
      defaultProbe.allAvailable,
      defaultProbe.ffmpeg.available && defaultProbe.ffprobe.available,
    );

    if (process.platform !== "win32") {
      t.skip("WinGet\\Links fallback is Windows-only");
      return;
    }

    const localAppData = process.env["LOCALAPPDATA"] ?? "";
    const wingetDir = path.join(localAppData, "Microsoft", "WinGet", "Links");
    const hasWingetFfmpeg = fs.existsSync(path.join(wingetDir, "ffmpeg.exe"));
    const hasWingetFfprobe = fs.existsSync(path.join(wingetDir, "ffprobe.exe"));
    if (!hasWingetFfmpeg || !hasWingetFfprobe) {
      t.skip("WinGet ffmpeg/ffprobe executables not present on this host");
      return;
    }

    const savedPathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH";
    const savedPath = process.env[savedPathKey];
    const normalizedWinget = wingetDir.toLowerCase().replace(/\\+$/, "");
    const strippedPath = (savedPath ?? "")
      .split(path.delimiter)
      .filter((entry) => entry.trim().toLowerCase().replace(/\\+$/, "") !== normalizedWinget)
      .join(path.delimiter);

    try {
      process.env[savedPathKey] = strippedPath;
      const fallbackProbe = await probeMediaTools();
      assert.equal(fallbackProbe.allAvailable, true, "Expected WinGet fallback to locate ffmpeg and ffprobe");
      assert.equal(fallbackProbe.ffmpeg.available, true);
      assert.equal(fallbackProbe.ffprobe.available, true);
      assert.ok(fallbackProbe.ffmpeg.version !== null && fallbackProbe.ffmpeg.version.length > 0);
      assert.ok(fallbackProbe.ffprobe.version !== null && fallbackProbe.ffprobe.version.length > 0);
      t.diagnostic(
        `ffmpegCmd=${fallbackProbe.ffmpeg.command} | ffprobeCmd=${fallbackProbe.ffprobe.command}`,
      );
    } finally {
      if (savedPath === undefined) {
        delete process.env[savedPathKey];
      } else {
        process.env[savedPathKey] = savedPath;
      }
    }
  });

  it("probeHostCapabilities and buildBackendRegistry discover Windows-native Go and turtle-agent.exe without requiring WSL2", (t) => {
    const workspaceRoot = process.cwd();
    const host = probeHostCapabilities({ workspaceRoot });
    const registry = buildBackendRegistry({ workspaceRoot });

    assert.equal(host.platform, process.platform);
    // wsl2 probe is optional/informational only
    assert.equal(typeof host.tools.wsl2.available, "boolean");

    const localGo = path.join(
      workspaceRoot,
      "tools",
      "local",
      "go",
      "bin",
      process.platform === "win32" ? "go.exe" : "go",
    );
    if (fs.existsSync(localGo)) {
      assert.equal(host.tools.go.available, true, "Expected project-local Go to be discovered");
      assert.ok(
        host.tools.go.version !== null && host.tools.go.version.includes("go1.27."),
        `Expected Go 1.27.x version string, got: ${host.tools.go.version}`,
      );
    }

    const ta = getBackendDescriptor(registry, "turtle-agent");
    assert.equal(ta.status, "blocked", "turtle-agent must remain blocked without approved live runtime");
    assert.ok(ta.blockers.length > 0);
    assert.equal(ta.license.spdx, "AGPL-3.0-or-later");
    assert.equal(ta.license.loopbackOnly, true);
    assert.equal(ta.license.allowedHost, "127.0.0.1");

    if (process.platform === "win32") {
      const localWinBin = path.join(workspaceRoot, "tools", "local", "bin", "turtle-agent.exe");
      if (fs.existsSync(localWinBin)) {
        assert.ok(host.optionalBinary !== null && host.optionalBinary.exists === true);
        assert.equal(
          path.basename(host.optionalBinary.path).toLowerCase(),
          "turtle-agent.exe",
          "On win32, discovery must select turtle-agent.exe and never fall back to a Linux binary",
        );
        assert.ok(host.optionalBinary.byteCount !== null && host.optionalBinary.byteCount > 0);
        assert.ok(host.optionalBinary.sha256 !== null && host.optionalBinary.sha256.length === 64);
        assert.equal(
          ta.blockers.some((b) => b.includes("WSL2") || b.includes("requires Linux")),
          false,
          `WSL2/Linux must not be a blocker when native turtle-agent.exe exists: ${ta.blockers.join(" | ")}`,
        );
      } else {
        assert.equal(
          host.optionalBinary,
          null,
          "On win32 without turtle-agent.exe, optionalBinary must not fall back to turtle-agent-linux-amd64",
        );
      }
    }

    if (host.optionalBinary?.exists) {
      const mentionsRemaining = ta.blockers.some(
        (b) => b.includes("AUTH-05") || b.includes("slot leases") || b.includes("cgo-detour"),
      );
      assert.equal(
        mentionsRemaining,
        true,
        "Expected blockers to clearly report remaining AUTH-05 / slot leases / cgo-detour requirements",
      );
    }

    // Synthetic check: on win32 with an explicit non-.exe binary, still flag it honestly without requiring WSL2.
    const nonExeWinBlockers = evaluateTurtleAgentBlockers({
      ...host,
      platform: "win32",
      tools: {
        ...host.tools,
        wsl2: { name: "wsl2", available: false, version: null, path: null, error: "not installed" },
      },
      optionalBinary: {
        path: path.join(workspaceRoot, "tools", "local", "bin", "turtle-agent-bin"),
        exists: true,
        byteCount: 123,
        sha256: "0".repeat(64) as Sha,
      },
    });
    assert.equal(
      nonExeWinBlockers.some((b) => b.includes("not a native Windows .exe executable")),
      true,
    );
    assert.equal(
      nonExeWinBlockers.some((b) => b.includes("WSL2 is unavailable")),
      false,
    );

    t.diagnostic(
      `go=${host.tools.go.version ?? "missing"} (${host.tools.go.path ?? "n/a"}) | wsl2=${host.tools.wsl2.available} (optional) | bin=${host.optionalBinary?.path ?? "none"}`,
    );
  });
});
