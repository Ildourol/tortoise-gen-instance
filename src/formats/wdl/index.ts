import { checkedSize, view } from "../../core/binary.ts";
import { HmdError } from "../../core/errors.ts";
import { member } from "../../core/fs-safe.ts";
import type {
  Bytes,
  Edit,
  Finding,
  J,
  Layout,
  Length,
  Model,
  Offset,
  Path,
  RecordData,
  Span,
  Spec,
} from "../../core/types.ts";

const MVER_VERSION = 18;
const MAOF_DIM = 64;
const MAOF_TILE_COUNT = MAOF_DIM * MAOF_DIM; // 4096
const MAOF_SIZE = MAOF_TILE_COUNT * 4; // 16384
const MARE_SAMPLES = 17 * 17 + 16 * 16; // 545
const MARE_SIZE = MARE_SAMPLES * 2; // 1090
const MAHO_ROWS = 16;
const MAHO_SIZE = MAHO_ROWS * 2; // 32
const ZEROPOINT = 32 * (1600 / 3);
const TILE_SIZE = 1600 / 3;
const MCVT_VERTS = 145;
const MCVT_SIZE = MCVT_VERTS * 4; // 580

const latin1 = new TextDecoder("latin1");

function encodeTag(displayTag: string): Bytes {
  if (displayTag.length !== 4) {
    throw new HmdError({
      exit: 2,
      code: "WDL_INVALID_TAG",
      stage: "wdl",
      message: `Chunk tag must be exactly 4 ASCII characters: "${displayTag}".`,
      path: null,
      span: null,
      profile: null,
      expected: "4-char tag",
      observed: displayTag,
      retryable: false,
    });
  }
  const out = new Uint8Array(4);
  for (let i = 0; i < 4; i++) {
    out[i] = displayTag.charCodeAt(3 - i) & 0xff;
  }
  return out;
}

function decodeTag(b: Bytes, start: number): string {
  return (
    String.fromCharCode(b[start + 3]!) +
    String.fromCharCode(b[start + 2]!) +
    String.fromCharCode(b[start + 1]!) +
    String.fromCharCode(b[start]!)
  );
}

function copyBytes(b: Bytes): Bytes {
  const out = new Uint8Array(b.byteLength);
  out.set(b);
  return out;
}

/** Round to nearest integer, ties to even (IEEE 754 banker's rounding). */
function roundHalfToEven(v: number): number {
  if (!Number.isFinite(v)) {
    throw new HmdError({
      exit: 2,
      code: "WDL_HEIGHT_NONFINITE",
      stage: "wdl",
      message: `WDL height sample is not finite: ${String(v)}.`,
      path: null,
      span: null,
      profile: null,
      expected: "finite number in [-32768, 32767]",
      observed: String(v),
      retryable: false,
    });
  }
  const f = Math.floor(v);
  const diff = v - f;
  if (diff < 0.5) return f;
  if (diff > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

function toI16Height(v: number): number {
  const r = roundHalfToEven(v);
  if (r < -32768 || r > 32767) {
    throw new HmdError({
      exit: 2,
      code: "WDL_HEIGHT_OVERFLOW",
      stage: "wdl",
      message: `WDL height sample ${v} (rounded ${r}) overflows signed 16-bit range [-32768, 32767].`,
      path: null,
      span: null,
      profile: null,
      expected: { min: -32768, max: 32767 },
      observed: r,
      retryable: false,
    });
  }
  return r === 0 ? 0 : r;
}

function parseNullStrings(payload: Bytes): readonly string[] {
  if (payload.byteLength === 0) return [];
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < payload.byteLength; i++) {
    if (payload[i] === 0) {
      out.push(latin1.decode(payload.subarray(start, i)));
      start = i + 1;
    }
  }
  return out;
}

function extractDependencies(records: readonly RecordData[]): readonly Path[] {
  const seen = new Set<string>();
  const deps: Path[] = [];
  for (const r of records) {
    if (r.tag !== "MWMO" || r.payload.byteLength === 0) continue;
    for (const s of parseNullStrings(r.payload)) {
      const norm = s.replace(/\\/g, "/").trim();
      if (norm.length === 0) continue;
      try {
        const p = member(norm);
        if (!seen.has(p)) {
          seen.add(p);
          deps.push(p);
        }
      } catch {
        // Ignore unportable paths in dependency listing; validation reports them.
      }
    }
  }
  return deps;
}

function parseMareSamples(payload: Bytes): readonly number[] {
  if (payload.byteLength !== MARE_SIZE) return [];
  const dv = view(payload, 0, MARE_SIZE);
  const samples: number[] = [];
  for (let i = 0; i < MARE_SAMPLES; i++) {
    samples.push(dv.getInt16(i * 2, true));
  }
  return samples;
}

function parseMahoMasks(payload: Bytes): readonly number[] {
  if (payload.byteLength !== MAHO_SIZE) return [];
  const dv = view(payload, 0, MAHO_SIZE);
  const masks: number[] = [];
  for (let i = 0; i < MAHO_ROWS; i++) {
    masks.push(dv.getUint16(i * 2, true));
  }
  return masks;
}

function makeFinding(
  code: string,
  severity: "error" | "warning" | "info",
  message: string,
): Finding {
  return { code, severity, phase: "verify", message };
}

function getTileIndexField(r: RecordData): number | null {
  const idx = r.fields["tileIndex"];
  if (typeof idx === "number" && Number.isInteger(idx) && idx >= 0 && idx < MAOF_TILE_COUNT) {
    return idx;
  }
  const tx = r.fields["tileX"];
  const ty = r.fields["tileY"];
  if (
    typeof tx === "number" &&
    typeof ty === "number" &&
    Number.isInteger(tx) &&
    Number.isInteger(ty) &&
    tx >= 0 &&
    tx < MAOF_DIM &&
    ty >= 0 &&
    ty < MAOF_DIM
  ) {
    return ty * MAOF_DIM + tx;
  }
  return null;
}

export function read(b: Bytes, s: Spec): Model {
  const cap = s.ctx.limits.memberBytes;
  if (b.byteLength > cap) {
    throw new HmdError({
      exit: 6,
      code: "WDL_SIZE_LIMIT",
      stage: "wdl",
      message: "WDL buffer exceeds configured member byte limit.",
      path: null,
      span: null,
      profile: null,
      expected: { max: cap },
      observed: b.byteLength,
      retryable: false,
    });
  }

  const records: RecordData[] = [];
  const spans: Span[] = [];
  const mareByOffset = new Map<number, { readonly index: number; readonly tileIndex: number }>();

  let pos = 0;
  let ordinal = 0;
  while (pos < b.byteLength) {
    if (pos + 8 > b.byteLength) {
      throw new HmdError({
        exit: 2,
        code: "WDL_TRUNCATED_HEADER",
        stage: "wdl",
        message: `Truncated WDL chunk header at offset ${pos}.`,
        path: null,
        span: {
          tag: "CHUNK",
          start: pos as Offset,
          size: (b.byteLength - pos) as Length,
          parent: null,
        },
        profile: null,
        expected: 8,
        observed: b.byteLength - pos,
        retryable: false,
      });
    }
    const tag = decodeTag(b, pos);
    const size = view(b, pos, 8).getUint32(4, true);
    const total = checkedSize(1, 8 + size, cap);
    if (pos + total > b.byteLength) {
      throw new HmdError({
        exit: 2,
        code: "WDL_TRUNCATED_CHUNK",
        stage: "wdl",
        message: `Chunk ${tag} at offset ${pos} extends past end of file.`,
        path: null,
        span: { tag, start: pos as Offset, size: total, parent: null },
        profile: null,
        expected: pos + total,
        observed: b.byteLength,
        retryable: false,
      });
    }

    const payload = copyBytes(b.subarray(pos + 8, pos + 8 + size));
    let fields: Readonly<Record<string, J>> = {};
    if (tag === "MVER" && size === 4) {
      fields = { version: view(payload, 0, 4).getUint32(0, true) };
    } else if (tag === "MWMO") {
      fields = { strings: parseNullStrings(payload) };
    } else if (tag === "MAOF" && size === MAOF_SIZE) {
      const dv = view(payload, 0, MAOF_SIZE);
      const presentTiles: number[] = [];
      for (let i = 0; i < MAOF_TILE_COUNT; i++) {
        const off = dv.getUint32(i * 4, true);
        if (off !== 0) {
          if (mareByOffset.has(off)) {
            throw new HmdError({
              exit: 2,
              code: "WDL_DUPLICATE_MAOF_OFFSET",
              stage: "wdl",
              message: `MAOF offset ${off} is referenced by multiple tiles.`,
              path: null,
              span: { tag: "MAOF", start: pos as Offset, size: total, parent: null },
              profile: null,
              expected: "unique MAOF offsets",
              observed: off,
              retryable: false,
            });
          }
          mareByOffset.set(off, { index: i, tileIndex: i });
          presentTiles.push(i);
        }
      }
      fields = { tileCount: MAOF_TILE_COUNT, presentCount: presentTiles.length, presentTiles };
    } else if (tag === "MARE") {
      const entry = mareByOffset.get(pos);
      const baseFields: Record<string, J> = {};
      if (entry !== undefined) {
        baseFields["tileIndex"] = entry.tileIndex;
        baseFields["tileX"] = entry.tileIndex % MAOF_DIM;
        baseFields["tileY"] = Math.floor(entry.tileIndex / MAOF_DIM);
      }
      if (size === MARE_SIZE) {
        baseFields["samples"] = parseMareSamples(payload);
      }
      fields = baseFields;
    } else if (tag === "MAHO") {
      const prev = records[records.length - 1];
      const baseFields: Record<string, J> = {};
      if (prev && prev.tag === "MARE") {
        const ti = getTileIndexField(prev);
        if (ti !== null) {
          baseFields["tileIndex"] = ti;
          baseFields["tileX"] = ti % MAOF_DIM;
          baseFields["tileY"] = Math.floor(ti / MAOF_DIM);
        }
      }
      if (size === MAHO_SIZE) {
        baseFields["masks"] = parseMahoMasks(payload);
      }
      fields = baseFields;
    }

    spans.push({ tag, start: pos as Offset, size: total, parent: null });
    records.push({ tag, key: String(ordinal), fields, payload });
    pos += total;
    ordinal++;
  }

  const mver = records.find((r) => r.tag === "MVER");
  const version =
    mver && mver.payload.byteLength === 4
      ? String(view(mver.payload, 0, 4).getUint32(0, true))
      : "unknown";

  return {
    family: "wdl",
    version,
    records,
    spans,
    dependencies: extractDependencies(records),
    bounds: null,
    faces: [],
    original: copyBytes(b),
  };
}

export function validate(m: Model, _s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "wdl") {
    findings.push(makeFinding("WDL_WRONG_FAMILY", "error", `Expected family "wdl", got "${m.family}".`));
    return findings;
  }

  const mver = m.records.find((r) => r.tag === "MVER");
  if (!mver) {
    findings.push(makeFinding("WDL_MISSING_MVER", "error", "Missing MVER chunk."));
  } else if (mver.payload.byteLength !== 4) {
    findings.push(
      makeFinding("WDL_BAD_MVER_SIZE", "error", `MVER payload must be 4 bytes, got ${mver.payload.byteLength}.`),
    );
  } else {
    const ver = view(mver.payload, 0, 4).getUint32(0, true);
    if (ver !== MVER_VERSION) {
      findings.push(makeFinding("WDL_BAD_VERSION", "error", `Expected MVER version 18, got ${ver}.`));
    }
  }

  const maof = m.records.find((r) => r.tag === "MAOF");
  if (!maof) {
    findings.push(makeFinding("WDL_MISSING_MAOF", "error", "Missing MAOF chunk."));
  } else if (maof.payload.byteLength !== MAOF_SIZE) {
    findings.push(
      makeFinding("WDL_BAD_MAOF_SIZE", "error", `MAOF payload must be ${MAOF_SIZE} bytes, got ${maof.payload.byteLength}.`),
    );
  }

  const mareIndices = new Set<number>();
  for (const r of m.records) {
    if (r.tag === "MARE") {
      if (r.payload.byteLength !== MARE_SIZE) {
        findings.push(
          makeFinding("WDL_BAD_MARE_SIZE", "error", `MARE payload must be ${MARE_SIZE} bytes, got ${r.payload.byteLength}.`),
        );
      }
      const ti = getTileIndexField(r);
      if (ti === null) {
        findings.push(makeFinding("WDL_MARE_MISSING_TILE", "error", `MARE record ${r.key} lacks valid tileIndex.`));
      } else if (mareIndices.has(ti)) {
        findings.push(makeFinding("WDL_DUPLICATE_MARE_TILE", "error", `Duplicate MARE record for tileIndex ${ti}.`));
      } else {
        mareIndices.add(ti);
      }
    } else if (r.tag === "MAHO") {
      if (r.payload.byteLength !== MAHO_SIZE) {
        findings.push(
          makeFinding("WDL_BAD_MAHO_SIZE", "error", `MAHO payload must be ${MAHO_SIZE} bytes, got ${r.payload.byteLength}.`),
        );
      }
    }
  }

  return findings;
}

export function planLayout(m: Model, s: Spec): Layout {
  const cap = s.ctx.limits.memberBytes;
  const headerTags = new Set(["MVER", "MWMO", "MWID", "MODF"]);
  const orderedHeaders: RecordData[] = [];
  const mareByTile = new Map<number, RecordData>();
  const mahoByTile = new Map<number, RecordData>();

  // Preserve header order; omit empty optional MWMO/MWID/MODF chunks (pure 1.12.1 WDL).
  for (const r of m.records) {
    if (headerTags.has(r.tag)) {
      if ((r.tag === "MWMO" || r.tag === "MWID" || r.tag === "MODF") && r.payload.byteLength === 0) {
        continue;
      }
      orderedHeaders.push(r);
    }
  }
  if (!orderedHeaders.some((r) => r.tag === "MVER")) {
    const mp = new Uint8Array(4);
    view(mp, 0, 4).setUint32(0, MVER_VERSION, true);
    orderedHeaders.unshift({ tag: "MVER", key: "0", fields: { version: MVER_VERSION }, payload: mp });
  }

  let lastMareTile: number | null = null;
  for (const r of m.records) {
    if (r.tag === "MARE") {
      const ti = getTileIndexField(r);
      if (ti === null) {
        throw new HmdError({
          exit: 2,
          code: "WDL_MARE_MISSING_TILE",
          stage: "wdl",
          message: `MARE record ${r.key} must specify tileIndex or tileX/tileY.`,
          path: null,
          span: null,
          profile: null,
          expected: "0..4095",
          observed: null,
          retryable: false,
        });
      }
      if (mareByTile.has(ti)) {
        throw new HmdError({
          exit: 2,
          code: "WDL_DUPLICATE_MARE_TILE",
          stage: "wdl",
          message: `Duplicate MARE tileIndex ${ti}.`,
          path: null,
          span: null,
          profile: null,
          expected: "unique tileIndex",
          observed: ti,
          retryable: false,
        });
      }
      mareByTile.set(ti, r);
      lastMareTile = ti;
    } else if (r.tag === "MAHO") {
      const ti = getTileIndexField(r) ?? lastMareTile;
      if (ti !== null) {
        mahoByTile.set(ti, r);
      }
    }
  }

  const sortedTiles = [...mareByTile.keys()].sort((a, b) => a - b);
  const maofPayload = new Uint8Array(MAOF_SIZE);
  const maofDv = view(maofPayload, 0, MAOF_SIZE);

  const spans: Span[] = [];
  const finalRecords: RecordData[] = [];
  let offset = 0;

  for (const h of orderedHeaders) {
    const total = checkedSize(1, 8 + h.payload.byteLength, cap);
    spans.push({ tag: h.tag, start: offset as Offset, size: total, parent: null });
    finalRecords.push({
      tag: h.tag,
      key: String(finalRecords.length),
      fields: h.fields,
      payload: copyBytes(h.payload),
    });
    offset += total;
  }

  const maofStart = offset;
  const maofTotal = checkedSize(1, 8 + MAOF_SIZE, cap);
  spans.push({ tag: "MAOF", start: maofStart as Offset, size: maofTotal, parent: null });
  const maofRecordIdx = finalRecords.length;
  finalRecords.push({
    tag: "MAOF",
    key: String(maofRecordIdx),
    fields: { tileCount: MAOF_TILE_COUNT, presentCount: sortedTiles.length, presentTiles: sortedTiles },
    payload: maofPayload,
  });
  offset += maofTotal;

  for (const ti of sortedTiles) {
    const mare = mareByTile.get(ti)!;
    if (offset > 0xffffffff) {
      throw new HmdError({
        exit: 6,
        code: "WDL_OFFSET_OVERFLOW",
        stage: "wdl",
        message: `WDL MAOF offset ${offset} overflows uint32.`,
        path: null,
        span: null,
        profile: null,
        expected: { max: 0xffffffff },
        observed: offset,
        retryable: false,
      });
    }
    maofDv.setUint32(ti * 4, offset, true);
    const mareTotal = checkedSize(1, 8 + mare.payload.byteLength, cap);
    spans.push({ tag: "MARE", start: offset as Offset, size: mareTotal, parent: null });
    finalRecords.push({
      tag: "MARE",
      key: String(finalRecords.length),
      fields: {
        ...mare.fields,
        tileIndex: ti,
        tileX: ti % MAOF_DIM,
        tileY: Math.floor(ti / MAOF_DIM),
      },
      payload: copyBytes(mare.payload),
    });
    offset += mareTotal;

    const maho = mahoByTile.get(ti);
    if (maho && maho.payload.some((byte) => byte !== 0)) {
      const mahoTotal = checkedSize(1, 8 + maho.payload.byteLength, cap);
      spans.push({ tag: "MAHO", start: offset as Offset, size: mahoTotal, parent: null });
      finalRecords.push({
        tag: "MAHO",
        key: String(finalRecords.length),
        fields: {
          ...maho.fields,
          tileIndex: ti,
          tileX: ti % MAOF_DIM,
          tileY: Math.floor(ti / MAOF_DIM),
        },
        payload: copyBytes(maho.payload),
      });
      offset += mahoTotal;
    }
  }

  if (offset > cap) {
    throw new HmdError({
      exit: 6,
      code: "WDL_SIZE_LIMIT",
      stage: "wdl",
      message: "Planned WDL exceeds configured member byte limit.",
      path: null,
      span: null,
      profile: null,
      expected: { max: cap },
      observed: offset,
      retryable: false,
    });
  }

  return {
    size: offset as Length,
    spans,
    model: {
      family: "wdl",
      version: m.version,
      records: finalRecords,
      spans,
      dependencies: extractDependencies(finalRecords),
      bounds: null,
      faces: [],
      original: null,
    },
  };
}

export function write(l: Layout, _s: Spec): Bytes {
  const out = new Uint8Array(l.size);
  let pos = 0;
  for (const r of l.model.records) {
    out.set(encodeTag(r.tag), pos);
    view(out, pos, 8).setUint32(4, r.payload.byteLength, true);
    out.set(r.payload, pos + 8);
    pos += 8 + r.payload.byteLength;
  }
  if (pos !== l.size) {
    throw new HmdError({
      exit: 2,
      code: "WDL_LAYOUT_MISMATCH",
      stage: "wdl",
      message: `Written WDL size ${pos} does not match planned size ${l.size}.`,
      path: null,
      span: null,
      profile: null,
      expected: l.size,
      observed: pos,
      retryable: false,
    });
  }
  return out;
}

export function rebuild(b: Bytes, e: readonly Edit[], s: Spec): Bytes {
  const base = read(b, s);
  const recs: RecordData[] = [...base.records];

  for (const edit of e) {
    if (edit.op === "replace") {
      const idx = recs.findIndex((r) => r.tag === edit.record.tag && r.key === edit.record.key);
      if (idx < 0) {
        throw new HmdError({
          exit: 2,
          code: "WDL_EDIT_TARGET_MISSING",
          stage: "wdl",
          message: `Cannot replace missing record ${edit.record.tag}@${edit.record.key}.`,
          path: null,
          span: null,
          profile: null,
          expected: `${edit.record.tag}@${edit.record.key}`,
          observed: null,
          retryable: false,
        });
      }
      recs[idx] = {
        tag: edit.record.tag,
        key: edit.record.key,
        fields: edit.record.fields,
        payload: copyBytes(edit.record.payload),
      };
    } else if (edit.op === "remove") {
      const idx = recs.findIndex((r) => r.tag === edit.tag && r.key === edit.key);
      if (idx < 0) {
        throw new HmdError({
          exit: 2,
          code: "WDL_EDIT_TARGET_MISSING",
          stage: "wdl",
          message: `Cannot remove missing record ${edit.tag}@${edit.key}.`,
          path: null,
          span: null,
          profile: null,
          expected: `${edit.tag}@${edit.key}`,
          observed: null,
          retryable: false,
        });
      }
      recs.splice(idx, 1);
    } else if (edit.op === "insert") {
      const key = edit.record.key.length > 0 ? edit.record.key : String(recs.length);
      recs.push({
        tag: edit.record.tag,
        key,
        fields: edit.record.fields,
        payload: copyBytes(edit.record.payload),
      });
    }
  }

  const nextModel: Model = {
    family: "wdl",
    version: base.version,
    records: recs,
    spans: [],
    dependencies: extractDependencies(recs),
    bounds: null,
    faces: [],
    original: null,
  };
  return write(planLayout(nextModel, s), s);
}

interface ChunkSample {
  readonly ix: number;
  readonly iy: number;
  readonly holes: number;
  readonly heights: readonly number[]; // 145 absolute heights
}

function extractTileCoordsFromAdt(tile: Model, chunks: readonly ChunkSample[]): readonly [number, number] {
  // Prefer explicit tileX/tileY on MVER, MHDR, or any record.
  for (const r of tile.records) {
    const tx = r.fields["tileX"];
    const ty = r.fields["tileY"];
    if (
      typeof tx === "number" &&
      typeof ty === "number" &&
      Number.isInteger(tx) &&
      Number.isInteger(ty) &&
      tx >= 0 &&
      tx < MAOF_DIM &&
      ty >= 0 &&
      ty < MAOF_DIM
    ) {
      return [tx, ty];
    }
  }
  // Fallback: infer from chunk 0 MCNK header world position.
  const c0 = tile.records.find((r) => r.tag === "MCNK" && r.payload.byteLength >= 128);
  if (c0) {
    const dv = view(c0.payload, 0, 128);
    const ix = dv.getUint32(0x04, true);
    const iy = dv.getUint32(0x08, true);
    const worldX = dv.getFloat32(0x68, true);
    const worldY = dv.getFloat32(0x6c, true);
    const chunkSize = TILE_SIZE / 16;
    const tx = Math.round((ZEROPOINT - worldY - ix * chunkSize) / TILE_SIZE);
    const ty = Math.round((ZEROPOINT - worldX - iy * chunkSize) / TILE_SIZE);
    if (tx >= 0 && tx < MAOF_DIM && ty >= 0 && ty < MAOF_DIM) {
      return [tx, ty];
    }
  }
  void chunks;
  throw new HmdError({
    exit: 2,
    code: "WDL_SAMPLE_TILE_COORDS_MISSING",
    stage: "wdl",
    message: "Cannot determine ADT tile coordinates (tileX, tileY) for WDL sampling.",
    path: null,
    span: null,
    profile: null,
    expected: "tileX, tileY in [0, 63]",
    observed: null,
    retryable: false,
  });
}

function extractChunksFromAdt(tile: Model): readonly ChunkSample[] {
  const mcnks = tile.records.filter((r) => r.tag === "MCNK");
  if (mcnks.length !== 256) {
    throw new HmdError({
      exit: 2,
      code: "WDL_SAMPLE_CHUNK_COUNT",
      stage: "wdl",
      message: `ADT tile must contain 256 MCNK chunks for WDL sampling, got ${mcnks.length}.`,
      path: null,
      span: null,
      profile: null,
      expected: 256,
      observed: mcnks.length,
      retryable: false,
    });
  }

  // Index MCVT sub-records by parent MCNK key prefix (e.g. "<mcnkKey>/0").
  const mcvtByParent = new Map<string, RecordData>();
  for (const r of tile.records) {
    if (r.tag === "MCVT") {
      const slash = r.key.lastIndexOf("/");
      if (slash > 0) {
        mcvtByParent.set(r.key.slice(0, slash), r);
      }
    }
  }

  const samples: ChunkSample[] = [];
  for (let i = 0; i < 256; i++) {
    const mcnk = mcnks[i]!;
    if (mcnk.payload.byteLength < 128) {
      throw new HmdError({
        exit: 2,
        code: "WDL_SAMPLE_MCNK_TOO_SHORT",
        stage: "wdl",
        message: `MCNK record ${mcnk.key} is shorter than 128 bytes.`,
        path: null,
        span: null,
        profile: null,
        expected: 128,
        observed: mcnk.payload.byteLength,
        retryable: false,
      });
    }
    const hdr = view(mcnk.payload, 0, 128);
    const ix = hdr.getUint32(0x04, true);
    const iy = hdr.getUint32(0x08, true);
    const holes = hdr.getUint16(0x3c, true);
    const baseZ = hdr.getFloat32(0x70, true);

    const mcvtRec = mcvtByParent.get(mcnk.key);
    let relHeights: number[];
    if (mcvtRec && mcvtRec.payload.byteLength === MCVT_SIZE) {
      const mdv = view(mcvtRec.payload, 0, MCVT_SIZE);
      relHeights = [];
      for (let v = 0; v < MCVT_VERTS; v++) {
        relHeights.push(mdv.getFloat32(v * 4, true));
      }
    } else if (mcnk.payload.byteLength >= 128 + 8 + MCVT_SIZE) {
      // Check inline MCVT right after the 128-byte MCNK header.
      const subTag = decodeTag(mcnk.payload, 128);
      if (subTag === "MCVT") {
        const mdv = view(mcnk.payload, 128 + 8, MCVT_SIZE);
        relHeights = [];
        for (let v = 0; v < MCVT_VERTS; v++) {
          relHeights.push(mdv.getFloat32(v * 4, true));
        }
      } else {
        throw new HmdError({
          exit: 2,
          code: "WDL_SAMPLE_MISSING_MCVT",
          stage: "wdl",
          message: `MCNK ${mcnk.key} has no MCVT sub-record of ${MCVT_SIZE} bytes.`,
          path: null,
          span: null,
          profile: null,
          expected: MCVT_SIZE,
          observed: null,
          retryable: false,
        });
      }
    } else {
      throw new HmdError({
        exit: 2,
        code: "WDL_SAMPLE_MISSING_MCVT",
        stage: "wdl",
        message: `MCNK ${mcnk.key} has no MCVT sub-record of ${MCVT_SIZE} bytes.`,
        path: null,
        span: null,
        profile: null,
        expected: MCVT_SIZE,
        observed: mcvtRec ? mcvtRec.payload.byteLength : null,
        retryable: false,
      });
    }

    const absHeights = relHeights.map((h) => baseZ + h);
    samples.push({ ix, iy, holes, heights: absHeights });
  }

  return samples;
}

export function sample(tiles: readonly Model[], s: Spec): Model {
  const mverPayload = new Uint8Array(4);
  view(mverPayload, 0, 4).setUint32(0, MVER_VERSION, true);

  const records: RecordData[] = [
    { tag: "MVER", key: "0", fields: { version: MVER_VERSION }, payload: mverPayload },
  ];

  const tileBlocks: {
    readonly tileIndex: number;
    readonly marePayload: Bytes;
    readonly mareSamples: readonly number[];
    readonly mahoPayload: Bytes;
    readonly mahoMasks: readonly number[];
  }[] = [];
  const seen = new Set<number>();

  for (const tile of tiles) {
    if (tile.family !== "adt") {
      throw new HmdError({
        exit: 2,
        code: "WDL_SAMPLE_INVALID_FAMILY",
        stage: "wdl",
        message: `Expected ADT model for WDL sampling, got "${tile.family}".`,
        path: null,
        span: null,
        profile: null,
        expected: "adt",
        observed: tile.family,
        retryable: false,
      });
    }
    const chunks = extractChunksFromAdt(tile);
    const [tx, ty] = extractTileCoordsFromAdt(tile, chunks);
    const tileIndex = ty * MAOF_DIM + tx;
    if (seen.has(tileIndex)) {
      throw new HmdError({
        exit: 2,
        code: "WDL_SAMPLE_DUPLICATE_TILE",
        stage: "wdl",
        message: `Duplicate ADT tile (${tx}, ${ty}) supplied to WDL sample().`,
        path: null,
        span: null,
        profile: null,
        expected: "unique tiles",
        observed: [tx, ty],
        retryable: false,
      });
    }
    seen.add(tileIndex);

    // Index chunks by (iy, ix).
    const grid: (ChunkSample | undefined)[] = new Array(256);
    for (const c of chunks) {
      if (c.ix < 16 && c.iy < 16) {
        grid[c.iy * 16 + c.ix] = c;
      }
    }
    const getChunk = (cy: number, cx: number): ChunkSample => {
      const c = grid[cy * 16 + cx];
      if (!c) {
        throw new HmdError({
          exit: 2,
          code: "WDL_SAMPLE_MISSING_CHUNK",
          stage: "wdl",
          message: `Missing chunk (${cx}, ${cy}) in tile (${tx}, ${ty}).`,
          path: null,
          span: null,
          profile: null,
          expected: [cx, cy],
          observed: null,
          retryable: false,
        });
      }
      return c;
    };

    const marePayload = new Uint8Array(MARE_SIZE);
    const mareDv = view(marePayload, 0, MARE_SIZE);
    const mareSamples: number[] = [];
    let outIdx = 0;

    // 17 x 17 outer chunk corners (row-major).
    for (let row = 0; row <= 16; row++) {
      for (let col = 0; col <= 16; col++) {
        const cy = Math.min(row, 15);
        const cx = Math.min(col, 15);
        const r = row === 16 ? 8 : 0;
        const c = col === 16 ? 8 : 0;
        const h = toI16Height(getChunk(cy, cx).heights[r * 17 + c]!);
        mareDv.setInt16(outIdx * 2, h, true);
        mareSamples.push(h);
        outIdx++;
      }
    }

    // 16 x 16 inner chunk centers (row-major, average of 145 vertices).
    const mahoPayload = new Uint8Array(MAHO_SIZE);
    const mahoDv = view(mahoPayload, 0, MAHO_SIZE);
    const mahoMasks = new Array<number>(MAHO_ROWS).fill(0);

    for (let cy = 0; cy < 16; cy++) {
      let rowMask = 0;
      for (let cx = 0; cx < 16; cx++) {
        const ch = getChunk(cy, cx);
        let sum = 0;
        for (let v = 0; v < MCVT_VERTS; v++) {
          sum += ch.heights[v]!;
        }
        const h = toI16Height(sum / MCVT_VERTS);
        mareDv.setInt16(outIdx * 2, h, true);
        mareSamples.push(h);
        outIdx++;

        if (ch.holes !== 0) {
          rowMask |= 1 << cx;
        }
      }
      mahoMasks[cy] = rowMask;
      mahoDv.setUint16(cy * 2, rowMask, true);
    }

    tileBlocks.push({ tileIndex, marePayload, mareSamples, mahoPayload, mahoMasks });
  }

  tileBlocks.sort((a, b) => a.tileIndex - b.tileIndex);

  for (const blk of tileBlocks) {
    const tx = blk.tileIndex % MAOF_DIM;
    const ty = Math.floor(blk.tileIndex / MAOF_DIM);
    records.push({
      tag: "MARE",
      key: String(records.length),
      fields: {
        tileIndex: blk.tileIndex,
        tileX: tx,
        tileY: ty,
        samples: blk.mareSamples,
      },
      payload: blk.marePayload,
    });
    if (blk.mahoMasks.some((mask) => mask !== 0)) {
      records.push({
        tag: "MAHO",
        key: String(records.length),
        fields: {
          tileIndex: blk.tileIndex,
          tileX: tx,
          tileY: ty,
          masks: blk.mahoMasks,
        },
        payload: blk.mahoPayload,
      });
    }
  }

  const draft: Model = {
    family: "wdl",
    version: String(MVER_VERSION),
    records,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
  return planLayout(draft, s).model;
}
