import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { index, resolve } from "../src/assets/index.ts";
import { synthetic } from "../src/assets/synthetic.ts";
import { HmdError } from "../src/core/errors.ts";
import { member } from "../src/core/fs-safe.ts";
import { canonical, sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import { schema } from "../src/core/registry.ts";
import type { Ctx, Doc, FileData, J, Limits, Spec } from "../src/core/types.ts";
import { encode as encodeBlp } from "../src/formats/blp/index.ts";
import { pack as packMpq } from "../src/formats/mpq/index.ts";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020.js") as new (opts: Record<string, unknown>) => {
  compile: (schema: object) => ((data: unknown) => boolean) & {
    errors?: readonly { instancePath?: string; message?: string; keyword?: string }[] | null;
  };
};

// Compile pinned v1/asset-catalog schema with strictRequired: false because
// commonEntryProps puts kind/locator/details in `required` while each branch
// schema declares them in `properties`. All other strict checks remain enabled.
const catalogAjv = new Ajv2020({
  strict: true,
  strictRequired: false,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
  validateFormats: false,
  allErrors: true,
});
const catalogSchemaEntry = schema("v1/asset-catalog");
const validateCatalogSchema = catalogAjv.compile(catalogSchemaEntry.document as object);

function assertValidCatalog(doc: Doc<"v1/asset-catalog">, limits: Limits): Record<string, J> {
  const parsed = parse(canonical(doc as unknown as J), limits);
  const ok = validateCatalogSchema(parsed.value);
  assert.equal(
    ok,
    true,
    `v1/asset-catalog validation failed: ${JSON.stringify(validateCatalogSchema.errors ?? [])}`,
  );
  return parsed.value as Record<string, J>;
}

const DEFAULT_LIMITS: Limits = {
  jsonBytes: 10 * 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 10000,
  visits: 100000,
  states: 10000,
  files: 1024,
  memberBytes: 16 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  pixels: 1024 * 1024,
  envelopeBytes: 16 * 1024 * 1024,
  workers: 1,
  cacheBytes: 64 * 1024 * 1024,
};

function makeCtx(
  profileId: string,
  family: "vanilla" | "turtle",
  build: number,
  orderedSlotAliases?: readonly string[],
): Ctx {
  const target: Doc<"v1/target-profile"> = {
    schemaVersion: 1,
    profileId,
    evidenceMode: "synthetic",
    client: {
      family,
      version: family === "turtle" ? "1.18.1" : "1.12.1",
      build,
      locale: "enUS",
    },
    evidenceSource: {
      evidenceId: `ev-${build}`,
      method: "synthetic",
    },
    capabilities: [],
    archivePrecedence: {
      status: "synthetic",
      evidenceId: `ev-prec-${build}`,
      ...(orderedSlotAliases ? { orderedSlotAliases } : {}),
    },
    dbcLayouts: [],
    serverDialect: {
      dialectId: family === "turtle" ? "turtle-1-18-1" : "vmangos-1-12-1",
      status: "synthetic",
      evidenceId: `ev-dialect-${build}`,
    },
    limitations: [],
  };

  const profile: Doc<"profile"> = {
    schemaVersion: 1,
    profileId,
    targetProfileId: profileId,
    evidenceMode: "synthetic",
    transform: {
      id: "wow-canonical-v1",
      originTileYards: "17066.666666666668",
      tileYards: "533.3333333333334",
      chunkYards: "33.333333333333336",
      yawConvention: "ccw-z-up",
      status: "synthetic",
    },
    movement: {
      radiusYards: 0.5,
      sideMarginYards: 0.1,
      heightYards: 2.0,
      headMarginYards: 0.2,
      maxStepYards: 1.0,
      maxGrade: 1.0,
    },
    features: {},
    descriptors: {},
  };

  return {
    profile,
    target,
    limits: DEFAULT_LIMITS,
    signal: new AbortController().signal,
  };
}

function makeSolidBlp(r: number, g: number, b: number, c: Ctx): Uint8Array {
  const rgba = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  const spec: Spec = { ctx: c, table: "bgra", siblings: [] };
  return encodeBlp({ width: 4, height: 4, rgba }, null, spec);
}

describe("IMPL-07 asset catalog & synthetic presets", () => {
  it("builds a schema-valid synthetic 1.12.1 (5875) catalog with all 6 asset kinds and DBC tables", () => {
    const ctx = makeCtx("vanilla-5875", "vanilla", 5875);
    const cat = synthetic(ctx);

    const validated = assertValidCatalog(cat.document, ctx.limits);
    assert.equal(validated["schemaVersion"], 1);
    assert.equal(validated["evidenceMode"], "synthetic");

    const kinds = new Set(cat.document.entries.map((e) => e["kind"]));
    assert.deepEqual(
      [...kinds].sort(),
      ["creature", "gameobject", "m2", "spell", "texture", "wmo"],
    );

    // DBC tables resolved via resolve()
    for (const tbl of ["map", "areatable", "loadingscreens", "light", "lightparams", "lightintband"]) {
      const m = resolve(cat, "dbc", tbl);
      assert.equal(m.family, "dbc");
      assert.ok(m.records.length >= 1, `Expected records in dbc/${tbl}`);
    }

    const mapModel = resolve(cat, "dbc", "map");
    assert.equal(mapModel.records[0]?.fields["ID"], 60001);

    // Resolved complete WMO with 2 groups & dependency closure
    const vaultEntry = cat.document.entries.find(
      (e) => e["kind"] === "wmo" && e["id"] === "vaulthall",
    );
    assert.ok(vaultEntry, "Expected vaulthall WMO entry");
    assert.equal(vaultEntry["resolutionStatus"], "resolved");
    const vaultDetails = vaultEntry["details"] as Record<string, J>;
    assert.equal(vaultDetails["groupStatus"], "resolved");
    assert.equal((vaultDetails["groups"] as readonly J[]).length, 2);

    const vaultDeps = vaultEntry["dependencies"] as readonly Record<string, J>[];
    assert.ok(vaultDeps.length >= 4);
    assert.ok(vaultDeps.every((d) => typeof d["assetId"] === "string"));

    // Deliberately incomplete WMO detected cleanly
    const incEntry = cat.document.entries.find(
      (e) => e["kind"] === "wmo" && e["id"] === "incompletewing",
    );
    assert.ok(incEntry, "Expected incompletewing WMO entry");
    assert.equal(incEntry["resolutionStatus"], "unverified");
    const incDetails = incEntry["details"] as Record<string, J>;
    assert.equal(incDetails["groupStatus"], "partial");
    const incGroups = incDetails["groups"] as readonly Record<string, J>[];
    assert.equal(incGroups.length, 2);
    assert.equal(incGroups[0]?.["resolutionStatus"], "resolved");
    assert.equal(incGroups[1]?.["resolutionStatus"], "missing");

    // Creature, gameobject, spell lookup via resolve()
    assert.equal(resolve(cat, "creature", "creature-vault-warden").records[0]?.fields["entry"], 61002);
    assert.equal(resolve(cat, "gameobject", "go-iron-door").records[0]?.fields["entry"], 180001);
    assert.equal(resolve(cat, "spell", "spell-iron-strike").records[0]?.fields["spellId"], 90001);
  });

  it("builds a distinct schema-valid synthetic fixture-turtle-7272 catalog", () => {
    const ctx = makeCtx("fixture-turtle-7272", "turtle", 7272);
    const cat = synthetic(ctx);

    assertValidCatalog(cat.document, ctx.limits);

    const mapModel = resolve(cat, "dbc", "map");
    assert.equal(mapModel.records[0]?.fields["ID"], 60002);

    assert.equal(resolve(cat, "wmo", "turtlegrotto").family, "wmo");
    assert.equal(resolve(cat, "m2", "lantern-jade").family, "m2");
    assert.equal(resolve(cat, "texture", "turtle-slate").family, "blp");
    assert.equal(
      resolve(cat, "creature", "creature-turtle-sentinel").records[0]?.fields["entry"],
      61004,
    );
  });

  it("is deterministic across repeated synthetic() invocations", () => {
    const ctx = makeCtx("vanilla-5875", "vanilla", 5875);
    const a = synthetic(ctx);
    const b = synthetic(ctx);

    assert.deepEqual(
      canonical(a.document as unknown as J),
      canonical(b.document as unknown as J),
    );
    assert.equal(a.files.length, b.files.length);
    for (let i = 0; i < a.files.length; i++) {
      assert.equal(a.files[i]!.path, b.files[i]!.path);
      assert.equal(sha256(a.files[i]!.bytes), sha256(b.files[i]!.bytes));
    }
  });

  it("resolve() throws HmdError exit 4 ASSET_NOT_FOUND for missing assets", () => {
    const ctx = makeCtx("vanilla-5875", "vanilla", 5875);
    const cat = synthetic(ctx);

    assert.throws(
      () => resolve(cat, "wmo", "does-not-exist"),
      (err: unknown) => {
        assert.ok(err instanceof HmdError);
        assert.equal(err.problem.exit, 4);
        assert.equal(err.problem.code, "ASSET_NOT_FOUND");
        return true;
      },
    );
  });

  it("index() extracts MPQ archives and enforces winner precedence", () => {
    const ctx = makeCtx("vanilla-5875", "vanilla", 5875, ["base", "patch", "patch-2"]);
    const spec: Spec = { ctx, table: null, siblings: [] };

    const redBlp = makeSolidBlp(255, 0, 0, ctx);
    const greenBlp = makeSolidBlp(0, 255, 0, ctx);
    const blueBlp = makeSolidBlp(0, 0, 255, ctx);

    const baseMpq = packMpq(
      [{ path: member("Tileset/Test/floor.blp"), bytes: redBlp }],
      spec,
    );
    const patch2Mpq = packMpq(
      [{ path: member("Tileset/Test/floor.blp"), bytes: blueBlp }],
      spec,
    );
    const patchMpq = packMpq(
      [{ path: member("Tileset/Test/floor.blp"), bytes: greenBlp }],
      spec,
    );

    // Intentionally pass patch-2 BEFORE patch to confirm orderedSlotAliases wins over input order
    const inputs: FileData[] = [
      { path: member("base.mpq"), bytes: baseMpq },
      { path: member("patch-2.mpq"), bytes: patch2Mpq },
      { path: member("patch.mpq"), bytes: patchMpq },
    ];

    const cat = index(inputs, ctx);
    assertValidCatalog(cat.document, ctx.limits);

    const entry = cat.document.entries.find((e) => e["id"] === "floor");
    assert.ok(entry);
    assert.equal(entry["sourceAlias"], "patch-2");
    assert.equal(entry["contentSha256"], sha256(blueBlp));

    // Loose file overrides all archives
    const whiteBlp = makeSolidBlp(255, 255, 255, ctx);
    const withLoose = index(
      [...inputs, { path: member("Tileset/Test/floor.blp"), bytes: whiteBlp }],
      ctx,
    );
    const looseEntry = withLoose.document.entries.find((e) => e["id"] === "floor");
    assert.ok(looseEntry);
    assert.equal(looseEntry["contentSha256"], sha256(whiteBlp));
  });

  it("index() detects unresolved M2 texture dependencies without fabricating assets", () => {
    const ctx = makeCtx("vanilla-5875", "vanilla", 5875);
    const synth = synthetic(ctx);
    const pillar = synth.files.find((f) => f.path === "World/Generic/Synthetic/pillar.m2");
    assert.ok(pillar);

    // Index only the M2 without its referenced granite_wall.blp
    const cat = index([pillar], ctx);
    assertValidCatalog(cat.document, ctx.limits);

    const entry = cat.document.entries.find((e) => e["kind"] === "m2" && e["id"] === "pillar");
    assert.ok(entry);
    assert.equal(entry["resolutionStatus"], "unverified");
    const deps = entry["dependencies"] as readonly Record<string, J>[];
    assert.equal(deps.length, 1);
    assert.equal(deps[0]?.["assetId"], undefined);
    assert.deepEqual(deps[0]?.["locator"], {
      type: "archive-path",
      path: "Tileset/Synthetic/granite_wall.blp",
    });
  });

  it("index() detects missing WMO group files", () => {
    const ctx = makeCtx("vanilla-5875", "vanilla", 5875);
    const synth = synthetic(ctx);
    const root = synth.files.find((f) => f.path === "World/wmo/Synthetic/VaultHall.wmo");
    const grp0 = synth.files.find((f) => f.path === "World/wmo/Synthetic/VaultHall_000.wmo");
    assert.ok(root && grp0);

    // Omit VaultHall_001.wmo
    const cat = index([root, grp0], ctx);
    assertValidCatalog(cat.document, ctx.limits);

    const entry = cat.document.entries.find((e) => e["kind"] === "wmo" && e["id"] === "vaulthall");
    assert.ok(entry);
    assert.equal(entry["resolutionStatus"], "unverified");
    const details = entry["details"] as Record<string, J>;
    assert.equal(details["groupStatus"], "partial");
    const groups = details["groups"] as readonly Record<string, J>[];
    assert.equal(groups.length, 2);
    assert.equal(groups[0]?.["resolutionStatus"], "resolved");
    assert.equal(groups[1]?.["resolutionStatus"], "missing");
  });
});
