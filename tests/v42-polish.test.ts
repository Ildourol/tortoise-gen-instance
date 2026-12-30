import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { run } from "../src/cli/main.ts";
import {
  buildRoomPropSpecs,
  decorateRooms,
  decorateWarnings,
  normalizeYawWithWarning,
} from "../src/compiler/decorate.ts";
import type { Id } from "../src/core/types.ts";

function parseOut(stdout: string): Record<string, unknown> {
  return JSON.parse(stdout) as Record<string, unknown>;
}

function runCliProcess(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): { status: number | null; json: Record<string, unknown>; stderr: string } {
  const res = spawnSync(process.execPath, ["src/cli/main.ts", ...args], {
    encoding: "utf8",
    env,
  });
  return {
    status: res.status,
    json: res.stdout.trim().length > 0 ? parseOut(res.stdout) : {},
    stderr: res.stderr,
  };
}

describe("V4.2 polish wave", () => {
  it("doctor reports v42-schemas as 10/10 pass alongside existing checks", async () => {
    const ac = new AbortController();
    const res = await run(["doctor"], ac.signal);
    assert.equal(res.exit, 0);
    const json = parseOut(res.stdout);
    const checks = (
      json["data"] as {
        checks: { name: string; status: string; observed: unknown; expected: unknown }[];
      }
    ).checks;
    const byName = new Map(checks.map((c) => [c.name, c]));

    assert.equal(byName.get("node")?.status, "pass");
    assert.equal(byName.get("schemas")?.status, "pass");
    assert.ok(byName.has("reference-pins"));
    assert.equal(byName.get("playtest-attach")?.status, "unavailable");
    assert.ok(byName.has("turtle-agent-backend"));

    const v42Check = byName.get("v42-schemas");
    assert.ok(v42Check, "Expected v42-schemas check in doctor output");
    assert.equal(v42Check.status, "pass");
    assert.equal(v42Check.observed, "10/10");
    assert.equal(v42Check.expected, "10/10");
  });

  it("decorateRooms and decorateWarnings share exact prop yaw specs from buildRoomPropSpecs", () => {
    const rooms = [
      { id: "entry-hall", x: 100, y: 200, z: 10, length: 36, width: 40 },
      { id: "trash-hall", x: 150, y: 200, z: 10, length: 36, width: 40 },
      { id: "boss-sanctum", x: 200, y: 200, z: 10, length: 40, width: 44 },
    ];

    const decorated = decorateRooms("ember-dwarven", 7, 60001, rooms, "floor-main" as Id);
    const warnings = decorateWarnings("ember-dwarven", rooms);

    const expectedWarnings: string[] = [];
    let expectedEntityCount = 0;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i]!;
      const specs = buildRoomPropSpecs(r.id, i, rooms.length, r.length, r.width);
      expectedEntityCount += specs.length;
      for (const spec of specs) {
        const { warning, snappedYaw } = normalizeYawWithWarning(
          spec.yawDeg,
          `prop-${r.id}-${spec.suffix}`,
        );
        if (warning !== null) {
          expectedWarnings.push(warning);
        }
        const ent = decorated.entities.find((e) => e.id === `prop-${r.id}-${spec.suffix}`);
        assert.ok(ent, `Missing decorated entity for prop-${r.id}-${spec.suffix}`);
        assert.equal(Number(ent.pose.yaw[0] / ent.pose.yaw[1]), snappedYaw);
      }
    }

    assert.equal(decorated.entities.length, expectedEntityCount);
    assert.deepEqual([...warnings], expectedWarnings);
  });

  it("persists playtest run state across separate CLI processes via HMD_PLAYTEST_STATE_DIR", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-state-"));
    try {
      const stateDir = path.join(tmp, "playtest-runs");
      const planFile = path.join(tmp, "plan.json");
      await writeFile(planFile, JSON.stringify({ planVersion: 1, name: "cross-process-smoke" }));

      const env: NodeJS.ProcessEnv = { ...process.env, HMD_PLAYTEST_STATE_DIR: stateDir };

      const runRes = runCliProcess(
        ["playtest", "run", "--plan", planFile, "--backend", "offline-mock", "--fault", "normal"],
        env,
      );
      assert.equal(runRes.status, 0, runRes.stderr);
      const runData = runRes.json["data"] as { runId: string; status: string };
      assert.ok(runData.runId.startsWith("mock-run-"));

      const persistedPath = path.join(stateDir, `${runData.runId}.json`);
      assert.equal(existsSync(persistedPath), true);

      const statusRes = runCliProcess(["playtest", "status", "--run", runData.runId], env);
      assert.equal(statusRes.status, 0, statusRes.stderr);
      const statusData = statusRes.json["data"] as {
        runId: string;
        status: string;
        backend: string;
      };
      assert.equal(statusData.runId, runData.runId);
      assert.equal(statusData.backend, "offline-mock");

      const stopRes = runCliProcess(["playtest", "stop", "--run", runData.runId], env);
      assert.equal(stopRes.status, 0, stopRes.stderr);
      const stopData = stopRes.json["data"] as {
        runId: string;
        status: string;
        stopped: boolean;
      };
      assert.equal(stopData.runId, runData.runId);
      assert.equal(stopData.status, "stopped");
      assert.equal(stopData.stopped, true);

      const saved = JSON.parse(await readFile(persistedPath, "utf8")) as {
        runId: string;
        status: string;
        stoppedAt: string | null;
      };
      assert.equal(saved.runId, runData.runId);
      assert.equal(saved.status, "stopped");
      assert.equal(typeof saved.stoppedAt, "string");

      const invalidIdRes = runCliProcess(["playtest", "status", "--run", "../escape"], env);
      assert.equal(invalidIdRes.status, 2);
      assert.equal((invalidIdRes.json["error"] as { code: string }).code, "INVALID_RUN_ID");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("validates matching V4.2 contract envelopes with validateV42", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-schema-"));
    try {
      const badManifest = path.join(tmp, "bad-manifest.json");
      await writeFile(
        badManifest,
        JSON.stringify({
          schemaVersion: 1,
          manifestId: "bad-m1",
          sources: [{ sourceId: "s1", type: "invalid-source-type" }],
          userOverrides: [],
          exclusions: [],
        }),
      );
      const ac = new AbortController();
      const res = await run(["reference", "ingest", badManifest], ac.signal);
      assert.equal(res.exit, 2);
      const err = (parseOut(res.stdout)["error"] as { code: string; message: string });
      assert.equal(err.code, "SCHEMA_VALIDATION_FAILED");

      const badGraph = path.join(tmp, "bad-graph.json");
      await writeFile(
        badGraph,
        JSON.stringify({
          schemaVersion: 1,
          graphId: "bad-g1",
          seed: -5,
          units: "yards",
          floors: [],
          rooms: [],
          portals: [],
          lockedIds: [],
        }),
      );
      const gRes = await run(["blueprint", "propose", badGraph], ac.signal);
      assert.equal(gRes.exit, 2);
      const gErr = (parseOut(gRes.stdout)["error"] as { code: string; message: string });
      assert.equal(gErr.code, "SCHEMA_VALIDATION_FAILED");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
