import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { parseArgs } from "../src/cli/argv.ts";
import { makeDefaultServer } from "../src/cli/context.ts";
import { run } from "../src/cli/main.ts";
import { describe as describeCmd } from "../src/cli/registry.ts";
import { ID_KIND_SPECS } from "../src/server-export/id-allocator.ts";

const MAIN_TS = path.resolve("src/cli/main.ts");

function parseOut(stdout: string): Record<string, unknown> {
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe("hmd CLI unit & contract tests", () => {
  it("parses pre-command global flags and multi-word verbs", () => {
    const req = parseArgs([
      "--pretty",
      "--fields",
      "bundleId,receipt.manifestSha256",
      "--dry-run",
      "--out",
      "out-dir",
      "compile",
      "blueprints/vault.json",
    ]);
    assert.equal(req.verb, "compile");
    assert.deepEqual(req.args, ["blueprints/vault.json"]);
    assert.equal(req.wire, "agent");
    assert.equal(req.flags.get("pretty")?.[0], "true");
    assert.equal(req.flags.get("dry-run")?.[0], "true");
    assert.equal(req.flags.get("out")?.[0], "out-dir");

    const newReq = parseArgs(["new", "instance", "vault", "--seed", "7"]);
    assert.equal(newReq.verb, "new instance");
    assert.deepEqual(newReq.args, ["vault"]);
    assert.equal(newReq.flags.get("seed")?.[0], "7");

    const inspReq = parseArgs(["inspect", "mpq", "patch-x.mpq"]);
    assert.equal(inspReq.verb, "inspect mpq");
    assert.deepEqual(inspReq.args, ["patch-x.mpq"]);

    const rbReq = parseArgs(["rollback", "check", "bundle", "--receipt", "r.json"]);
    assert.equal(rbReq.verb, "rollback check");

    const ptReq = parseArgs(["playtest", "validate", "bundle", "--receipt", "r.json"]);
    assert.equal(ptReq.verb, "playtest validate");
  });

  it("matches locked response descriptor kinds and fields", () => {
    assert.deepEqual(describeCmd("doctor", false), {
      kind: "capabilities",
      fields: ["checks"],
      writes: false,
    });
    assert.deepEqual(describeCmd("compile", false), {
      kind: "bundle",
      fields: ["bundleId", "manifestSha256", "manifestByteCount", "roles", "receipt"],
      writes: true,
    });
    assert.deepEqual(describeCmd("compile", true), {
      kind: "bundle",
      fields: ["ready", "effects"],
      writes: false,
    });
    assert.equal(describeCmd("inspect adt", false).kind, "inspection");
    assert.equal(describeCmd("playtest attach", false).kind, "playtest_run");
  });

  it("supports --help in agent and scaffold dialects", async () => {
    const ac = new AbortController();
    const agent = await run(["--help"], ac.signal);
    assert.equal(agent.exit, 0);
    const aJson = parseOut(agent.stdout);
    assert.equal(aJson["provider"], "hmd");
    assert.equal(aJson["schema_version"], "1");
    assert.equal(aJson["ok"], true);
    assert.equal(aJson["error"], null);
    assert.ok(Array.isArray((aJson["data"] as Record<string, unknown>)["commands"]));

    const scaff = await run(["--dialect", "scaffold", "--help"], ac.signal);
    assert.equal(scaff.exit, 0);
    const sJson = parseOut(scaff.stdout);
    assert.equal(sJson["ok"], true);
    assert.equal("provider" in sJson, false);
    assert.equal("meta" in sJson, false);
  });

  it("formats --pretty and --compact JSON envelopes", async () => {
    const ac = new AbortController();
    const compact = await run(["--compact", "doctor"], ac.signal);
    assert.equal(compact.exit, 0);
    assert.equal(compact.stdout.trimEnd().includes("\n"), false);

    const pretty = await run(["--pretty", "doctor"], ac.signal);
    assert.equal(pretty.exit, 0);
    assert.equal(pretty.stdout.trimEnd().includes("\n"), true);
    assert.deepEqual(parseOut(compact.stdout), parseOut(pretty.stdout));
  });

  it("doctor checks node, schemas, reference pins, and offline attach status", async () => {
    const ac = new AbortController();
    const out = await run(["doctor"], ac.signal);
    assert.equal(out.exit, 0);
    const json = parseOut(out.stdout);
    const checks = (json["data"] as { checks: { name: string; status: string }[] }).checks;
    const byName = new Map(checks.map((c) => [c.name, c.status]));
    assert.equal(byName.get("node"), "pass");
    assert.equal(byName.get("schemas"), "pass");
    const hasRefManifest = existsSync(path.resolve(process.cwd(), "references", "clone-manifest.json"));
    assert.equal(byName.get("reference-pins"), hasRefManifest ? "pass" : "unavailable");
    assert.equal(byName.get("playtest-attach"), "unavailable");
  });

  it("schema returns pinned schema document, id, and sha256", async () => {
    const ac = new AbortController();
    const out = await run(["schema", "receipt"], ac.signal);
    assert.equal(out.exit, 0);
    const data = parseOut(out.stdout)["data"] as Record<string, unknown>;
    assert.equal(data["id"], "urn:hmd:receipt:1");
    assert.match(String(data["sha256"]), /^[0-9a-f]{64}$/);
    assert.equal(typeof data["document"], "object");
  });

  it("projects --fields and records missing non-strict paths", async () => {
    const ac = new AbortController();
    const out = await run(["--fields", "id,nonexistent", "schema", "receipt"], ac.signal);
    assert.equal(out.exit, 0);
    const json = parseOut(out.stdout);
    const data = json["data"] as Record<string, unknown>;
    assert.equal(data["id"], "urn:hmd:receipt:1");
    assert.equal("sha256" in data, false);
    const prov = ((json["meta"] as Record<string, unknown>)["provenance"] as Record<string, unknown>);
    assert.equal(prov["projected"], true);
    assert.deepEqual(prov["fields_missing"], ["nonexistent"]);
  });

  it("init and new support --dry-run with zero filesystem side effects", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-cli-dry-"));
    try {
      const packDir = path.join(tmp, "dry-pack");
      const ac = new AbortController();
      const initDry = await run(["--dry-run", "init", packDir], ac.signal);
      assert.equal(initDry.exit, 0);
      assert.equal(existsSync(packDir), false);
      const iData = parseOut(initDry.stdout)["data"] as Record<string, unknown>;
      assert.equal(iData["ready"], true);
      assert.ok(Array.isArray(iData["effects"]));

      const bpOut = path.join(tmp, "dry-bp");
      const newDry = await run(["--dry-run", "--out", bpOut, "new", "world", "dryworld", "--seed", "3"], ac.signal);
      assert.equal(newDry.exit, 0);
      assert.equal(existsSync(bpOut), false);
      const nEffects = (parseOut(newDry.stdout)["data"] as { effects: { path: string }[] }).effects;
      assert.equal(nEffects[0]?.path, path.join(bpOut, "dryworld.json"));
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("supports per-command --help / -h and --version / -v / -V", async () => {
    const ac = new AbortController();
    const cases: { argv: string[]; expectSubstr: string }[] = [
      { argv: ["doctor", "--help"], expectSubstr: "doctor" },
      { argv: ["compile", "--help"], expectSubstr: "compile" },
      { argv: ["init", "-h"], expectSubstr: "init" },
      { argv: ["new", "instance", "--help"], expectSubstr: "new world|area|instance" },
      { argv: ["inspect", "mpq", "--help"], expectSubstr: "mpq" },
      { argv: ["playtest", "validate", "--help"], expectSubstr: "playtest validate" },
    ];
    for (const c of cases) {
      const out = await run(c.argv, ac.signal);
      assert.equal(out.exit, 0, `Expected exit 0 for ${c.argv.join(" ")}`);
      const json = parseOut(out.stdout);
      assert.equal(json["ok"], true);
      const commands = (json["data"] as { commands: string[] }).commands;
      assert.ok(commands.length >= 1 && commands.length < 19, `Expected filtered help for ${c.argv.join(" ")}`);
      assert.ok(
        commands.some((line) => line.includes(c.expectSubstr)),
        `Expected "${c.expectSubstr}" in ${JSON.stringify(commands)}`,
      );
    }

    for (const flag of ["--version", "-v", "-V"]) {
      const out = await run([flag], ac.signal);
      assert.equal(out.exit, 0);
      const json = parseOut(out.stdout);
      assert.equal(json["ok"], true);
      assert.equal((json["data"] as { version: string }).version, "0.1.0");
    }
  });

  it("allows --pretty=false --compact=true without false conflict", async () => {
    const ac = new AbortController();
    const out = await run(["--pretty=false", "--compact=true", "doctor"], ac.signal);
    assert.equal(out.exit, 0);
    assert.equal(out.stdout.trimEnd().includes("\n"), false);
    assert.equal(parseOut(out.stdout)["ok"], true);
  });

  it("aligns default server grant domains with id-allocator", () => {
    const server = makeDefaultServer("fixture-turtle-7272");
    const grantDomains = new Set(server.grants.map((g) => g.physicalDomain));
    for (const spec of Object.values(ID_KIND_SPECS)) {
      assert.equal(
        grantDomains.has(spec.physicalDomain),
        true,
        `Missing default grant for physicalDomain "${spec.physicalDomain}"`,
      );
    }
    // Check no overlapping intervals across all grants
    for (let i = 0; i < server.grants.length; i++) {
      for (let j = i + 1; j < server.grants.length; j++) {
        const a = server.grants[i]!;
        const b = server.grants[j]!;
        const overlaps = !(a.maxId < b.minId || a.minId > b.maxId);
        assert.equal(overlaps, false, `Grants ${a.grantId} and ${b.grantId} overlap`);
      }
    }
  });

  it("supports init blueprints/ inventory and warns on unused --out", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-cli-init-warn-"));
    try {
      const packDir = path.join(tmp, "pack-warn");
      const ac = new AbortController();
      const dry = await run(["--dry-run", "--out", path.join(tmp, "ignored"), "init", packDir], ac.signal);
      assert.equal(dry.exit, 0);
      const dryJson = parseOut(dry.stdout);
      const effects = (dryJson["data"] as { effects: { op: string; path: string }[] }).effects;
      assert.ok(effects.some((e) => e.path === "blueprints/"));
      const warnings = dryJson["warnings"] as { code: string }[];
      assert.ok(warnings.some((w) => w.code === "UNUSED_FLAG"));

      const real = await run(["init", packDir], ac.signal);
      assert.equal(real.exit, 0);
      const inv = (parseOut(real.stdout)["data"] as { inventory: string[] }).inventory;
      assert.ok(inv.includes("blueprints/"));
      assert.equal(existsSync(path.join(packDir, "blueprints")), true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("supports optimize --dry-run, validate tiers, and playtest dry-run without --config", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-cli-pt-"));
    try {
      const packDir = path.join(tmp, "pack");
      const ac = new AbortController();
      assert.equal((await run(["init", packDir], ac.signal)).exit, 0);
      const bpDir = path.join(packDir, "blueprints");
      const newRes = await run(["--out", bpDir, "new", "instance", "drytest", "--seed", "0"], ac.signal);
      assert.equal(newRes.exit, 0);
      const bpPath = path.join(bpDir, "drytest.json");

      // validate tier differentiation
      const pre = await run(["validate", bpPath, "--tier", "preflight"], ac.signal);
      assert.equal(pre.exit, 0);
      const preSubj = (parseOut(pre.stdout)["data"] as { subject: { tier: string; scope: string; checksRun: string[] } }).subject;
      assert.equal(preSubj.tier, "preflight");
      assert.equal(preSubj.scope, "preflight-only");

      const full = await run(["validate", bpPath, "--tier", "full"], ac.signal);
      assert.equal(full.exit, 0);
      const fullSubj = (parseOut(full.stdout)["data"] as { subject: { tier: string; scope: string; checksRun: string[] } }).subject;
      assert.equal(fullSubj.tier, "full");
      assert.equal(fullSubj.scope, "full-artifact-verification");
      assert.ok(fullSubj.checksRun.length > preSubj.checksRun.length);

      // optimize --dry-run returns planned effects without writing
      const reviewDir = path.join(packDir, "review");
      const optDry = await run(["--dry-run", "--out", reviewDir, "optimize", bpPath, "--iterations", "50", "--evaluations", "1024"], ac.signal);
      assert.equal(optDry.exit, 0);
      assert.equal(existsSync(reviewDir), false);
      const optEffects = (parseOut(optDry.stdout)["data"] as { effects: { path: string }[] }).effects;
      assert.ok(optEffects.some((e) => e.path.endsWith("optimization-trace.json")));

      // compile & playtest dry-run without --config
      const bundleDir = path.join(packDir, "bundle");
      const comp = await run(["--out", bundleDir, "compile", bpPath], ac.signal);
      assert.equal(comp.exit, 0);
      const receipt = (parseOut(comp.stdout)["data"] as { receipt: Record<string, unknown> }).receipt;
      const receiptPath = path.join(packDir, "receipt.json");
      await writeFile(receiptPath, JSON.stringify(receipt));

      const ptDry = await run(["playtest", "dry-run", bundleDir, "--receipt", receiptPath], ac.signal);
      assert.equal(ptDry.exit, 0, ptDry.stdout);
      const ptData = parseOut(ptDry.stdout)["data"] as { phases: string[]; budgets: Record<string, number> };
      assert.ok(Array.isArray(ptData.phases) && ptData.phases.length > 0);
      assert.equal(ptData.budgets["maxEventPages"], 200);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("emits valid JSON once when invoked directly via node src/cli/main.ts", async () => {
    const stdout = execFileSync(process.execPath, [MAIN_TS, "schema", "agent"], {
      encoding: "utf8",
    });
    const parsed = parseOut(stdout);
    assert.equal(parsed["provider"], "hmd");
    assert.equal(parsed["ok"], true);
    assert.equal((parsed["data"] as Record<string, unknown>)["id"], "urn:hmd:wire:agent:1");

    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-cli-init-"));
    try {
      const packDir = path.join(tmp, "sample-pack");
      const ac = new AbortController();
      const initOut = await run(["init", packDir], ac.signal);
      assert.equal(initOut.exit, 0);
      assert.equal(existsSync(path.join(packDir, "hmd.json")), true);
      const hmdJson = JSON.parse(await readFile(path.join(packDir, "hmd.json"), "utf8")) as Record<string, unknown>;
      assert.equal(hmdJson["schemaVersion"], 1);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
