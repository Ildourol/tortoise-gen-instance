import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const MAIN_TS = path.resolve("src/cli/main.ts");

function hmd(cwd: string, args: readonly string[]): Record<string, unknown> {
  const stdout = execFileSync(process.execPath, [MAIN_TS, ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const parsed = JSON.parse(stdout) as Record<string, unknown>;
  assert.equal(parsed["provider"], "hmd");
  assert.equal(parsed["schema_version"], "1");
  assert.equal(parsed["ok"], true, `Expected ok=true for ${args.join(" ")}, got: ${stdout}`);
  return parsed;
}

describe("hmd full black-box E2E pipeline", () => {
  it("runs init -> new -> validate -> optimize -> plan -> compile -> preview -> inspect -> rollback check -> playtest validate -> export", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "hmd-e2e-"));
    try {
      const packDir = path.join(root, "vault-pack");

      // 1. init
      const initRes = hmd(root, ["init", packDir]);
      const initData = initRes["data"] as { inventory: string[]; packSha256: string };
      assert.match(initData.packSha256, /^[0-9a-f]{64}$/);
      assert.ok(initData.inventory.includes("hmd.json"));

      // 2. new instance vault --seed 0
      const newRes = hmd(packDir, ["new", "instance", "vault", "--seed", "0"]);
      const newData = newRes["data"] as { seed: number; sha256: string; templateRevision: string };
      assert.equal(newData.seed, 0);
      assert.equal(newData.templateRevision, "hmd-gen-1");
      assert.match(newData.sha256, /^[0-9a-f]{64}$/);
      const bpPath = path.join(packDir, "blueprints", "vault.json");
      assert.equal(existsSync(bpPath), true);

      // 3. validate
      const valRes = hmd(packDir, ["validate", bpPath, "--tier", "preflight"]);
      const valData = valRes["data"] as Record<string, unknown>;
      assert.ok(valData["diagnostics"]);
      assert.ok(valData["validationReport"]);

      // 4. optimize (writes outside bundle)
      const reviewDir = path.join(packDir, "review");
      const optRes = hmd(packDir, [
        "--out",
        reviewDir,
        "optimize",
        bpPath,
        "--iterations",
        "2",
        "--evaluations",
        "16",
      ]);
      const optData = optRes["data"] as { stopReason: string; traceSha256: string; eligible: boolean };
      assert.match(optData.traceSha256, /^[0-9a-f]{64}$/);
      assert.equal(existsSync(path.join(reviewDir, "optimization-trace.json")), true);

      const compileBp = existsSync(path.join(reviewDir, "candidate.blueprint.json"))
        ? path.join(reviewDir, "candidate.blueprint.json")
        : bpPath;

      // 5. plan
      const planRes = hmd(packDir, ["plan", compileBp]);
      const planData = planRes["data"] as { ready: boolean; planSha256: string };
      assert.equal(planData.ready, true);
      assert.match(planData.planSha256, /^[0-9a-f]{64}$/);

      // 6. compile --dry-run (zero side effects)
      const bundleDir = path.join(packDir, "bundle");
      const dryRes = hmd(packDir, [
        "--out",
        bundleDir,
        "--dry-run",
        "compile",
        compileBp,
        "--plan-sha256",
        planData.planSha256,
      ]);
      assert.equal((dryRes["data"] as { ready: boolean }).ready, true);
      assert.equal(existsSync(bundleDir), false);

      // 7. compile (atomic full bundle publication)
      const compRes = hmd(packDir, [
        "--out",
        bundleDir,
        "compile",
        compileBp,
        "--plan-sha256",
        planData.planSha256,
      ]);
      const compData = compRes["data"] as {
        bundleId: string;
        manifestSha256: string;
        manifestByteCount: number;
        roles: string[];
        receipt: Record<string, unknown>;
      };
      assert.match(compData.manifestSha256, /^[0-9a-f]{64}$/);
      assert.ok(compData.manifestByteCount > 0);
      assert.ok(compData.roles.includes("client-mpq"));

      // Save trusted receipt externally
      const receiptPath = path.join(packDir, "trusted-receipt.json");
      await writeFile(receiptPath, JSON.stringify(compData.receipt, null, 2));

      // Verify EVERY required emitted artifact exists on disk
      const manifestRaw = await readFile(path.join(bundleDir, "bundle-manifest.json"), "utf8");
      const manifest = JSON.parse(manifestRaw) as {
        artifacts: { path: string; role: string }[];
        rollbackPairs: { id: string; forwardPath: string; rollbackPath: string }[];
      };
      const artifactPaths = new Set(manifest.artifacts.map((a) => a.path));

      const requiredExact = [
        "client/patch/patch-x.mpq",
        "client/archive-index.txt",
        "client/install-notes.md",
        "preview.png",
        "server/id-allocation.json",
        "diagnostics.json",
        "validation-report.json",
        "server/extractors/verification.md",
        "playtest/dungeons/vault.json",
      ];
      for (const rel of requiredExact) {
        assert.equal(existsSync(path.join(bundleDir, rel)), true, `Missing bundle artifact: ${rel}`);
        assert.equal(artifactPaths.has(rel), true, `Missing manifest entry: ${rel}`);
      }

      // Loose ADT/WDT/WDL/DBC/BLP/TRS
      const roles = new Set(manifest.artifacts.map((a) => a.role));
      for (const role of [
        "client-adt",
        "client-wdt",
        "client-wdl",
        "client-dbc",
        "client-blp",
        "client-minimap-index",
        "server-ownership",
        "server-forward-sql",
        "server-rollback-sql",
        "server-instance-module",
        "server-extractor-script",
        "server-extractor-checklist",
      ]) {
        assert.equal(roles.has(role), true, `Missing bundle role: ${role}`);
      }

      // 4 extractor scripts
      const extractorScripts = manifest.artifacts.filter((a) => a.role === "server-extractor-script");
      assert.equal(extractorScripts.length, 4);

      // Forward + rollback SQL pair
      assert.equal(manifest.rollbackPairs.length, 1);
      const pair = manifest.rollbackPairs[0]!;
      assert.equal(existsSync(path.join(bundleDir, pair.forwardPath)), true);
      assert.equal(existsSync(path.join(bundleDir, pair.rollbackPath)), true);

      // 8. preview
      const viewDir = path.join(packDir, "view");
      const prevRes = hmd(packDir, ["--out", viewDir, "preview", compileBp]);
      const prevData = prevRes["data"] as { sha256: string; pixelSha256: string; byteCount: number };
      assert.match(prevData.pixelSha256, /^[0-9a-f]{64}$/);
      assert.equal(existsSync(path.join(viewDir, "preview.png")), true);

      // 9. inspect mpq
      const mpqPath = path.join(bundleDir, "client", "patch", "patch-x.mpq");
      const inspRes = hmd(packDir, ["inspect", "mpq", mpqPath]);
      const inspData = inspRes["data"] as { family: string; members: unknown[]; coverage: string };
      assert.equal(inspData.family, "mpq");
      assert.ok(inspData.members.length > 0);

      // 10. rollback check
      const rbRes = hmd(packDir, ["rollback", "check", bundleDir, "--receipt", receiptPath]);
      const pairs = (rbRes["data"] as { pairs: { id: string; markers: boolean; prerequisites: string[] }[] }).pairs;
      assert.equal(pairs.length, 1);
      assert.equal(pairs[0]!.markers, true);
      assert.deepEqual(pairs[0]!.prerequisites, []);

      // 11. playtest validate & dry-run (without --config)
      const ptValRes = hmd(packDir, ["playtest", "validate", bundleDir, "--receipt", receiptPath]);
      const ptData = ptValRes["data"] as { blockers: unknown[] };
      assert.equal(ptData.blockers.length, 0);

      const ptDryRes = hmd(packDir, ["playtest", "dry-run", bundleDir, "--receipt", receiptPath]);
      const ptDryData = ptDryRes["data"] as { phases: string[]; budgets: Record<string, number> };
      assert.ok(Array.isArray(ptDryData.phases) && ptDryData.phases.length > 0);
      assert.equal(ptDryData.budgets["maxEventPages"], 200);

      // 12. export (immutable copy)
      const exportDir = path.join(packDir, "exported-bundle");
      const expRes = hmd(packDir, ["export", bundleDir, "--receipt", receiptPath, "--out", exportDir]);
      assert.deepEqual((expRes["data"] as { receipt: unknown }).receipt, compData.receipt);
      assert.equal(existsSync(path.join(exportDir, "bundle-manifest.json")), true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
