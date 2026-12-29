import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { run } from "../src/cli/main.ts";

function parseOut(stdout: string): Record<string, unknown> {
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe("hmd CLI negative & security vectors", () => {
  it("rejects unknown flags and conflicting --pretty/--compact with exit 2", async () => {
    const ac = new AbortController();
    const badFlag = await run(["--nope", "doctor"], ac.signal);
    assert.equal(badFlag.exit, 2);
    assert.equal(parseOut(badFlag.stdout)["ok"], false);
    assert.equal((parseOut(badFlag.stdout)["error"] as { code: string }).code, "INVALID_FLAG");

    const conflict = await run(["--pretty", "--compact", "doctor"], ac.signal);
    assert.equal(conflict.exit, 2);
    assert.equal((parseOut(conflict.stdout)["error"] as { code: string }).code, "CONFLICTING_FLAGS");

    const missingVal = await run(["--fields"], ac.signal);
    assert.equal(missingVal.exit, 2);
    assert.equal((parseOut(missingVal.stdout)["error"] as { code: string }).code, "MISSING_FLAG_VALUE");
  });

  it("rejects playtest attach without consent with exit 3 and unavailable capability with exit 6", async () => {
    const ac = new AbortController();
    const noConsent = await run(["playtest", "attach", "bundle"], ac.signal);
    assert.equal(noConsent.exit, 3);
    assert.equal(
      (parseOut(noConsent.stdout)["error"] as { code: string }).code,
      "PLAYTEST_CONSENT_REQUIRED",
    );

    const unavailable = await run(["playtest", "attach", "bundle", "--approval", "G5-TEST-001"], ac.signal);
    assert.equal(unavailable.exit, 6);
    assert.equal(
      (parseOut(unavailable.stdout)["error"] as { code: string }).code,
      "PLAYTEST_ATTACH_UNAVAILABLE",
    );
  });

  it("rejects missing schema with exit 4", async () => {
    const ac = new AbortController();
    const out = await run(["schema", "does-not-exist"], ac.signal);
    assert.equal(out.exit, 4);
    assert.equal((parseOut(out.stdout)["error"] as { code: string }).code, "SCHEMA_NOT_FOUND");
  });

  it("rejects strict field projection miss with exit 2", async () => {
    const ac = new AbortController();
    const out = await run(["--fields", "id,missingField", "--fields-strict", "schema", "receipt"], ac.signal);
    assert.equal(out.exit, 2);
    assert.equal((parseOut(out.stdout)["error"] as { code: string }).code, "FIELD_NOT_FOUND");
  });

  it("rejects pre-aborted signal with exit 5", async () => {
    const ac = new AbortController();
    ac.abort();
    const out = await run(["doctor"], ac.signal);
    assert.equal(out.exit, 5);
    assert.equal((parseOut(out.stdout)["error"] as { code: string }).code, "CANCELLED");
  });

  it("rejects corrupt MPQ on inspect", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-neg-mpq-"));
    try {
      const badMpq = path.join(tmp, "corrupt.mpq");
      await writeFile(badMpq, new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0x01]));
      const ac = new AbortController();
      const out = await run(["inspect", "mpq", badMpq], ac.signal);
      assert.equal(out.exit, 2);
      assert.equal(parseOut(out.stdout)["ok"], false);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("rejects tampered bundle/receipt on rollback check and export", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-neg-bundle-"));
    try {
      const packDir = path.join(tmp, "pack");
      const ac = new AbortController();
      assert.equal((await run(["init", packDir], ac.signal)).exit, 0);
      assert.equal((await run(["--out", path.join(packDir, "blueprints"), "new", "instance", "neg", "--seed", "1"], ac.signal)).exit, 0);
      const bpPath = path.join(packDir, "blueprints", "neg.json");
      const bundleDir = path.join(packDir, "bundle");
      const comp = await run(["--out", bundleDir, "compile", bpPath], ac.signal);
      assert.equal(comp.exit, 0);

      const badReceipt = {
        bundleId: "wrong-bundle-id",
        manifestSha256: "0".repeat(64),
        manifestByteCount: 1,
      };
      const badReceiptPath = path.join(packDir, "bad-receipt.json");
      await writeFile(badReceiptPath, JSON.stringify(badReceipt));

      const rb = await run(["rollback", "check", bundleDir, "--receipt", badReceiptPath], ac.signal);
      assert.equal(rb.exit, 2);
      assert.equal(parseOut(rb.stdout)["ok"], false);

      const exp = await run(["export", bundleDir, "--receipt", badReceiptPath, "--out", path.join(packDir, "exp")], ac.signal);
      assert.equal(exp.exit, 2);
      assert.equal(parseOut(exp.stdout)["ok"], false);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("preserves explicit --dialect agent in fallbackRequest even with positional scaffold", async () => {
    const ac = new AbortController();
    const out = await run(["--dialect", "agent", "--badflag", "scaffold"], ac.signal);
    assert.equal(out.exit, 2);
    const json = parseOut(out.stdout);
    assert.equal(json["provider"], "hmd");
    assert.equal((json["meta"] as { dialect: string }).dialect, "agent");
  });

  it("returns exit 4 FILE_NOT_FOUND when pack-mpq staging directory is missing", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-neg-pack-"));
    try {
      const ac = new AbortController();
      const missingDir = path.join(tmp, "does-not-exist");
      const out = await run(["pack-mpq", missingDir, path.join(tmp, "out.mpq")], ac.signal);
      assert.equal(out.exit, 4);
      const json = parseOut(out.stdout);
      assert.equal(json["ok"], false);
      assert.equal((json["error"] as { code: string }).code, "FILE_NOT_FOUND");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("wraps v1/blueprint schema validation failures as exit 2 SCHEMA_VALIDATION_FAILED", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-neg-bp-"));
    try {
      const badBp = path.join(tmp, "invalid-v1.json");
      await writeFile(badBp, JSON.stringify({ schemaVersion: 1, projectId: "INVALID_ID!!" }));
      const ac = new AbortController();
      const out = await run(["validate", badBp], ac.signal);
      assert.equal(out.exit, 2);
      const json = parseOut(out.stdout);
      assert.equal(json["ok"], false);
      assert.equal((json["error"] as { code: string }).code, "SCHEMA_VALIDATION_FAILED");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("rejects mismatched --plan-sha256 on compile --dry-run and out-of-range optimize bounds", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "hmd-neg-compile-"));
    try {
      const packDir = path.join(tmp, "pack");
      const ac = new AbortController();
      assert.equal((await run(["init", packDir], ac.signal)).exit, 0);
      const bpDir = path.join(packDir, "blueprints");
      assert.equal((await run(["--out", bpDir, "new", "instance", "negplan", "--seed", "1"], ac.signal)).exit, 0);
      const bpPath = path.join(bpDir, "negplan.json");

      const compDry = await run(
        ["--dry-run", "compile", bpPath, "--plan-sha256", "0".repeat(64)],
        ac.signal,
      );
      assert.equal(compDry.exit, 2);
      assert.equal((parseOut(compDry.stdout)["error"] as { code: string }).code, "PLAN_SHA_MISMATCH");

      const badIter = await run(["optimize", bpPath, "--iterations", "101"], ac.signal);
      assert.equal(badIter.exit, 2);
      assert.equal((parseOut(badIter.stdout)["error"] as { code: string }).code, "FLAG_OUT_OF_RANGE");

      const badEval = await run(["optimize", bpPath, "--evaluations", "4097"], ac.signal);
      assert.equal(badEval.exit, 2);
      assert.equal((parseOut(badEval.stdout)["error"] as { code: string }).code, "FLAG_OUT_OF_RANGE");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
