import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { run } from "../src/cli/main.ts";
import { sha256 } from "../src/core/hash.ts";
import { generateGraphDungeon } from "../src/reconstruction/index.ts";

function parseOut(stdout: string): Record<string, unknown> {
  return JSON.parse(stdout) as Record<string, unknown>;
}

async function runHmd(args: readonly string[]): Promise<{ exit: number; json: Record<string, unknown> }> {
  const ac = new AbortController();
  const res = await run(args, ac.signal);
  return { exit: res.exit, json: parseOut(res.stdout) };
}

describe("V4.2 CLI wiring and bug fixes", () => {
  it("doctor includes real turtle-agent-backend probe alongside existing checks", async () => {
    const { exit, json } = await runHmd(["doctor"]);
    assert.equal(exit, 0);
    const checks = (json["data"] as { checks: { name: string; status: string; observed: unknown }[] }).checks;
    const byName = new Map(checks.map((c) => [c.name, c]));
    assert.equal(byName.get("node")?.status, "pass");
    assert.equal(byName.get("schemas")?.status, "pass");
    assert.ok(byName.has("reference-pins"));
    assert.equal(byName.get("playtest-attach")?.status, "unavailable");

    const taCheck = byName.get("turtle-agent-backend");
    assert.ok(taCheck, "Expected turtle-agent-backend check in doctor output");
    const obs = taCheck.observed as Record<string, unknown>;
    assert.ok(Array.isArray(obs["blockers"]));
    assert.ok("managedHead" in obs);
    assert.ok("referenceHead" in obs);
    assert.equal(typeof obs["goAvailable"], "boolean");
    assert.equal(typeof obs["wsl2Available"], "boolean");
    assert.equal(typeof obs["cpp17Available"], "boolean");
  });

  it("playtest analyze rejects tampered raw telemetry bytes and missing blueprint with exit 4 BLUEPRINT_NOT_FOUND", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-analyze-"));
    const prevCwd = process.cwd();
    try {
      const packDir = path.join(tmp, "pack");
      const init = await runHmd(["init", packDir]);
      assert.equal(init.exit, 0);

      process.chdir(packDir);
      const nw = await runHmd(["new", "instance", "vault", "--seed", "0"]);
      assert.equal(nw.exit, 0);
      const bpPath = path.join(packDir, "blueprints", "vault.json");

      const pl = await runHmd(["plan", bpPath]);
      assert.equal(pl.exit, 0);
      const planSha = (pl.json["data"] as { planSha256: string }).planSha256;

      const bundleDir = path.join(packDir, "bundle");
      const comp = await runHmd(["--out", bundleDir, "compile", bpPath, "--plan-sha256", planSha]);
      assert.equal(comp.exit, 0);
      const compData = comp.json["data"] as {
        bundleId: string;
        manifestSha256: string;
        receipt: Record<string, unknown>;
      };

      const receiptPath = path.join(packDir, "receipt.json");
      await writeFile(receiptPath, JSON.stringify(compData.receipt, null, 2));

      const manifestRaw = JSON.parse(
        await readFile(path.join(bundleDir, "bundle-manifest.json"), "utf8"),
      ) as {
        artifacts: { path: string; sha256: string }[];
        playtest?: { planPath: string; planName: string; planVersion?: number; planSha256?: string };
      };
      const pt = manifestRaw.playtest!;
      const planArtifact = manifestRaw.artifacts.find((a) => a.path === pt.planPath);
      const planArtifactSha = pt.planSha256 ?? planArtifact!.sha256;

      // Build valid run & telemetry docs aligned to this bundle
      const telExample = JSON.parse(
        await readFile(path.resolve(prevCwd, "examples/playtest/playtest-telemetry.example.json"), "utf8"),
      ) as Record<string, unknown>;
      const runExample = JSON.parse(
        await readFile(path.resolve(prevCwd, "examples/playtest/playtest-run-manifest.example.json"), "utf8"),
      ) as Record<string, unknown>;

      const bpSha = (nw.json["data"] as { sha256: string }).sha256;
      const subject = {
        bundleId: compData.bundleId,
        bundleManifestSha256: compData.manifestSha256,
        blueprintSha256: bpSha,
        targetProfileId: "fixture-turtle-7272",
        targetProfileSha256: "0".repeat(64),
        planPath: pt.planPath,
        planName: pt.planName,
        planVersion: pt.planVersion ?? 1,
        planSha256: planArtifactSha,
      };
      telExample["subject"] = subject;
      const telBytes = new TextEncoder().encode(JSON.stringify(telExample, null, 2));
      const goodTelSha = sha256(telBytes);

      const telemetryPath = path.join(packDir, "telemetry.json");
      await writeFile(telemetryPath, telBytes);

      runExample["subject"] = subject;
      const reports = runExample["reports"] as Record<string, unknown>;
      reports["telemetrySha256"] = goodTelSha;
      const runPath = path.join(packDir, "run.json");
      await writeFile(runPath, JSON.stringify(runExample, null, 2));

      // 1. Tampered telemetry bytes must be rejected by verifyTelemetryBytes()
      const tamperedPath = path.join(packDir, "telemetry-tampered.json");
      await writeFile(tamperedPath, `${JSON.stringify(telExample, null, 2)} `);
      const tampered = await runHmd([
        "playtest",
        "analyze",
        bundleDir,
        "--receipt",
        receiptPath,
        "--run",
        runPath,
        "--telemetry",
        tamperedPath,
      ]);
      assert.equal(tampered.exit, 2, `Unexpected tampered response: ${JSON.stringify(tampered.json)}`);
      const tErr = tampered.json["error"] as { code: string; message: string };
      assert.match(tErr.code, /TELEMETRY.*(?:SHA|DIGEST|MISMATCH)/, `Got error: ${JSON.stringify(tErr)}`);

      // 2. Remove blueprint -> must fail with exit 4 BLUEPRINT_NOT_FOUND instead of silent placeholder
      await rm(bpPath, { force: true });
      const missingBp = await runHmd([
        "playtest",
        "analyze",
        bundleDir,
        "--receipt",
        receiptPath,
        "--run",
        runPath,
        "--telemetry",
        telemetryPath,
      ]);
      assert.equal(missingBp.exit, 4);
      const mErr = missingBp.json["error"] as { code: string; message: string };
      assert.equal(mErr.code, "BLUEPRINT_NOT_FOUND");
      assert.ok(mErr.message.includes("Searched:"));
    } finally {
      process.chdir(prevCwd);
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("runs reference ingest, analyze, and coverage commands", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-ref-"));
    try {
      const ingestFile = path.join(tmp, "ingest.json");
      await writeFile(
        ingestFile,
        JSON.stringify({
          sources: [
            { id: "doc-1", kind: "description", label: "Design notes", rawText: "Must have 4 rooms and 2 bosses." },
            { id: "vid-1", kind: "youtube-url", label: "Walkthrough video", remoteUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
          ],
        }),
      );
      const ing = await runHmd(["reference", "ingest", ingestFile]);
      assert.equal(ing.exit, 0);
      const iData = ing.json["data"] as { accessibleCount: number; blockedCount: number; batchSha256: string };
      assert.equal(iData.accessibleCount, 1);
      assert.equal(iData.blockedCount, 1);
      assert.match(iData.batchSha256, /^[0-9a-f]{64}$/);

      const analyzeFile = path.join(tmp, "analyze.json");
      await writeFile(
        analyzeFile,
        JSON.stringify({
          description: "Must have 3 rooms. Theme: crypt.",
          transcript: "00:10 Boss casts Shadow Bolt on Tank\n00:45 Phase 2 begins",
          catalog: [{ id: "m2-crypt-door", path: "World/Door/CryptDoor.m2", name: "Crypt Door", tags: ["crypt", "door"] }],
          assetQueries: ["crypt door"],
          claims: [
            { id: "c1", sourceId: "doc-1", field: "room-count", value: "3", userPriority: 100, confidence: 0.9, timestampDensity: 1, epistemic: "fact" },
            { id: "c2", sourceId: "vid-1", field: "room-count", value: "4", userPriority: 50, confidence: 0.8, timestampDensity: 2, epistemic: "inference" },
          ],
        }),
      );
      const ana = await runHmd(["reference", "analyze", analyzeFile]);
      assert.equal(ana.exit, 0);
      const aData = ana.json["data"] as {
        description: { hardCount: number };
        transcript: { uniqueCasts: string[] };
        assetMatches: { bestMatch: { id: string } | null }[];
        reconciliation: { resolvedFields: Record<string, { value: string }> };
      };
      assert.ok(aData.description.hardCount >= 1);
      assert.deepEqual(aData.transcript.uniqueCasts, ["Shadow Bolt"]);
      assert.equal(aData.assetMatches[0]?.bestMatch?.id, "m2-crypt-door");
      assert.equal(aData.reconciliation.resolvedFields["room-count"]?.value, "3");

      const covFile = path.join(tmp, "coverage.json");
      await writeFile(
        covFile,
        JSON.stringify({
          durationMs: 120000,
          analyzedIntervals: [{ startMs: 0, endMs: 60000 }],
          hasVisualMedia: true,
          chunkDurationMs: 60000,
          overlapMs: 5000,
        }),
      );
      const cov = await runHmd(["reference", "coverage", covFile]);
      assert.equal(cov.exit, 0);
      const cData = cov.json["data"] as {
        ledger: { status: string; coverageRatio: number };
        sampling: unknown[];
        chunks: unknown[];
      };
      assert.equal(cData.ledger.status, "partial");
      assert.equal(cData.ledger.coverageRatio, 0.5);
      assert.ok(cData.sampling.length > 0);
      assert.equal(cData.chunks.length, 2);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("runs blueprint propose/compare, encounter infer, patrol infer, and preview html", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-recon-"));
    try {
      const proposeInput = path.join(tmp, "propose.json");
      await writeFile(proposeInput, JSON.stringify({ seed: 42, mapId: 9001, mainPathLength: 4 }));
      const prop = await runHmd(["blueprint", "propose", proposeInput]);
      assert.equal(prop.exit, 0);
      const pData = prop.json["data"] as {
        graph: Record<string, unknown>;
        validation: { valid: boolean };
        plan: { substitutedModes: boolean };
      };
      assert.equal(pData.validation.valid, true);
      assert.equal(pData.plan.substitutedModes, false);

      const gA = generateGraphDungeon({ seed: 1, mainPathLength: 3 });
      const gB = generateGraphDungeon({ seed: 2, mainPathLength: 4 });
      const aPath = path.join(tmp, "a.json");
      const bPath = path.join(tmp, "b.json");
      await writeFile(aPath, JSON.stringify(gA));
      await writeFile(bPath, JSON.stringify(gB));
      const cmp = await runHmd(["blueprint", "compare", aPath, bPath]);
      assert.equal(cmp.exit, 0);
      assert.equal((cmp.json["data"] as { kind: string }).kind, "spatial-graph");

      const encPath = path.join(tmp, "encounter.json");
      await writeFile(
        encPath,
        JSON.stringify({
          encounterName: "Crypt Lord",
          observations: [
            { id: "e1", timestampMs: 0, kind: "pull", sourceId: "log-1" },
            { id: "e2", timestampMs: 5000, kind: "cast", sourceId: "log-1", spellName: "Shadow Cleave" },
            { id: "e3", timestampMs: 15000, kind: "cast", sourceId: "log-1", spellName: "Shadow Cleave" },
            { id: "e4", timestampMs: 30000, kind: "hp-threshold", sourceId: "log-1", hpPercent: 50, phaseLabel: "Phase 2" },
          ],
        }),
      );
      const enc = await runHmd(["encounter", "infer", encPath]);
      assert.equal(enc.exit, 0);
      const eData = enc.json["data"] as { fsm: { phases: unknown[] }; cppScaffold: string };
      assert.equal(eData.fsm.phases.length, 2);
      assert.ok(eData.cppScaffold.includes("struct boss_crypt_lordAI"));

      const patrolPath = path.join(tmp, "patrol.json");
      await writeFile(
        patrolPath,
        JSON.stringify({
          observations: [
            { id: "p1", groupId: "guard-1", sourceId: "obs-1", timestampMs: 0, position: { x: 0, y: 0, z: 0 } },
            { id: "p2", groupId: "guard-1", sourceId: "obs-1", timestampMs: 5000, position: { x: 10, y: 0, z: 0 } },
            { id: "p3", groupId: "guard-1", sourceId: "obs-1", timestampMs: 10000, position: { x: 0, y: 0, z: 0 } },
          ],
          options: { creatureGuidByGroup: { "guard-1": 50001 } },
        }),
      );
      const pat = await runHmd(["patrol", "infer", patrolPath]);
      assert.equal(pat.exit, 0);
      const patData = pat.json["data"] as {
        graph: { groups: { loopConfirmed: boolean }[] };
        validation: { valid: boolean };
        sqlPair: { rowCount: number; forwardSql: string; rollbackSql: string };
      };
      assert.equal(patData.graph.groups[0]?.loopConfirmed, false);
      assert.equal(patData.validation.valid, true);
      assert.equal(patData.sqlPair.rowCount, 3);
      assert.ok(patData.sqlPair.forwardSql.includes("INSERT INTO `creature_movement`"));
      assert.ok(patData.sqlPair.rollbackSql.includes("DELETE FROM `creature_movement`"));

      const previewOut = path.join(tmp, "html-out");
      const htmlRes = await runHmd(["preview", "html", aPath, "--out", previewOut]);
      assert.equal(htmlRes.exit, 0);
      const hData = htmlRes.json["data"] as { outPath: string; sha256: string; byteCount: number };
      assert.equal(existsSync(hData.outPath), true);
      assert.match(hData.sha256, /^[0-9a-f]{64}$/);
      assert.ok(hData.byteCount > 100);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("runs playtest doctor, install, build, configure, run, status, stop, report, and compare", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-v42-pt-"));
    try {
      const doc = await runHmd(["playtest", "doctor", "--backend", "offline-mock"]);
      assert.equal(doc.exit, 0);
      const docSel = (doc.json["data"] as { selected: { id: string; status: string } }).selected;
      assert.equal(docSel.id, "offline-mock");
      assert.equal(docSel.status, "ready");

      const inst = await runHmd(["playtest", "install", "--backend", "turtle-agent"]);
      assert.equal(inst.exit, 0);
      assert.equal((inst.json["data"] as { plan: { action: string } }).plan.action, "install");

      const bld = await runHmd(["playtest", "build", "--backend", "turtle-agent", "--mode", "nocgo"]);
      assert.equal(bld.exit, 0);
      assert.equal((bld.json["data"] as { plan: { mode: string } }).plan.mode, "nocgo");

      const cfgOut = path.join(tmp, "ta-config.json");
      const cfg = await runHmd(["playtest", "configure", "--backend", "turtle-agent", "--out", cfgOut]);
      assert.equal(cfg.exit, 0);
      assert.equal(existsSync(cfgOut), true);
      const cfgText = await readFile(cfgOut, "utf8");
      assert.ok(cfgText.includes("REDACTED TEMPLATE"));

      const planFile = path.join(tmp, "plan.json");
      await writeFile(planFile, JSON.stringify({ planVersion: 1, name: "smoke" }));

      // Dry-run
      const dry = await runHmd(["playtest", "run", "--plan", planFile, "--dry-run", "--backend", "offline-mock"]);
      assert.equal(dry.exit, 0);
      assert.equal((dry.json["data"] as { dryRun: boolean }).dryRun, true);

      // Live turtle-agent refused cleanly without approval
      const taRefuse = await runHmd(["playtest", "run", "--plan", planFile, "--backend", "turtle-agent"]);
      assert.equal(taRefuse.exit, 3);

      // Live offline-mock loopback execution
      const mockRun = await runHmd(["playtest", "run", "--plan", planFile, "--backend", "offline-mock", "--fault", "navmesh-failure"]);
      assert.equal(mockRun.exit, 0);
      const mrData = mockRun.json["data"] as { runId: string; status: string; report: { defects: unknown[] } };
      assert.ok(mrData.runId.startsWith("mock-run-"));
      assert.equal(mrData.status, "stopped");
      assert.ok(mrData.report.defects.length >= 1);

      const stOk = await runHmd(["playtest", "status", "--run", mrData.runId]);
      assert.equal(stOk.exit, 0);
      const stopOk = await runHmd(["playtest", "stop", "--run", mrData.runId]);
      assert.equal(stopOk.exit, 0);
      const stMissing = await runHmd(["playtest", "status", "--run", "does-not-exist"]);
      assert.equal(stMissing.exit, 4);
      const stopMissing = await runHmd(["playtest", "stop", "--run", "does-not-exist"]);
      assert.equal(stopMissing.exit, 4);

      const baseFile = path.join(tmp, "base.json");
      const candFile = path.join(tmp, "cand.json");
      await writeFile(baseFile, JSON.stringify(mrData.report));
      await writeFile(candFile, JSON.stringify({ runId: "cand-run", completed: true, coveragePercent: 100, events: [] }));

      const rep = await runHmd(["playtest", "report", "--run", baseFile]);
      assert.equal(rep.exit, 0);
      assert.ok(typeof (rep.json["data"] as { report: { asciiHeatmap: string } }).report.asciiHeatmap === "string");

      const cmp = await runHmd(["playtest", "compare", "--baseline", baseFile, "--candidate", candFile]);
      assert.equal(cmp.exit, 0);
      assert.equal((cmp.json["data"] as { comparison: { verdict: string } }).comparison.verdict, "improved");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
