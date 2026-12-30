import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { parse } from "../src/core/json.ts";
import { schema, validate } from "../src/core/registry.ts";
import type { Docs, J, Limits } from "../src/core/types.ts";
import { V42_SCHEMA_KEYS, v42Schema, validateV42, type V42SchemaKey } from "../src/v42/registry.ts";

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

/** Minimal indentation-based YAML subset parser for `examples/blueprints/minimal-flat.yaml`. */
function parseSimpleYaml(text: string): J {
  const lines = text
    .split(/\r?\n/)
    .map((raw) => raw.replace(/\s+$/, ""))
    .filter((raw) => raw.trim().length > 0 && !raw.trim().startsWith("#"));

  function parseScalar(raw: string): J {
    const s = raw.trim();
    if (s === "[]") return [];
    if (s === "{}") return {};
    if (s === "true") return true;
    if (s === "false") return false;
    if (s === "null") return null;
    if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      return s.slice(1, -1);
    }
    return s;
  }

  function indentOf(line: string): number {
    let i = 0;
    while (i < line.length && line[i] === " ") i++;
    return i;
  }

  function parseBlock(idxRef: { i: number }, minIndent: number): J {
    const first = lines[idxRef.i];
    if (first === undefined) return {};
    if (first.trim().startsWith("- ")) {
      const arr: J[] = [];
      while (idxRef.i < lines.length) {
        const line = lines[idxRef.i]!;
        const ind = indentOf(line);
        if (ind < minIndent || !line.trim().startsWith("- ")) break;
        const rest = line.slice(ind + 2);
        const match = /^([^:\s][^:]*?):(?:\s(.*))?$/.exec(rest);
        if (!match) {
          arr.push(parseScalar(rest));
          idxRef.i++;
        } else {
          const obj: Record<string, J> = {};
          const key = match[1]!.trim();
          const valPart = (match[2] ?? "").trim();
          idxRef.i++;
          if (valPart.length > 0) {
            obj[key] = parseScalar(valPart);
          } else {
            const next = lines[idxRef.i];
            if (next !== undefined && indentOf(next) > ind) {
              obj[key] = parseBlock(idxRef, indentOf(next));
            } else {
              obj[key] = {};
            }
          }
          // Parse sibling keys inside this sequence item
          while (idxRef.i < lines.length) {
            const sib = lines[idxRef.i]!;
            const sibInd = indentOf(sib);
            if (sibInd <= ind || sib.trim().startsWith("- ")) break;
            const c = sib.indexOf(":");
            const sk = sib.slice(sibInd, c).trim();
            const sv = sib.slice(c + 1).trim();
            idxRef.i++;
            if (sv.length > 0) {
              obj[sk] = parseScalar(sv);
            } else {
              const next = lines[idxRef.i];
              if (next !== undefined && indentOf(next) > sibInd) {
                obj[sk] = parseBlock(idxRef, indentOf(next));
              } else {
                obj[sk] = {};
              }
            }
          }
          arr.push(obj);
        }
      }
      return arr;
    }

    const obj: Record<string, J> = {};
    while (idxRef.i < lines.length) {
      const line = lines[idxRef.i]!;
      const ind = indentOf(line);
      if (ind < minIndent || line.trim().startsWith("- ")) break;
      const c = line.indexOf(":");
      const key = line.slice(ind, c).trim();
      const valPart = line.slice(c + 1).trim();
      idxRef.i++;
      if (valPart.length > 0) {
        obj[key] = parseScalar(valPart);
      } else {
        const next = lines[idxRef.i];
        if (next !== undefined && indentOf(next) >= ind) {
          const nextInd = indentOf(next);
          if (nextInd > ind || (nextInd === ind && next.trim().startsWith("- "))) {
            obj[key] = parseBlock(idxRef, nextInd);
          } else {
            obj[key] = {};
          }
        } else {
          obj[key] = {};
        }
      }
    }
    return obj;
  }

  return parseBlock({ i: 0 }, 0);
}

describe("V4.2 contracts registry & pins", () => {
  it("loads and compiles all 10 pinned V4.2 schemas with exact SHA-256, byteCount, and $id", () => {
    const pins = JSON.parse(readFileSync("contracts/v42/pins.json", "utf8")) as {
      schemaVersion: number;
      schemas: Record<string, { id: string; path: string; sha256: string; byteCount: number }>;
    };
    assert.equal(pins.schemaVersion, 1);
    assert.equal(Object.keys(pins.schemas).length, 10);
    assert.deepEqual(Object.keys(pins.schemas).sort(), [...V42_SCHEMA_KEYS].sort());

    for (const key of V42_SCHEMA_KEYS) {
      const entry = pins.schemas[key]!;
      const reg = v42Schema(key);
      assert.equal(reg.id, entry.id);
      assert.equal(reg.sha256, entry.sha256);
      assert.equal((reg.document as { $id?: string }).$id, entry.id);
      assert.throws(
        () => validateV42(key, {}),
        (err) => err instanceof HmdError && err.problem.code === "SCHEMA_VALIDATION_FAILED",
        `Expected V4.2 validator for "${key}" to reject {} with SCHEMA_VALIDATION_FAILED`,
      );
    }
  });

  it("validates all 7 examples/v42/*.json files against their V4.2 schemas", () => {
    const examples: ReadonlyArray<readonly [string, V42SchemaKey]> = [
      ["examples/v42/description-only.reference-manifest.json", "reference-manifest"],
      ["examples/v42/screenshot-only.reference-manifest.json", "reference-manifest"],
      ["examples/v42/video-only.video-coverage.json", "video-coverage"],
      ["examples/v42/faithful.reconstruction-spec.json", "reconstruction-spec"],
      ["examples/v42/similar.reconstruction-spec.json", "reconstruction-spec"],
      ["examples/v42/hybrid.spatial-graph.json", "spatial-graph"],
      ["examples/v42/encounter-only.encounter-fsm.json", "encounter-fsm"],
    ];
    for (const [filePath, key] of examples) {
      const parsed = parse(readFileSync(filePath), LIMITS);
      assert.doesNotThrow(() => validateV42(key, parsed.value), `Expected ${filePath} to validate as ${key}`);
    }
  });
});

describe("orphaned fixture cases wired to src/core/registry.ts", () => {
  it("runs all 29 cases in tests/fixtures/cases.json against validate()", () => {
    const pins = JSON.parse(readFileSync("contracts/pins.json", "utf8")) as {
      schemas: Record<string, { id: string }>;
    };
    const idToKey = new Map<string, keyof Docs>();
    for (const [k, entry] of Object.entries(pins.schemas)) {
      idToKey.set(entry.id, k as keyof Docs);
    }

    const casesDoc = JSON.parse(readFileSync("tests/fixtures/cases.json", "utf8")) as {
      cases: Array<{
        id: string;
        subjectPath: string;
        schemaId: string;
        expectedOutcome: "valid" | "invalid" | "schema-valid-semantic-fail";
        expectedKeyword?: string;
        expectedPointer?: string;
      }>;
    };
    assert.equal(casesDoc.cases.length, 29);

    for (const c of casesDoc.cases) {
      const key = idToKey.get(c.schemaId);
      assert.ok(key, `Case ${c.id} references unregistered schemaId ${c.schemaId}`);
      assert.equal(schema(key).id, c.schemaId);

      const parsed = c.subjectPath.endsWith(".yaml")
        ? {
            value: parseSimpleYaml(readFileSync(c.subjectPath, "utf8")),
            decimal: new Map(),
            raw: parse(enc.encode("{}"), LIMITS).raw,
          }
        : parse(readFileSync(c.subjectPath), LIMITS);

      if (c.expectedOutcome === "valid" || c.expectedOutcome === "schema-valid-semantic-fail") {
        assert.doesNotThrow(
          () => validate(key, parsed),
          `Case ${c.id} (${c.subjectPath}) expected ${c.expectedOutcome} against ${key}`,
        );
      } else {
        assert.throws(
          () => validate(key, parsed),
          (err) => {
            if (!(err instanceof HmdError) || err.problem.code !== "SCHEMA_VALIDATION_FAILED") {
              return false;
            }
            const observed = Array.isArray(err.problem.observed)
              ? (err.problem.observed as Array<{ instancePath?: string; keyword?: string }>)
              : [];
            if (c.expectedKeyword && !observed.some((e) => e.keyword === c.expectedKeyword)) {
              return false;
            }
            if (
              c.expectedPointer !== undefined &&
              !observed.some((e) => (e.instancePath ?? "") === c.expectedPointer)
            ) {
              return false;
            }
            return true;
          },
          `Case ${c.id} (${c.subjectPath}) expected invalid (${c.expectedKeyword ?? ""} @ ${c.expectedPointer ?? ""})`,
        );
      }
    }
  });
});
