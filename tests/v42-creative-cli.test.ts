import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";
import { generateGraphDungeon } from "../src/reconstruction/index.ts";

const execFileAsync = promisify(execFile);
const CLI_ENTRY = path.resolve("src/cli/main.ts");

async function runCli(
  args: readonly string[],
): Promise<{ exit: number; json: Record<string, unknown> }> {
  try {
    const { stdout } = await execFileAsync(process.execPath, [CLI_ENTRY, ...args], {
      maxBuffer: 10 * 1024 * 1024,
    });
    return { exit: 0, json: JSON.parse(stdout) as Record<string, unknown> };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    const exit = typeof e.code === "number" ? e.code : 1;
    const raw = (e.stdout ?? "").trim();
    const json = raw.length > 0 ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return { exit, json };
  }
}

describe("V4.2 creative enhance and workflow plan CLI verbs", () => {
  it("runs creative enhance deterministically and honors --level, --theme, --seed overrides", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-creative-cli-"));
    try {
      const baseGraph = generateGraphDungeon({ seed: 7, mapId: 9012, mainPathLength: 4 });
      const inputPath = path.join(tmp, "creative-input.json");
      await writeFile(
        inputPath,
        JSON.stringify({
          baseGraph,
          themeId: "undead-crypt",
          seed: 101,
          creativityLevel: "conservative",
        }),
      );

      // Default JSON settings (run twice for determinism)
      const r1 = await runCli(["creative", "enhance", inputPath]);
      const r2 = await runCli(["creative", "enhance", inputPath]);
      assert.equal(r1.exit, 0);
      assert.equal(r2.exit, 0);
      assert.equal((r1.json["meta"] as { kind: string }).kind, "creative_enhance");

      const d1 = r1.json["data"] as Record<string, unknown>;
      const d2 = r2.json["data"] as Record<string, unknown>;
      assert.equal(d1["themeId"], "undead-crypt");
      assert.equal(d1["seed"], 101);
      assert.equal(d1["creativityLevel"], "conservative");
      assert.equal(d1["baseGraphDigest"], d2["baseGraphDigest"]);
      assert.equal(d1["enhancedGraphDigest"], d2["enhancedGraphDigest"]);
      assert.equal(d1["inventedCount"], d2["inventedCount"]);
      assert.ok(Array.isArray(d1["passesApplied"]) && (d1["passesApplied"] as string[]).length > 0);
      assert.ok(Array.isArray(d1["additions"]));

      // Flag overrides (--level, --theme, --seed)
      const ov = await runCli([
        "creative",
        "enhance",
        inputPath,
        "--level",
        "imaginative",
        "--theme",
        "volcanic",
        "--seed",
        "4242",
      ]);
      assert.equal(ov.exit, 0);
      const ovData = ov.json["data"] as Record<string, unknown>;
      assert.equal(ovData["themeId"], "volcanic");
      assert.equal(ovData["seed"], 4242);
      assert.equal(ovData["creativityLevel"], "imaginative");
      assert.notEqual(ovData["enhancedGraphDigest"], d1["enhancedGraphDigest"]);
      assert.ok(
        (ovData["inventedCount"] as number) > (d1["inventedCount"] as number),
        "imaginative level should emit more invented additions than conservative",
      );
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("refuses missing file (exit 4) and invalid input/flags (exit 2) for creative enhance", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-creative-err-"));
    try {
      const missing = await runCli(["creative", "enhance", path.join(tmp, "nope.json")]);
      assert.equal(missing.exit, 4);

      const baseGraph = generateGraphDungeon({ seed: 1, mapId: 9013, mainPathLength: 3 });
      const validPath = path.join(tmp, "valid.json");
      await writeFile(validPath, JSON.stringify({ baseGraph, themeId: "forest", seed: 12 }));

      const badLevel = await runCli(["creative", "enhance", validPath, "--level", "wild"]);
      assert.equal(badLevel.exit, 2);
      assert.equal((badLevel.json["error"] as { code: string }).code, "INVALID_CREATIVITY_LEVEL");

      const badSeed = await runCli(["creative", "enhance", validPath, "--seed", "not-a-number"]);
      assert.equal(badSeed.exit, 2);
      assert.equal((badSeed.json["error"] as { code: string }).code, "INVALID_SEED");

      const badTheme = await runCli(["creative", "enhance", validPath, "--theme", "nope-theme"]);
      assert.equal(badTheme.exit, 2);
      assert.equal((badTheme.json["error"] as { code: string }).code, "INVALID_THEME_ID");

      const badGraphPath = path.join(tmp, "bad-graph.json");
      await writeFile(badGraphPath, JSON.stringify({ themeId: "forest", seed: 12 }));
      const badGraph = await runCli(["creative", "enhance", badGraphPath]);
      assert.equal(badGraph.exit, 2);
      assert.equal((badGraph.json["error"] as { code: string }).code, "INVALID_CREATIVE_INPUT");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("runs workflow plan deterministically with wave packets and t3DelegatePayloads", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-wf-cli-"));
    try {
      const inputPath = path.join(tmp, "workflow.json");
      await writeFile(
        inputPath,
        JSON.stringify({
          projectId: "scarlet-rework",
          title: "Scarlet Rework",
          themeId: "scarlet",
          mode: "creative",
          creativityLevel: "balanced",
          sources: [
            { id: "s1", kind: "description", ref: "notes.md" },
            { id: "s2", kind: "image", ref: "ref.png" },
          ],
          outDir: "artifacts/multi-agent/scarlet-rework",
          includePlaytest: true,
        }),
      );

      const w1 = await runCli(["workflow", "plan", inputPath]);
      const w2 = await runCli(["workflow", "plan", inputPath]);
      assert.equal(w1.exit, 0);
      assert.equal(w2.exit, 0);
      assert.equal((w1.json["meta"] as { kind: string }).kind, "workflow_plan");

      const d1 = w1.json["data"] as Record<string, unknown>;
      const d2 = w2.json["data"] as Record<string, unknown>;
      assert.equal(d1["deterministicDigest"], d2["deterministicDigest"]);
      assert.deepEqual(d1["ownershipConflicts"], []);
      assert.equal(d1["totalWaves"], 5);

      const packets = d1["packets"] as {
        packetId: string;
        wave: number;
        t3DelegatePayload: { role: string; title: string; mode: string; task: string };
      }[];
      assert.ok(packets.length >= 7);
      for (const pkt of packets) {
        assert.equal(pkt.t3DelegatePayload.mode, "async");
        assert.ok(pkt.t3DelegatePayload.task.length > 0);
        assert.ok(pkt.t3DelegatePayload.title.length > 0);
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("refuses missing file (exit 4) and invalid input or unsafe outDir (exit 2) for workflow plan", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-wf-err-"));
    try {
      const missing = await runCli(["workflow", "plan", path.join(tmp, "missing.json")]);
      assert.equal(missing.exit, 4);

      const traversalPath = path.join(tmp, "traversal.json");
      await writeFile(
        traversalPath,
        JSON.stringify({
          projectId: "bad",
          title: "Bad",
          themeId: "scarlet",
          mode: "creative",
          sources: [],
          outDir: "../escape",
        }),
      );
      const traversal = await runCli(["workflow", "plan", traversalPath]);
      assert.equal(traversal.exit, 2);
      assert.equal((traversal.json["error"] as { code: string }).code, "INVALID_WORKFLOW_INPUT");

      const absPath = path.join(tmp, "abs.json");
      await writeFile(
        absPath,
        JSON.stringify({
          projectId: "bad",
          title: "Bad",
          themeId: "scarlet",
          mode: "creative",
          sources: [],
          outDir: "C:/Windows/Temp",
        }),
      );
      const absOut = await runCli(["workflow", "plan", absPath]);
      assert.equal(absOut.exit, 2);
      assert.equal((absOut.json["error"] as { code: string }).code, "INVALID_WORKFLOW_INPUT");

      const badSourcePath = path.join(tmp, "bad-source.json");
      await writeFile(
        badSourcePath,
        JSON.stringify({
          projectId: "bad",
          title: "Bad",
          themeId: "scarlet",
          mode: "creative",
          sources: [{ id: "s1", kind: "invalid-kind", ref: "x" }],
        }),
      );
      const badSource = await runCli(["workflow", "plan", badSourcePath]);
      assert.equal(badSource.exit, 2);
      assert.equal((badSource.json["error"] as { code: string }).code, "INVALID_WORKFLOW_INPUT");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
