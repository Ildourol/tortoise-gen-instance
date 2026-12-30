import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  decorateRooms,
  decorateWarnings,
  normalizeYawWithWarning,
} from "../src/compiler/decorate.ts";
import { HmdError } from "../src/core/errors.ts";
import type { Id } from "../src/core/types.ts";
import { generateSingleMapExtractorTemplates } from "../src/packaging/extractors.ts";
import { parseResultOrEnvelope } from "../src/playtest/rpc-client.ts";

const utf8Encoder = new TextEncoder();

describe("Wave 3-B: decorate.ts yaw warning and determinism", () => {
  it("keeps exact quarter-turns silent and warns on non-quarter-turn snapping", () => {
    for (const yaw of [0, 90, 180, 270, 360, -90, -180]) {
      const res = normalizeYawWithWarning(yaw, "prop-test");
      assert.equal(res.warning, null, `Expected no warning for quarter-turn ${yaw}`);
      assert.equal(res.snappedYaw % 90, 0);
    }

    const res15 = normalizeYawWithWarning(15, "prop-crate");
    assert.equal(res15.snappedYaw, 0);
    assert.ok(res15.warning !== null);
    assert.match(res15.warning, /prop-crate/);
    assert.match(res15.warning, /15/);

    const resNeg = normalizeYawWithWarning(-22, "prop-stack");
    assert.equal(resNeg.snappedYaw, 0);
    assert.ok(resNeg.warning !== null);
    assert.match(resNeg.warning, /-22/);
  });

  it("decorateRooms() is deterministic and decorateWarnings() reports snapped props", () => {
    const rooms = [
      { id: "entry-hall", x: 100, y: 200, z: 10, length: 36, width: 40 },
      { id: "trash-hall", x: 150, y: 200, z: 10, length: 36, width: 40 },
      { id: "boss-sanctum", x: 200, y: 200, z: 10, length: 40, width: 44 },
    ];
    const run1 = decorateRooms("ember-dwarven", 42, 60001, rooms, "floor-main" as Id);
    const run2 = decorateRooms("ember-dwarven", 42, 60001, rooms, "floor-main" as Id);
    assert.equal(run1.entities.length, run2.entities.length);
    assert.ok(run1.entities.length > 0);
    assert.deepEqual(run1.entities, run2.entities);
    assert.deepEqual([...run1.sources.entries()], [...run2.sources.entries()]);

    const warnings = decorateWarnings("ember-dwarven", rooms);
    assert.ok(warnings.length > 0);
    assert.ok(warnings.some((w) => w.includes("prop-entry-hall-crate-stack-1")));
    assert.ok(warnings.some((w) => w.includes("prop-boss-sanctum-skull-l")));
  });
});

describe("Wave 3-B: extractors.ts opt-in single-map templates", () => {
  it("generates validated .ps1 and .sh templates with approval gate, backup check, and SHA-256 verification", () => {
    const tpl = generateSingleMapExtractorTemplates({
      mapId: 60001,
      slug: "ember-vault",
      clientDataDir: "./isolated/client-data",
      outputDir: "./isolated/staging-out",
      backupDir: "./isolated/backups",
      toolDir: "./isolated/extractors",
    });

    assert.equal(tpl.powershellPath, "server/extractors/single-map-ember-vault.ps1");
    assert.equal(tpl.posixPath, "server/extractors/single-map-ember-vault.sh");

    for (const tool of ["ad", "vmap_extractor", "vmap_assembler", "mmap_generator"]) {
      assert.ok(tpl.powershellScript.includes(tool), `ps1 missing ${tool}`);
      assert.ok(tpl.posixScript.includes(tool), `sh missing ${tool}`);
    }

    assert.match(tpl.powershellScript, /\$ApprovalId/);
    assert.match(tpl.powershellScript, /BackupDir/);
    assert.match(tpl.powershellScript, /Get-FileHash -Algorithm SHA256/);
    assert.match(tpl.powershellScript, /READ-ONLY/);
    assert.match(tpl.powershellScript, /60001/);

    assert.match(tpl.posixScript, /--approval-id/);
    assert.match(tpl.posixScript, /BACKUP_DIR/);
    assert.match(tpl.posixScript, /sha256sum/);
    assert.match(tpl.posixScript, /READ-ONLY/);
    assert.match(tpl.posixScript, /60001/);
  });

  it("rejects invalid mapId, invalid slug, traversal, and shell injection attempts", () => {
    for (const badMapId of [0, -1, 1.5, Number.NaN]) {
      assert.throws(
        () => generateSingleMapExtractorTemplates({ mapId: badMapId, slug: "ok-slug" }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "EXTRACTOR_INVALID_MAP_ID",
      );
    }

    for (const badSlug of ["", "../evil", "BadSlug", "slug;rm", "slug$(id)"]) {
      assert.throws(
        () => generateSingleMapExtractorTemplates({ mapId: 60001, slug: badSlug }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "EXTRACTOR_INVALID_SLUG",
      );
    }

    assert.throws(
      () =>
        generateSingleMapExtractorTemplates({
          mapId: 60001,
          slug: "ok-slug",
          clientDataDir: "./data/../../etc/passwd",
        }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "EXTRACTOR_PATH_TRAVERSAL",
    );

    for (const evilPath of ["./dir;whoami", "./dir$(id)", "./dir`uname`", "./dir\nrm -rf /", "./dir\0x"]) {
      assert.throws(
        () =>
          generateSingleMapExtractorTemplates({
            mapId: 60001,
            slug: "ok-slug",
            outputDir: evilPath,
          }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "EXTRACTOR_UNSAFE_PATH",
      );
    }
  });
});

describe("Wave 3-B: operator/slot.ts and operator/main.ts diagnostics", () => {
  it("parseResultOrEnvelope accepts both JSON-RPC 2.0 envelopes and unwrapped turtle-agent results", () => {
    const wrapped = utf8Encoder.encode(
      JSON.stringify({ jsonrpc: "2.0", id: 7, result: { leaseAlias: "lease-1" } }),
    );
    assert.deepEqual(
      { ...(parseResultOrEnvelope(wrapped, 7) as Record<string, unknown>) },
      { leaseAlias: "lease-1" },
    );

    const unwrapped = utf8Encoder.encode(JSON.stringify({ leaseAlias: "lease-2", cgoNavmesh: false }));
    assert.deepEqual(
      { ...(parseResultOrEnvelope(unwrapped, 1) as Record<string, unknown>) },
      { leaseAlias: "lease-2", cgoNavmesh: false },
    );
  });

  it("operator/slot.ts documents upstream session.StatusInfo digest omission and uses parseResultOrEnvelope", () => {
    const slotSrc = readFileSync(path.resolve("operator/slot.ts"), "utf8");
    assert.match(slotSrc, /parseResultOrEnvelope/);
    assert.match(slotSrc, /session\.StatusInfo/);
    assert.match(slotSrc, /coreRevisionSha256/);
    assert.match(slotSrc, /serverSchemaSha256/);
    assert.match(slotSrc, /navigationSha256/);
  });

  it("operator/main.ts fails closed with exit 6 referencing operator/slot.ts and AUTH-05", () => {
    const res = spawnSync(
      process.execPath,
      [
        "operator/main.ts",
        "playtest",
        "attach",
        "--allow-loopback-test-server",
        "--approval-ref",
        "AUTH-05",
        "--runner",
        "runner.json",
      ],
      { encoding: "utf8" },
    );
    assert.equal(res.status, 6);
    const payload = JSON.parse(res.stderr.trim()) as Record<string, unknown>;
    assert.equal(payload["code"], "ATTACH_G5_NOT_AUTHORIZED");
    assert.equal(payload["operatorModule"], "operator/slot.ts");
    assert.equal(payload["authorizationRef"], "AUTH-05");
    assert.match(String(payload["message"]), /operator\/slot\.ts/);
    assert.match(String(payload["message"]), /AUTH-05/);
  });
});
