import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { sha256 } from "../src/core/hash.ts";
import type { J, Sha } from "../src/core/types.ts";
import {
  ALL_DEFECT_CATEGORIES,
  ALL_SCENARIO_CATEGORIES,
  BackendLifecycle,
  MockLoopbackRunner,
  PINNED_TURTLE_AGENT_COMMIT,
  SCENARIO_TEMPLATE_LIBRARY,
  buildBackendRegistry,
  buildConfigTemplate,
  canCountAsUnassistedCompletion,
  classifyDefect,
  compareRuns,
  generateScenariosFromBlueprint,
  getBackendDescriptor,
  inspectManagedCheckout,
  normalizeTelemetryReport,
  planBuild,
  planInstall,
  proposeBoundedFeedback,
  recordBuildProvenance,
  rollbackBinaryPlan,
  type RunnerLaunchSpec,
  type TransportAdapter,
} from "../src/playtest/backends/index.ts";
import {
  MAX_RPC_RESPONSE_BYTES,
  RPC_ALLOWLIST,
  parseResultOrEnvelope,
} from "../src/playtest/rpc-client.ts";

const enc = new TextEncoder();

function makeMockSpec(overrides: Partial<RunnerLaunchSpec> = {}): RunnerLaunchSpec {
  return {
    backendId: "offline-mock",
    mode: "mock",
    executablePath: null,
    pinnedBinarySha256: null,
    rpcHost: "127.0.0.1",
    rpcPort: 18080,
    approvals: {
      g3IsolatedEditsApproved: false,
      g4BuildVerified: false,
      g5LiveRunApproved: false,
      g5ApprovalRef: null,
      gameRealmApproved: false,
    },
    startTimeoutMs: 2000,
    rpcTimeoutMs: 200,
    shutdownTimeoutMs: 2000,
    maxReadOnlyRetries: 2,
    ...overrides,
  };
}

describe("rpc-client expanded allowlist and dual envelope parsing", () => {
  it("contains all verified upstream turtle-agent RPC methods", () => {
    const required = [
      "status",
      "plan_check",
      "path_to",
      "walk_path",
      "dungeon_run",
      "dungeon_status",
      "dungeon_pause",
      "dungeon_resume",
      "dungeon_skip",
      "dungeon_stop",
      "events",
      "logout",
      "teardown",
      "party",
      "units",
      "gameobjects",
      "open_object",
      "loot",
      "inventory",
      "death_status",
      "commander",
      "bot_view",
      "walk_to",
      "target",
      "attack",
      "cast",
      "map_snapshot",
    ];
    for (const method of required) {
      assert.equal(RPC_ALLOWLIST.has(method), true, `Missing RPC method in allowlist: ${method}`);
    }
  });

  it("parseResultOrEnvelope accepts both JSON-RPC 2.0 envelopes and unwrapped result objects", () => {
    const envelope = enc.encode(JSON.stringify({ jsonrpc: "2.0", id: 7, result: { ok: true, mode: "env" } }));
    assert.deepEqual({ ...(parseResultOrEnvelope(envelope, 7) as Record<string, unknown>) }, { ok: true, mode: "env" });

    const unwrapped = enc.encode(JSON.stringify({ ok: true, map: 60001, mode: "cli" }));
    assert.deepEqual(
      { ...(parseResultOrEnvelope(unwrapped, 7) as Record<string, unknown>) },
      { ok: true, map: 60001, mode: "cli" },
    );

    // Envelope with wrong id still rejects strictly
    const badId = enc.encode(JSON.stringify({ jsonrpc: "2.0", id: 99, result: { ok: true } }));
    assert.throws(
      () => parseResultOrEnvelope(badId, 7),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_ID_MISMATCH",
    );

    // Arrays, primitives, bad JSON, and oversized frames are rejected
    assert.throws(
      () => parseResultOrEnvelope(enc.encode("[]"), 7),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_BATCH_REJECTED",
    );
    assert.throws(
      () => parseResultOrEnvelope(enc.encode('"hello"'), 7),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_MALFORMED_ENVELOPE",
    );
    assert.throws(
      () => parseResultOrEnvelope(enc.encode("{bad"), 7),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_MALFORMED_JSON",
    );
    const oversized = enc.encode(JSON.stringify({ pad: "a".repeat(MAX_RPC_RESPONSE_BYTES) }));
    assert.throws(
      () => parseResultOrEnvelope(oversized, 7),
      (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_FRAME_LIMIT",
    );
  });
});

describe("backend-registry real host probe", () => {
  it("probes current host honestly and enforces AGPL-3.0-or-later loopback boundary", () => {
    const registry = buildBackendRegistry({ workspaceRoot: process.cwd() });
    assert.equal(registry.host.platform, process.platform);
    assert.equal(registry.host.nodeVersion, process.version);
    if (registry.host.checkouts.managedTurtleAgent.exists) {
      assert.equal(registry.host.checkouts.managedTurtleAgent.headSha, PINNED_TURTLE_AGENT_COMMIT);
    }
    if (registry.host.checkouts.referenceTurtleAgent.exists) {
      assert.equal(registry.host.checkouts.referenceTurtleAgent.headSha, PINNED_TURTLE_AGENT_COMMIT);
    }

    const mock = getBackendDescriptor(registry, "offline-mock");
    assert.equal(mock.status, "ready");
    assert.equal(mock.enabledByDefault, true);
    assert.equal(mock.license.loopbackOnly, true);
    assert.equal(mock.license.allowedHost, "127.0.0.1");

    const ta = getBackendDescriptor(registry, "turtle-agent");
    assert.equal(ta.license.spdx, "AGPL-3.0-or-later");
    assert.equal(ta.license.boundary, "external-subprocess");
    assert.equal(ta.license.vendored, false);
    assert.equal(ta.license.loopbackOnly, true);
    assert.equal(ta.status, "blocked");
    assert.ok(ta.blockers.length > 0, "Expected honest blockers on current host");

    if (process.platform === "win32") {
      const localWinBin = path.join(process.cwd(), "tools", "local", "bin", "turtle-agent.exe");
      if (fs.existsSync(localWinBin)) {
        assert.equal(registry.host.optionalBinary?.exists, true);
        assert.equal(
          path.basename(registry.host.optionalBinary!.path).toLowerCase(),
          "turtle-agent.exe",
          "Windows discovery must select native turtle-agent.exe",
        );
        assert.equal(
          ta.blockers.some((b) => b.includes("WSL2") || b.includes("requires Linux")),
          false,
          `Unexpected WSL2/Linux blocker when native turtle-agent.exe exists: ${ta.blockers.join(" | ")}`,
        );
      }
    }

    const tb = getBackendDescriptor(registry, "tortoisebots");
    assert.equal(tb.status, "unavailable");
    assert.ok(tb.blockers.length > 0);
  });
});

describe("turtle-agent-manager", () => {
  it("inspects managed checkout at pinned commit and plans commands with shell: false", () => {
    const info = inspectManagedCheckout({ workspaceRoot: process.cwd() });
    if (info.exists) {
      assert.equal(info.headSha, PINNED_TURTLE_AGENT_COMMIT);
      assert.equal(info.shaMatches, true);
      assert.equal(info.licensePresent, true);
      assert.equal(info.noticePresent, true);
      assert.equal(info.goModVersion, "1.27.1");
    } else {
      assert.equal(info.headSha, null);
    }

    const install = planInstall({ workspaceRoot: process.cwd() });
    assert.equal(install.pinnedCommit, PINNED_TURTLE_AGENT_COMMIT);
    for (const cmd of install.commands) {
      assert.equal(cmd.shell, false);
      assert.ok(Array.isArray(cmd.args));
    }

    const buildNocgo = planBuild({ workspaceRoot: process.cwd(), mode: "nocgo" });
    assert.equal(buildNocgo.commands[0]?.envOverrides["CGO_ENABLED"], "0");
    assert.equal(buildNocgo.commands[0]?.shell, false);
    if (process.platform === "win32") {
      const buildOutArg = buildNocgo.commands[0]?.args[buildNocgo.commands[0]!.args.indexOf("-o") + 1] ?? "";
      assert.ok(
        buildOutArg.toLowerCase().endsWith(".exe"),
        `Expected Windows build output to end with .exe, got: ${buildOutArg}`,
      );
    }

    const buildCgo = planBuild({ workspaceRoot: process.cwd(), mode: "cgo-detour" });
    assert.equal(buildCgo.commands[0]?.envOverrides["CGO_ENABLED"], "1");
    assert.equal(buildCgo.commands[0]?.shell, false);
  });

  it("generates redacted settings template with literal 127.0.0.1 and rpc_auth: on", () => {
    const tpl = buildConfigTemplate({ port: 18080, slotRef: "slot-0" });
    const rpc = tpl["rpc"] as Record<string, unknown>;
    const realm = tpl["realm"] as Record<string, unknown>;
    assert.equal(rpc["host"], "127.0.0.1");
    assert.equal(rpc["rpc_auth"], "on");
    assert.equal(realm["host"], "127.0.0.1");
    const serialized = JSON.stringify(tpl);
    assert.ok(!serialized.includes("Bearer "), "Must not embed bearer tokens");
  });

  it("records binary provenance, plans rollback, and refuses protected trees", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hmd-ta-prov-"));
    try {
      const bin1 = path.join(tmp, "ta-v1");
      const bin2 = path.join(tmp, "ta-v2");
      const meta = path.join(tmp, "provenance.json");
      fs.writeFileSync(bin1, "binary-v1");
      fs.writeFileSync(bin2, "binary-v2");

      const rec1 = recordBuildProvenance({
        binaryPath: bin1,
        metadataPath: meta,
        buildMode: "nocgo",
        goVersion: "go1.27.1",
        workspaceRoot: process.cwd(),
      });
      assert.equal(rec1.binarySha256, sha256(enc.encode("binary-v1")));
      assert.equal(rollbackBinaryPlan(rec1).available, false);

      const rec2 = recordBuildProvenance({
        binaryPath: bin2,
        metadataPath: meta,
        buildMode: "nocgo",
        goVersion: "go1.27.1",
        previous: rec1,
        workspaceRoot: process.cwd(),
      });
      const rb = rollbackBinaryPlan(rec2);
      assert.equal(rb.available, true);
      assert.equal(rb.restoreBinaryPath, bin1);
      assert.equal(rb.restoreBinarySha256, rec1.binarySha256);

      // Refuses writing inside references/
      assert.throws(
        () =>
          recordBuildProvenance({
            binaryPath: bin1,
            metadataPath: path.join(process.cwd(), "references", "turtle-agent", "bad.json"),
            buildMode: "nocgo",
            goVersion: "go1.27.1",
            workspaceRoot: process.cwd(),
          }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "PROVENANCE_PROTECTED_PATH",
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("lifecycle state machine and mock-runner fault injection", () => {
  it("runs full happy-path lifecycle with real ephemeral 127.0.0.1 HTTP server (envelope & unwrapped)", async () => {
    const mock = new MockLoopbackRunner({ faultMode: "normal", unwrappedResult: false });
    const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
    try {
      lc.configure();
      assert.equal(lc.state, "configured");
      await lc.start();
      assert.equal(lc.state, "ready");
      lc.markRunning();
      assert.equal(lc.state, "running");

      const resEnv = (await lc.invokeRpc("dungeon_status", {})) as Record<string, unknown>;
      assert.equal(resEnv["ok"], true);

      // Also verify unwrapped turtle-agent CLI JSON output
      mock.setUnwrappedResult(true);
      const resCli = (await lc.invokeRpc("status", {})) as Record<string, unknown>;
      assert.equal(resCli["map"], 60001);

      const stopRes = await lc.stop();
      assert.equal(stopRes.clean, true);
      assert.equal(lc.state, "stopped");
    } finally {
      await mock.close();
    }
  });

  it("refuses live run without G3/G4/G5 approvals and game realm approval", () => {
    const mock = new MockLoopbackRunner();
    const lc = new BackendLifecycle(
      makeMockSpec({
        mode: "live",
        executablePath: process.execPath,
        pinnedBinarySha256: null,
      }),
      mock.createTransportAdapter(),
    );
    assert.throws(
      () => lc.configure(),
      (err: unknown) => err instanceof HmdError && err.problem.code === "LIFECYCLE_APPROVAL_MISSING",
    );
  });

  it("never blindly retries mutation RPCs, but retries read-only RPCs", async () => {
    let readCalls = 0;
    let mutateCalls = 0;
    const flakyTransport: TransportAdapter = {
      async start() {
        return { pid: 1 };
      },
      async checkReady() {
        return true;
      },
      async sendRpc(method): Promise<J> {
        if (method === "status") {
          readCalls++;
          if (readCalls < 2) throw new Error("transient read hiccup");
          return { ok: true };
        }
        mutateCalls++;
        throw new Error("ambiguous mutation failure");
      },
      async stop() {
        return { clean: true };
      },
    };
    const lc = new BackendLifecycle(makeMockSpec({ maxReadOnlyRetries: 2 }), flakyTransport);
    lc.configure();
    await lc.start();
    const r = (await lc.invokeRpc("status", {})) as Record<string, unknown>;
    assert.equal(r["ok"], true);
    assert.equal(readCalls, 2);

    await assert.rejects(() => lc.invokeRpc("dungeon_run", {}));
    assert.equal(mutateCalls, 1, "Mutation RPC must NOT be retried blindly");
    await lc.stop();
  });

  it("exercises fault injection: crash, hang, disconnect, auth 401/403, dropped, bad-json, oversized, orphan", async () => {
    // 1. crash-mid-run
    {
      const mock = new MockLoopbackRunner({ faultMode: "crash-mid-run" });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await lc.start();
        lc.markRunning();
        await assert.rejects(() => lc.invokeRpc("dungeon_run", {}));
        assert.equal(lc.state, "crashed");
      } finally {
        await mock.close();
      }
    }
    // 2. hang-timeout
    {
      const mock = new MockLoopbackRunner({ faultMode: "hang-timeout" });
      const lc = new BackendLifecycle(makeMockSpec({ startTimeoutMs: 60, rpcTimeoutMs: 40 }), mock.createTransportAdapter());
      try {
        lc.configure();
        await assert.rejects(
          () => lc.start(),
          (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_TIMEOUT",
        );
      } finally {
        await mock.close();
      }
    }
    // 3. disconnect-socket
    {
      const mock = new MockLoopbackRunner({ faultMode: "disconnect-socket" });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await assert.rejects(() => lc.start());
        assert.equal(lc.state, "disconnected");
      } finally {
        await mock.close();
      }
    }
    // 4. auth-401 and auth-403
    for (const mode of ["auth-401", "auth-403"] as const) {
      const mock = new MockLoopbackRunner({ faultMode: mode });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await lc.start();
        await assert.rejects(
          () => lc.invokeRpc("status", {}),
          (err: unknown) => err instanceof HmdError && err.problem.exit === 3 && err.problem.code === "RPC_AUTH_FAILED",
        );
      } finally {
        await mock.close();
      }
    }
    // 5. dropped-events
    {
      const mock = new MockLoopbackRunner({ faultMode: "dropped-events" });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await lc.start();
        const ev = (await lc.invokeRpc("events", {})) as Record<string, unknown>;
        assert.equal(ev["droppedObservations"], true);
        assert.equal(ev["sequenceGaps"], 2);
      } finally {
        await mock.close();
      }
    }
    // 6. navmesh-failure, hazard-hit, boss-unreachable, door-block, unplanned-aggro
    for (const mode of ["navmesh-failure", "hazard-hit", "boss-unreachable", "door-block", "unplanned-aggro"] as const) {
      const mock = new MockLoopbackRunner({ faultMode: mode });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await lc.start();
        const ev = (await lc.invokeRpc("events", {})) as Record<string, unknown>;
        assert.ok(Array.isArray(ev["events"]) && ev["events"].length === 1);
      } finally {
        await mock.close();
      }
    }
    // 7. bad-json
    {
      const mock = new MockLoopbackRunner({ faultMode: "bad-json" });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await assert.rejects(
          () => lc.start(),
          (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_MALFORMED_JSON",
        );
      } finally {
        await mock.close();
      }
    }
    // 8. oversized-frame
    {
      const mock = new MockLoopbackRunner({ faultMode: "oversized-frame" });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await assert.rejects(
          () => lc.start(),
          (err: unknown) => err instanceof HmdError && err.problem.code === "RPC_FRAME_LIMIT",
        );
      } finally {
        await mock.close();
      }
    }
    // 9. orphan-pid cleanup
    {
      const mock = new MockLoopbackRunner({ faultMode: "orphan-pid" });
      const lc = new BackendLifecycle(makeMockSpec(), mock.createTransportAdapter());
      try {
        lc.configure();
        await lc.start();
        const res = await lc.stop();
        assert.equal(res.clean, false);
        assert.equal(res.orphansCleaned, 1);
        assert.equal(mock.killedOrphanPids.length, 1);
        assert.equal(lc.state, "stopped");
      } finally {
        await mock.close();
      }
    }
  });
});

describe("scenarios, 10-category telemetry report, compareRuns, and bounded feedback", () => {
  it("covers all 35 scenario categories and prevents assisted runs from counting as unassisted", () => {
    assert.equal(SCENARIO_TEMPLATE_LIBRARY.length, ALL_SCENARIO_CATEGORIES.length);
    const unassisted = generateScenariosFromBlueprint({
      portals: [{ id: "p1" }],
      encounters: [{ id: "b1", isBoss: true }],
      chests: [{ id: "c1" }],
      hazards: [{ id: "h1" }],
      doors: [{ id: "d1" }],
      patrols: [{ id: "pat1" }],
    });
    assert.ok(unassisted.length >= 15);
    const completion = unassisted.find((s) => s.category === "completion")!;
    assert.equal(canCountAsUnassistedCompletion(completion), true);
    assert.equal(canCountAsUnassistedCompletion(completion, { usedGm: true }), false);
    assert.equal(canCountAsUnassistedCompletion(completion, { usedTeleport: true }), false);
    assert.equal(canCountAsUnassistedCompletion(completion, { usedInvulnerable: true }), false);

    const assisted = generateScenariosFromBlueprint({ assisted: true });
    assert.equal(assisted.every((s) => s.assisted && !s.countsAsUnassistedCompletion), true);
    assert.equal(canCountAsUnassistedCompletion(assisted[0]!), false);
  });

  it("classifies all 10 V4.2 defect categories accurately", () => {
    assert.equal(ALL_DEFECT_CATEGORIES.length, 10);
    assert.equal(classifyDefect("STAIR_GEOMETRY_HOLE"), "geometry");
    assert.equal(classifyDefect("COLLISION_WALL_STUCK"), "collision");
    assert.equal(classifyDefect("NAVMESH_NO_PATH"), "extraction");
    assert.equal(classifyDefect("DOOR_TRIGGER_SCRIPT_FAIL"), "server-script");
    assert.equal(classifyDefect("SQL_MISSING_SPAWN_GUID"), "sql");
    assert.equal(classifyDefect("BOSS_AGGRO_HAZARD"), "encounter-design");
    assert.equal(classifyDefect("CLIENT_DBC_COMPAT"), "client-compat");
    assert.equal(classifyDefect("BOT_AI_TARGET_ERROR"), "bot-ai");
    assert.equal(classifyDefect("RUNNER_RPC_TIMEOUT"), "runner-infra");
    assert.equal(classifyDefect("TOTALLY_UNCLASSIFIED_THING"), "unknown");
  });

  it("normalizes telemetry, compares runs honestly, and respects locked pointers and retry budgets", () => {
    const baseline = normalizeTelemetryReport({
      runId: "base-1",
      completed: false,
      coveragePercent: 60,
      events: [
        { eventId: "e1", elapsedMs: 100, kind: "navigation", planPointer: "/legs/0/to", payload: { result: "no_path", goal: { x: 10, y: 20, z: 0 } } },
        { eventId: "e2", elapsedMs: 200, kind: "hazard", planPointer: "/avoid/0", payload: { witnessedPosition: { x: 15, y: 25, z: 0 } } },
        { eventId: "e3", elapsedMs: 300, kind: "stuck", planPointer: "/legs/0/boss", payload: { durationMs: 2000 } },
      ],
    });
    assert.ok(baseline.asciiHeatmap.length > 0);
    assert.equal(baseline.defects.length, 3);

    const candidateImproved = normalizeTelemetryReport({
      runId: "cand-1",
      completed: true,
      coveragePercent: 100,
      events: [
        { eventId: "c1", elapsedMs: 100, kind: "navigation", payload: { position: { x: 10, y: 20, z: 0 } } },
      ],
    });
    const cmpOk = compareRuns(baseline, candidateImproved);
    assert.equal(cmpOk.verdict, "improved");
    assert.equal(cmpOk.coverageDelta, 40);
    assert.equal(cmpOk.defectsResolved.length, 3);

    const candidateAssisted = normalizeTelemetryReport({
      runId: "cand-gm",
      completed: true,
      assisted: true,
      coveragePercent: 100,
      events: [],
    });
    assert.equal(compareRuns(baseline, candidateAssisted).verdict, "inconclusive");

    const proposals = proposeBoundedFeedback(baseline, new Set(["/avoid/0"]), {
      maxProposals: 5,
      remainingRetryBudget: 2,
    });
    assert.equal(proposals[0]?.status, "proposed");
    assert.equal(proposals[0]?.action, "patch-dungeon-source");
    assert.equal(proposals[1]?.status, "blocked-locked-pointer");
    // Locked pointers do not consume the retry budget, so the 2nd unlocked defect is still proposed.
    assert.equal(proposals[2]?.status, "proposed");

    const tightBudget = proposeBoundedFeedback(baseline, new Set(["/avoid/0"]), {
      maxProposals: 5,
      remainingRetryBudget: 1,
    });
    assert.equal(tightBudget[0]?.status, "proposed");
    assert.equal(tightBudget[1]?.status, "blocked-locked-pointer");
    assert.equal(tightBudget[2]?.status, "blocked-retry-budget");
  });
});

// Keep Sha type import actively verified
const _dummySha: Sha = "0".repeat(64) as Sha;
assert.equal(_dummySha.length, 64);
