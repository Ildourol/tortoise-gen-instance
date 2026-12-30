import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { ingestSource } from "../src/multimodal/ingest.ts";
import { assertSafeLocalPath, validateSafeLocalPath } from "../src/multimodal/sanitize.ts";
import { generateSingleMapExtractorTemplates } from "../src/packaging/extractors.ts";
import { renderInspectionHtml, sanitizeCssColor } from "../src/preview/html.ts";
import type { SpatialGraph } from "../src/reconstruction/spatial-graph.ts";
import type { ThemeDefinition } from "../src/reconstruction/themes.ts";

function makeMinimalGraph(): SpatialGraph {
  return {
    schemaVersion: 1,
    graphId: "sec-test-graph",
    mapName: "Security Test Map",
    floors: [
      {
        id: "f0",
        index: 0,
        label: "Ground",
        elevationYards: 0,
        heightYards: { min: 10, max: 12 },
        origin: "observed",
        locked: false,
      },
    ],
    rooms: [],
    portals: [],
    verticalLinks: [],
    anchors: [],
    constraints: [],
  } as unknown as SpatialGraph;
}

function makeTheme(ambientHex: string, fogHex: string, sunHex: string): ThemeDefinition {
  return {
    id: "scarlet",
    displayName: "Security Test Theme",
    description: "Theme for CSS color sanitization regression test",
    atmosphere: {
      mood: "tense",
      ambientHex,
      fogHex,
      sunHex,
      fogStartYards: 20,
      fogEndYards: 120,
      lightIntensity: 1,
    },
    materialTags: [],
    propCategories: [],
    densityDefaults: {
      propsPer100SqYards: 1,
      lightsPerRoom: 1,
      decalsPerWall: 0,
      foliageFactor: 0,
    },
    variationRules: {
      yawJitterDeg: 0,
      scaleMin: 1,
      scaleMax: 1,
      hueShiftAllowed: false,
      mirrorAllowed: false,
    },
    collisionClearances: {
      minWalkwayYards: 4,
      minDoorwayYards: 4,
      minHeadroomYards: 4,
      wallBufferYards: 1,
    },
    requiredAssetRoles: [],
  };
}

describe("Wave 5-A: HTML CSS color sanitization", () => {
  it("preserves valid hex colors and replaces injected CSS url(...) values with fallback", () => {
    assert.equal(sanitizeCssColor("#abc", "#000000"), "#abc");
    assert.equal(sanitizeCssColor("#1f5e3b", "#000000"), "#1f5e3b");
    assert.equal(sanitizeCssColor("#1f5e3baa", "#000000"), "#1f5e3baa");
    assert.equal(
      sanitizeCssColor("red; background-image: url(https://evil.example/x)", "#1e293b"),
      "#1e293b",
    );
    assert.equal(sanitizeCssColor("expression(alert(1))", "#0f172a"), "#0f172a");

    const html = renderInspectionHtml({
      title: "CSS Test",
      graph: makeMinimalGraph(),
      theme: makeTheme(
        "url(https://evil.example/a)",
        "#112233",
        "red; background:url(https://evil.example/b)",
      ),
    });

    assert.ok(!html.includes("url("), "Injected CSS url(...) must be stripped from HTML output");
    assert.ok(!html.includes("evil.example"), "Injected domain must not appear in HTML output");
    assert.ok(html.includes("#112233"), "Valid hex color must be preserved");
    assert.ok(html.includes("#1e293b"), "Ambient fallback hex must be applied");
    assert.ok(html.includes("#fbbf24"), "Sun fallback hex must be applied");
  });
});

describe("Wave 5-A: Single-map extractor path & pipeline hardening", () => {
  it("refuses trailing backslashes and escapes embedded backslashes in POSIX .sh only", () => {
    assert.throws(
      () =>
        generateSingleMapExtractorTemplates({
          mapId: 60001,
          slug: "sec-vault",
          clientDataDir: "C:\\wow\\Data\\",
        }),
      (err: unknown) => err instanceof HmdError && err.problem.code === "EXTRACTOR_UNSAFE_PATH",
    );

    const tpl = generateSingleMapExtractorTemplates({
      mapId: 60001,
      slug: "sec-vault",
      clientDataDir: "C:\\wow\\Data",
      outputDir: "./out dir",
    });

    assert.ok(tpl.powershellScript.includes("'C:\\wow\\Data'"));
    assert.ok(tpl.posixScript.includes('"C:\\\\wow\\\\Data"'));
    assert.ok(tpl.posixScript.includes("-print0"));
    assert.ok(tpl.posixScript.includes("xargs -0 sha256sum"));
    assert.ok(tpl.posixScript.includes("xargs -0 shasum -a 256"));
  });
});

describe("Wave 5-A: Multimodal ingestSource pre-read size check", () => {
  it("blocks oversized local files based on stat size without reading bytes into memory", async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "hmd-sec-ingest-"));
    try {
      const target = path.join(tmpDir, "notes.txt");
      const content = "x".repeat(256);
      writeFileSync(target, content, "utf8");

      const res = await ingestSource(
        {
          id: "src-big",
          kind: "design-doc",
          label: "Oversized test file",
          localPath: "notes.txt",
        },
        {
          workspaceRoot: tmpDir,
          maxBytesPerSource: 64,
        },
      );

      assert.equal(res.accessStatus, "blocked");
      assert.equal(res.rawBytes, null);
      assert.equal(res.sanitizedText, null);
      assert.equal(res.derived.byteLength, 256);
      assert.match(res.accessReason ?? "", /exceeds maxBytes limit 64/);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Wave 5-A: validateSafeLocalPath boundary & symlink checks", () => {
  it("allows safe relative paths inside root and rejects traversal/outside escapes", () => {
    const baseDir = mkdtempSync(path.join(os.tmpdir(), "hmd-sec-path-"));
    const rootDir = path.join(baseDir, "root");
    const outsideDir = path.join(baseDir, "outside");
    try {
      writeFileSync(path.join(baseDir, "placeholder.txt"), "ok", "utf8");
      const safeRel = validateSafeLocalPath("sub/file.txt", rootDir);
      assert.equal(safeRel.ok, true);
      assert.equal(safeRel.normalized, "sub/file.txt");

      const traversal = validateSafeLocalPath("../outside/secret.txt", rootDir);
      assert.equal(traversal.ok, false);
      assert.throws(
        () => assertSafeLocalPath("../outside/secret.txt", rootDir),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );

      // Test junction/symlink escape where supported by host OS permissions
      mkdirSync(rootDir, { recursive: true });
      mkdirSync(outsideDir, { recursive: true });
      writeFileSync(path.join(outsideDir, "secret.txt"), "secret", "utf8");
      const linkPath = path.join(rootDir, "escape-link");
      let created = false;
      try {
        symlinkSync(outsideDir, linkPath, process.platform === "win32" ? "junction" : "dir");
        created = true;
      } catch {
        created = false;
      }
      if (created) {
        const escaped = validateSafeLocalPath("escape-link/secret.txt", rootDir);
        assert.equal(escaped.ok, false);
        assert.match(escaped.reason ?? "", /escapes configured root boundary/i);
      }
    } finally {
      rmSync(baseDir, { recursive: true, force: true });
    }
  });
});
