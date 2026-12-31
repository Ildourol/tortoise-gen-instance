import { checkedSize, view } from "../../core/binary.ts";
import { rational } from "../../core/coords.ts";
import { HmdError } from "../../core/errors.ts";
import { member } from "../../core/fs-safe.ts";
import type {
  Box,
  Bytes,
  Edit,
  Finding,
  Fluid,
  Ground,
  J,
  Layout,
  Length,
  Model,
  Offset,
  Path,
  Q,
  RecordData,
  Scene,
  Span,
  Spec,
  Tile,
  V,
} from "../../core/types.ts";

const ADT_VERSION = 18;
const MCNK_COUNT = 256;
const MHDR_PAYLOAD_SIZE = 64;
const MCIN_ENTRY_SIZE = 16;
const MCIN_PAYLOAD_SIZE = MCNK_COUNT * MCIN_ENTRY_SIZE; // 4096
const MCNK_HEADER_SIZE = 128;
const MDDF_ENTRY_SIZE = 36;
const MODF_ENTRY_SIZE = 64;
const MCVT_COUNT = 145;
const MCVT_SIZE = MCVT_COUNT * 4; // 580
const MCNR_DATA_SIZE = MCVT_COUNT * 3; // 435
const MCNR_PAD_SIZE = 13;
const MCNR_PADDED_SIZE = MCNR_DATA_SIZE + MCNR_PAD_SIZE; // 448
const MCLY_ENTRY_SIZE = 16;
const MCLY_MAX_LAYERS = 4;
const MCSH_SIZE = 512;
const MCAL_SAMPLE_COUNT = 4096;
const MCAL_PACKED_SIZE = 2048;
const MCAL_DIRECT_SIZE = 4096;
const MCSE_ENTRY_SIZE = 28;
const MCLQ_LAYER_SIZE = 804;
const MCLQ_VERTICES = 81;
const MCLQ_CELLS = 64;
const MCLQ_FLOW_SIZE = 40;
const MCLQ_MAX_FLOWS = 2;
const MCLQ_PREFIX_720 = 720;

const MCNK_FLAG_LIQUID_WATER = 0x04;
const MCNK_FLAG_LIQUID_OCEAN = 0x08;
const MCNK_FLAG_LIQUID_MAGMA = 0x10;
const MCNK_FLAG_LIQUID_SLIME = 0x20;
const MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP = 0x8000;
const MCNK_FLAG_LIQUID_MASK =
  MCNK_FLAG_LIQUID_WATER |
  MCNK_FLAG_LIQUID_OCEAN |
  MCNK_FLAG_LIQUID_MAGMA |
  MCNK_FLAG_LIQUID_SLIME;

const MCLY_FLAG_USE_ALPHA = 0x100;
const MCLY_FLAG_ALPHA_COMPRESSED = 0x200;

const LIQUID_FLAG_ORDER: readonly {
  readonly flag: number;
  readonly kind: "water" | "ocean" | "magma" | "slime";
}[] = [
  { flag: MCNK_FLAG_LIQUID_WATER, kind: "water" },
  { flag: MCNK_FLAG_LIQUID_OCEAN, kind: "ocean" },
  { flag: MCNK_FLAG_LIQUID_MAGMA, kind: "magma" },
  { flag: MCNK_FLAG_LIQUID_SLIME, kind: "slime" },
];

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

function adtError(
  code: string,
  message: string,
  start: number | null = null,
  size: number | null = null,
  expected: J = null,
  observed: J = null,
): HmdError {
  return new HmdError({
    exit: 2,
    code,
    stage: "adt",
    message,
    path: null,
    span:
      start !== null && size !== null
        ? {
            tag: "adt",
            start: start as Offset,
            size: size as Length,
            parent: null,
          }
        : null,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function readTag(b: Bytes, offset: number): string {
  const dv = view(b, offset, 4);
  const c0 = dv.getUint8(0);
  const c1 = dv.getUint8(1);
  const c2 = dv.getUint8(2);
  const c3 = dv.getUint8(3);
  return String.fromCharCode(c3, c2, c1, c0);
}

function writeTag(target: Bytes, offset: number, tag: string): void {
  if (tag.length !== 4) {
    throw adtError("ADT_INVALID_TAG", `Chunk tag must be 4 ASCII chars: "${tag}".`);
  }
  target[offset] = tag.charCodeAt(3) & 0xff;
  target[offset + 1] = tag.charCodeAt(2) & 0xff;
  target[offset + 2] = tag.charCodeAt(1) & 0xff;
  target[offset + 3] = tag.charCodeAt(0) & 0xff;
}

function writeChunkHeader(target: Bytes, offset: number, tag: string, payloadSize: number): void {
  writeTag(target, offset, tag);
  const dv = new DataView(target.buffer, target.byteOffset + offset + 4, 4);
  dv.setUint32(0, payloadSize >>> 0, true);
}

function copyBytes(src: Bytes): Bytes {
  const out = new Uint8Array(src.byteLength);
  out.set(src);
  return out;
}

function concatBytes(parts: readonly Bytes[]): Bytes {
  let total = 0;
  for (const p of parts) {
    total += p.byteLength;
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function encodeStringPool(strings: readonly string[]): {
  readonly data: Bytes;
  readonly offsets: readonly number[];
} {
  if (strings.length === 0) {
    return { data: new Uint8Array(0), offsets: [] };
  }
  const parts: Bytes[] = [];
  const offsets: number[] = [];
  let cursor = 0;
  for (const s of strings) {
    offsets.push(cursor);
    const enc = encoder.encode(s);
    const nul = new Uint8Array(enc.byteLength + 1);
    nul.set(enc);
    nul[enc.byteLength] = 0;
    parts.push(nul);
    cursor += nul.byteLength;
  }
  return { data: concatBytes(parts), offsets };
}

function decodeStringPool(payload: Bytes): {
  readonly strings: readonly string[];
  readonly byOffset: ReadonlyMap<number, string>;
} {
  const strings: string[] = [];
  const byOffset = new Map<number, string>();
  let start = 0;
  for (let i = 0; i < payload.byteLength; i++) {
    if (payload[i] === 0) {
      if (i > start) {
        const s = decoder.decode(payload.subarray(start, i));
        strings.push(s);
        byOffset.set(start, s);
      }
      start = i + 1;
    }
  }
  if (start < payload.byteLength) {
    const s = decoder.decode(payload.subarray(start, payload.byteLength));
    strings.push(s);
    byOffset.set(start, s);
  }
  return { strings, byOffset };
}

function toSafeMemberPath(raw: string): Path | null {
  const normalized = raw.replace(/\\/g, "/");
  try {
    return member(normalized);
  } catch {
    return null;
  }
}

function decodeAlphaRle(src: Bytes): Bytes {
  const out = new Uint8Array(MCAL_SAMPLE_COUNT);
  let si = 0;
  let di = 0;
  while (di < MCAL_SAMPLE_COUNT) {
    if (si >= src.byteLength) {
      throw adtError(
        "ADT_MCAL_RLE_TRUNCATED",
        "Compressed MCAL alpha stream ended before 4096 samples.",
        null,
        src.byteLength,
        MCAL_SAMPLE_COUNT,
        di,
      );
    }
    const ctrl = src[si++]!;
    const isRepeat = (ctrl & 0x80) !== 0;
    const count = ctrl & 0x7f;
    if (count === 0) {
      throw adtError(
        "ADT_MCAL_RLE_ZERO_RUN",
        "Compressed MCAL alpha stream contains a zero-length run.",
        null,
        src.byteLength,
        "1..127",
        0,
      );
    }
    if (di + count > MCAL_SAMPLE_COUNT) {
      throw adtError(
        "ADT_MCAL_RLE_OVERFLOW",
        "Compressed MCAL alpha stream exceeded 4096 samples.",
        null,
        src.byteLength,
        MCAL_SAMPLE_COUNT,
        di + count,
      );
    }
    if (isRepeat) {
      if (si >= src.byteLength) {
        throw adtError(
          "ADT_MCAL_RLE_TRUNCATED",
          "Compressed MCAL repeat run is missing value byte.",
        );
      }
      const val = src[si++]!;
      out.fill(val, di, di + count);
      di += count;
    } else {
      if (si + count > src.byteLength) {
        throw adtError(
          "ADT_MCAL_RLE_TRUNCATED",
          "Compressed MCAL literal run exceeded input slice.",
        );
      }
      out.set(src.subarray(si, si + count), di);
      si += count;
      di += count;
    }
  }
  if (si !== src.byteLength) {
    throw adtError(
      "ADT_MCAL_RLE_TRAILING",
      "Compressed MCAL alpha stream has trailing unconsumed bytes.",
      null,
      src.byteLength,
      si,
      src.byteLength,
    );
  }
  return out;
}

function encodeAlphaRle(samples: Bytes): Bytes {
  if (samples.byteLength !== MCAL_SAMPLE_COUNT) {
    throw adtError(
      "ADT_MCAL_SIZE",
      "Alpha sample buffer must be exactly 4096 bytes.",
      null,
      samples.byteLength,
      MCAL_SAMPLE_COUNT,
      samples.byteLength,
    );
  }
  const out: number[] = [];
  let i = 0;
  while (i < MCAL_SAMPLE_COUNT) {
    // WoW 1.12.1 alpha maps are 64x64; break RLE runs at 64-byte row boundaries.
    const rowEnd = Math.floor(i / 64) * 64 + 64;
    // Check repeat run length starting at i within current row
    let runLen = 1;
    const val = samples[i]!;
    while (i + runLen < rowEnd && runLen < 127 && samples[i + runLen] === val) {
      runLen++;
    }
    if (runLen >= 3) {
      out.push(0x80 | runLen, val);
      i += runLen;
      continue;
    }
    // Literal run up to rowEnd (<= 64 samples), stop when a repeat run >= 3 starts
    const litStart = i;
    let litLen = 0;
    while (i < rowEnd && litLen < 127) {
      let ahead = 1;
      const cur = samples[i]!;
      while (i + ahead < rowEnd && ahead < 3 && samples[i + ahead] === cur) {
        ahead++;
      }
      if (ahead >= 3) {
        break;
      }
      i++;
      litLen++;
    }
    if (litLen > 0) {
      out.push(litLen);
      for (let j = litStart; j < litStart + litLen; j++) {
        out.push(samples[j]!);
      }
    }
  }
  return Uint8Array.from(out);
}

function decodeAlphaPacked(src: Bytes): Bytes {
  if (src.byteLength !== MCAL_PACKED_SIZE) {
    throw adtError(
      "ADT_MCAL_PACKED_SIZE",
      "Packed MCAL alpha slice must be exactly 2048 bytes.",
      null,
      src.byteLength,
      MCAL_PACKED_SIZE,
      src.byteLength,
    );
  }
  const out = new Uint8Array(MCAL_SAMPLE_COUNT);
  for (let i = 0; i < MCAL_PACKED_SIZE; i++) {
    const byte = src[i]!;
    out[i * 2] = (byte & 0x0f) * 17;
    out[i * 2 + 1] = ((byte >> 4) & 0x0f) * 17;
  }
  return out;
}

function encodeAlphaPacked(samples: Bytes): Bytes {
  if (samples.byteLength !== MCAL_SAMPLE_COUNT) {
    throw adtError(
      "ADT_MCAL_SIZE",
      "Alpha sample buffer must be exactly 4096 bytes.",
      null,
      samples.byteLength,
      MCAL_SAMPLE_COUNT,
      samples.byteLength,
    );
  }
  const out = new Uint8Array(MCAL_PACKED_SIZE);
  for (let i = 0; i < MCAL_PACKED_SIZE; i++) {
    const lo = Math.min(15, Math.max(0, Math.round(samples[i * 2]! / 17)));
    const hi = Math.min(15, Math.max(0, Math.round(samples[i * 2 + 1]! / 17)));
    out[i] = lo | (hi << 4);
  }
  return out;
}

function parseMclqLayer(
  payload: Bytes,
  offset: number,
  kind: "water" | "ocean" | "magma" | "slime",
): Readonly<Record<string, J>> {
  const dv = view(payload, offset, MCLQ_LAYER_SIZE);
  const minHeight = dv.getFloat32(0, true);
  const maxHeight = dv.getFloat32(4, true);
  if (!Number.isFinite(minHeight) || !Number.isFinite(maxHeight)) {
    throw adtError(
      "ADT_MCLQ_NONFINITE",
      "MCLQ min/max height bounds must be finite.",
      offset,
      8,
      "finite f32",
      [String(minHeight), String(maxHeight)],
    );
  }
  for (let v = 0; v < MCLQ_VERTICES; v++) {
    const h = dv.getFloat32(8 + v * 8 + 4, true);
    if (!Number.isFinite(h)) {
      throw adtError(
        "ADT_MCLQ_NONFINITE",
        `MCLQ vertex ${v} height must be finite.`,
        offset + 8 + v * 8 + 4,
        4,
        "finite f32",
        String(h),
      );
    }
  }
  const nFlows = dv.getUint32(8 + MCLQ_VERTICES * 8 + MCLQ_CELLS, true);
  if (nFlows > MCLQ_MAX_FLOWS) {
    throw adtError(
      "ADT_MCLQ_FLOW_COUNT",
      `MCLQ flow count ${nFlows} exceeds maximum of ${MCLQ_MAX_FLOWS}.`,
      offset + 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS,
      4,
      "0..2",
      nFlows,
    );
  }
  const flowsStart = 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS + 4;
  for (let f = 0; f < MCLQ_MAX_FLOWS; f++) {
    const fOff = flowsStart + f * MCLQ_FLOW_SIZE;
    if (f < nFlows) {
      for (let k = 0; k < MCLQ_FLOW_SIZE; k += 4) {
        const val = dv.getFloat32(fOff + k, true);
        if (!Number.isFinite(val)) {
          throw adtError(
            "ADT_MCLQ_FLOW_NONFINITE",
            `MCLQ flow ${f} contains non-finite float.`,
            offset + fOff + k,
            4,
            "finite f32",
            String(val),
          );
        }
      }
    }
  }
  return {
    kind,
    minHeight,
    maxHeight,
    nFlows,
    vertexCount: MCLQ_VERTICES,
    cellCount: MCLQ_CELLS,
  };
}

function activeLiquidKinds(flags: number): readonly ("water" | "ocean" | "magma" | "slime")[] {
  const kinds: ("water" | "ocean" | "magma" | "slime")[] = [];
  for (const entry of LIQUID_FLAG_ORDER) {
    if ((flags & entry.flag) !== 0) {
      kinds.push(entry.kind);
    }
  }
  return kinds;
}

function floatToQ(n: number): Q {
  if (!Number.isFinite(n)) {
    throw adtError("ADT_NONFINITE_FLOAT", "Cannot convert non-finite float to rational.");
  }
  // Exact decimal representation for 1/1024-level precision using scaling by 65536
  const scale = 65536n;
  const num = BigInt(Math.round(n * 65536));
  return rational(num, scale);
}

function qToFloat(q: Q): number {
  const [n, d] = q;
  return Number(n) / Number(d);
}

function parseMcnkFields(header: Bytes): Readonly<Record<string, J>> {
  const dv = view(header, 0, MCNK_HEADER_SIZE);
  return {
    flags: dv.getUint32(0x00, true),
    indexX: dv.getUint32(0x04, true),
    indexY: dv.getUint32(0x08, true),
    nLayers: dv.getUint32(0x0c, true),
    nDoodadRefs: dv.getUint32(0x10, true),
    ofsHeight: dv.getUint32(0x14, true),
    ofsNormal: dv.getUint32(0x18, true),
    ofsLayer: dv.getUint32(0x1c, true),
    ofsRefs: dv.getUint32(0x20, true),
    ofsAlpha: dv.getUint32(0x24, true),
    sizeAlpha: dv.getUint32(0x28, true),
    ofsShadow: dv.getUint32(0x2c, true),
    sizeShadow: dv.getUint32(0x30, true),
    areaId: dv.getUint32(0x34, true),
    nMapObjRefs: dv.getUint32(0x38, true),
    holes: dv.getUint16(0x3c, true),
    ofsSndEmitters: dv.getUint32(0x58, true),
    nSndEmitters: dv.getUint32(0x5c, true),
    ofsLiquid: dv.getUint32(0x60, true),
    sizeLiquid: dv.getUint32(0x64, true),
    positionX: dv.getFloat32(0x68, true),
    positionY: dv.getFloat32(0x6c, true),
    positionZ: dv.getFloat32(0x70, true),
    ofsMCCV: dv.getUint32(0x74, true),
    ofsMCLV: dv.getUint32(0x78, true),
    unused: dv.getUint32(0x7c, true),
  };
}

function parseMhdrFields(payload: Bytes): Readonly<Record<string, J>> {
  const dv = view(payload, 0, MHDR_PAYLOAD_SIZE);
  return {
    flags: dv.getUint32(0x00, true),
    mcinOffset: dv.getUint32(0x04, true),
    mtexOffset: dv.getUint32(0x08, true),
    mmdxOffset: dv.getUint32(0x0c, true),
    mmidOffset: dv.getUint32(0x10, true),
    mwmoOffset: dv.getUint32(0x14, true),
    mwidOffset: dv.getUint32(0x18, true),
    mddfOffset: dv.getUint32(0x1c, true),
    modfOffset: dv.getUint32(0x20, true),
    mfboOffset: dv.getUint32(0x24, true),
    mh2oOffset: dv.getUint32(0x28, true),
    mtxfOffset: dv.getUint32(0x2c, true),
  };
}

function updateBounds(
  current: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } | null,
  x: number,
  y: number,
  z: number,
): { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } {
  if (current === null) {
    return { minX: x, minY: y, minZ: z, maxX: x, maxY: y, maxZ: z };
  }
  return {
    minX: Math.min(current.minX, x),
    minY: Math.min(current.minY, y),
    minZ: Math.min(current.minZ, z),
    maxX: Math.max(current.maxX, x),
    maxY: Math.max(current.maxY, y),
    maxZ: Math.max(current.maxZ, z),
  };
}

export function read(b: Bytes, s: Spec): Model {
  const maxBytes = s.ctx.limits.memberBytes;
  if (b.byteLength > maxBytes) {
    throw adtError(
      "ADT_SIZE_LIMIT",
      `ADT byte length ${b.byteLength} exceeds limit ${maxBytes}.`,
      0,
      b.byteLength,
      { max: maxBytes },
      b.byteLength,
    );
  }
  if (b.byteLength < 8) {
    throw adtError("ADT_TOO_SHORT", "ADT buffer is shorter than a chunk header.", 0, b.byteLength);
  }

  const records: RecordData[] = [];
  const spans: Span[] = [];
  const dependencies: Path[] = [];
  const depSet = new Set<string>();
  let version = "unknown";
  let bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } | null = null;

  let mcnkOrdinal = 0;
  let rootOrdinal = 0;
  let cursor = 0;

  while (cursor < b.byteLength) {
    if (cursor + 8 > b.byteLength) {
      throw adtError(
        "ADT_TRUNCATED_HEADER",
        `Truncated chunk header at offset ${cursor}.`,
        cursor,
        b.byteLength - cursor,
      );
    }
    const tag = readTag(b, cursor);
    const hdrDv = view(b, cursor + 4, 4);
    const size = hdrDv.getUint32(0, true);
    const payloadStart = cursor + 8;
    const payloadEnd = payloadStart + size;

    if (tag === "MH2O") {
      throw adtError(
        "ADT_MH2O_UNSUPPORTED",
        "MH2O liquid chunk is unsupported in Vanilla 1.12.1 ADT; use MCLQ.",
        cursor,
        8 + Math.min(size, b.byteLength - payloadStart),
        "MCLQ",
        "MH2O",
      );
    }

    if (payloadEnd > b.byteLength) {
      throw adtError(
        "ADT_CHUNK_OVERFLOW",
        `Chunk ${tag} at offset ${cursor} declares ${size} bytes, exceeding buffer end ${b.byteLength}.`,
        cursor,
        8 + size,
        { maxEnd: b.byteLength },
        payloadEnd,
      );
    }

    const payload = copyBytes(b.subarray(payloadStart, payloadEnd));
    const rootSpanIndex = spans.length;
    const rootKey = String(rootOrdinal);
    spans.push({
      tag,
      start: cursor as Offset,
      size: (8 + size) as Length,
      parent: null,
    });

    if (tag === "MVER") {
      if (size !== 4) {
        throw adtError("ADT_MVER_SIZE", `MVER payload must be 4 bytes, got ${size}.`, cursor, 8 + size, 4, size);
      }
      const ver = view(payload, 0, 4).getUint32(0, true);
      if (ver !== ADT_VERSION) {
        throw adtError("ADT_MVER_VERSION", `Unsupported ADT version ${ver}; expected ${ADT_VERSION}.`, cursor, 12, ADT_VERSION, ver);
      }
      version = String(ver);
      records.push({ tag, key: rootKey, fields: { version: ver }, payload });
    } else if (tag === "MHDR") {
      if (size !== MHDR_PAYLOAD_SIZE) {
        throw adtError("ADT_MHDR_SIZE", `MHDR payload must be ${MHDR_PAYLOAD_SIZE} bytes, got ${size}.`, cursor, 8 + size, MHDR_PAYLOAD_SIZE, size);
      }
      const fields = parseMhdrFields(payload);
      records.push({ tag, key: rootKey, fields, payload });
    } else if (tag === "MCIN") {
      if (size !== MCIN_PAYLOAD_SIZE) {
        throw adtError("ADT_MCIN_SIZE", `MCIN payload must be ${MCIN_PAYLOAD_SIZE} bytes, got ${size}.`, cursor, 8 + size, MCIN_PAYLOAD_SIZE, size);
      }
      records.push({ tag, key: rootKey, fields: { count: MCNK_COUNT }, payload });
    } else if (tag === "MTEX" || tag === "MMDX" || tag === "MWMO") {
      const pool = decodeStringPool(payload);
      for (const str of pool.strings) {
        const p = toSafeMemberPath(str);
        if (p !== null && !depSet.has(p)) {
          depSet.add(p);
          dependencies.push(p);
        }
      }
      records.push({
        tag,
        key: rootKey,
        fields: { count: pool.strings.length, strings: [...pool.strings] },
        payload,
      });
    } else if (tag === "MMID" || tag === "MWID") {
      if (size % 4 !== 0) {
        throw adtError("ADT_ID_TABLE_SIZE", `${tag} size must be a multiple of 4, got ${size}.`, cursor, 8 + size);
      }
      const count = size / 4;
      const offsets: number[] = [];
      const dv = view(payload, 0, size);
      for (let i = 0; i < count; i++) {
        offsets.push(dv.getUint32(i * 4, true));
      }
      records.push({ tag, key: rootKey, fields: { count, offsets }, payload });
    } else if (tag === "MDDF") {
      if (size % MDDF_ENTRY_SIZE !== 0) {
        throw adtError("ADT_MDDF_SIZE", `MDDF size must be a multiple of ${MDDF_ENTRY_SIZE}, got ${size}.`, cursor, 8 + size);
      }
      const count = size / MDDF_ENTRY_SIZE;
      records.push({ tag, key: rootKey, fields: { count }, payload });
    } else if (tag === "MODF") {
      if (size % MODF_ENTRY_SIZE !== 0) {
        throw adtError("ADT_MODF_SIZE", `MODF size must be a multiple of ${MODF_ENTRY_SIZE}, got ${size}.`, cursor, 8 + size);
      }
      const count = size / MODF_ENTRY_SIZE;
      records.push({ tag, key: rootKey, fields: { count }, payload });
    } else if (tag === "MCNK") {
      if (size < MCNK_HEADER_SIZE) {
        throw adtError("ADT_MCNK_SIZE", `MCNK payload must be at least ${MCNK_HEADER_SIZE} bytes, got ${size}.`, cursor, 8 + size);
      }
      const mcnkHeader = copyBytes(payload.subarray(0, MCNK_HEADER_SIZE));
      const mcnkFields = parseMcnkFields(mcnkHeader);
      const flags = mcnkFields["flags"] as number;
      const sizeLiquidHeader = mcnkFields["sizeLiquid"] as number;
      const posX = mcnkFields["positionX"] as number;
      const posY = mcnkFields["positionY"] as number;
      const posZ = mcnkFields["positionZ"] as number;
      bounds = updateBounds(bounds, posX, posY, posZ);

      records.push({
        tag: "MCNK",
        key: rootKey,
        fields: { ...mcnkFields, mcnkIndex: mcnkOrdinal },
        payload: mcnkHeader,
      });

      // Parse subchunks inside MCNK payload starting after 128-byte header
      let subCursor = MCNK_HEADER_SIZE;
      let subOrd = 0;
      let mclqLayerCount = 0;
      const expectedLiquids = activeLiquidKinds(flags);

      while (subCursor < payload.byteLength) {
        if (subCursor + 8 > payload.byteLength) {
          throw adtError(
            "ADT_SUBCHUNK_HEADER",
            `Truncated MCNK subchunk header at relative offset ${subCursor} in MCNK ${mcnkOrdinal}.`,
            payloadStart + subCursor,
            payload.byteLength - subCursor,
          );
        }
        const subTag = readTag(payload, subCursor);
        const subSize = view(payload, subCursor + 4, 4).getUint32(0, true);
        const subPayloadStart = subCursor + 8;

        if (subTag === "MH2O") {
          throw adtError(
            "ADT_MH2O_UNSUPPORTED",
            `MH2O subchunk is unsupported inside MCNK ${mcnkOrdinal}; use MCLQ.`,
            payloadStart + subCursor,
            8 + subSize,
            "MCLQ",
            "MH2O",
          );
        }

        // Handle MCNR 435-byte declared size with 13-byte physical pad
        if (subTag === "MCNR") {
          let physicalPayloadSize = subSize;
          if (subSize === MCNR_DATA_SIZE && subPayloadStart + MCNR_PADDED_SIZE <= payload.byteLength) {
            physicalPayloadSize = MCNR_PADDED_SIZE;
          } else if (subSize !== MCNR_DATA_SIZE && subSize !== MCNR_PADDED_SIZE) {
            throw adtError(
              "ADT_MCNR_SIZE",
              `MCNR in MCNK ${mcnkOrdinal} has invalid size ${subSize}; expected 435 or 448.`,
              payloadStart + subCursor,
              8 + subSize,
              [MCNR_DATA_SIZE, MCNR_PADDED_SIZE],
              subSize,
            );
          }
          if (subPayloadStart + physicalPayloadSize > payload.byteLength) {
            throw adtError(
              "ADT_SUBCHUNK_OVERFLOW",
              `MCNR overflows MCNK ${mcnkOrdinal}.`,
              payloadStart + subCursor,
              8 + physicalPayloadSize,
            );
          }
          const subPayload = copyBytes(payload.subarray(subPayloadStart, subPayloadStart + physicalPayloadSize));
          spans.push({
            tag: subTag,
            start: (payloadStart + subCursor) as Offset,
            size: (8 + physicalPayloadSize) as Length,
            parent: rootSpanIndex,
          });
          records.push({
            tag: subTag,
            key: `${rootKey}/${subOrd}`,
            fields: {
              declaredSize: subSize,
              physicalSize: physicalPayloadSize,
              padBytes: physicalPayloadSize - MCNR_DATA_SIZE,
            },
            payload: subPayload,
          });
          subCursor = subPayloadStart + physicalPayloadSize;
          subOrd++;
          continue;
        }

        // Handle Vanilla MCLQ (including zero-inner-size variant with MCNK sizeLiquid = 8 + 804*n)
        if (subTag === "MCLQ") {
          const remaining = payload.byteLength - subPayloadStart;
          let actualPayloadSize = subSize;

          if (subSize === 0) {
            if (expectedLiquids.length === 0 && (sizeLiquidHeader === 0 || sizeLiquidHeader === 8)) {
              // Dry empty MCLQ header
              actualPayloadSize = 0;
            } else if (sizeLiquidHeader > 8 && (sizeLiquidHeader - 8) % MCLQ_LAYER_SIZE === 0) {
              actualPayloadSize = sizeLiquidHeader - 8;
              if (actualPayloadSize > remaining) {
                throw adtError(
                  "ADT_MCLQ_OVERFLOW",
                  `Zero-size MCLQ in MCNK ${mcnkOrdinal} declares sizeLiquid=${sizeLiquidHeader} exceeding remaining ${remaining + 8} bytes.`,
                  payloadStart + subCursor,
                  sizeLiquidHeader,
                  { max: remaining + 8 },
                  sizeLiquidHeader,
                );
              }
            } else {
              throw adtError(
                "ADT_MCLQ_ZERO_SIZE",
                `MCLQ in MCNK ${mcnkOrdinal} has zero inner size with invalid sizeLiquid=${sizeLiquidHeader}.`,
                payloadStart + subCursor,
                8,
                "8 + 804 * n (or 0/8 when dry)",
                sizeLiquidHeader,
              );
            }
          }

          if (actualPayloadSize === MCLQ_PREFIX_720) {
            throw adtError(
              "ADT_MCLQ_TRUNCATED_720",
              `MCLQ in MCNK ${mcnkOrdinal} is a truncated 720-byte prefix; full layer is 804 bytes.`,
              payloadStart + subCursor,
              8 + actualPayloadSize,
              MCLQ_LAYER_SIZE,
              MCLQ_PREFIX_720,
            );
          }

          if (actualPayloadSize > 0 && actualPayloadSize % MCLQ_LAYER_SIZE !== 0) {
            throw adtError(
              "ADT_MCLQ_SIZE",
              `MCLQ payload in MCNK ${mcnkOrdinal} must be a multiple of ${MCLQ_LAYER_SIZE} bytes, got ${actualPayloadSize}.`,
              payloadStart + subCursor,
              8 + actualPayloadSize,
              `multiple of ${MCLQ_LAYER_SIZE}`,
              actualPayloadSize,
            );
          }

          if (subPayloadStart + actualPayloadSize > payload.byteLength) {
            throw adtError(
              "ADT_MCLQ_OVERFLOW",
              `MCLQ overflows MCNK ${mcnkOrdinal}.`,
              payloadStart + subCursor,
              8 + actualPayloadSize,
            );
          }

          const layerCount = actualPayloadSize / MCLQ_LAYER_SIZE;
          const layerInfo: J[] = [];
          const mclqPayload = copyBytes(payload.subarray(subPayloadStart, subPayloadStart + actualPayloadSize));
          for (let li = 0; li < layerCount; li++) {
            const kind = expectedLiquids[mclqLayerCount + li] ?? "water";
            layerInfo.push(parseMclqLayer(mclqPayload, li * MCLQ_LAYER_SIZE, kind));
          }
          mclqLayerCount += layerCount;

          spans.push({
            tag: "MCLQ",
            start: (payloadStart + subCursor) as Offset,
            size: (8 + actualPayloadSize) as Length,
            parent: rootSpanIndex,
          });
          records.push({
            tag: "MCLQ",
            key: `${rootKey}/${subOrd}`,
            fields: {
              declaredSize: subSize,
              physicalSize: actualPayloadSize,
              zeroInnerSize: subSize === 0,
              layerCount,
              layers: layerInfo,
            },
            payload: mclqPayload,
          });
          subCursor = subPayloadStart + actualPayloadSize;
          subOrd++;
          continue;
        }

        if (subPayloadStart + subSize > payload.byteLength) {
          throw adtError(
            "ADT_SUBCHUNK_OVERFLOW",
            `Subchunk ${subTag} in MCNK ${mcnkOrdinal} declares ${subSize} bytes exceeding MCNK boundary.`,
            payloadStart + subCursor,
            8 + subSize,
          );
        }

        const subPayload = copyBytes(payload.subarray(subPayloadStart, subPayloadStart + subSize));
        spans.push({
          tag: subTag,
          start: (payloadStart + subCursor) as Offset,
          size: (8 + subSize) as Length,
          parent: rootSpanIndex,
        });

        let subFields: Readonly<Record<string, J>> = {};
        if (subTag === "MCVT") {
          if (subSize !== MCVT_SIZE) {
            throw adtError("ADT_MCVT_SIZE", `MCVT size must be ${MCVT_SIZE}, got ${subSize}.`, payloadStart + subCursor, 8 + subSize, MCVT_SIZE, subSize);
          }
          const dv = view(subPayload, 0, MCVT_SIZE);
          let minH = Infinity;
          let maxH = -Infinity;
          for (let i = 0; i < MCVT_COUNT; i++) {
            const h = dv.getFloat32(i * 4, true);
            if (!Number.isFinite(h)) {
              throw adtError("ADT_MCVT_NONFINITE", `MCVT height ${i} in MCNK ${mcnkOrdinal} is not finite.`);
            }
            if (h < minH) minH = h;
            if (h > maxH) maxH = h;
          }
          bounds = updateBounds(bounds, posX, posY, posZ + minH);
          bounds = updateBounds(bounds, posX, posY, posZ + maxH);
          subFields = { count: MCVT_COUNT, minRelativeZ: minH, maxRelativeZ: maxH };
        } else if (subTag === "MCLY") {
          if (subSize % MCLY_ENTRY_SIZE !== 0) {
            throw adtError("ADT_MCLY_SIZE", `MCLY size must be a multiple of ${MCLY_ENTRY_SIZE}, got ${subSize}.`);
          }
          const layerCount = subSize / MCLY_ENTRY_SIZE;
          subFields = { count: layerCount };
        } else if (subTag === "MCSH") {
          subFields = { size: subSize };
        } else if (subTag === "MCRF") {
          subFields = { count: subSize / 4 };
        } else if (subTag === "MCAL") {
          subFields = { size: subSize };
        } else if (subTag === "MCSE") {
          subFields = { count: subSize / MCSE_ENTRY_SIZE, size: subSize };
        }

        records.push({
          tag: subTag,
          key: `${rootKey}/${subOrd}`,
          fields: subFields,
          payload: subPayload,
        });
        subCursor = subPayloadStart + subSize;
        subOrd++;
      }

      if (expectedLiquids.length > 0 && mclqLayerCount !== expectedLiquids.length) {
        throw adtError(
          "ADT_MCLQ_COUNT_MISMATCH",
          `MCNK ${mcnkOrdinal} flags specify ${expectedLiquids.length} liquid layer(s), found ${mclqLayerCount}.`,
          cursor,
          8 + size,
          expectedLiquids.length,
          mclqLayerCount,
        );
      }

      mcnkOrdinal++;
    } else {
      // Unknown top-level chunk preserved opaquely
      records.push({ tag, key: rootKey, fields: {}, payload });
    }

    cursor = payloadEnd;
    rootOrdinal++;
  }

  const finalBounds: Box | null =
    bounds === null
      ? null
      : {
          min: [floatToQ(bounds.minX), floatToQ(bounds.minY), floatToQ(bounds.minZ)],
          max: [floatToQ(bounds.maxX), floatToQ(bounds.maxY), floatToQ(bounds.maxZ)],
        };

  return {
    family: "adt",
    version,
    records,
    spans,
    dependencies,
    bounds: finalBounds,
    faces: [],
    original: copyBytes(b),
  };
}

export function validate(m: Model, _s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "adt") {
    findings.push({
      code: "ADT_WRONG_FAMILY",
      severity: "error",
      phase: "verify",
      message: `Expected family "adt", got "${m.family}".`,
    });
    return findings;
  }
  if (m.version !== String(ADT_VERSION)) {
    findings.push({
      code: "ADT_VERSION_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `Expected ADT version ${ADT_VERSION}, got "${m.version}".`,
    });
  }

  let mverCount = 0;
  let mhdrCount = 0;
  let mcinCount = 0;
  let mcnkCount = 0;
  let mtexStrings = 0;
  let mmdxStrings = 0;
  let mwmoStrings = 0;
  let mmidCount = 0;
  let mwidCount = 0;

  for (const r of m.records) {
    if (r.tag === "MH2O") {
      findings.push({
        code: "ADT_MH2O_UNSUPPORTED",
        severity: "error",
        phase: "verify",
        message: "MH2O is not supported in Vanilla 1.12.1 ADT; use MCLQ.",
      });
    } else if (r.tag === "MVER") {
      mverCount++;
    } else if (r.tag === "MHDR") {
      mhdrCount++;
    } else if (r.tag === "MCIN") {
      mcinCount++;
    } else if (r.tag === "MCNK" && !r.key.includes("/")) {
      mcnkCount++;
    } else if (r.tag === "MTEX") {
      mtexStrings = decodeStringPool(r.payload).strings.length;
    } else if (r.tag === "MMDX") {
      mmdxStrings = decodeStringPool(r.payload).strings.length;
    } else if (r.tag === "MWMO") {
      mwmoStrings = decodeStringPool(r.payload).strings.length;
    } else if (r.tag === "MMID") {
      mmidCount = r.payload.byteLength / 4;
    } else if (r.tag === "MWID") {
      mwidCount = r.payload.byteLength / 4;
    }
  }

  if (mverCount !== 1) {
    findings.push({
      code: "ADT_MVER_COUNT",
      severity: "error",
      phase: "verify",
      message: `Expected exactly 1 MVER chunk, found ${mverCount}.`,
    });
  }
  if (mhdrCount !== 1) {
    findings.push({
      code: "ADT_MHDR_COUNT",
      severity: "error",
      phase: "verify",
      message: `Expected exactly 1 MHDR chunk, found ${mhdrCount}.`,
    });
  }
  if (mcinCount !== 1) {
    findings.push({
      code: "ADT_MCIN_COUNT",
      severity: "error",
      phase: "verify",
      message: `Expected exactly 1 MCIN chunk, found ${mcinCount}.`,
    });
  }
  if (mcnkCount !== MCNK_COUNT) {
    findings.push({
      code: "ADT_MCNK_COUNT",
      severity: "error",
      phase: "verify",
      message: `Expected ${MCNK_COUNT} MCNK chunks, found ${mcnkCount}.`,
    });
  }
  if (mmdxStrings !== mmidCount) {
    findings.push({
      code: "ADT_MMID_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `MMDX string count (${mmdxStrings}) does not match MMID entry count (${mmidCount}).`,
    });
  }
  if (mwmoStrings !== mwidCount) {
    findings.push({
      code: "ADT_MWID_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `MWMO string count (${mwmoStrings}) does not match MWID entry count (${mwidCount}).`,
    });
  }

  // Validate MCLY texture references and MCAL alpha decoding per MCNK
  const mcnkGroups = groupMcnkRecords(m.records);
  for (let i = 0; i < mcnkGroups.length; i++) {
    const grp = mcnkGroups[i]!;
    const mclyRec = grp.subs.find((sub) => sub.tag === "MCLY");
    const mcalRec = grp.subs.find((sub) => sub.tag === "MCAL");
    if (mclyRec !== undefined) {
      const layerCount = mclyRec.payload.byteLength / MCLY_ENTRY_SIZE;
      if (!Number.isInteger(layerCount) || layerCount < 1 || layerCount > MCLY_MAX_LAYERS) {
        findings.push({
          code: "ADT_MCLY_LAYER_COUNT",
          severity: "error",
          phase: "verify",
          message: `MCNK ${i} has invalid MCLY layer count ${layerCount}.`,
        });
      } else {
        const mclyDv = view(mclyRec.payload, 0, mclyRec.payload.byteLength);
        const alphaOffsets: { ofs: number; compressed: boolean; useAlpha: boolean }[] = [];
        for (let l = 0; l < layerCount; l++) {
          const texId = mclyDv.getUint32(l * MCLY_ENTRY_SIZE, true);
          const lFlags = mclyDv.getUint32(l * MCLY_ENTRY_SIZE + 4, true);
          const ofs = mclyDv.getUint32(l * MCLY_ENTRY_SIZE + 8, true);
          if (mtexStrings > 0 && texId >= mtexStrings) {
            findings.push({
              code: "ADT_MCLY_TEX_INDEX",
              severity: "error",
              phase: "verify",
              message: `MCNK ${i} layer ${l} references out-of-range texture index ${texId} (pool has ${mtexStrings}).`,
            });
          }
          if (l > 0) {
            alphaOffsets.push({
              ofs,
              compressed: (lFlags & MCLY_FLAG_ALPHA_COMPRESSED) !== 0,
              useAlpha: (lFlags & MCLY_FLAG_USE_ALPHA) !== 0,
            });
          }
        }
        if (mcalRec !== undefined && alphaOffsets.length > 0) {
          for (let ai = 0; ai < alphaOffsets.length; ai++) {
            const cur = alphaOffsets[ai]!;
            if (!cur.useAlpha) continue;
            let nextOfs = mcalRec.payload.byteLength;
            for (let ni = ai + 1; ni < alphaOffsets.length; ni++) {
              if (alphaOffsets[ni]!.useAlpha) {
                nextOfs = alphaOffsets[ni]!.ofs;
                break;
              }
            }
            if (cur.ofs > nextOfs || nextOfs > mcalRec.payload.byteLength) {
              findings.push({
                code: "ADT_MCAL_BOUNDS",
                severity: "error",
                phase: "verify",
                message: `MCNK ${i} alpha slice [${cur.ofs}, ${nextOfs}) exceeds MCAL length ${mcalRec.payload.byteLength}.`,
              });
              continue;
            }
            const slice = mcalRec.payload.subarray(cur.ofs, nextOfs);
            try {
              if (cur.compressed) {
                decodeAlphaRle(slice);
              } else if (slice.byteLength === MCAL_PACKED_SIZE) {
                decodeAlphaPacked(slice);
              } else if (slice.byteLength !== MCAL_DIRECT_SIZE) {
                throw adtError("ADT_MCAL_SIZE", `Unexpected uncompressed MCAL slice size ${slice.byteLength}.`);
              }
            } catch (err) {
              findings.push({
                code: err instanceof HmdError ? err.problem.code : "ADT_MCAL_INVALID",
                severity: "error",
                phase: "verify",
                message: err instanceof Error ? err.message : String(err),
              });
            }
          }
        }
      }
    }
  }

  return findings;
}

type McnkGroup = {
  readonly header: RecordData;
  readonly subs: readonly RecordData[];
};

function groupMcnkRecords(records: readonly RecordData[]): readonly McnkGroup[] {
  const groups: { header: RecordData; subs: RecordData[] }[] = [];
  const byRootKey = new Map<string, { header: RecordData; subs: RecordData[] }>();
  for (const r of records) {
    const slash = r.key.indexOf("/");
    if (slash === -1) {
      if (r.tag === "MCNK") {
        const g = { header: r, subs: [] as RecordData[] };
        groups.push(g);
        byRootKey.set(r.key, g);
      }
    } else {
      const parentKey = r.key.slice(0, slash);
      const g = byRootKey.get(parentKey);
      if (g !== undefined) {
        g.subs.push(r);
      }
    }
  }
  return groups;
}

export function planLayout(m: Model, s: Spec): Layout {
  if (m.family !== "adt") {
    throw adtError("ADT_WRONG_FAMILY", `Cannot plan ADT layout for family "${m.family}".`);
  }

  const topRecords = m.records.filter((r) => !r.key.includes("/"));
  const mcnkGroups = groupMcnkRecords(m.records);
  if (mcnkGroups.length !== MCNK_COUNT) {
    throw adtError(
      "ADT_MCNK_COUNT",
      `ADT layout requires exactly ${MCNK_COUNT} MCNK chunks, got ${mcnkGroups.length}.`,
      null,
      null,
      MCNK_COUNT,
      mcnkGroups.length,
    );
  }

  const spans: Span[] = [];
  let cursor = 0;

  const findTop = (tag: string): RecordData | undefined => topRecords.find((r) => r.tag === tag);
  const mver = findTop("MVER");
  const mhdr = findTop("MHDR");
  const mcin = findTop("MCIN");
  const mtex = findTop("MTEX");
  const mmdx = findTop("MMDX");
  const mmid = findTop("MMID");
  const mwmo = findTop("MWMO");
  const mwid = findTop("MWID");
  const mddf = findTop("MDDF");
  const modf = findTop("MODF");

  const fixedOrder: readonly (readonly [string, RecordData | undefined])[] = [
    ["MVER", mver],
    ["MHDR", mhdr],
    ["MCIN", mcin],
    ["MTEX", mtex],
    ["MMDX", mmdx],
    ["MMID", mmid],
    ["MWMO", mwmo],
    ["MWID", mwid],
    ["MDDF", mddf],
    ["MODF", modf],
  ];

  for (const [tag, rec] of fixedOrder) {
    if (tag === "MVER") {
      const sz = 4;
      spans.push({ tag, start: cursor as Offset, size: (8 + sz) as Length, parent: null });
      cursor += 8 + sz;
    } else if (tag === "MHDR") {
      const sz = MHDR_PAYLOAD_SIZE;
      spans.push({ tag, start: cursor as Offset, size: (8 + sz) as Length, parent: null });
      cursor += 8 + sz;
    } else if (tag === "MCIN") {
      const sz = MCIN_PAYLOAD_SIZE;
      spans.push({ tag, start: cursor as Offset, size: (8 + sz) as Length, parent: null });
      cursor += 8 + sz;
    } else if (rec !== undefined) {
      const sz = rec.payload.byteLength;
      spans.push({ tag, start: cursor as Offset, size: (8 + sz) as Length, parent: null });
      cursor += 8 + sz;
    }
  }

  const FIXED_TOP_TAGS = new Set([
    "MVER",
    "MHDR",
    "MCIN",
    "MTEX",
    "MMDX",
    "MMID",
    "MWMO",
    "MWID",
    "MDDF",
    "MODF",
    "MCNK",
  ]);
  const trailingTop = topRecords.filter((r) => !FIXED_TOP_TAGS.has(r.tag));

  for (const grp of mcnkGroups) {
    const parentIdx = spans.length;
    const mcnkStart = cursor;
    let innerSize = MCNK_HEADER_SIZE;
    spans.push({ tag: "MCNK", start: mcnkStart as Offset, size: 0 as Length, parent: null });
    cursor += 8 + MCNK_HEADER_SIZE;

    for (const sub of grp.subs) {
      if (sub.tag === "MH2O") {
        throw adtError("ADT_MH2O_UNSUPPORTED", "Refusing to lay out unsupported MH2O subchunk.");
      }
      const subLen = sub.payload.byteLength;
      spans.push({
        tag: sub.tag,
        start: cursor as Offset,
        size: (8 + subLen) as Length,
        parent: parentIdx,
      });
      innerSize += 8 + subLen;
      cursor += 8 + subLen;
    }

    spans[parentIdx] = {
      tag: "MCNK",
      start: mcnkStart as Offset,
      size: (8 + innerSize) as Length,
      parent: null,
    };
  }

  for (const rec of trailingTop) {
    const sz = rec.payload.byteLength;
    spans.push({ tag: rec.tag, start: cursor as Offset, size: (8 + sz) as Length, parent: null });
    cursor += 8 + sz;
  }

  const maxBytes = s.ctx.limits.memberBytes;
  checkedSize(cursor, 1, maxBytes);

  return {
    size: cursor as Length,
    spans,
    model: m,
  };
}

export function write(l: Layout, _s: Spec): Bytes {
  const m = l.model;
  const out = new Uint8Array(l.size);
  const topRecords = m.records.filter((r) => !r.key.includes("/"));
  const mcnkGroups = groupMcnkRecords(m.records);

  const findTop = (tag: string): RecordData | undefined => topRecords.find((r) => r.tag === tag);
  const mhdrRec = findTop("MHDR");
  const mcinRec = findTop("MCIN");

  // Track top-level chunk absolute offsets for MHDR patching
  const topOffsets = new Map<string, number>();
  let cursor = 0;

  // 1. MVER
  const mverStart = cursor;
  writeChunkHeader(out, mverStart, "MVER", 4);
  new DataView(out.buffer, out.byteOffset + mverStart + 8, 4).setUint32(0, ADT_VERSION, true);
  cursor += 12;

  // 2. MHDR (placeholder, patched after pools emitted)
  const mhdrStart = cursor;
  const mhdrPayloadStart = mhdrStart + 8;
  writeChunkHeader(out, mhdrStart, "MHDR", MHDR_PAYLOAD_SIZE);
  if (mhdrRec !== undefined && mhdrRec.payload.byteLength === MHDR_PAYLOAD_SIZE) {
    out.set(mhdrRec.payload, mhdrPayloadStart);
  }
  cursor += 8 + MHDR_PAYLOAD_SIZE;

  // 3. MCIN (placeholder, patched during MCNK emission)
  const mcinStart = cursor;
  topOffsets.set("MCIN", mcinStart);
  writeChunkHeader(out, mcinStart, "MCIN", MCIN_PAYLOAD_SIZE);
  const mcinPayload = out.subarray(mcinStart + 8, mcinStart + 8 + MCIN_PAYLOAD_SIZE);
  if (mcinRec !== undefined && mcinRec.payload.byteLength === MCIN_PAYLOAD_SIZE) {
    mcinPayload.set(mcinRec.payload);
  }
  cursor += 8 + MCIN_PAYLOAD_SIZE;

  // 4. Pools: MTEX, MMDX, MMID, MWMO, MWID, MDDF, MODF
  const poolTags = ["MTEX", "MMDX", "MMID", "MWMO", "MWID", "MDDF", "MODF"] as const;
  for (const tag of poolTags) {
    const rec = findTop(tag);
    if (rec !== undefined) {
      topOffsets.set(tag, cursor);
      writeChunkHeader(out, cursor, tag, rec.payload.byteLength);
      out.set(rec.payload, cursor + 8);
      cursor += 8 + rec.payload.byteLength;
    }
  }

  // Patch MHDR relative offsets (relative to MHDR payload start)
  const mhdrDv = new DataView(out.buffer, out.byteOffset + mhdrPayloadStart, MHDR_PAYLOAD_SIZE);
  const relOrZero = (tag: string): number => {
    const abs = topOffsets.get(tag);
    return abs === undefined ? 0 : abs - mhdrPayloadStart;
  };
  mhdrDv.setUint32(0x04, relOrZero("MCIN"), true);
  mhdrDv.setUint32(0x08, relOrZero("MTEX"), true);
  mhdrDv.setUint32(0x0c, relOrZero("MMDX"), true);
  mhdrDv.setUint32(0x10, relOrZero("MMID"), true);
  mhdrDv.setUint32(0x14, relOrZero("MWMO"), true);
  mhdrDv.setUint32(0x18, relOrZero("MWID"), true);
  mhdrDv.setUint32(0x1c, relOrZero("MDDF"), true);
  mhdrDv.setUint32(0x20, relOrZero("MODF"), true);

  // 5. 256 MCNK chunks
  const mcinDv = new DataView(out.buffer, out.byteOffset + mcinStart + 8, MCIN_PAYLOAD_SIZE);
  for (let i = 0; i < mcnkGroups.length; i++) {
    const grp = mcnkGroups[i]!;
    const mcnkStart = cursor;
    const hdrBuf = new Uint8Array(MCNK_HEADER_SIZE);
    if (grp.header.payload.byteLength >= MCNK_HEADER_SIZE) {
      hdrBuf.set(grp.header.payload.subarray(0, MCNK_HEADER_SIZE));
    }
    const hdrDv = new DataView(hdrBuf.buffer, hdrBuf.byteOffset, MCNK_HEADER_SIZE);

    // Clear subchunk offsets we will recompute cleanly
    hdrDv.setUint32(0x14, 0, true); // ofsHeight (MCVT)
    hdrDv.setUint32(0x18, 0, true); // ofsNormal (MCNR)
    hdrDv.setUint32(0x1c, 0, true); // ofsLayer (MCLY)
    hdrDv.setUint32(0x20, 0, true); // ofsRefs (MCRF)
    hdrDv.setUint32(0x24, 0, true); // ofsAlpha (MCAL)
    hdrDv.setUint32(0x28, 0, true); // sizeAlpha
    hdrDv.setUint32(0x2c, 0, true); // ofsShadow (MCSH)
    hdrDv.setUint32(0x30, 0, true); // sizeShadow
    hdrDv.setUint32(0x58, 0, true); // ofsSndEmitters (MCSE)
    hdrDv.setUint32(0x60, 0, true); // ofsLiquid (MCLQ)
    hdrDv.setUint32(0x64, 0, true); // sizeLiquid

    let subCursor = mcnkStart + 8 + MCNK_HEADER_SIZE;
    let firstLiquidRel = 0;
    let totalLiquidSize = 0;
    let totalLiquidLayers = 0;

    for (const sub of grp.subs) {
      const rel = subCursor - mcnkStart;
      const pLen = sub.payload.byteLength;
      let declaredSize = pLen;

      if (sub.tag === "MCNR" && pLen === MCNR_PADDED_SIZE) {
        // Standard Vanilla MCNR header declares 435 while physically spanning 448 (13-byte pad)
        declaredSize = sub.fields["declaredSize"] === MCNR_PADDED_SIZE ? MCNR_PADDED_SIZE : MCNR_DATA_SIZE;
      } else if (sub.tag === "MCLQ" && sub.fields["zeroInnerSize"] === true) {
        declaredSize = 0;
      }

      writeChunkHeader(out, subCursor, sub.tag, declaredSize);
      out.set(sub.payload, subCursor + 8);

      if (sub.tag === "MCVT") {
        hdrDv.setUint32(0x14, rel, true);
      } else if (sub.tag === "MCNR") {
        hdrDv.setUint32(0x18, rel, true);
      } else if (sub.tag === "MCLY") {
        hdrDv.setUint32(0x1c, rel, true);
        hdrDv.setUint32(0x0c, Math.floor(pLen / MCLY_ENTRY_SIZE), true);
      } else if (sub.tag === "MCRF") {
        hdrDv.setUint32(0x20, rel, true);
      } else if (sub.tag === "MCAL") {
        hdrDv.setUint32(0x24, rel, true);
        hdrDv.setUint32(0x28, 8 + pLen, true);
      } else if (sub.tag === "MCSH") {
        hdrDv.setUint32(0x2c, rel, true);
        hdrDv.setUint32(0x30, 8 + pLen, true);
      } else if (sub.tag === "MCSE") {
        hdrDv.setUint32(0x58, rel, true);
        hdrDv.setUint32(0x5c, Math.floor(pLen / MCSE_ENTRY_SIZE), true);
      } else if (sub.tag === "MCLQ") {
        if (firstLiquidRel === 0) firstLiquidRel = rel;
        totalLiquidSize += 8 + pLen;
        totalLiquidLayers += Math.floor(pLen / MCLQ_LAYER_SIZE);
      }

      subCursor += 8 + pLen;
    }

    if (firstLiquidRel !== 0) {
      hdrDv.setUint32(0x60, firstLiquidRel, true);
      hdrDv.setUint32(0x64, totalLiquidSize, true);
      if (totalLiquidLayers === 0) {
        hdrDv.setUint32(0x00, hdrDv.getUint32(0x00, true) & ~MCNK_FLAG_LIQUID_MASK, true);
      }
    }

    const totalMcnkSize = subCursor - mcnkStart;
    writeChunkHeader(out, mcnkStart, "MCNK", totalMcnkSize - 8);
    out.set(hdrBuf, mcnkStart + 8);

    // Update MCIN entry
    mcinDv.setUint32(i * MCIN_ENTRY_SIZE + 0x00, mcnkStart, true);
    mcinDv.setUint32(i * MCIN_ENTRY_SIZE + 0x04, totalMcnkSize, true);

    cursor = subCursor;
  }

  // 6. Preserve MFBO, MTXF, and any unknown top-level chunks after MCNK
  const FIXED_TOP_TAGS = new Set([
    "MVER",
    "MHDR",
    "MCIN",
    "MTEX",
    "MMDX",
    "MMID",
    "MWMO",
    "MWID",
    "MDDF",
    "MODF",
    "MCNK",
  ]);
  for (const rec of topRecords) {
    if (FIXED_TOP_TAGS.has(rec.tag)) continue;
    if (!topOffsets.has(rec.tag)) {
      topOffsets.set(rec.tag, cursor);
    }
    writeChunkHeader(out, cursor, rec.tag, rec.payload.byteLength);
    out.set(rec.payload, cursor + 8);
    cursor += 8 + rec.payload.byteLength;
  }

  // Patch optional trailing MFBO / MTXF offsets in MHDR
  mhdrDv.setUint32(0x24, relOrZero("MFBO"), true);
  mhdrDv.setUint32(0x2c, relOrZero("MTXF"), true);

  return out;
}

export function rebuild(b: Bytes, e: readonly Edit[], s: Spec): Bytes {
  const model = read(b, s);
  const mutable: RecordData[] = [...model.records];

  for (const edit of e) {
    if (edit.op === "remove") {
      const idx = mutable.findIndex((r) => r.tag === edit.tag && r.key === edit.key);
      if (idx === -1) {
        throw adtError(
          "ADT_EDIT_MISSING",
          `Cannot remove missing record ${edit.tag}:${edit.key}.`,
        );
      }
      mutable.splice(idx, 1);
    } else if (edit.op === "replace") {
      const idx = mutable.findIndex((r) => r.key === edit.record.key && r.tag === edit.record.tag);
      if (idx === -1) {
        throw adtError(
          "ADT_EDIT_MISSING",
          `Cannot replace missing record ${edit.record.tag}:${edit.record.key}.`,
        );
      }
      if (edit.record.tag === "MH2O") {
        throw adtError("ADT_MH2O_UNSUPPORTED", "Refusing to insert/replace MH2O chunk.");
      }
      mutable[idx] = {
        ...edit.record,
        payload: copyBytes(edit.record.payload),
      };
    } else {
      // insert
      if (edit.record.tag === "MH2O") {
        throw adtError("ADT_MH2O_UNSUPPORTED", "Refusing to insert MH2O chunk.");
      }
      mutable.push({
        ...edit.record,
        payload: copyBytes(edit.record.payload),
      });
    }
  }

  const updated: Model = {
    ...model,
    records: mutable,
  };
  const layout = planLayout(updated, s);
  return write(layout, s);
}

export function liquid(layers: readonly RecordData[], _s: Spec): Bytes {
  if (layers.length === 0) {
    return new Uint8Array(0);
  }
  const parts: Bytes[] = [];
  for (let i = 0; i < layers.length; i++) {
    const rec = layers[i]!;
    if (rec.tag === "MH2O") {
      throw adtError("ADT_MH2O_UNSUPPORTED", "MH2O liquid layers are unsupported in Vanilla 1.12.1.");
    }
    if (rec.payload.byteLength !== MCLQ_LAYER_SIZE) {
      throw adtError(
        "ADT_MCLQ_LAYER_SIZE",
        `MCLQ layer ${i} must be exactly ${MCLQ_LAYER_SIZE} bytes, got ${rec.payload.byteLength}.`,
        null,
        rec.payload.byteLength,
        MCLQ_LAYER_SIZE,
        rec.payload.byteLength,
      );
    }
    const layerBytes = copyBytes(rec.payload);
    // Validate bounds, vertex heights, and flow count/values
    const kindRaw = rec.fields["kind"];
    const kind =
      kindRaw === "ocean" || kindRaw === "magma" || kindRaw === "slime" ? kindRaw : "water";
    parseMclqLayer(layerBytes, 0, kind);
    // Ensure unused flow slots are zeroed for new records
    const dv = new DataView(layerBytes.buffer, layerBytes.byteOffset, MCLQ_LAYER_SIZE);
    const nFlows = dv.getUint32(8 + MCLQ_VERTICES * 8 + MCLQ_CELLS, true);
    const flowsStart = 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS + 4;
    for (let f = nFlows; f < MCLQ_MAX_FLOWS; f++) {
      layerBytes.fill(0, flowsStart + f * MCLQ_FLOW_SIZE, flowsStart + (f + 1) * MCLQ_FLOW_SIZE);
    }
    parts.push(layerBytes);
  }
  return concatBytes(parts);
}

function encodeFluidLayer(fluid: Fluid): Bytes {
  if (fluid.heights.length !== MCLQ_VERTICES) {
    throw adtError(
      "ADT_MCLQ_VERTICES",
      `Fluid height grid must have ${MCLQ_VERTICES} entries, got ${fluid.heights.length}.`,
    );
  }
  if (fluid.cells.byteLength !== MCLQ_CELLS) {
    throw adtError(
      "ADT_MCLQ_CELLS",
      `Fluid cell mask must be ${MCLQ_CELLS} bytes, got ${fluid.cells.byteLength}.`,
    );
  }
  if (fluid.flows.length > MCLQ_MAX_FLOWS) {
    throw adtError(
      "ADT_MCLQ_FLOW_COUNT",
      `Fluid flow count ${fluid.flows.length} exceeds maximum ${MCLQ_MAX_FLOWS}.`,
    );
  }

  const out = new Uint8Array(MCLQ_LAYER_SIZE);
  const dv = new DataView(out.buffer, out.byteOffset, MCLQ_LAYER_SIZE);
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < MCLQ_VERTICES; i++) {
    const h = qToFloat(fluid.heights[i]!);
    if (!Number.isFinite(h)) {
      throw adtError("ADT_MCLQ_NONFINITE", `Fluid vertex ${i} height is non-finite.`);
    }
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
    const attrBase = i * 4;
    out[8 + i * 8 + 0] = fluid.attributes[attrBase] ?? 0;
    out[8 + i * 8 + 1] = fluid.attributes[attrBase + 1] ?? 0;
    out[8 + i * 8 + 2] = fluid.attributes[attrBase + 2] ?? 0;
    out[8 + i * 8 + 3] = fluid.attributes[attrBase + 3] ?? 0;
    dv.setFloat32(8 + i * 8 + 4, h, true);
  }
  dv.setFloat32(0, minH, true);
  dv.setFloat32(4, maxH, true);
  out.set(fluid.cells, 8 + MCLQ_VERTICES * 8);
  const nFlows = fluid.flows.length;
  dv.setUint32(8 + MCLQ_VERTICES * 8 + MCLQ_CELLS, nFlows, true);
  const flowsStart = 8 + MCLQ_VERTICES * 8 + MCLQ_CELLS + 4;
  for (let f = 0; f < nFlows; f++) {
    const flowBytes = fluid.flows[f]!;
    if (flowBytes.byteLength !== MCLQ_FLOW_SIZE) {
      throw adtError("ADT_MCLQ_FLOW_SIZE", `Flow record ${f} must be ${MCLQ_FLOW_SIZE} bytes.`);
    }
    out.set(flowBytes, flowsStart + f * MCLQ_FLOW_SIZE);
  }
  return out;
}

function encodeGroundSubchunks(
  ground: Ground,
  tileX: number,
  tileY: number,
  cx: number,
  cy: number,
  rootKey: string,
  texIndexMap: ReadonlyMap<string, number>,
  doodadRefs: readonly number[],
  wmoRefs: readonly number[],
): { readonly header: RecordData; readonly subs: readonly RecordData[] } {
  const hdr = new Uint8Array(MCNK_HEADER_SIZE);
  const hdrDv = new DataView(hdr.buffer, hdr.byteOffset, MCNK_HEADER_SIZE);

  let flags = 0;
  for (const f of ground.fluids) {
    if (f.kind === "water") flags |= MCNK_FLAG_LIQUID_WATER;
    else if (f.kind === "ocean") flags |= MCNK_FLAG_LIQUID_OCEAN;
    else if (f.kind === "magma") flags |= MCNK_FLAG_LIQUID_MAGMA;
    else if (f.kind === "slime") flags |= MCNK_FLAG_LIQUID_SLIME;
  }

  // Standard Vanilla tile/chunk world origin constants (matches salmiak / wdl.sample())
  const TILE_SIZE = 533.33333;
  const CHUNK_SIZE = TILE_SIZE / 16;
  const ORIGIN = 32 * TILE_SIZE;
  const posX = ORIGIN - tileY * TILE_SIZE - cy * CHUNK_SIZE;
  const posY = ORIGIN - tileX * TILE_SIZE - cx * CHUNK_SIZE;
  const baseZ = ground.heights.length > 0 ? qToFloat(ground.heights[0]!) : 0;

  hdrDv.setUint32(0x00, flags, true);
  hdrDv.setUint32(0x04, cx, true);
  hdrDv.setUint32(0x08, cy, true);
  hdrDv.setUint32(
    0x0c,
    ground.textures.length === 0 ? 0 : Math.min(MCLY_MAX_LAYERS, ground.textures.length),
    true,
  );
  hdrDv.setUint32(0x34, ground.area >>> 0, true);
  hdrDv.setUint32(0x10, doodadRefs.length, true);
  hdrDv.setUint32(0x38, wmoRefs.length, true);
  hdrDv.setUint16(0x3c, ground.holes & 0xffff, true);
  hdrDv.setFloat32(0x68, posX, true);
  hdrDv.setFloat32(0x6c, posY, true);
  hdrDv.setFloat32(0x70, baseZ, true);

  const subs: RecordData[] = [];
  let subOrd = 0;

  // MCVT (145 f32 relative heights)
  const mcvt = new Uint8Array(MCVT_SIZE);
  const mcvtDv = new DataView(mcvt.buffer, mcvt.byteOffset, MCVT_SIZE);
  for (let i = 0; i < MCVT_COUNT; i++) {
    const h = i < ground.heights.length ? qToFloat(ground.heights[i]!) - baseZ : 0;
    mcvtDv.setFloat32(i * 4, h, true);
  }
  subs.push({
    tag: "MCVT",
    key: `${rootKey}/${subOrd++}`,
    fields: { count: MCVT_COUNT },
    payload: mcvt,
  });

  // MCNR (145 i8 triples + 13 byte pad)
  const mcnr = new Uint8Array(MCNR_PADDED_SIZE);
  for (let i = 0; i < MCVT_COUNT; i++) {
    const n: V | undefined = ground.normals[i];
    const nx = n !== undefined ? Math.max(-127, Math.min(127, Math.round(qToFloat(n[0]) * 127))) : 0;
    const ny = n !== undefined ? Math.max(-127, Math.min(127, Math.round(qToFloat(n[1]) * 127))) : 0;
    const nz = n !== undefined ? Math.max(-127, Math.min(127, Math.round(qToFloat(n[2]) * 127))) : 127;
    mcnr[i * 3 + 0] = nx & 0xff;
    mcnr[i * 3 + 1] = ny & 0xff;
    mcnr[i * 3 + 2] = nz & 0xff;
  }
  subs.push({
    tag: "MCNR",
    key: `${rootKey}/${subOrd++}`,
    fields: { declaredSize: MCNR_DATA_SIZE, physicalSize: MCNR_PADDED_SIZE, padBytes: MCNR_PAD_SIZE },
    payload: mcnr,
  });

  // MCLY + MCAL (default synthetic Vanilla packed alpha mode)
  if (ground.textures.length > 0) {
    const layerCount = Math.min(MCLY_MAX_LAYERS, ground.textures.length);
    const mcly = new Uint8Array(layerCount * MCLY_ENTRY_SIZE);
    const mclyDv = new DataView(mcly.buffer, mcly.byteOffset, mcly.byteLength);
    const alphaParts: Bytes[] = [];
    let alphaCursor = 0;

    for (let l = 0; l < layerCount; l++) {
      const texPath = ground.textures[l]!.replace(/\//g, "\\");
      const texId = texIndexMap.get(texPath) ?? 0;
      let lFlags = 0;
      let ofsAlpha = 0;
      if (l > 0) {
        const rawAlpha = ground.alpha[l - 1];
        if (rawAlpha !== undefined) {
          lFlags = MCLY_FLAG_USE_ALPHA;
          ofsAlpha = alphaCursor;
          const packed =
            rawAlpha.byteLength === MCAL_PACKED_SIZE
              ? copyBytes(rawAlpha)
              : encodeAlphaPacked(rawAlpha);
          alphaParts.push(packed);
          alphaCursor += packed.byteLength;
        }
      }
      mclyDv.setUint32(l * MCLY_ENTRY_SIZE + 0x00, texId, true);
      mclyDv.setUint32(l * MCLY_ENTRY_SIZE + 0x04, lFlags, true);
      mclyDv.setUint32(l * MCLY_ENTRY_SIZE + 0x08, ofsAlpha, true);
      mclyDv.setUint32(l * MCLY_ENTRY_SIZE + 0x0c, 0, true);
    }

    subs.push({
      tag: "MCLY",
      key: `${rootKey}/${subOrd++}`,
      fields: { count: layerCount },
      payload: mcly,
    });

    if (alphaParts.length > 0) {
      // 4-bit packed 2048-byte MCAL requires do_not_fix_alpha_map (0x8000) in WoW 1.12.1.
      flags |= MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP;
      hdrDv.setUint32(0x00, flags, true);
      subs.push({
        tag: "MCAL",
        key: `${rootKey}/${subOrd++}`,
        fields: { size: alphaCursor },
        payload: concatBytes(alphaParts),
      });
    }
  }

  const refs = [...doodadRefs, ...wmoRefs];
  const refPayload = new Uint8Array(refs.length * 4);
  const refView = new DataView(refPayload.buffer);
  refs.forEach((value, index) => refView.setUint32(index * 4, value, true));
  subs.push({
    tag: "MCRF",
    key: `${rootKey}/${subOrd++}`,
    fields: { count: refs.length },
    payload: refPayload,
  });

  // MCLQ (ordered strictly by MCNK liquid flag order)
  if (ground.fluids.length > 0) {
    const ordered = [...ground.fluids].sort((a, b) => {
      const ia = LIQUID_FLAG_ORDER.findIndex((o) => o.kind === a.kind);
      const ib = LIQUID_FLAG_ORDER.findIndex((o) => o.kind === b.kind);
      return ia - ib;
    });
    const mclqParts: Bytes[] = ordered.map((f) => encodeFluidLayer(f));
    const mclqPayload = concatBytes(mclqParts);
    subs.push({
      tag: "MCLQ",
      key: `${rootKey}/${subOrd++}`,
      fields: {
        declaredSize: mclqPayload.byteLength,
        physicalSize: mclqPayload.byteLength,
        zeroInnerSize: false,
        layerCount: ordered.length,
      },
      payload: mclqPayload,
    });
  }

  return {
    header: {
      tag: "MCNK",
      key: rootKey,
      fields: parseMcnkFields(hdr),
      payload: hdr,
    },
    subs,
  };
}

type WorldBounds = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
};

function entityWorldBounds(entity: Scene["entities"][number]): WorldBounds {
  const { min, max } = entity.bounds;
  const [e, n, z] = entity.pose.anchor.map(qToFloat) as [number, number, number];
  const radians = qToFloat(entity.pose.yaw) * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const scale = entity.kind === "wmo" ? 1 : qToFloat(entity.pose.scale);
  const bounds = {
    minX: Infinity, minY: Infinity, minZ: z + qToFloat(min[2]) * scale,
    maxX: -Infinity, maxY: -Infinity, maxZ: z + qToFloat(max[2]) * scale,
  };
  for (const x of [qToFloat(min[0]) * scale, qToFloat(max[0]) * scale]) {
    for (const y of [qToFloat(min[1]) * scale, qToFloat(max[1]) * scale]) {
      // The placement origin is canonical east/north. Model offsets follow the
      // ADT model axes, which are mirrored relative to world X/Y.
      const wx = n - x * cosine + y * sine;
      const wy = -e - x * sine - y * cosine;
      bounds.minX = Math.min(bounds.minX, wx);
      bounds.minY = Math.min(bounds.minY, wy);
      bounds.maxX = Math.max(bounds.maxX, wx);
      bounds.maxY = Math.max(bounds.maxY, wy);
    }
  }
  return bounds;
}

function intersectsGround(bounds: WorldBounds, x: number, y: number, size: number): boolean {
  return bounds.minX <= x && bounds.maxX >= x - size &&
    bounds.minY <= y && bounds.maxY >= y - size;
}

export function fromScene(scene: Scene, tile: Tile, _s: Spec): Model {
  const [tileX, tileY] = tile;
  const terrain = scene.terrain.find((t) => t.tile[0] === tileX && t.tile[1] === tileY);
  if (terrain === undefined) {
    throw adtError(
      "ADT_TERRAIN_MISSING",
      `Scene does not contain terrain data for tile [${tileX}, ${tileY}].`,
    );
  }
  if (terrain.chunks.length !== MCNK_COUNT) {
    throw adtError(
      "ADT_TERRAIN_CHUNK_COUNT",
      `Terrain tile [${tileX}, ${tileY}] must contain ${MCNK_COUNT} chunks, got ${terrain.chunks.length}.`,
    );
  }

  // Gather unique texture paths in stable order, normalized to Windows backslashes for MTEX.
  const texList: string[] = [];
  const texIndexMap = new Map<string, number>();
  for (const ch of terrain.chunks) {
    for (const tex of ch.textures) {
      const winTex = tex.replace(/\//g, "\\");
      if (!texIndexMap.has(winTex)) {
        texIndexMap.set(winTex, texList.length);
        texList.push(winTex);
      }
    }
  }

  const mtexPool = encodeStringPool(texList);
  const mverPayload = new Uint8Array(4);
  new DataView(mverPayload.buffer).setUint32(0, ADT_VERSION, true);

  const records: RecordData[] = [
    { tag: "MVER", key: "0", fields: { version: ADT_VERSION }, payload: mverPayload },
    { tag: "MHDR", key: "1", fields: { flags: 0 }, payload: new Uint8Array(MHDR_PAYLOAD_SIZE) },
    { tag: "MCIN", key: "2", fields: { count: MCNK_COUNT }, payload: new Uint8Array(MCIN_PAYLOAD_SIZE) },
  ];

  const TILE_SIZE_MDDF = 533.33333;
  const ORIGIN_MDDF = 32 * TILE_SIZE_MDDF;
  const doodadList: string[] = [];
  const doodadIndexMap = new Map<string, number>();
  const wmoPaths: string[] = [];
  const wmoIndexMap = new Map<string, number>();
  const wmoEntries: { readonly pathIndex: number; readonly uniqueId: number; readonly entity: Scene["entities"][number]; readonly bounds: WorldBounds }[] = [];
  const mddfEntries: {
    mmidEntry: number;
    uniqueId: number;
    x: number;
    y: number;
    z: number;
    rotY: number;
    scale: number;
    bounds: WorldBounds;
  }[] = [];

  for (const [index, ent] of scene.entities.entries()) {
    const rawPath = scene.sources.get(ent.id);
    if (!rawPath) continue;
    const isDoodad = ent.kind === "m2" && /\.(m2|mdx)$/i.test(rawPath);
    const isWmo = ent.kind === "wmo" && /\.wmo$/i.test(rawPath);
    if (!isDoodad && !isWmo) continue;
    const bounds = entityWorldBounds(ent);
    if (!intersectsGround(bounds, ORIGIN_MDDF - tileY * TILE_SIZE_MDDF, ORIGIN_MDDF - tileX * TILE_SIZE_MDDF, TILE_SIZE_MDDF)) continue;
    const winPath = rawPath.replace(/\//g, "\\");
    if (isWmo) {
      let pathIndex = wmoIndexMap.get(winPath);
      if (pathIndex === undefined) {
        pathIndex = wmoPaths.length;
        wmoPaths.push(winPath);
        wmoIndexMap.set(winPath, pathIndex);
      }
      wmoEntries.push({ pathIndex, uniqueId: index + 1, entity: ent, bounds });
      continue;
    }
    let mmidIdx = doodadIndexMap.get(winPath);
    if (mmidIdx === undefined) {
      mmidIdx = doodadList.length;
      doodadIndexMap.set(winPath, mmidIdx);
      doodadList.push(winPath);
    }
    const e = qToFloat(ent.pose.anchor[0]);
    const n = qToFloat(ent.pose.anchor[1]);
    const z = qToFloat(ent.pose.anchor[2]);
    const yawDeg = qToFloat(ent.pose.yaw);
    const scaleF = qToFloat(ent.pose.scale);
    const scaleU16 = Math.max(1, Math.min(65535, Math.round(scaleF * 1024)));
    mddfEntries.push({
      mmidEntry: mmidIdx,
      uniqueId: index + 1,
      x: ORIGIN_MDDF + e,
      y: z,
      z: ORIGIN_MDDF - n,
      rotY: yawDeg,
      scale: scaleU16,
      bounds,
    });
  }

  let rootOrd = 3;
  if (texList.length > 0) {
    records.push({
      tag: "MTEX",
      key: String(rootOrd++),
      fields: { count: texList.length, strings: texList },
      payload: mtexPool.data,
    });
  }

  if (doodadList.length > 0 && mddfEntries.length > 0) {
    const mmdxPool = encodeStringPool(doodadList);
    const mmidPayload = new Uint8Array(mmdxPool.offsets.length * 4);
    const mmidDv = new DataView(mmidPayload.buffer);
    for (let i = 0; i < mmdxPool.offsets.length; i++) {
      mmidDv.setUint32(i * 4, mmdxPool.offsets[i]!, true);
    }
    const mddfPayload = new Uint8Array(mddfEntries.length * MDDF_ENTRY_SIZE);
    const mddfDv = new DataView(mddfPayload.buffer);
    for (let i = 0; i < mddfEntries.length; i++) {
      const d = mddfEntries[i]!;
      const base = i * MDDF_ENTRY_SIZE;
      mddfDv.setUint32(base + 0x00, d.mmidEntry, true);
      mddfDv.setUint32(base + 0x04, d.uniqueId, true);
      mddfDv.setFloat32(base + 0x08, d.x, true);
      mddfDv.setFloat32(base + 0x0c, d.y, true);
      mddfDv.setFloat32(base + 0x10, d.z, true);
      mddfDv.setFloat32(base + 0x14, 0, true);
      mddfDv.setFloat32(base + 0x18, d.rotY, true);
      mddfDv.setFloat32(base + 0x1c, 0, true);
      mddfDv.setUint16(base + 0x20, d.scale, true);
      mddfDv.setUint16(base + 0x22, 0, true);
    }
    records.push({
      tag: "MMDX",
      key: String(rootOrd++),
      fields: { count: doodadList.length, strings: doodadList },
      payload: mmdxPool.data,
    });
    records.push({
      tag: "MMID",
      key: String(rootOrd++),
      fields: { count: mmdxPool.offsets.length },
      payload: mmidPayload,
    });
    records.push({
      tag: "MDDF",
      key: String(rootOrd++),
      fields: { count: mddfEntries.length },
      payload: mddfPayload,
    });
  }

  if (wmoEntries.length > 0) {
    const pool = encodeStringPool(wmoPaths);
    const offsets = new Uint8Array(pool.offsets.length * 4);
    const offsetView = new DataView(offsets.buffer);
    pool.offsets.forEach((offset, index) => offsetView.setUint32(index * 4, offset, true));
    const placements = new Uint8Array(wmoEntries.length * MODF_ENTRY_SIZE);
    const placementView = new DataView(placements.buffer);
    for (const [index, { pathIndex, uniqueId, entity, bounds }] of wmoEntries.entries()) {
      const base = index * MODF_ENTRY_SIZE;
      const [e, n, z] = entity.pose.anchor.map(qToFloat) as [number, number, number];
      placementView.setUint32(base, pathIndex, true);
      placementView.setUint32(base + 4, uniqueId, true);
      const position = [ORIGIN_MDDF + e, z, ORIGIN_MDDF - n];
      const rotation = [0, qToFloat(entity.pose.yaw), 0];
      const minimum = [ORIGIN_MDDF - bounds.maxY, bounds.minZ, ORIGIN_MDDF - bounds.maxX];
      const maximum = [ORIGIN_MDDF - bounds.minY, bounds.maxZ, ORIGIN_MDDF - bounds.minX];
      [...position, ...rotation, ...minimum, ...maximum].forEach((value, component) =>
        placementView.setFloat32(base + 8 + component * 4, value, true));
    }
    records.push(
      { tag: "MWMO", key: String(rootOrd++), fields: { count: wmoPaths.length, strings: wmoPaths }, payload: pool.data },
      { tag: "MWID", key: String(rootOrd++), fields: { count: pool.offsets.length }, payload: offsets },
      { tag: "MODF", key: String(rootOrd++), fields: { count: wmoEntries.length }, payload: placements },
    );
  }

  const chunkSize = TILE_SIZE_MDDF / 16;
  for (let cy = 0; cy < 16; cy++) {
    for (let cx = 0; cx < 16; cx++) {
      const idx = cy * 16 + cx;
      const ground = terrain.chunks[idx]!;
      const rootKey = String(rootOrd++);
      const x = ORIGIN_MDDF - tileY * TILE_SIZE_MDDF - cy * chunkSize;
      const y = ORIGIN_MDDF - tileX * TILE_SIZE_MDDF - cx * chunkSize;
      const doodadRefs = [...mddfEntries.keys()].filter((index) => intersectsGround(mddfEntries[index]!.bounds, x, y, chunkSize));
      const wmoRefs = [...wmoEntries.keys()].filter((index) => intersectsGround(wmoEntries[index]!.bounds, x, y, chunkSize));
      const encoded = encodeGroundSubchunks(ground, tileX, tileY, cx, cy, rootKey, texIndexMap, doodadRefs, wmoRefs);
      records.push(encoded.header);
      for (const sub of encoded.subs) {
        records.push(sub);
      }
    }
  }

  const dependencies: Path[] = [];
  for (const tex of texList) {
    const p = toSafeMemberPath(tex);
    if (p !== null) dependencies.push(p);
  }
  for (const model of [...doodadList, ...wmoPaths]) {
    const p = toSafeMemberPath(model);
    if (p !== null) dependencies.push(p);
  }

  return {
    family: "adt",
    version: String(ADT_VERSION),
    records,
    spans: [],
    dependencies,
    bounds: null,
    faces: [],
    original: null,
  };
}

export { decodeAlphaPacked, decodeAlphaRle, encodeAlphaPacked, encodeAlphaRle };
