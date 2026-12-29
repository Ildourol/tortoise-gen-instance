import { createHash } from "node:crypto";
import { checkedSize, view } from "../../core/binary.ts";
import { HmdError } from "../../core/errors.ts";
import type {
  Bytes,
  Edit,
  FileData,
  Finding,
  ImageData,
  Layout,
  Length,
  Model,
  Offset,
  RecordData,
  Span,
  Spec,
} from "../../core/types.ts";

const BLP2_HEADER_SIZE = 148;
const BLP2_PALETTE_SIZE = 1024;
const BLP2_DATA_START = BLP2_HEADER_SIZE + BLP2_PALETTE_SIZE;
const BLP2_MAX_MIPS = 16;
const BLP2_OFFSETS_POS = 20;
const BLP2_SIZES_POS = 84;
const BLP2_MAX_DIM = 4096;

const textDecoder = new TextDecoder("utf-8", { fatal: true });
const textEncoder = new TextEncoder();

function fail(code: string, message: string, expected: string | number | null, observed: string | number | null, exit: 2 | 6 = 2): never {
  throw new HmdError({
    exit,
    code,
    stage: "blp",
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

function mipDim(base: number, level: number): number {
  return Math.max(1, base >> level);
}

function expectedMipSize(
  encoding: number,
  alphaDepth: number,
  alphaEncoding: number,
  width: number,
  height: number,
): number {
  const pixels = width * height;
  if (encoding === 1) {
    if (alphaDepth === 8) return pixels + pixels;
    if (alphaDepth === 4) return pixels + Math.ceil(pixels / 2);
    if (alphaDepth === 1) return pixels + Math.ceil(pixels / 8);
    return pixels;
  }
  if (encoding === 2) {
    const blocks = Math.ceil(width / 4) * Math.ceil(height / 4);
    const blockSize = alphaEncoding === 7 || (alphaEncoding === 1 && alphaDepth > 1) ? 16 : 8;
    return blocks * blockSize;
  }
  if (encoding === 3) {
    return pixels * 4;
  }
  return 0;
}

function dxtFormat(alphaDepth: number, alphaEncoding: number): 1 | 3 | 5 {
  if (alphaEncoding === 7) return 5;
  if (alphaEncoding === 1 && alphaDepth > 1) return 3;
  return 1;
}

function checkMagic(b: Bytes): void {
  if (b.byteLength < BLP2_HEADER_SIZE) {
    fail("BLP_TRUNCATED_HEADER", "BLP2 buffer is shorter than 148-byte header.", BLP2_HEADER_SIZE, b.byteLength);
  }
  if (b[0] !== 0x42 || b[1] !== 0x4c || b[2] !== 0x50 || b[3] !== 0x32) {
    fail("BLP_INVALID_MAGIC", "Expected BLP2 magic header.", "BLP2", `${b[0]},${b[1]},${b[2]},${b[3]}`);
  }
}

export function read(b: Bytes, s: Spec): Model {
  checkMagic(b);
  const dv = view(b, 0, BLP2_HEADER_SIZE);
  const type = dv.getUint32(4, true);
  if (type !== 1) {
    fail("BLP_UNSUPPORTED_TYPE", `Unsupported BLP2 type ${type} (expected 1).`, 1, type);
  }
  const encoding = b[8]!;
  if (encoding !== 1 && encoding !== 2 && encoding !== 3) {
    fail("BLP_UNSUPPORTED_ENCODING", `Unsupported BLP2 encoding ${encoding}.`, "1|2|3", encoding);
  }
  const alphaDepth = b[9]!;
  const alphaEncoding = b[10]!;
  const hasMips = b[11]!;
  const width = dv.getUint32(12, true);
  const height = dv.getUint32(16, true);
  if (width === 0 || height === 0 || width > BLP2_MAX_DIM || height > BLP2_MAX_DIM) {
    fail("BLP_INVALID_DIMENSIONS", `BLP2 dimensions ${width}x${height} out of range 1..${BLP2_MAX_DIM}.`, `1..${BLP2_MAX_DIM}`, `${width}x${height}`);
  }
  if (width * height > s.ctx.limits.pixels) {
    fail("BLP_PIXEL_LIMIT", `BLP2 pixel count ${width * height} exceeds limit ${s.ctx.limits.pixels}.`, s.ctx.limits.pixels, width * height, 6);
  }

  const records: RecordData[] = [];
  const spans: Span[] = [];
  let mipCount = 0;

  // Placeholder header span; updated after counting mips
  spans.push({
    tag: "HEADER",
    start: 0 as Offset,
    size: BLP2_HEADER_SIZE as Length,
    parent: null,
  });

  const paletteBytes =
    b.byteLength >= BLP2_DATA_START
      ? copyBytes(b.subarray(BLP2_HEADER_SIZE, BLP2_DATA_START))
      : new Uint8Array(BLP2_PALETTE_SIZE);

  if (encoding === 1 && b.byteLength < BLP2_DATA_START) {
    fail("BLP_TRUNCATED_PALETTE", "Palettized BLP2 missing 1024-byte palette.", BLP2_DATA_START, b.byteLength);
  }

  spans.push({
    tag: "PALETTE",
    start: BLP2_HEADER_SIZE as Offset,
    size: BLP2_PALETTE_SIZE as Length,
    parent: 0,
  });

  const mipRecords: RecordData[] = [];
  for (let i = 0; i < BLP2_MAX_MIPS; i++) {
    const offset = dv.getUint32(BLP2_OFFSETS_POS + i * 4, true);
    const size = dv.getUint32(BLP2_SIZES_POS + i * 4, true);
    if (offset === 0 && size === 0) continue;
    if (offset < BLP2_HEADER_SIZE || size === 0) {
      fail("BLP_INVALID_MIP_SPAN", `Invalid mip ${i} offset=${offset} size=${size}.`, "offset>=148,size>0", `${offset}:${size}`);
    }
    if (encoding === 1 && offset < BLP2_DATA_START) {
      fail("BLP_INVALID_MIP_SPAN", `Palettized mip ${i} offset ${offset} overlaps reserved palette region [148, 1172).`, "offset>=1172", offset);
    }
    if (BigInt(offset) + BigInt(size) > BigInt(b.byteLength)) {
      fail("BLP_TRUNCATED_MIP", `Mip ${i} exceeds buffer length.`, b.byteLength, offset + size);
    }
    const mw = mipDim(width, i);
    const mh = mipDim(height, i);
    mipRecords.push({
      tag: "MIP",
      key: `2/${i}`,
      fields: { level: i, width: mw, height: mh, offset, size },
      payload: copyBytes(b.subarray(offset, offset + size)),
    });
    spans.push({
      tag: "MIP",
      start: offset as Offset,
      size: size as Length,
      parent: 0,
    });
    mipCount++;
  }

  records.push({
    tag: "HEADER",
    key: "0",
    fields: {
      magic: "BLP2",
      type,
      encoding,
      alphaDepth,
      alphaEncoding,
      hasMips,
      width,
      height,
      mipCount,
    },
    payload: copyBytes(b.subarray(0, BLP2_HEADER_SIZE)),
  });
  records.push({
    tag: "PALETTE",
    key: "1",
    fields: { entries: 256 },
    payload: paletteBytes,
  });
  for (const mr of mipRecords) {
    records.push(mr);
  }

  return {
    family: "blp",
    version: "2",
    records,
    spans,
    dependencies: [],
    bounds: null,
    faces: [],
    original: copyBytes(b),
  };
}

export function validate(m: Model, s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "blp") {
    findings.push({
      code: "BLP_WRONG_FAMILY",
      severity: "error",
      phase: "structure",
      message: `Expected family "blp", got "${m.family}".`,
    });
    return findings;
  }

  const header = m.records.find((r) => r.tag === "HEADER");
  if (!header) {
    findings.push({
      code: "BLP_MISSING_HEADER",
      severity: "error",
      phase: "structure",
      message: "BLP2 model is missing HEADER record.",
    });
    return findings;
  }

  const encoding = Number(header.fields["encoding"]);
  const alphaDepth = Number(header.fields["alphaDepth"]);
  const alphaEncoding = Number(header.fields["alphaEncoding"]);
  const hasMips = Number(header.fields["hasMips"]);
  const width = Number(header.fields["width"]);
  const height = Number(header.fields["height"]);

  if (encoding !== 1 && encoding !== 2 && encoding !== 3) {
    findings.push({
      code: "BLP_UNSUPPORTED_ENCODING",
      severity: "error",
      phase: "structure",
      message: `Unsupported BLP2 encoding: ${encoding}.`,
    });
  }
  if (alphaDepth !== 0 && alphaDepth !== 1 && alphaDepth !== 4 && alphaDepth !== 8) {
    findings.push({
      code: "BLP_INVALID_ALPHA_DEPTH",
      severity: "error",
      phase: "structure",
      message: `Invalid BLP2 alpha depth: ${alphaDepth}.`,
    });
  }
  if (encoding === 2 && alphaEncoding !== 0 && alphaEncoding !== 1 && alphaEncoding !== 7) {
    findings.push({
      code: "BLP_INVALID_ALPHA_ENCODING",
      severity: "error",
      phase: "structure",
      message: `Invalid DXT alpha encoding: ${alphaEncoding}.`,
    });
  }
  if (encoding === 1 && alphaEncoding !== 0 && alphaEncoding !== 1 && alphaEncoding !== 7 && alphaEncoding !== 8) {
    findings.push({
      code: "BLP_INVALID_ALPHA_ENCODING",
      severity: "error",
      phase: "structure",
      message: `Invalid palettized alpha encoding: ${alphaEncoding}.`,
    });
  }
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > BLP2_MAX_DIM || height > BLP2_MAX_DIM) {
    findings.push({
      code: "BLP_INVALID_DIMENSIONS",
      severity: "error",
      phase: "structure",
      message: `Invalid BLP2 dimensions: ${width}x${height}.`,
    });
    return findings;
  }
  if (width * height > s.ctx.limits.pixels) {
    findings.push({
      code: "BLP_PIXEL_LIMIT",
      severity: "error",
      phase: "structure",
      message: `BLP2 pixel count ${width * height} exceeds limit ${s.ctx.limits.pixels}.`,
    });
  }

  const palette = m.records.find((r) => r.tag === "PALETTE");
  if (encoding === 1 && (!palette || palette.payload.byteLength !== BLP2_PALETTE_SIZE)) {
    findings.push({
      code: "BLP_INVALID_PALETTE",
      severity: "error",
      phase: "structure",
      message: "Palettized BLP2 requires a 1024-byte PALETTE record.",
    });
  }

  const mips = m.records.filter((r) => r.tag === "MIP");
  if (mips.length === 0) {
    findings.push({
      code: "BLP_MISSING_MIP0",
      severity: "error",
      phase: "structure",
      message: "BLP2 model has no mip levels.",
    });
    return findings;
  }

  const seenLevels = new Set<number>();
  for (const mip of mips) {
    const level = Number(mip.fields["level"]);
    if (!Number.isSafeInteger(level) || level < 0 || level >= BLP2_MAX_MIPS) {
      findings.push({
        code: "BLP_INVALID_MIP_LEVEL",
        severity: "error",
        phase: "structure",
        message: `Invalid mip level: ${level}.`,
      });
      continue;
    }
    if (seenLevels.has(level)) {
      findings.push({
        code: "BLP_DUPLICATE_MIP",
        severity: "error",
        phase: "structure",
        message: `Duplicate mip level: ${level}.`,
      });
      continue;
    }
    seenLevels.add(level);

    const mw = mipDim(width, level);
    const mh = mipDim(height, level);
    const expected = expectedMipSize(encoding, alphaDepth, alphaEncoding, mw, mh);
    if (expected > 0 && mip.payload.byteLength < expected) {
      findings.push({
        code: "BLP_MIP_TOO_SMALL",
        severity: "error",
        phase: "structure",
        message: `Mip ${level} (${mw}x${mh}) payload ${mip.payload.byteLength} < expected ${expected} bytes.`,
      });
    }
  }

  if (!seenLevels.has(0)) {
    findings.push({
      code: "BLP_MISSING_MIP0",
      severity: "error",
      phase: "structure",
      message: "BLP2 model is missing mip level 0.",
    });
  }

  if (hasMips === 0 && mips.length > 1) {
    findings.push({
      code: "BLP_UNEXPECTED_MIPS",
      severity: "warning",
      phase: "structure",
      message: `BLP2 header hasMips=0 but contains ${mips.length} mip records.`,
    });
  }

  return findings;
}

export function planLayout(m: Model, s: Spec): Layout {
  const findings = validate(m, s);
  const firstError = findings.find((f) => f.severity === "error");
  if (firstError) {
    fail(firstError.code, firstError.message, "valid BLP2 model", firstError.code);
  }

  const mips = m.records
    .filter((r) => r.tag === "MIP")
    .sort((a, b) => Number(a.fields["level"]) - Number(b.fields["level"]));

  const spans: Span[] = [
    {
      tag: "HEADER",
      start: 0 as Offset,
      size: BLP2_HEADER_SIZE as Length,
      parent: null,
    },
    {
      tag: "PALETTE",
      start: BLP2_HEADER_SIZE as Offset,
      size: BLP2_PALETTE_SIZE as Length,
      parent: 0,
    },
  ];

  let cursor = BLP2_DATA_START;
  for (const mip of mips) {
    const size = mip.payload.byteLength;
    const end = BigInt(cursor) + BigInt(size);
    if (end > BigInt(s.ctx.limits.memberBytes)) {
      fail("BLP_SIZE_LIMIT", "Planned BLP2 layout exceeds memberBytes limit.", s.ctx.limits.memberBytes, end.toString(), 6);
    }
    spans.push({
      tag: "MIP",
      start: cursor as Offset,
      size: size as Length,
      parent: 0,
    });
    cursor = Number(end);
  }

  return {
    size: cursor as Length,
    spans,
    model: m,
  };
}

export function write(l: Layout, s: Spec): Bytes {
  const header = l.model.records.find((r) => r.tag === "HEADER");
  if (!header || header.payload.byteLength < BLP2_HEADER_SIZE) {
    fail("BLP_MISSING_HEADER", "Layout model missing 148-byte HEADER.", BLP2_HEADER_SIZE, header?.payload.byteLength ?? 0);
  }
  const palette = l.model.records.find((r) => r.tag === "PALETTE");
  const mips = l.model.records
    .filter((r) => r.tag === "MIP")
    .sort((a, b) => Number(a.fields["level"]) - Number(b.fields["level"]));

  checkedSize(l.size, 1, s.ctx.limits.memberBytes);
  const out = new Uint8Array(l.size);
  out.set(header.payload.subarray(0, BLP2_HEADER_SIZE), 0);

  if (palette) {
    out.set(palette.payload.subarray(0, BLP2_PALETTE_SIZE), BLP2_HEADER_SIZE);
  }

  const dv = view(out, 0, BLP2_HEADER_SIZE);
  // Zero mip table before populating
  for (let i = 0; i < BLP2_MAX_MIPS; i++) {
    dv.setUint32(BLP2_OFFSETS_POS + i * 4, 0, true);
    dv.setUint32(BLP2_SIZES_POS + i * 4, 0, true);
  }
  out[11] = mips.length > 1 ? 1 : Number(header.fields["hasMips"] ?? 0);

  let spanIndex = 2;
  for (const mip of mips) {
    const level = Number(mip.fields["level"]);
    const span = l.spans[spanIndex++];
    if (!span) {
      fail("BLP_LAYOUT_MISMATCH", `Missing span for mip level ${level}.`, spanIndex, l.spans.length);
    }
    out.set(mip.payload, span.start);
    dv.setUint32(BLP2_OFFSETS_POS + level * 4, span.start, true);
    dv.setUint32(BLP2_SIZES_POS + level * 4, span.size, true);
  }

  return out;
}

export function rebuild(b: Bytes, e: readonly Edit[], s: Spec): Bytes {
  const model = read(b, s);
  const next: RecordData[] = [...model.records];

  for (const edit of e) {
    if (edit.op === "remove") {
      const idx = next.findIndex((r) => r.tag === edit.tag && r.key === edit.key);
      if (idx >= 0) next.splice(idx, 1);
    } else if (edit.op === "replace") {
      const idx = next.findIndex((r) => r.tag === edit.record.tag && r.key === edit.record.key);
      if (idx < 0) {
        fail("BLP_EDIT_TARGET_MISSING", `Cannot replace missing record ${edit.record.tag}:${edit.record.key}.`, "existing record", `${edit.record.tag}:${edit.record.key}`);
      }
      next[idx] = edit.record;
    } else {
      const exists = next.findIndex((r) => r.tag === edit.record.tag && r.key === edit.record.key);
      if (exists >= 0) {
        fail("BLP_EDIT_DUPLICATE", `Cannot insert duplicate record ${edit.record.tag}:${edit.record.key}.`, "unique key", `${edit.record.tag}:${edit.record.key}`);
      }
      next.push(edit.record);
    }
  }

  const updated: Model = {
    ...model,
    records: next,
  };
  return write(planLayout(updated, s), s);
}

// ── DXT / BLP2 codecs ────────────────────────────────────────────────────────

function unpack565(c: number): [number, number, number] {
  const r = (c >> 11) & 0x1f;
  const g = (c >> 5) & 0x3f;
  const b = c & 0x1f;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

function to565(r: number, g: number, b: number): number {
  const r5 = Math.round((r * 31) / 255) & 0x1f;
  const g6 = Math.round((g * 63) / 255) & 0x3f;
  const b5 = Math.round((b * 31) / 255) & 0x1f;
  return ((r5 << 11) | (g6 << 5) | b5) >>> 0;
}

function paletteAlpha(src: Bytes, pixels: number, i: number, depth: number): number {
  if (depth === 8) return src[pixels + i] ?? 255;
  if (depth === 4) return (((src[pixels + (i >> 1)] ?? 255) >> ((i & 1) * 4)) & 0x0f) * 17;
  if (depth === 1) return ((src[pixels + (i >> 3)] ?? 255) >> (i & 7)) & 1 ? 255 : 0;
  return 255;
}

function decodeDxt(src: Bytes, width: number, height: number, format: 1 | 3 | 5, hasAlpha: boolean, out: Bytes): void {
  const dv = view(src, 0, src.byteLength);
  const blockSize = format === 1 ? 8 : 16;
  const colors = new Uint8Array(16);
  const alphas = new Uint8Array(8);
  let pos = 0;

  for (let by = 0; by < height; by += 4) {
    for (let bx = 0; bx < width; bx += 4) {
      if (pos + blockSize > src.byteLength) return;
      const colorPos = format === 1 ? pos : pos + 8;
      const c0 = dv.getUint16(colorPos, true);
      const c1 = dv.getUint16(colorPos + 2, true);
      const [r0, g0, b0] = unpack565(c0);
      const [r1, g1, b1] = unpack565(c1);
      colors[0] = r0;
      colors[1] = g0;
      colors[2] = b0;
      colors[3] = 255;
      colors[4] = r1;
      colors[5] = g1;
      colors[6] = b1;
      colors[7] = 255;
      if (c0 > c1 || format !== 1) {
        colors[8] = Math.trunc((2 * r0 + r1) / 3);
        colors[9] = Math.trunc((2 * g0 + g1) / 3);
        colors[10] = Math.trunc((2 * b0 + b1) / 3);
        colors[11] = 255;
        colors[12] = Math.trunc((r0 + 2 * r1) / 3);
        colors[13] = Math.trunc((g0 + 2 * g1) / 3);
        colors[14] = Math.trunc((b0 + 2 * b1) / 3);
        colors[15] = 255;
      } else {
        colors[8] = Math.trunc((r0 + r1) / 2);
        colors[9] = Math.trunc((g0 + g1) / 2);
        colors[10] = Math.trunc((b0 + b1) / 2);
        colors[11] = 255;
        colors[12] = 0;
        colors[13] = 0;
        colors[14] = 0;
        colors[15] = hasAlpha ? 0 : 255;
      }
      if (format === 5) {
        const a0 = src[pos]!;
        const a1 = src[pos + 1]!;
        alphas[0] = a0;
        alphas[1] = a1;
        if (a0 > a1) {
          for (let k = 1; k < 7; k++) {
            alphas[k + 1] = Math.trunc(((7 - k) * a0 + k * a1) / 7);
          }
        } else {
          for (let k = 1; k < 5; k++) {
            alphas[k + 1] = Math.trunc(((5 - k) * a0 + k * a1) / 5);
          }
          alphas[6] = 0;
          alphas[7] = 255;
        }
      }
      const bits = dv.getUint32(colorPos + 4, true);
      for (let py = 0; py < 4; py++) {
        for (let px = 0; px < 4; px++) {
          const x = bx + px;
          const y = by + py;
          if (x >= width || y >= height) continue;
          const i = py * 4 + px;
          const c = ((bits >>> (i * 2)) & 3) * 4;
          const o = (y * width + x) * 4;
          out[o] = colors[c]!;
          out[o + 1] = colors[c + 1]!;
          out[o + 2] = colors[c + 2]!;
          if (format === 1) {
            out[o + 3] = colors[c + 3]!;
          } else if (format === 3) {
            out[o + 3] = (((src[pos + (i >> 1)]! >> ((i & 1) * 4)) & 0x0f) * 17);
          } else {
            const bit = i * 3;
            const byte = pos + 2 + (bit >> 3);
            const word = src[byte]! | ((src[byte + 1] ?? 0) << 8);
            out[o + 3] = alphas[(word >> (bit & 7)) & 7]!;
          }
        }
      }
      pos += blockSize;
    }
  }
}

export function decode(b: Bytes, s: Spec): ImageData {
  checkMagic(b);
  const dv = view(b, 0, BLP2_HEADER_SIZE);
  const type = dv.getUint32(4, true);
  if (type !== 1) {
    fail("BLP_UNSUPPORTED_TYPE", `Unsupported BLP2 type ${type}.`, 1, type);
  }
  const encoding = b[8]!;
  const alphaDepth = b[9]!;
  const alphaEncoding = b[10]!;
  const width = dv.getUint32(12, true);
  const height = dv.getUint32(16, true);
  if (width === 0 || height === 0 || width > BLP2_MAX_DIM || height > BLP2_MAX_DIM) {
    fail("BLP_INVALID_DIMENSIONS", `Invalid BLP2 dimensions ${width}x${height}.`, `1..${BLP2_MAX_DIM}`, `${width}x${height}`);
  }
  const pixels = checkedSize(width, height, s.ctx.limits.pixels);
  const offset = dv.getUint32(BLP2_OFFSETS_POS, true);
  const size = dv.getUint32(BLP2_SIZES_POS, true);
  if (offset < BLP2_HEADER_SIZE || size === 0 || BigInt(offset) + BigInt(size) > BigInt(b.byteLength)) {
    fail("BLP_INVALID_MIP0", `Mip 0 span invalid: offset=${offset} size=${size}.`, "in-bounds mip0", `${offset}:${size}`);
  }
  const needed = expectedMipSize(encoding, alphaDepth, alphaEncoding, width, height);
  if (needed > 0 && size < needed) {
    fail("BLP_MIP_TOO_SMALL", `Mip 0 size ${size} smaller than required ${needed}.`, needed, size);
  }

  const src = b.subarray(offset, offset + size);
  const out = new Uint8Array(pixels * 4);

  if (encoding === 1) {
    if (b.byteLength < BLP2_DATA_START) {
      fail("BLP_TRUNCATED_PALETTE", "Missing 1024-byte palette for palettized BLP2.", BLP2_DATA_START, b.byteLength);
    }
    for (let i = 0; i < pixels; i++) {
      const p = BLP2_HEADER_SIZE + src[i]! * 4;
      out[i * 4] = b[p + 2]!;
      out[i * 4 + 1] = b[p + 1]!;
      out[i * 4 + 2] = b[p]!;
      out[i * 4 + 3] = paletteAlpha(src, pixels, i, alphaDepth);
    }
  } else if (encoding === 2) {
    const fmt = dxtFormat(alphaDepth, alphaEncoding);
    decodeDxt(src, width, height, fmt, alphaDepth > 0, out);
  } else if (encoding === 3) {
    for (let i = 0; i < pixels; i++) {
      out[i * 4] = src[i * 4 + 2]!;
      out[i * 4 + 1] = src[i * 4 + 1]!;
      out[i * 4 + 2] = src[i * 4]!;
      out[i * 4 + 3] = alphaDepth > 0 ? src[i * 4 + 3]! : 255;
    }
  } else {
    fail("BLP_UNSUPPORTED_ENCODING", `Unsupported BLP2 encoding ${encoding}.`, "1|2|3", encoding);
  }

  return { width, height, rgba: out };
}

function encodeDxt1ColorBlock(px: Uint8Array, out: DataView, at: number, allowFourColorOnly: boolean): void {
  let best = 0;
  let spread = -1;
  for (let c = 0; c < 3; c++) {
    let lo = 255;
    let hi = 0;
    for (let p = 0; p < 16; p++) {
      const v = px[p * 3 + c]!;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi - lo > spread) {
      spread = hi - lo;
      best = c;
    }
  }
  let minP = 0;
  let maxP = 0;
  for (let p = 1; p < 16; p++) {
    if (px[p * 3 + best]! < px[minP * 3 + best]!) minP = p;
    if (px[p * 3 + best]! > px[maxP * 3 + best]!) maxP = p;
  }
  const inset = (a: number, b: number): number => Math.max(0, Math.min(255, a + (b - a) / 16));
  let c0 = to565(
    inset(px[maxP * 3]!, px[minP * 3]!),
    inset(px[maxP * 3 + 1]!, px[minP * 3 + 1]!),
    inset(px[maxP * 3 + 2]!, px[minP * 3 + 2]!),
  );
  let c1 = to565(
    inset(px[minP * 3]!, px[maxP * 3]!),
    inset(px[minP * 3 + 1]!, px[maxP * 3 + 1]!),
    inset(px[minP * 3 + 2]!, px[maxP * 3 + 2]!),
  );
  if (c0 < c1) {
    const tmp = c0;
    c0 = c1;
    c1 = tmp;
  }
  let indices = 0;
  if (c0 !== c1 || allowFourColorOnly) {
    const a = unpack565(c0);
    const b = unpack565(c1);
    const palette: readonly [number, number, number][] = [
      a,
      b,
      [
        Math.trunc((2 * a[0] + b[0]) / 3),
        Math.trunc((2 * a[1] + b[1]) / 3),
        Math.trunc((2 * a[2] + b[2]) / 3),
      ],
      [
        Math.trunc((a[0] + 2 * b[0]) / 3),
        Math.trunc((a[1] + 2 * b[1]) / 3),
        Math.trunc((a[2] + 2 * b[2]) / 3),
      ],
    ];
    for (let p = 15; p >= 0; p--) {
      let pick = 0;
      let nearest = Infinity;
      const pr = px[p * 3]!;
      const pg = px[p * 3 + 1]!;
      const pb = px[p * 3 + 2]!;
      for (let k = 0; k < 4; k++) {
        const e = palette[k]!;
        const d = (pr - e[0]) ** 2 + (pg - e[1]) ** 2 + (pb - e[2]) ** 2;
        if (d < nearest) {
          nearest = d;
          pick = k;
        }
      }
      indices = ((indices << 2) | pick) >>> 0;
    }
  }
  out.setUint16(at, c0, true);
  out.setUint16(at + 2, c1, true);
  out.setUint32(at + 4, indices, true);
}

function encodeDxtMip(rgba: Bytes, width: number, height: number, format: 1 | 3 | 5): Bytes {
  const bxCount = Math.ceil(width / 4);
  const byCount = Math.ceil(height / 4);
  const blockSize = format === 1 ? 8 : 16;
  const out = new Uint8Array(bxCount * byCount * blockSize);
  const dv = view(out, 0, out.byteLength);
  const rgb = new Uint8Array(16 * 3);
  const alpha = new Uint8Array(16);
  let pos = 0;

  for (let by = 0; by < byCount; by++) {
    for (let bx = 0; bx < bxCount; bx++) {
      for (let py = 0; py < 4; py++) {
        for (let px = 0; px < 4; px++) {
          // Edge-clamp for non-multiple-of-4 dimensions
          const sx = Math.min(width - 1, bx * 4 + px);
          const sy = Math.min(height - 1, by * 4 + py);
          const si = (sy * width + sx) * 4;
          const p = py * 4 + px;
          rgb[p * 3] = rgba[si]!;
          rgb[p * 3 + 1] = rgba[si + 1]!;
          rgb[p * 3 + 2] = rgba[si + 2]!;
          alpha[p] = rgba[si + 3]!;
        }
      }
      if (format === 1) {
        encodeDxt1ColorBlock(rgb, dv, pos, false);
      } else if (format === 3) {
        for (let i = 0; i < 8; i++) {
          const lo = Math.round((alpha[i * 2]! * 15) / 255) & 0x0f;
          const hi = Math.round((alpha[i * 2 + 1]! * 15) / 255) & 0x0f;
          out[pos + i] = lo | (hi << 4);
        }
        encodeDxt1ColorBlock(rgb, dv, pos + 8, true);
      } else {
        // DXT5 (BC3) 8-value alpha block
        let aMin = 255;
        let aMax = 0;
        for (let i = 0; i < 16; i++) {
          const a = alpha[i]!;
          if (a < aMin) aMin = a;
          if (a > aMax) aMax = a;
        }
        out[pos] = aMax;
        out[pos + 1] = aMin;
        const ramp = new Uint8Array(8);
        ramp[0] = aMax;
        ramp[1] = aMin;
        if (aMax > aMin) {
          for (let k = 1; k < 7; k++) {
            ramp[k + 1] = Math.trunc(((7 - k) * aMax + k * aMin) / 7);
          }
        } else {
          ramp.fill(aMax);
        }
        let bitPos = 0;
        for (let i = 0; i < 16; i++) {
          let bestIdx = 0;
          let bestDiff = 256;
          for (let k = 0; k < 8; k++) {
            const diff = Math.abs(alpha[i]! - ramp[k]!);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestIdx = k;
            }
          }
          const byteOffset = pos + 2 + (bitPos >> 3);
          const shift = bitPos & 7;
          out[byteOffset] = (out[byteOffset]! | ((bestIdx << shift) & 0xff)) >>> 0;
          if (shift > 5 && byteOffset + 1 < pos + 8) {
            out[byteOffset + 1] = (out[byteOffset + 1]! | (bestIdx >>> (8 - shift))) >>> 0;
          }
          bitPos += 3;
        }
        encodeDxt1ColorBlock(rgb, dv, pos + 8, true);
      }
      pos += blockSize;
    }
  }
  return out;
}

function downsample2x(rgba: Bytes, w: number, h: number): { width: number; height: number; rgba: Bytes } {
  const nw = Math.max(1, w >> 1);
  const nh = Math.max(1, h >> 1);
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = Math.min(w - 1, x * 2 + dx);
          const sy = Math.min(h - 1, y * 2 + dy);
          const si = (sy * w + sx) * 4;
          r += rgba[si]!;
          g += rgba[si + 1]!;
          b += rgba[si + 2]!;
          a += rgba[si + 3]!;
          count++;
        }
      }
      const di = (y * nw + x) * 4;
      out[di] = Math.trunc(r / count);
      out[di + 1] = Math.trunc(g / count);
      out[di + 2] = Math.trunc(b / count);
      out[di + 3] = Math.trunc(a / count);
    }
  }
  return { width: nw, height: nh, rgba: out };
}

type EncodeMode = "bgra" | "dxt1" | "dxt3" | "dxt5" | "palette";

function parseEncodeDescriptor(table: string | null): { mode: EncodeMode; mips: boolean } {
  if (table === null || table === "") return { mode: "bgra", mips: false };
  const lower = table.toLowerCase();
  const mips = lower.endsWith(":mips");
  const base = mips ? lower.slice(0, -5) : lower;
  switch (base) {
    case "bgra":
    case "uncompressed":
    case "specular":
    case "matte":
      return { mode: "bgra", mips };
    case "dxt1":
    case "bc1":
      return { mode: "dxt1", mips };
    case "dxt3":
    case "bc2":
      return { mode: "dxt3", mips };
    case "dxt5":
    case "bc3":
      return { mode: "dxt5", mips };
    case "palette":
    case "indexed":
      return { mode: "palette", mips };
    default:
      fail("BLP_UNKNOWN_DESCRIPTOR", `Unknown BLP2 encode descriptor "${table}".`, "bgra|dxt1|dxt3|dxt5|palette|specular|matte[:mips]", table);
  }
}

export function encode(image: ImageData, gloss: Bytes | null, s: Spec): Bytes {
  const { width, height } = image;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > BLP2_MAX_DIM || height > BLP2_MAX_DIM) {
    fail("BLP_INVALID_DIMENSIONS", `Invalid image dimensions ${width}x${height}.`, `1..${BLP2_MAX_DIM}`, `${width}x${height}`);
  }
  const pixels = checkedSize(width, height, s.ctx.limits.pixels);
  if (image.rgba.byteLength < pixels * 4) {
    fail("BLP_IMAGE_TOO_SMALL", `Image RGBA buffer ${image.rgba.byteLength} < ${pixels * 4}.`, pixels * 4, image.rgba.byteLength);
  }

  const { mode, mips } = parseEncodeDescriptor(s.table);
  const isMatte = s.table !== null && s.table.toLowerCase().startsWith("matte");
  const working = new Uint8Array(pixels * 4);
  working.set(image.rgba.subarray(0, pixels * 4));

  if (gloss !== null) {
    if (gloss.byteLength === 0) {
      for (let i = 0; i < pixels; i++) working[i * 4 + 3] = 0;
    } else if (gloss.byteLength === pixels) {
      for (let i = 0; i < pixels; i++) working[i * 4 + 3] = gloss[i]!;
    } else {
      fail("BLP_INVALID_GLOSS", `Gloss buffer length ${gloss.byteLength} must be 0 or ${pixels}.`, pixels, gloss.byteLength);
    }
  } else if (isMatte) {
    for (let i = 0; i < pixels; i++) working[i * 4 + 3] = 0;
  }

  // Generate mip chain if requested
  const levels: { width: number; height: number; rgba: Bytes }[] = [{ width, height, rgba: working }];
  if (mips) {
    let cur = levels[0]!;
    while (levels.length < BLP2_MAX_MIPS && (cur.width > 1 || cur.height > 1)) {
      cur = downsample2x(cur.rgba, cur.width, cur.height);
      levels.push(cur);
    }
  }

  let encoding = 3;
  let alphaDepth = 8;
  let alphaEncoding = 0;
  const palette = new Uint8Array(BLP2_PALETTE_SIZE);
  const mipPayloads: Bytes[] = [];

  if (mode === "bgra") {
    encoding = 3;
    alphaDepth = 8;
    alphaEncoding = 0;
    for (const lvl of levels) {
      const pCount = lvl.width * lvl.height;
      const buf = new Uint8Array(pCount * 4);
      for (let i = 0; i < pCount; i++) {
        buf[i * 4] = lvl.rgba[i * 4 + 2]!;
        buf[i * 4 + 1] = lvl.rgba[i * 4 + 1]!;
        buf[i * 4 + 2] = lvl.rgba[i * 4]!;
        buf[i * 4 + 3] = lvl.rgba[i * 4 + 3]!;
      }
      mipPayloads.push(buf);
    }
  } else if (mode === "dxt1" || mode === "dxt3" || mode === "dxt5") {
    encoding = 2;
    const fmt: 1 | 3 | 5 = mode === "dxt1" ? 1 : mode === "dxt3" ? 3 : 5;
    alphaDepth = fmt === 1 ? 0 : fmt === 3 ? 4 : 8;
    alphaEncoding = fmt === 1 ? 0 : fmt === 3 ? 1 : 7;
    for (const lvl of levels) {
      mipPayloads.push(encodeDxtMip(lvl.rgba, lvl.width, lvl.height, fmt));
    }
  } else {
    // Palettized indexed BLP2 (encoding = 1, alphaDepth = 8, alphaEncoding = 8)
    encoding = 1;
    alphaDepth = 8;
    alphaEncoding = 8;
    const colorMap = new Map<number, number>();
    let nextIdx = 0;
    for (const lvl of levels) {
      const pCount = lvl.width * lvl.height;
      const buf = new Uint8Array(pCount * 2);
      for (let i = 0; i < pCount; i++) {
        const r = lvl.rgba[i * 4]!;
        const g = lvl.rgba[i * 4 + 1]!;
        const b = lvl.rgba[i * 4 + 2]!;
        const a = lvl.rgba[i * 4 + 3]!;
        const rgb = (r << 16) | (g << 8) | b;
        let idx = colorMap.get(rgb);
        if (idx === undefined) {
          if (nextIdx < 256) {
            idx = nextIdx++;
            colorMap.set(rgb, idx);
            palette[idx * 4] = b;
            palette[idx * 4 + 1] = g;
            palette[idx * 4 + 2] = r;
            palette[idx * 4 + 3] = 255;
          } else {
            // Find nearest existing palette entry
            let best = 0;
            let bestD = Infinity;
            for (let k = 0; k < 256; k++) {
              const dr = r - palette[k * 4 + 2]!;
              const dg = g - palette[k * 4 + 1]!;
              const db = b - palette[k * 4]!;
              const d = dr * dr + dg * dg + db * db;
              if (d < bestD) {
                bestD = d;
                best = k;
              }
            }
            idx = best;
          }
        }
        buf[i] = idx;
        buf[pCount + i] = a;
      }
      mipPayloads.push(buf);
    }
  }

  let totalSize = BLP2_DATA_START;
  for (const mp of mipPayloads) totalSize += mp.byteLength;
  checkedSize(totalSize, 1, s.ctx.limits.memberBytes);

  const out = new Uint8Array(totalSize);
  out[0] = 0x42; // 'B'
  out[1] = 0x4c; // 'L'
  out[2] = 0x50; // 'P'
  out[3] = 0x32; // '2'
  const dv = view(out, 0, BLP2_HEADER_SIZE);
  dv.setUint32(4, 1, true); // type = 1
  out[8] = encoding;
  out[9] = alphaDepth;
  out[10] = alphaEncoding;
  out[11] = mipPayloads.length > 1 ? 1 : 0;
  dv.setUint32(12, width, true);
  dv.setUint32(16, height, true);

  out.set(palette, BLP2_HEADER_SIZE);

  let cursor = BLP2_DATA_START;
  for (let i = 0; i < mipPayloads.length; i++) {
    const mp = mipPayloads[i]!;
    out.set(mp, cursor);
    dv.setUint32(BLP2_OFFSETS_POS + i * 4, cursor, true);
    dv.setUint32(BLP2_SIZES_POS + i * 4, mp.byteLength, true);
    cursor += mp.byteLength;
  }

  return out;
}

// ── md5translate.trs merge / sort ────────────────────────────────────────────

function compareCaseInsensitive(a: string, b: string): number {
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  return al < bl ? -1 : al > bl ? 1 : 0;
}

function deriveTrsEntry(filePath: string): { dir: string; key: string } {
  const parts = filePath.split("/");
  const base = parts[parts.length - 1] ?? filePath;
  const dir = parts.length >= 2 ? parts[parts.length - 2]! : "root";
  return { dir, key: `${dir}\\${base}` };
}

/**
 * Merge and deterministically sort WoW 1.12.1 `md5translate.trs` entries:
 * `dir: <map>\r\n<map>\\mapXX_YY.blp\t<md5>.blp\r\n`
 * Note: The caller packing the MPQ archive must place each minimap BLP at the
 * matching archive member path `Textures\\Minimap\\<md5>.blp`.
 */
export function translate(base: Bytes, entries: readonly FileData[], _s: Spec): Bytes {
  const text = base.byteLength > 0 ? textDecoder.decode(base) : "";
  const blocks = new Map<string, { dir: string; lines: Map<string, { key: string; value: string }>; raw: string[] }>();

  let currentDir = "";
  const ensureBlock = (dir: string) => {
    const id = dir.toLowerCase();
    let blk = blocks.get(id);
    if (!blk) {
      blk = { dir, lines: new Map(), raw: [] };
      blocks.set(id, blk);
    }
    return blk;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine.length === 0) continue;
    const m = /^dir:\s*(.*)$/i.exec(rawLine);
    if (m) {
      currentDir = m[1]!.trim();
      ensureBlock(currentDir);
      continue;
    }
    const blk = ensureBlock(currentDir);
    const tab = rawLine.indexOf("\t");
    if (tab > 0) {
      const key = rawLine.slice(0, tab);
      const value = rawLine.slice(tab + 1);
      blk.lines.set(key.toLowerCase(), { key, value });
    } else {
      blk.raw.push(rawLine);
    }
  }

  const seenNewKeys = new Set<string>();
  for (const entry of entries) {
    const { dir, key } = deriveTrsEntry(entry.path);
    const normKey = key.toLowerCase();
    if (seenNewKeys.has(normKey)) {
      fail("BLP_TRS_DUPLICATE_KEY", `Duplicate minimap entry name "${key}".`, "unique entry names", key);
    }
    seenNewKeys.add(normKey);
    const md5 = createHash("md5").update(entry.bytes).digest("hex");
    const blk = ensureBlock(dir);
    blk.lines.set(normKey, { key, value: `${md5}.blp` });
  }

  const sortedBlocks = [...blocks.values()].sort((a, b) => compareCaseInsensitive(a.dir, b.dir));
  const outLines: string[] = [];
  for (const blk of sortedBlocks) {
    if (blk.lines.size === 0 && blk.raw.length === 0) continue;
    if (blk.dir.length > 0) {
      outLines.push(`dir: ${blk.dir}`);
    }
    for (const raw of blk.raw) outLines.push(raw);
    const sortedLines = [...blk.lines.values()].sort((a, b) => compareCaseInsensitive(a.key, b.key));
    for (const line of sortedLines) {
      outLines.push(`${line.key}\t${line.value}`);
    }
  }

  const result = outLines.length > 0 ? outLines.join("\r\n") + "\r\n" : "";
  return textEncoder.encode(result);
}
