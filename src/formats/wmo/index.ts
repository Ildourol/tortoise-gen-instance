import { view } from "../../core/binary.ts";
import { rational } from "../../core/coords.ts";
import { HmdError } from "../../core/errors.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Box,
  Bytes,
  Finding,
  Inspection,
  Length,
  Model,
  Offset,
  Path,
  Q,
  RecordData,
  Span,
  Spec,
} from "../../core/types.ts";

interface Chunk {
  readonly id: string;
  readonly headerStart: number;
  readonly dataStart: number;
  readonly size: number;
}

const latin1 = new TextDecoder("latin1");

function fail(code: string, message: string, expected: string | number | null, observed: string | number | null): never {
  throw new HmdError({
    exit: 2,
    code,
    stage: "wmo",
    message,
    path: null,
    span: null,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function copyBytes(src: Bytes): Bytes {
  const out = new Uint8Array(src.byteLength);
  out.set(src);
  return out;
}

function floatToQ(v: number): Q {
  if (!Number.isFinite(v)) {
    fail("WMO_NONFINITE_FLOAT", `Non-finite float encountered in WMO bounding box: ${v}.`, "finite float", String(v));
  }
  if (v === 0) return [0n, 1n];
  return rational(BigInt(Math.round(v * 1_000_000)), 1_000_000n);
}

function readBox(dv: DataView, offset: number): Box {
  const minX = dv.getFloat32(offset, true);
  const minY = dv.getFloat32(offset + 4, true);
  const minZ = dv.getFloat32(offset + 8, true);
  const maxX = dv.getFloat32(offset + 12, true);
  const maxY = dv.getFloat32(offset + 16, true);
  const maxZ = dv.getFloat32(offset + 20, true);
  return {
    min: [floatToQ(minX), floatToQ(minY), floatToQ(minZ)],
    max: [floatToQ(maxX), floatToQ(maxY), floatToQ(maxZ)],
  };
}

function parseChunks(b: Bytes, start: number, end: number, findings: Finding[], context: string): Chunk[] {
  const out: Chunk[] = [];
  let cursor = start;
  while (cursor + 8 <= end) {
    // WMO chunk IDs are stored reversed in little-endian ("REVM" -> "MVER")
    const id = String.fromCharCode(b[cursor + 3]!, b[cursor + 2]!, b[cursor + 1]!, b[cursor]!);
    const dv = view(b, cursor + 4, 4);
    const size = dv.getUint32(0, true);
    const dataStart = cursor + 8;
    if (BigInt(dataStart) + BigInt(size) > BigInt(end)) {
      fail("WMO_TRUNCATED_CHUNK", `WMO chunk "${id}" at ${cursor} with size ${size} exceeds bounds ${end}.`, end, dataStart + size);
    }
    out.push({ id, headerStart: cursor, dataStart, size });
    cursor = dataStart + size;
  }
  if (cursor < end) {
    findings.push({
      code: "WMO_TRAILING_BYTES",
      severity: "error",
      phase: "structure",
      message: `WMO ${context} has ${end - cursor} trailing byte(s) after last chunk.`,
    });
  }
  return out;
}

function readStrings(b: Bytes, chunk: Chunk | undefined): Path[] {
  if (!chunk || chunk.size === 0) return [];
  const raw = latin1.decode(b.subarray(chunk.dataStart, chunk.dataStart + chunk.size));
  const seen = new Set<string>();
  const out: Path[] = [];
  for (const part of raw.split("\0")) {
    const trimmed = part.trim();
    if (trimmed.length === 0) continue;
    const normalized = trimmed.replaceAll("\\", "/");
    if (!seen.has(normalized.toLowerCase())) {
      seen.add(normalized.toLowerCase());
      out.push(normalized as Path);
    }
  }
  return out;
}

function parseWmoCore(b: Bytes): {
  readonly version: number;
  readonly kind: "root" | "group" | "monolithic";
  readonly records: readonly RecordData[];
  readonly spans: readonly Span[];
  readonly dependencies: readonly Path[];
  readonly bounds: Box | null;
  readonly header: Record<string, number | string | boolean>;
  readonly findings: Finding[];
} {
  if (b.byteLength < 12) {
    fail("WMO_TRUNCATED_FILE", `WMO buffer too short (${b.byteLength} bytes).`, ">=12", b.byteLength);
  }
  const findings: Finding[] = [];
  const top = parseChunks(b, 0, b.byteLength, findings, "root");
  const mver = top.find((c) => c.id === "MVER");
  if (!mver || mver.size < 4) {
    fail("WMO_MISSING_MVER", "WMO file is missing valid MVER chunk.", "MVER(4)", mver?.size ?? 0);
  }
  const version = view(b, mver.dataStart, 4).getUint32(0, true);
  if (version !== 14 && version !== 17) {
    fail("WMO_UNSUPPORTED_VERSION", `Unsupported WMO version ${version} (expected 14 or 17).`, "14|17", version);
  }

  const mohd = top.find((c) => c.id === "MOHD");
  const mogp = top.find((c) => c.id === "MOGP");
  if (!mohd && !mogp) {
    fail("WMO_MISSING_HEADER", "WMO file has neither MOHD (root) nor MOGP (group) chunk.", "MOHD|MOGP", "none");
  }

  const kind: "root" | "group" | "monolithic" = mohd && mogp ? "monolithic" : mohd ? "root" : "group";
  const records: RecordData[] = [];
  const spans: Span[] = [];
  const dependencies: Path[] = [];
  let bounds: Box | null = null;
  const header: Record<string, number | string | boolean> = {
    version,
    kind,
  };

  for (let i = 0; i < top.length; i++) {
    const c = top[i]!;
    spans.push({
      tag: c.id,
      start: c.headerStart as Offset,
      size: (c.size + 8) as Length,
      parent: null,
    });
    if (c.id === "MVER") {
      records.push({
        tag: "MVER",
        key: String(i),
        fields: { version },
        payload: copyBytes(b.subarray(c.dataStart, c.dataStart + c.size)),
      });
    } else if (c.id === "MOHD") {
      if (c.size < 64) {
        findings.push({
          code: "WMO_SHORT_MOHD",
          severity: "error",
          phase: "structure",
          message: `MOHD chunk too short (${c.size} < 64).`,
        });
      } else {
        const dv = view(b, c.dataStart, c.size);
        const nMaterials = dv.getUint32(0, true);
        const nGroups = dv.getUint32(4, true);
        const nPortals = dv.getUint32(8, true);
        const nLights = dv.getUint32(12, true);
        const nDoodadNames = dv.getUint32(16, true);
        const nDoodadDefs = dv.getUint32(20, true);
        const nDoodadSets = dv.getUint32(24, true);
        const wmoId = dv.getUint32(32, true);
        const box = readBox(dv, 36);
        const flags = dv.getUint16(60, true);
        bounds = box;
        header["nMaterials"] = nMaterials;
        header["nGroups"] = nGroups;
        header["nPortals"] = nPortals;
        header["nLights"] = nLights;
        header["nDoodadNames"] = nDoodadNames;
        header["nDoodadDefs"] = nDoodadDefs;
        header["nDoodadSets"] = nDoodadSets;
        header["wmoId"] = wmoId;
        header["flags"] = flags;
        records.push({
          tag: "MOHD",
          key: String(i),
          fields: {
            nMaterials,
            nGroups,
            nPortals,
            nLights,
            nDoodadNames,
            nDoodadDefs,
            nDoodadSets,
            wmoId,
            flags,
          },
          payload: copyBytes(b.subarray(c.dataStart, c.dataStart + c.size)),
        });
      }
    } else if (c.id === "MOGI") {
      if (c.size % 32 !== 0) {
        findings.push({
          code: "WMO_MOGI_ALIGNMENT",
          severity: "error",
          phase: "structure",
          message: `MOGI size ${c.size} is not a multiple of 32 (${c.size % 32} remainder bytes).`,
        });
      }
      const count = Math.trunc(c.size / 32);
      header["mogiCount"] = count;
      records.push({
        tag: "MOGI",
        key: String(i),
        fields: { count },
        payload: copyBytes(b.subarray(c.dataStart, c.dataStart + c.size)),
      });
    } else if (c.id === "MOGP") {
      if (c.size < 68) {
        findings.push({
          code: "WMO_SHORT_MOGP",
          severity: "error",
          phase: "structure",
          message: `MOGP header too short (${c.size} < 68).`,
        });
      } else {
        const dv = view(b, c.dataStart, 68);
        const groupFlags = dv.getUint32(8, true);
        const groupBox = readBox(dv, 12);
        const portalStart = dv.getUint16(36, true);
        const portalCount = dv.getUint16(38, true);
        const transBatchCount = dv.getUint16(40, true);
        const intBatchCount = dv.getUint16(42, true);
        const extBatchCount = dv.getUint16(44, true);
        const groupLiquid = dv.getUint32(52, true);
        const uniqueId = dv.getUint32(56, true);
        if (!bounds) bounds = groupBox;
        header["groupFlags"] = groupFlags;
        header["groupUniqueId"] = uniqueId;
        header["groupLiquid"] = groupLiquid;
        header["portalStart"] = portalStart;
        header["portalCount"] = portalCount;

        // Parse MOGP subchunks
        const subChunks = parseChunks(b, c.dataStart + 68, c.dataStart + c.size, findings, "MOGP");
        const movt = subChunks.find((sc) => sc.id === "MOVT");
        const movi = subChunks.find((sc) => sc.id === "MOVI");
        if (movt && movt.size % 12 !== 0) {
          findings.push({
            code: "WMO_MOVT_ALIGNMENT",
            severity: "error",
            phase: "structure",
            message: `MOVT size ${movt.size} is not a multiple of 12 (${movt.size % 12} remainder bytes).`,
          });
        }
        if (movi && movi.size % 2 !== 0) {
          findings.push({
            code: "WMO_MOVI_ALIGNMENT",
            severity: "error",
            phase: "structure",
            message: `MOVI size ${movi.size} is not a multiple of 2 (${movi.size % 2} remainder bytes).`,
          });
        }
        const vertexCount = movt ? Math.trunc(movt.size / 12) : 0;
        const indexCount = movi ? Math.trunc(movi.size / 2) : 0;
        if (movi) {
          const idv = view(b, movi.dataStart, indexCount * 2);
          for (let k = 0; k < indexCount; k++) {
            const idx = idv.getUint16(k * 2, true);
            if (idx >= vertexCount) {
              findings.push({
                code: "WMO_INDEX_OUT_OF_BOUNDS",
                severity: "error",
                phase: "structure",
                message: `MOGP MOVI index ${idx} >= vertex count ${vertexCount}.`,
              });
              break;
            }
          }
        }
        header["vertexCount"] = vertexCount;
        header["indexCount"] = indexCount;

        records.push({
          tag: "MOGP",
          key: String(i),
          fields: {
            flags: groupFlags,
            portalStart,
            portalCount,
            transBatchCount,
            intBatchCount,
            extBatchCount,
            groupLiquid,
            uniqueId,
            vertexCount,
            indexCount,
          },
          payload: copyBytes(b.subarray(c.dataStart, c.dataStart + 68)),
        });

        const parentSpanIdx = spans.length - 1;
        for (const sc of subChunks) {
          spans.push({
            tag: sc.id,
            start: sc.headerStart as Offset,
            size: (sc.size + 8) as Length,
            parent: parentSpanIdx,
          });
        }
      }
    } else if (c.id === "MOTX" || c.id === "MODN") {
      const refs = readStrings(b, c);
      for (const r of refs) dependencies.push(r);
      records.push({
        tag: c.id,
        key: String(i),
        fields: { count: refs.length },
        payload: copyBytes(b.subarray(c.dataStart, c.dataStart + c.size)),
      });
    } else {
      records.push({
        tag: c.id,
        key: String(i),
        fields: {},
        payload: copyBytes(b.subarray(c.dataStart, c.dataStart + c.size)),
      });
    }
  }

  return { version, kind, records, spans, dependencies, bounds, header, findings };
}

export function read(b: Bytes, _s: Spec): Model {
  const parsed = parseWmoCore(b);
  return {
    family: "wmo",
    version: String(parsed.version),
    records: parsed.records,
    spans: parsed.spans,
    dependencies: parsed.dependencies,
    bounds: parsed.bounds,
    faces: [],
    original: copyBytes(b),
  };
}

export function validate(m: Model, _s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "wmo") {
    findings.push({
      code: "WMO_WRONG_FAMILY",
      severity: "error",
      phase: "structure",
      message: `Expected family "wmo", got "${m.family}".`,
    });
    return findings;
  }
  if (m.version !== "14" && m.version !== "17") {
    findings.push({
      code: "WMO_UNSUPPORTED_VERSION",
      severity: "error",
      phase: "structure",
      message: `Unsupported WMO version "${m.version}".`,
    });
  }
  if (m.bounds) {
    for (let axis = 0; axis < 3; axis++) {
      const min = m.bounds.min[axis]!;
      const max = m.bounds.max[axis]!;
      if (min[0] * max[1] > max[0] * min[1]) {
        findings.push({
          code: "WMO_INVALID_AABB",
          severity: "error",
          phase: "structure",
          message: `WMO bounding box min > max on axis ${axis}.`,
        });
      }
    }
  }
  return findings;
}

export function inspect(b: Bytes, _s: Spec): Inspection {
  const digest = sha256(b);
  const parsed = parseWmoCore(b);
  const counts: Record<string, number> = {};
  for (const sp of parsed.spans) {
    counts[sp.tag] = (counts[sp.tag] ?? 0) + 1;
  }
  const hasError = parsed.findings.some((f) => f.severity === "error");
  return {
    sha256: digest,
    byteCount: b.byteLength,
    family: "wmo",
    version: String(parsed.version),
    spans: parsed.spans,
    counts,
    dependencies: parsed.dependencies,
    bounds: parsed.bounds,
    findings: parsed.findings,
    coverage: hasError ? "unverified" : "complete",
    header: parsed.header,
    members: [],
    unnamedBlocks: [],
  };
}
