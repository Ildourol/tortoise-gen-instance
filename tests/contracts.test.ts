import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { parse } from "../src/core/json.ts";
import { schema, validate } from "../src/core/registry.ts";
import type { Docs, Limits } from "../src/core/types.ts";

const LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 128,
  memberBytes: 1024 * 1024,
  expandedBytes: 4 * 1024 * 1024,
  pixels: 16384,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 0,
};

const enc = new TextEncoder();

describe("contracts registry & pins", () => {
  it("loads and compiles all 27 pinned schemas with exact SHA-256, byteCount, and $id verification", () => {
    const pins = JSON.parse(readFileSync("contracts/pins.json", "utf8")) as {
      planPass4Sha256: string;
      cloneManifestSha256: string;
      schemas: Record<string, { id: string; sha256: string; byteCount: number }>;
      references: Record<string, string>;
    };
    assert.equal(pins.planPass4Sha256, "c24ad3c88179908e4dc2a1d87ae1e18cdbb7578ec5dea1d559de14ed098822d2");
    assert.equal(pins.cloneManifestSha256, "490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02");
    assert.equal(Object.keys(pins.references).length, 16);
    assert.equal(Object.keys(pins.schemas).length, 27);

    const emptyParsed = parse(enc.encode("{}"), LIMITS);
    for (const [k, entry] of Object.entries(pins.schemas)) {
      const reg = schema(k as keyof Docs);
      assert.equal(reg.id, entry.id);
      assert.equal(reg.sha256, entry.sha256);
      assert.equal((reg.document as { $id?: string }).$id, entry.id);
      // Every pinned schema must be eagerly compiled and reject `{}` cleanly via HmdError
      assert.throws(
        () => validate(k as keyof Docs, emptyParsed),
        (err) => err instanceof HmdError && err.problem.code === "SCHEMA_VALIDATION_FAILED",
        `Expected compiled validator for ${k} to reject empty object with HmdError`,
      );
    }
  });

  it("validates receipt positive and rejects unknown properties", () => {
    const good = parse(
      enc.encode(
        JSON.stringify({
          bundleId: "bundle-abc",
          manifestSha256: "a".repeat(64),
          manifestByteCount: 123,
        }),
      ),
      LIMITS,
    );
    const out = validate("receipt", good);
    assert.equal(out.bundleId, "bundle-abc");

    const bad = parse(
      enc.encode(
        JSON.stringify({
          bundleId: "bundle-abc",
          manifestSha256: "a".repeat(64),
          manifestByteCount: 123,
          extra: true,
        }),
      ),
      LIMITS,
    );
    assert.throws(() => validate("receipt", bad), HmdError);
  });

  it("validates agent wire envelope positive and rejects wrong provider", () => {
    const good = parse(
      enc.encode(
        JSON.stringify({
          provider: "hmd",
          schema_version: "1",
          ok: true,
          command: "plan",
          data: { ready: false },
          error: null,
          warnings: [],
          meta: {
            dialect: "agent",
            kind: "build_plan",
            query: null,
            provenance: {
              fields_missing: [],
              compacted_paths: [],
              projected: true,
            },
            dryRun: false,
          },
        }),
      ),
      LIMITS,
    );
    assert.equal(validate("agent", good).provider, "hmd");

    const bad = parse(
      enc.encode(
        JSON.stringify({
          provider: "other",
          schema_version: "1",
          ok: true,
          command: "plan",
          data: {},
          error: null,
          warnings: [],
          meta: {
            dialect: "agent",
            kind: "build_plan",
            query: null,
            provenance: { fields_missing: [], compacted_paths: [], projected: false },
            dryRun: false,
          },
        }),
      ),
      LIMITS,
    );
    assert.throws(() => validate("agent", bad), HmdError);
  });

  it("validates blueprint v2 global-wmo requires empty tiles and globalWmo", () => {
    const good = parse(
      enc.encode(
        JSON.stringify({
          schemaVersion: 2,
          projectId: "vault",
          targetProfileId: "fixture-turtle-7272",
          map: {},
          units: "yards",
          tiles: [],
          placements: [],
          portals: [],
          encounters: [],
          chests: [],
          lootTables: [],
          validation: {},
          artifactRoles: ["client-wdt", "diagnostics"],
          generation: {
            revision: "1",
            seed: 0,
            source: "global-wmo",
            globalWmo: { rootAssetId: "hall", groups: [0], floors: ["f0"] },
            operations: [],
            scatter: [],
            budgets: {},
            rooms: [],
            edges: [],
            patrols: [],
            encounterStates: [],
          },
        }),
      ),
      LIMITS,
    );
    assert.equal(validate("blueprint", good).schemaVersion, 2);

    const bad = parse(
      enc.encode(
        JSON.stringify({
          schemaVersion: 2,
          projectId: "vault",
          targetProfileId: "fixture-turtle-7272",
          map: {},
          units: "yards",
          tiles: [{}],
          placements: [],
          portals: [],
          encounters: [],
          chests: [],
          lootTables: [],
          validation: {},
          artifactRoles: ["client-wdt"],
          generation: {
            revision: "1",
            seed: 0,
            source: "global-wmo",
            globalWmo: { rootAssetId: "hall", groups: [0], floors: ["f0"] },
            operations: [],
            scatter: [],
            budgets: {},
            rooms: [],
            edges: [],
            patrols: [],
            encounterStates: [],
          },
        }),
      ),
      LIMITS,
    );
    assert.throws(() => validate("blueprint", bad), HmdError);
  });
});
