import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { run } from "../src/cli/main.ts";
import {
  classifyDefect,
  compareRuns,
  evaluateTurtleAgentBlockers,
  normalizeTelemetryReport,
  planInstall,
  proposeBoundedFeedback,
  type HostCapabilityReport,
} from "../src/playtest/backends/index.ts";
import { parseResultOrEnvelope } from "../src/playtest/rpc-client.ts";

const enc = new TextEncoder();

async function runHmd(args: readonly string[]): Promise<{ exit: number; json: Record<string, unknown> }> {
  const ac = new AbortController();
  const res = await run(args, ac.signal);
  return { exit: res.exit, json: JSON.parse(res.stdout) as Record<string, unknown> };
}

describe("Wave 5-C surgical playtest & CLI regression fixes", () => {
  it("classifyDefect anchors short/ambiguous tokens and prioritizes add_spawn over spawn", () => {
    assert.equal(classifyDefect("UNKNOWN_FAIL"), "unknown");
    assert.equal(classifyDefect("TERRAIN_ISSUE"), "unknown");
    assert.equal(classifyDefect("DOOR_CLOSED"), "server-script");
    assert.equal(classifyDefect("SOMETHING_LOST"), "unknown");
    assert.equal(classifyDefect("AVOID_ZONE"), "unknown");
    assert.equal(classifyDefect("INDOOR_AREA"), "unknown");
    assert.equal(classifyDefect("OUTDOOR_AREA"), "unknown");
    assert.equal(classifyDefect("add_spawn"), "encounter-design");
    assert.equal(classifyDefect("BOSS_ADD_SPAWN"), "encounter-design");
    assert.equal(classifyDefect("SQL_SPAWN_MISSING"), "sql");
    assert.equal(classifyDefect("BOT_AI_ERROR"), "bot-ai");
    assert.equal(classifyDefect("LOS_BLOCKED"), "collision");
    assert.equal(classifyDefect("VOID_FALL"), "geometry");
  });

  it("compareRuns returns inconclusive on corrupt baseline quality and detects masking & death/stuck regressions", () => {
    const corruptBase = normalizeTelemetryReport({
      runId: "base-corrupt",
      completed: true,
      coveragePercent: 100,
      sequenceGaps: 1,
      events: [],
    });
    const cleanCand = normalizeTelemetryReport({
      runId: "cand-clean",
      completed: true,
      coveragePercent: 100,
      events: [],
    });
    const cmpCorrupt = compareRuns(corruptBase, cleanCand);
    assert.equal(cmpCorrupt.verdict, "inconclusive");
    assert.ok(cmpCorrupt.notes.some((n) => n.toLowerCase().includes("baseline")));

    const goodBase = normalizeTelemetryReport({
      runId: "base-ok",
      completed: true,
      coveragePercent: 100,
      events: [{ eventId: "e1", elapsedMs: 100, kind: "combat", payload: { deaths: 0 } }],
    });
    const deathCand = normalizeTelemetryReport({
      runId: "cand-deaths",
      completed: true,
      coveragePercent: 100,
      events: [{ eventId: "e2", elapsedMs: 100, kind: "combat", payload: { deaths: 2 } }],
    });
    const cmpDeaths = compareRuns(goodBase, deathCand);
    assert.equal(cmpDeaths.deathsDelta, 2);
    assert.equal(cmpDeaths.verdict, "regressed");

    const stuckCand = normalizeTelemetryReport({
      runId: "cand-stuck",
      completed: true,
      coveragePercent: 100,
      events: [{ eventId: "e3", elapsedMs: 100, kind: "stuck", payload: { durationMs: 2500 } }],
    });
    const cmpStuck = compareRuns(goodBase, stuckCand);
    assert.equal(cmpStuck.stuckDurationDeltaMs, 2500);
    assert.equal(cmpStuck.verdict, "regressed");
  });

  it("proposeBoundedFeedback does not consume retry budget for blocked-locked-pointer entries", () => {
    const report = normalizeTelemetryReport({
      runId: "r-budget",
      completed: false,
      coveragePercent: 40,
      events: [
        { eventId: "e1", elapsedMs: 100, kind: "hazard", planPointer: "/avoid/0", payload: {} },
        { eventId: "e2", elapsedMs: 200, kind: "navigation", planPointer: "/legs/0/to", payload: { result: "no_path" } },
        { eventId: "e3", elapsedMs: 300, kind: "stuck", planPointer: "/legs/0/boss", payload: { durationMs: 1500 } },
        { eventId: "e4", elapsedMs: 400, kind: "combat", planPointer: "/legs/1/pull", payload: { unexpected: true } },
      ],
    });
    const proposals = proposeBoundedFeedback(report, new Set(["/avoid/0"]), {
      maxProposals: 10,
      remainingRetryBudget: 2,
    });
    assert.equal(proposals[0]?.status, "blocked-locked-pointer");
    assert.equal(proposals[1]?.status, "proposed");
    assert.equal(proposals[2]?.status, "proposed");
    assert.equal(proposals[3]?.status, "blocked-retry-budget");
  });

  it("playtest run with fault modes never reports completed: true or coveragePercent: 100", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-w5c-pt-"));
    try {
      const planFile = path.join(tmp, "plan.json");
      await writeFile(planFile, JSON.stringify({ planVersion: 1, name: "fault-test" }));

      for (const fault of [
        "navmesh-failure",
        "boss-unreachable",
        "door-block",
        "hazard-hit",
        "unplanned-aggro",
        "dropped-events",
      ] as const) {
        const res = await runHmd([
          "playtest",
          "run",
          "--plan",
          planFile,
          "--backend",
          "offline-mock",
          "--fault",
          fault,
        ]);
        assert.equal(res.exit, 0);
        const report = (res.json["data"] as { report: { completed: boolean; coveragePercent: number } }).report;
        assert.equal(report.completed, false, `Expected completed=false for fault=${fault}`);
        assert.ok(report.coveragePercent < 100, `Expected coveragePercent<100 for fault=${fault}`);
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("turtle-agent-manager defaults repoUrl to tortoisebots/turtle-agent.git", () => {
    const tmpRoot = path.join(os.tmpdir(), "hmd-w5c-nonexistent-root");
    const plan = planInstall({ workspaceRoot: tmpRoot });
    const cloneCmd = plan.commands.find((c) => c.args.includes("clone"));
    assert.ok(cloneCmd, "Expected git clone command when target checkout is absent");
    assert.ok(cloneCmd.args.includes("https://gitlab.com/tortoisebots/turtle-agent.git"));
    assert.equal(cloneCmd.args.some((a) => a.includes("pjerra")), false);
  });

  it("backend-registry Windows blocker cites exact unguarded syscalls and slot_other.go", () => {
    const fakeWinHost: HostCapabilityReport = {
      probedAt: new Date().toISOString(),
      platform: "win32",
      arch: "x64",
      nodeVersion: process.version,
      tools: {
        git: { name: "git", available: true, version: "git version 2.40", path: "git", error: null },
        go: { name: "go", available: false, version: null, path: null, error: "not found" },
        cpp17: { name: "c++17", available: false, version: null, path: null, error: "not found" },
        wsl2: { name: "wsl2", available: false, version: null, path: null, error: "not installed" },
      },
      checkouts: {
        managedTurtleAgent: {
          path: "tools/external/turtle-agent",
          exists: true,
          readOnly: true,
          headSha: "b52ca58c297e00ecfc3ca741b9412360f5195e7d",
          expectedSha: "b52ca58c297e00ecfc3ca741b9412360f5195e7d",
          shaMatches: true,
          licensePresent: true,
          noticePresent: true,
        },
        referenceTurtleAgent: {
          path: "references/turtle-agent",
          exists: true,
          readOnly: true,
          headSha: "b52ca58c297e00ecfc3ca741b9412360f5195e7d",
          expectedSha: "b52ca58c297e00ecfc3ca741b9412360f5195e7d",
          shaMatches: true,
          licensePresent: true,
          noticePresent: true,
        },
      },
      optionalBinary: null,
    };
    const blockers = evaluateTurtleAgentBlockers(fakeWinHost);
    const winBlocker = blockers.find((b) => b.includes("POSIX/Unix syscalls"));
    assert.ok(winBlocker, "Expected Windows POSIX/Unix syscall blocker");
    assert.ok(winBlocker.includes("syscall.Kill"));
    assert.ok(winBlocker.includes("syscall.Flock"));
    assert.ok(winBlocker.includes("Setsid"));
    assert.ok(winBlocker.includes("Setpgid"));
    assert.ok(winBlocker.includes("slot_other.go"));
    assert.equal(winBlocker.includes("Statfs"), false);
  });

  it("parseResultOrEnvelope validates full JSON-RPC envelope via shared helper", () => {
    const raw = enc.encode(JSON.stringify({ jsonrpc: "2.0", id: 3, result: { ok: true } }));
    const res = parseResultOrEnvelope(raw, 3);
    assert.deepEqual({ ...(res as Record<string, unknown>) }, { ok: true });
  });
});
