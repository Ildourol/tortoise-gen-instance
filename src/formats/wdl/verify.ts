import { checkedSize, view } from "../../core/binary.ts";
import { member } from "../../core/fs-safe.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Bytes,
  Finding,
  Inspection,
  J,
  Length,
  Model,
  Offset,
  Path,
  Span,
  Spec,
} from "../../core/types.ts";

const EXPECTED_MVER = 18;
const GRID_DIM = 64;
const TILE_COUNT = GRID_DIM * GRID_DIM; // 4096
const MAOF_BYTES = TILE_COUNT * 4; // 16384
const MARE_SAMPLES = 17 * 17 + 16 * 16; // 545
const MARE_BYTES = MARE_SAMPLES * 2; // 1090
const MAHO_ROWS = 16;
const MAHO_BYTES = MAHO_ROWS * 2; // 32

const latin1 = new TextDecoder("latin1");

function readTag(buf: Bytes, off: number): string {
  return (
    String.fromCharCode(buf[off + 3]!) +
    String.fromCharCode(buf[off + 2]!) +
    String.fromCharCode(buf[off + 1]!) +
    String.fromCharCode(buf[off]!)
  );
}

function finding(
  code: string,
  severity: "error" | "warning" | "info",
  message: string,
): Finding {
  return { code, severity, phase: "verify", message };
}

function extractPaths(buf: Bytes): readonly Path[] {
  const out: Path[] = [];
  const seen = new Set<string>();
  let start = 0;
  for (let i = 0; i < buf.byteLength; i++) {
    if (buf[i] === 0) {
      const raw = latin1.decode(buf.subarray(start, i)).replace(/\\/g, "/").trim();
      if (raw.length > 0) {
        try {
          const p = member(raw);
          if (!seen.has(p)) {
            seen.add(p);
            out.push(p);
          }
        } catch {
          // Skip unportable paths.
        }
      }
      start = i + 1;
    }
  }
  return out;
}

interface ParsedTileBlock {
  readonly tileIndex: number;
  readonly mareOffset: number;
  readonly samples: readonly number[];
  readonly mahoMasks: readonly number[] | null;
}

interface ParsedWdl {
  readonly version: string;
  readonly spans: readonly Span[];
  readonly counts: Record<string, number>;
  readonly hasMver: boolean;
  readonly hasMaof: boolean;
  readonly presentTiles: readonly number[];
  readonly tiles: ReadonlyMap<number, ParsedTileBlock>;
  readonly dependencies: readonly Path[];
  readonly findings: Finding[];
}

function parseWdlIndependent(b: Bytes, s: Spec): ParsedWdl {
  const cap = s.ctx.limits.memberBytes;
  const spans: Span[] = [];
  const counts: Record<string, number> = {};
  const findings: Finding[] = [];
  const dependencies: Path[] = [];
  const tiles = new Map<number, ParsedTileBlock>();
  const presentTiles: number[] = [];

  let version = "unknown";
  let hasMver = false;
  let hasMaof = false;
  let maofOffsets: number[] | null = null;

  let cursor = 0;
  while (cursor < b.byteLength) {
    if (cursor + 8 > b.byteLength) {
      findings.push(
        finding("WDL_VERIFY_TRUNCATED_HEADER", "error", `Truncated chunk header at byte ${cursor}.`),
      );
      break;
    }
    const tag = readTag(b, cursor);
    const size = view(b, cursor, 8).getUint32(4, true);
    let total: Length;
    try {
      total = checkedSize(1, 8 + size, cap);
    } catch {
      findings.push(
        finding("WDL_VERIFY_CHUNK_TOO_LARGE", "error", `Chunk ${tag} size ${size} exceeds limit ${cap}.`),
      );
      break;
    }
    if (cursor + total > b.byteLength) {
      findings.push(
        finding(
          "WDL_VERIFY_TRUNCATED_CHUNK",
          "error",
          `Chunk ${tag} at byte ${cursor} extends past EOF (${b.byteLength}).`,
        ),
      );
      break;
    }

    spans.push({ tag, start: cursor as Offset, size: total, parent: null });
    counts[tag] = (counts[tag] ?? 0) + 1;
    const payload = b.subarray(cursor + 8, cursor + 8 + size);

    if (tag === "MVER") {
      hasMver = true;
      if (size !== 4) {
        findings.push(finding("WDL_VERIFY_MVER_SIZE", "error", `MVER must be 4 bytes, got ${size}.`));
      } else {
        const v = view(payload, 0, 4).getUint32(0, true);
        version = String(v);
        if (v !== EXPECTED_MVER) {
          findings.push(finding("WDL_VERIFY_MVER_VERSION", "error", `Expected MVER 18, got ${v}.`));
        }
      }
    } else if (tag === "MWMO") {
      for (const p of extractPaths(payload)) {
        dependencies.push(p);
      }
    } else if (tag === "MAOF") {
      hasMaof = true;
      if (size !== MAOF_BYTES) {
        findings.push(
          finding("WDL_VERIFY_MAOF_SIZE", "error", `MAOF must be ${MAOF_BYTES} bytes, got ${size}.`),
        );
      } else {
        const dv = view(payload, 0, MAOF_BYTES);
        maofOffsets = new Array<number>(TILE_COUNT);
        for (let i = 0; i < TILE_COUNT; i++) {
          const off = dv.getUint32(i * 4, true);
          maofOffsets[i] = off;
          if (off !== 0) presentTiles.push(i);
        }
      }
    }

    cursor += total;
  }

  if (!hasMver) findings.push(finding("WDL_VERIFY_MISSING_MVER", "error", "Missing MVER chunk."));
  if (!hasMaof) findings.push(finding("WDL_VERIFY_MISSING_MAOF", "error", "Missing MAOF chunk."));

  if (maofOffsets !== null) {
    const seenOffsets = new Set<number>();
    for (const ti of presentTiles) {
      const off = maofOffsets[ti]!;
      if (seenOffsets.has(off)) {
        findings.push(
          finding("WDL_VERIFY_DUPLICATE_MAOF_OFFSET", "error", `MAOF offset ${off} reused by tile ${ti}.`),
        );
        continue;
      }
      seenOffsets.add(off);
      if (off + 8 > b.byteLength) {
        findings.push(
          finding("WDL_VERIFY_MAOF_OOB", "error", `MAOF offset ${off} for tile ${ti} is out of bounds.`),
        );
        continue;
      }
      const tag = readTag(b, off);
      if (tag !== "MARE") {
        findings.push(
          finding(
            "WDL_VERIFY_MAOF_BAD_TARGET",
            "error",
            `MAOF offset ${off} for tile ${ti} points to "${tag}" instead of "MARE".`,
          ),
        );
        continue;
      }
      const mareSize = view(b, off, 8).getUint32(4, true);
      if (mareSize !== MARE_BYTES) {
        findings.push(
          finding(
            "WDL_VERIFY_MARE_SIZE",
            "error",
            `MARE for tile ${ti} must be ${MARE_BYTES} bytes, got ${mareSize}.`,
          ),
        );
        continue;
      }
      if (off + 8 + MARE_BYTES > b.byteLength) {
        findings.push(
          finding("WDL_VERIFY_MARE_TRUNCATED", "error", `MARE for tile ${ti} at ${off} is truncated.`),
        );
        continue;
      }
      const mareDv = view(b, off + 8, MARE_BYTES);
      const samples: number[] = [];
      for (let i = 0; i < MARE_SAMPLES; i++) {
        samples.push(mareDv.getInt16(i * 2, true));
      }

      let mahoMasks: number[] | null = null;
      const next = off + 8 + mareSize;
      if (next + 8 <= b.byteLength && readTag(b, next) === "MAHO") {
        const mahoSize = view(b, next, 8).getUint32(4, true);
        if (mahoSize !== MAHO_BYTES) {
          findings.push(
            finding(
              "WDL_VERIFY_MAHO_SIZE",
              "error",
              `MAHO for tile ${ti} must be ${MAHO_BYTES} bytes, got ${mahoSize}.`,
            ),
          );
        } else if (next + 8 + MAHO_BYTES > b.byteLength) {
          findings.push(
            finding("WDL_VERIFY_MAHO_TRUNCATED", "error", `MAHO for tile ${ti} is truncated.`),
          );
        } else {
          const mahoDv = view(b, next + 8, MAHO_BYTES);
          mahoMasks = [];
          for (let r = 0; r < MAHO_ROWS; r++) {
            mahoMasks.push(mahoDv.getUint16(r * 2, true));
          }
        }
      }

      tiles.set(ti, { tileIndex: ti, mareOffset: off, samples, mahoMasks });
    }
  }

  return {
    version,
    spans,
    counts,
    hasMver,
    hasMaof,
    presentTiles,
    tiles,
    dependencies,
    findings,
  };
}

export function inspect(b: Bytes, s: Spec): Inspection {
  const parsed = parseWdlIndependent(b, s);
  const hasErrors = parsed.findings.some((f) => f.severity === "error");
  const header: J = {
    presentTileCount: parsed.presentTiles.length,
    presentTiles: parsed.presentTiles,
    mareCount: parsed.counts["MARE"] ?? 0,
    mahoCount: parsed.counts["MAHO"] ?? 0,
  };
  return {
    sha256: sha256(b),
    byteCount: b.byteLength,
    family: "wdl",
    version: parsed.version,
    spans: parsed.spans,
    counts: parsed.counts,
    dependencies: parsed.dependencies,
    bounds: null,
    findings: parsed.findings,
    coverage: hasErrors ? "unverified" : "complete",
    header,
    members: [],
    unnamedBlocks: [],
  };
}

function getTileIndex(fields: Readonly<Record<string, J>>): number | null {
  const ti = fields["tileIndex"];
  if (typeof ti === "number" && Number.isInteger(ti) && ti >= 0 && ti < TILE_COUNT) return ti;
  const tx = fields["tileX"];
  const ty = fields["tileY"];
  if (
    typeof tx === "number" &&
    typeof ty === "number" &&
    Number.isInteger(tx) &&
    Number.isInteger(ty) &&
    tx >= 0 &&
    tx < GRID_DIM &&
    ty >= 0 &&
    ty < GRID_DIM
  ) {
    return ty * GRID_DIM + tx;
  }
  return null;
}

export function verify(b: Bytes, expected: Model, s: Spec): Inspection {
  const ins = inspect(b, s);
  const findings: Finding[] = [...ins.findings];

  if (expected.family !== "wdl") {
    findings.push(
      finding("WDL_VERIFY_EXPECTED_FAMILY", "error", `Expected model family "wdl", got "${expected.family}".`),
    );
  } else {
    const parsed = parseWdlIndependent(b, s);
    const expMare = new Map<number, Bytes>();
    const expMaho = new Map<number, Bytes>();
    let lastTile: number | null = null;

    for (const r of expected.records) {
      if (r.tag === "MARE") {
        const ti = getTileIndex(r.fields);
        if (ti !== null) {
          expMare.set(ti, r.payload);
          lastTile = ti;
        }
      } else if (r.tag === "MAHO") {
        const ti = getTileIndex(r.fields) ?? lastTile;
        if (ti !== null) expMaho.set(ti, r.payload);
      }
    }

    if (expMare.size !== parsed.tiles.size) {
      findings.push(
        finding(
          "WDL_VERIFY_TILE_COUNT_MISMATCH",
          "error",
          `Expected ${expMare.size} MARE tiles, observed ${parsed.tiles.size}.`,
        ),
      );
    }

    for (const [ti, expPayload] of expMare) {
      const obs = parsed.tiles.get(ti);
      if (!obs) {
        findings.push(
          finding("WDL_VERIFY_MISSING_TILE", "error", `Expected tile ${ti} missing from WDL.`),
        );
        continue;
      }
      if (expPayload.byteLength !== MARE_BYTES) {
        findings.push(
          finding("WDL_VERIFY_EXPECTED_MARE_SIZE", "error", `Expected MARE payload for tile ${ti} is not ${MARE_BYTES} bytes.`),
        );
        continue;
      }
      const dv = view(expPayload, 0, MARE_BYTES);
      for (let i = 0; i < MARE_SAMPLES; i++) {
        const ev = dv.getInt16(i * 2, true);
        if (obs.samples[i] !== ev) {
          findings.push(
            finding(
              "WDL_VERIFY_MARE_SAMPLE_MISMATCH",
              "error",
              `Tile ${ti} MARE sample ${i}: expected ${ev}, observed ${obs.samples[i]}.`,
            ),
          );
          break;
        }
      }

      const expH = expMaho.get(ti);
      if (expH && expH.byteLength === MAHO_BYTES) {
        if (obs.mahoMasks === null) {
          findings.push(
            finding("WDL_VERIFY_MISSING_MAHO", "error", `Expected MAHO for tile ${ti} is absent.`),
          );
        } else {
          const hdv = view(expH, 0, MAHO_BYTES);
          for (let r = 0; r < MAHO_ROWS; r++) {
            const em = hdv.getUint16(r * 2, true);
            if (obs.mahoMasks[r] !== em) {
              findings.push(
                finding(
                  "WDL_VERIFY_MAHO_MISMATCH",
                  "error",
                  `Tile ${ti} MAHO row ${r}: expected ${em}, observed ${obs.mahoMasks[r]}.`,
                ),
              );
              break;
            }
          }
        }
      }
    }
  }

  const hasErrors = findings.some((f) => f.severity === "error");
  return {
    ...ins,
    findings,
    coverage: hasErrors ? "unverified" : "complete",
  };
}
