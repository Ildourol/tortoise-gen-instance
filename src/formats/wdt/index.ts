import { checkedSize, view } from "../../core/binary.ts";
import { HmdError } from "../../core/errors.ts";
import { member } from "../../core/fs-safe.ts";
import type {
  Box,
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
  Scene,
  Span,
  Spec,
} from "../../core/types.ts";

const MVER_VERSION = 18;
const MPHD_SIZE = 32;
const MAIN_GRID_DIM = 64;
const MAIN_TILE_COUNT = MAIN_GRID_DIM * MAIN_GRID_DIM; // 4096
const MAIN_ENTRY_SIZE = 8;
const MAIN_SIZE = MAIN_TILE_COUNT * MAIN_ENTRY_SIZE; // 32768
const MODF_ENTRY_SIZE = 64;
const WDT_FLAG_WMO_ONLY = 0x1;

const textDecoder = new TextDecoder("latin1");
const textEncoder = new TextEncoder();

function encodeTag(displayTag: string): Bytes {
  if (displayTag.length !== 4) {
    throw new HmdError({
      exit: 2,
      code: "WDT_INVALID_TAG",
      stage: "wdt",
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

function encodeLatin1(s: string): Bytes {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code > 0xff) {
      throw new HmdError({
        exit: 2,
        code: "WDT_NON_LATIN1_STRING",
        stage: "wdt",
        message: `WMO path contains non-Latin-1 character at index ${i}.`,
        path: null,
        span: null,
        profile: null,
        expected: "latin1 string",
        observed: s,
        retryable: false,
      });
    }
    out[i] = code;
  }
  return out;
}

function parseNullStrings(payload: Bytes): readonly { readonly offset: number; readonly value: string }[] {
  const out: { offset: number; value: string }[] = [];
  let start = 0;
  for (let i = 0; i < payload.byteLength; i++) {
    if (payload[i] === 0) {
      const value = textDecoder.decode(payload.subarray(start, i));
      out.push({ offset: start, value });
      start = i + 1;
    }
  }
  return out;
}

function parseMverFields(payload: Bytes): Readonly<Record<string, J>> {
  if (payload.byteLength !== 4) return {};
  const dv = view(payload, 0, 4);
  return { version: dv.getUint32(0, true) };
}

function parseMphdFields(payload: Bytes): Readonly<Record<string, J>> {
  if (payload.byteLength !== MPHD_SIZE) return {};
  const dv = view(payload, 0, MPHD_SIZE);
  const words: number[] = [];
  for (let i = 0; i < 8; i++) {
    words.push(dv.getUint32(i * 4, true));
  }
  return {
    flags: words[0]!,
    something: words[1]!,
    unused0: words[2]!,
    unused1: words[3]!,
    unused2: words[4]!,
    unused3: words[5]!,
    unused4: words[6]!,
    unused5: words[7]!,
  };
}

function parseMainFields(payload: Bytes): Readonly<Record<string, J>> {
  if (payload.byteLength !== MAIN_SIZE) return {};
  const dv = view(payload, 0, MAIN_SIZE);
  const presentTiles: number[] = [];
  let nonzeroAux = 0;
  for (let i = 0; i < MAIN_TILE_COUNT; i++) {
    const flags = dv.getUint32(i * MAIN_ENTRY_SIZE, true);
    const aux = dv.getUint32(i * MAIN_ENTRY_SIZE + 4, true);
    if ((flags & 1) !== 0) presentTiles.push(i);
    if (aux !== 0) nonzeroAux++;
  }
  return {
    tileCount: MAIN_TILE_COUNT,
    presentCount: presentTiles.length,
    presentTiles,
    nonzeroAuxCount: nonzeroAux,
  };
}

function parseMwmoFields(payload: Bytes): Readonly<Record<string, J>> {
  if (payload.byteLength === 0) return { strings: [] };
  const strings = parseNullStrings(payload).map((s) => s.value);
  const unterminated = payload[payload.byteLength - 1] !== 0;
  return { strings, unterminated };
}

function parseModfEntry(payload: Bytes, offset: number): Readonly<Record<string, J>> {
  const dv = view(payload, offset, MODF_ENTRY_SIZE);
  return {
    nameId: dv.getUint32(0, true),
    uniqueId: dv.getUint32(4, true),
    posX: dv.getFloat32(8, true),
    posY: dv.getFloat32(12, true),
    posZ: dv.getFloat32(16, true),
    rotX: dv.getFloat32(20, true),
    rotY: dv.getFloat32(24, true),
    rotZ: dv.getFloat32(28, true),
    lowerX: dv.getFloat32(32, true),
    lowerY: dv.getFloat32(36, true),
    lowerZ: dv.getFloat32(40, true),
    upperX: dv.getFloat32(44, true),
    upperY: dv.getFloat32(48, true),
    upperZ: dv.getFloat32(52, true),
    flags: dv.getUint16(56, true),
    doodadSet: dv.getUint16(58, true),
    nameSet: dv.getUint16(60, true),
    scale: dv.getUint16(62, true),
  };
}

function parseModfFields(payload: Bytes): Readonly<Record<string, J>> {
  if (payload.byteLength % MODF_ENTRY_SIZE !== 0) return {};
  const count = payload.byteLength / MODF_ENTRY_SIZE;
  const entries: J[] = [];
  for (let i = 0; i < count; i++) {
    entries.push(parseModfEntry(payload, i * MODF_ENTRY_SIZE));
  }
  return { count, entries };
}

function parseFieldsForTag(tag: string, payload: Bytes): Readonly<Record<string, J>> {
  switch (tag) {
    case "MVER":
      return parseMverFields(payload);
    case "MPHD":
      return parseMphdFields(payload);
    case "MAIN":
      return parseMainFields(payload);
    case "MWMO":
      return parseMwmoFields(payload);
    case "MODF":
      return parseModfFields(payload);
    default:
      return {};
  }
}

function safeMemberPath(raw: string): Path | null {
  const normalized = raw.replace(/\\/g, "/").trim();
  if (normalized.length === 0) return null;
  try {
    return member(normalized);
  } catch {
    return null;
  }
}

function extractDependencies(records: readonly RecordData[]): readonly Path[] {
  const seen = new Set<string>();
  const deps: Path[] = [];
  for (const r of records) {
    if (r.tag !== "MWMO" || r.payload.byteLength === 0) continue;
    for (const s of parseNullStrings(r.payload)) {
      const p = safeMemberPath(s.value);
      if (p !== null && !seen.has(p)) {
        seen.add(p);
        deps.push(p);
      }
    }
  }
  return deps;
}

function numberToQ(v: number): readonly [bigint, bigint] {
  if (!Number.isFinite(v)) return [0n, 1n];
  const scale = 1000000n;
  return [BigInt(Math.round(v * 1000000)), scale];
}

function extractBounds(records: readonly RecordData[]): Box | null {
  const modf = records.find((r) => r.tag === "MODF");
  if (!modf || modf.payload.byteLength < MODF_ENTRY_SIZE) return null;
  const dv = view(modf.payload, 0, MODF_ENTRY_SIZE);
  const lx = dv.getFloat32(32, true);
  const ly = dv.getFloat32(36, true);
  const lz = dv.getFloat32(40, true);
  const ux = dv.getFloat32(44, true);
  const uy = dv.getFloat32(48, true);
  const uz = dv.getFloat32(52, true);
  if (![lx, ly, lz, ux, uy, uz].every(Number.isFinite)) return null;
  return {
    min: [numberToQ(lx), numberToQ(ly), numberToQ(lz)],
    max: [numberToQ(ux), numberToQ(uy), numberToQ(uz)],
  };
}

function buildRecord(
  tag: string,
  key: string,
  payload: Bytes,
): RecordData {
  return {
    tag,
    key,
    fields: parseFieldsForTag(tag, payload),
    payload: copyBytes(payload),
  };
}

export function read(b: Bytes, s: Spec): Model {
  const cap = s.ctx.limits.memberBytes;
  if (b.byteLength > cap) {
    throw new HmdError({
      exit: 6,
      code: "WDT_SIZE_LIMIT",
      stage: "wdt",
      message: "WDT buffer exceeds configured member byte limit.",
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
  let pos = 0;
  let ordinal = 0;

  while (pos < b.byteLength) {
    if (pos + 8 > b.byteLength) {
      throw new HmdError({
        exit: 2,
        code: "WDT_TRUNCATED_HEADER",
        stage: "wdt",
        message: `Truncated chunk header at offset ${pos}.`,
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
    const hdr = view(b, pos, 8);
    const size = hdr.getUint32(4, true);
    const total = checkedSize(1, 8 + size, cap);
    if (pos + total > b.byteLength) {
      throw new HmdError({
        exit: 2,
        code: "WDT_TRUNCATED_CHUNK",
        stage: "wdt",
        message: `Chunk ${tag} at offset ${pos} extends past end of file.`,
        path: null,
        span: {
          tag,
          start: pos as Offset,
          size: total,
          parent: null,
        },
        profile: null,
        expected: pos + total,
        observed: b.byteLength,
        retryable: false,
      });
    }
    const payload = copyBytes(b.subarray(pos + 8, pos + 8 + size));
    spans.push({
      tag,
      start: pos as Offset,
      size: total,
      parent: null,
    });
    records.push(buildRecord(tag, String(ordinal), payload));
    pos += total;
    ordinal++;
  }

  const mver = records.find((r) => r.tag === "MVER");
  const versionNum =
    mver && mver.payload.byteLength === 4
      ? view(mver.payload, 0, 4).getUint32(0, true)
      : -1;
  const version = versionNum >= 0 ? String(versionNum) : "unknown";

  return {
    family: "wdt",
    version,
    records,
    spans,
    dependencies: extractDependencies(records),
    bounds: extractBounds(records),
    faces: [],
    original: copyBytes(b),
  };
}

function makeFinding(
  code: string,
  severity: "error" | "warning" | "info",
  message: string,
): Finding {
  return {
    code,
    severity,
    phase: "verify",
    message,
  };
}

export function validate(m: Model, _s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "wdt") {
    findings.push(makeFinding("WDT_WRONG_FAMILY", "error", `Expected family "wdt", got "${m.family}".`));
    return findings;
  }

  const mver = m.records.find((r) => r.tag === "MVER");
  if (!mver) {
    findings.push(makeFinding("WDT_MISSING_MVER", "error", "Missing MVER chunk."));
  } else if (mver.payload.byteLength !== 4) {
    findings.push(
      makeFinding("WDT_BAD_MVER_SIZE", "error", `MVER payload must be 4 bytes, got ${mver.payload.byteLength}.`),
    );
  } else {
    const ver = view(mver.payload, 0, 4).getUint32(0, true);
    if (ver !== MVER_VERSION) {
      findings.push(makeFinding("WDT_BAD_VERSION", "error", `Expected MVER version 18, got ${ver}.`));
    }
  }

  const mphd = m.records.find((r) => r.tag === "MPHD");
  let flags = 0;
  if (!mphd) {
    findings.push(makeFinding("WDT_MISSING_MPHD", "error", "Missing MPHD chunk."));
  } else if (mphd.payload.byteLength !== MPHD_SIZE) {
    findings.push(
      makeFinding("WDT_BAD_MPHD_SIZE", "error", `MPHD payload must be 32 bytes, got ${mphd.payload.byteLength}.`),
    );
  } else {
    flags = view(mphd.payload, 0, 4).getUint32(0, true);
  }

  const main = m.records.find((r) => r.tag === "MAIN");
  let presentTileCount = 0;
  if (!main) {
    findings.push(makeFinding("WDT_MISSING_MAIN", "error", "Missing MAIN chunk."));
  } else if (main.payload.byteLength !== MAIN_SIZE) {
    findings.push(
      makeFinding("WDT_BAD_MAIN_SIZE", "error", `MAIN payload must be ${MAIN_SIZE} bytes, got ${main.payload.byteLength}.`),
    );
  } else {
    const dv = view(main.payload, 0, MAIN_SIZE);
    for (let i = 0; i < MAIN_TILE_COUNT; i++) {
      if ((dv.getUint32(i * MAIN_ENTRY_SIZE, true) & 1) !== 0) {
        presentTileCount++;
      }
    }
  }

  const mwmo = m.records.find((r) => r.tag === "MWMO");
  const modf = m.records.find((r) => r.tag === "MODF");
  const isGlobalWmo = (flags & WDT_FLAG_WMO_ONLY) !== 0;

  if (isGlobalWmo) {
    if (presentTileCount > 0) {
      findings.push(
        makeFinding(
          "WDT_MIXED_MODE",
          "error",
          `Global WMO WDT (MPHD flag 0x1) must have empty MAIN, found ${presentTileCount} active tiles.`,
        ),
      );
    }
    if (!mwmo || mwmo.payload.byteLength === 0) {
      findings.push(
        makeFinding("WDT_MISSING_GLOBAL_MWMO", "error", "Global WMO WDT requires non-empty MWMO."),
      );
    } else {
      if (mwmo.payload[mwmo.payload.byteLength - 1] !== 0) {
        findings.push(
          makeFinding("WDT_MWMO_UNTERMINATED", "error", "MWMO must be NUL-terminated."),
        );
      }
      const strings = parseNullStrings(mwmo.payload);
      if (strings.length !== 1 || strings[0]!.value.length === 0) {
        findings.push(
          makeFinding(
            "WDT_GLOBAL_MWMO_COUNT",
            "error",
            `Global WMO WDT requires exactly 1 non-empty MWMO path, found ${strings.length}.`,
          ),
        );
      }
    }
    if (!modf || modf.payload.byteLength !== MODF_ENTRY_SIZE) {
      findings.push(
        makeFinding(
          "WDT_GLOBAL_MODF_SIZE",
          "error",
          `Global WMO WDT requires exactly one 64-byte MODF entry, got ${modf ? modf.payload.byteLength : 0} bytes.`,
        ),
      );
    } else {
      const dv = view(modf.payload, 0, MODF_ENTRY_SIZE);
      const nameId = dv.getUint32(0, true);
      if (nameId !== 0) {
        findings.push(
          makeFinding("WDT_GLOBAL_MODF_NAMEID", "error", `Global WMO MODF nameId must be 0, got ${nameId}.`),
        );
      }
      for (let off = 8; off < 56; off += 4) {
        const val = dv.getFloat32(off, true);
        if (!Number.isFinite(val)) {
          findings.push(
            makeFinding("WDT_MODF_NONFINITE", "error", `MODF float at offset ${off} is not finite.`),
          );
        }
      }
      for (let axis = 0; axis < 3; axis++) {
        const lo = dv.getFloat32(32 + axis * 4, true);
        const hi = dv.getFloat32(44 + axis * 4, true);
        if (Number.isFinite(lo) && Number.isFinite(hi) && lo > hi) {
          findings.push(
            makeFinding("WDT_MODF_INVERTED_BOUNDS", "error", `MODF bounds inverted on axis ${axis}: ${lo} > ${hi}.`),
          );
        }
      }
    }
  } else {
    if (modf && modf.payload.byteLength > 0) {
      findings.push(
        makeFinding(
          "WDT_MIXED_MODE",
          "error",
          `Terrain WDT (MPHD flag 0x1 clear) must not contain non-empty MODF (${modf.payload.byteLength} bytes).`,
        ),
      );
    }
    if (mwmo && mwmo.payload.byteLength > 0) {
      if (mwmo.payload[mwmo.payload.byteLength - 1] !== 0) {
        findings.push(
          makeFinding("WDT_MWMO_UNTERMINATED", "error", "MWMO must be NUL-terminated."),
        );
      }
    }
  }

  return findings;
}

export function planLayout(m: Model, s: Spec): Layout {
  const cap = s.ctx.limits.memberBytes;
  const spans: Span[] = [];
  let offset = 0;
  for (const r of m.records) {
    const total = checkedSize(1, 8 + r.payload.byteLength, cap);
    if (offset + total > cap) {
      throw new HmdError({
        exit: 6,
        code: "WDT_SIZE_LIMIT",
        stage: "wdt",
        message: "Planned WDT exceeds configured member byte limit.",
        path: null,
        span: null,
        profile: null,
        expected: { max: cap },
        observed: offset + total,
        retryable: false,
      });
    }
    spans.push({
      tag: r.tag,
      start: offset as Offset,
      size: total,
      parent: null,
    });
    offset += total;
  }
  return {
    size: offset as Length,
    spans,
    model: {
      family: "wdt",
      version: m.version,
      records: m.records,
      spans,
      dependencies: extractDependencies(m.records),
      bounds: extractBounds(m.records),
      faces: [],
      original: null,
    },
  };
}

export function write(l: Layout, _s: Spec): Bytes {
  const out = new Uint8Array(l.size);
  let pos = 0;
  for (let i = 0; i < l.model.records.length; i++) {
    const r = l.model.records[i]!;
    const tagBytes = encodeTag(r.tag);
    out.set(tagBytes, pos);
    const hdr = view(out, pos, 8);
    hdr.setUint32(4, r.payload.byteLength, true);
    out.set(r.payload, pos + 8);
    pos += 8 + r.payload.byteLength;
  }
  if (pos !== l.size) {
    throw new HmdError({
      exit: 2,
      code: "WDT_LAYOUT_MISMATCH",
      stage: "wdt",
      message: `Written WDT size ${pos} does not match planned size ${l.size}.`,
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
          code: "WDT_EDIT_TARGET_MISSING",
          stage: "wdt",
          message: `Cannot replace missing record ${edit.record.tag}@${edit.record.key}.`,
          path: null,
          span: null,
          profile: null,
          expected: `${edit.record.tag}@${edit.record.key}`,
          observed: null,
          retryable: false,
        });
      }
      recs[idx] = buildRecord(edit.record.tag, edit.record.key, edit.record.payload);
    } else if (edit.op === "remove") {
      const idx = recs.findIndex((r) => r.tag === edit.tag && r.key === edit.key);
      if (idx < 0) {
        throw new HmdError({
          exit: 2,
          code: "WDT_EDIT_TARGET_MISSING",
          stage: "wdt",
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
      const nextOrdinal = recs.length;
      const key = edit.record.key.length > 0 ? edit.record.key : String(nextOrdinal);
      recs.push(buildRecord(edit.record.tag, key, edit.record.payload));
    }
  }

  const nextModel: Model = {
    family: "wdt",
    version: base.version,
    records: recs,
    spans: [],
    dependencies: extractDependencies(recs),
    bounds: extractBounds(recs),
    faces: [],
    original: null,
  };
  const layout = planLayout(nextModel, s);
  return write(layout, s);
}

function qToNumber(q: readonly [bigint, bigint]): number {
  return Number(q[0]) / Number(q[1]);
}

function makeMverPayload(version: number): Bytes {
  const out = new Uint8Array(4);
  view(out, 0, 4).setUint32(0, version, true);
  return out;
}

function makeMphdPayload(flags: number): Bytes {
  const out = new Uint8Array(MPHD_SIZE);
  view(out, 0, 4).setUint32(0, flags >>> 0, true);
  return out;
}

function resolveGlobalWmoBounds(scene: Scene, rootAssetId: string): {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
} {
  const modelKey = `wmo/${rootAssetId}`;
  const model = scene.input.catalog.models.get(modelKey);
  if (model && model.bounds) {
    return {
      min: [
        qToNumber(model.bounds.min[0]),
        qToNumber(model.bounds.min[1]),
        qToNumber(model.bounds.min[2]),
      ],
      max: [
        qToNumber(model.bounds.max[0]),
        qToNumber(model.bounds.max[1]),
        qToNumber(model.bounds.max[2]),
      ],
    };
  }
  const ent = scene.entities.find((e) => e.kind === "wmo" && e.id === rootAssetId);
  if (ent) {
    return {
      min: [
        qToNumber(ent.bounds.min[0]),
        qToNumber(ent.bounds.min[1]),
        qToNumber(ent.bounds.min[2]),
      ],
      max: [
        qToNumber(ent.bounds.max[0]),
        qToNumber(ent.bounds.max[1]),
        qToNumber(ent.bounds.max[2]),
      ],
    };
  }
  return {
    min: [0, 0, 0],
    max: [0, 0, 0],
  };
}

function resolveGlobalWmoPath(scene: Scene, rootAssetId: string): string {
  const entries = scene.input.catalog.document.entries;
  for (const entry of entries) {
    const id = entry["id"];
    const path = entry["path"];
    if (typeof id === "string" && id === rootAssetId && typeof path === "string" && path.length > 0) {
      return path;
    }
  }
  return rootAssetId;
}

export function fromScene(scene: Scene, _s: Spec): Model {
  const bp = scene.input.blueprint;
  const isV2Global =
    bp.schemaVersion === 2 &&
    bp.generation !== undefined &&
    bp.generation.source === "global-wmo" &&
    bp.generation.globalWmo !== undefined;

  if (isV2Global) {
    const rootAssetId = bp.generation!.globalWmo!.rootAssetId;
    const wmoPath = resolveGlobalWmoPath(scene, rootAssetId);
    const mwmoPayload = encodeLatin1(`${wmoPath}\0`);
    const bounds = resolveGlobalWmoBounds(scene, rootAssetId);

    const modfPayload = new Uint8Array(MODF_ENTRY_SIZE);
    const dv = view(modfPayload, 0, MODF_ENTRY_SIZE);
    dv.setUint32(0, 0, true); // nameId = direct byte offset 0 into MWMO
    dv.setUint32(4, 1, true); // uniqueId
    // position and rotation stay 0
    dv.setFloat32(32, bounds.min[0], true);
    dv.setFloat32(36, bounds.min[1], true);
    dv.setFloat32(40, bounds.min[2], true);
    dv.setFloat32(44, bounds.max[0], true);
    dv.setFloat32(48, bounds.max[1], true);
    dv.setFloat32(52, bounds.max[2], true);

    const records: RecordData[] = [
      buildRecord("MVER", "0", makeMverPayload(MVER_VERSION)),
      buildRecord("MPHD", "1", makeMphdPayload(WDT_FLAG_WMO_ONLY)),
      buildRecord("MAIN", "2", new Uint8Array(MAIN_SIZE)),
      buildRecord("MWMO", "3", mwmoPayload),
      buildRecord("MODF", "4", modfPayload),
    ];

    return {
      family: "wdt",
      version: String(MVER_VERSION),
      records,
      spans: [],
      dependencies: extractDependencies(records),
      bounds: extractBounds(records),
      faces: [],
      original: null,
    };
  }

  // Terrain mode: MPHD flags = 0 (no OathForge 0x2 | 0x4 defaults).
  const mainPayload = new Uint8Array(MAIN_SIZE);
  const mainDv = view(mainPayload, 0, MAIN_SIZE);
  for (const t of scene.terrain) {
    const [tx, ty] = t.tile;
    if (tx < 0 || tx >= MAIN_GRID_DIM || ty < 0 || ty >= MAIN_GRID_DIM) {
      throw new HmdError({
        exit: 2,
        code: "WDT_TILE_OUT_OF_RANGE",
        stage: "wdt",
        message: `Tile (${tx}, ${ty}) is outside 0..63.`,
        path: null,
        span: null,
        profile: null,
        expected: [0, 63],
        observed: [tx, ty],
        retryable: false,
      });
    }
    const idx = ty * MAIN_GRID_DIM + tx;
    mainDv.setUint32(idx * MAIN_ENTRY_SIZE, 1, true);
  }

  const records: RecordData[] = [
    buildRecord("MVER", "0", makeMverPayload(MVER_VERSION)),
    buildRecord("MPHD", "1", makeMphdPayload(0)),
    buildRecord("MAIN", "2", mainPayload),
    buildRecord("MWMO", "3", new Uint8Array(0)),
  ];

  // Ensure textEncoder is referenced only if needed (kept minimal).
  void textEncoder;

  return {
    family: "wdt",
    version: String(MVER_VERSION),
    records,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
}
