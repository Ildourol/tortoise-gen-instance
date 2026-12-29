import { constants, deflateSync, inflateSync } from "node:zlib";
import { HmdError } from "../core/errors.ts";
import type { Bytes, ImageData, Limits } from "../core/types.ts";

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_DIMENSION = 16384;

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes: Bytes, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    const b = bytes[i]!;
    c = (CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function previewError(
  code: string,
  message: string,
  expected: string | number | boolean | null,
  observed: string | number | boolean | null,
): HmdError {
  return new HmdError({
    exit: 2,
    code,
    stage: "preview",
    message,
    path: null,
    span: null,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function writeU32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function readU32BE(source: Uint8Array, offset: number): number {
  return (
    ((source[offset]! << 24) |
      (source[offset + 1]! << 16) |
      (source[offset + 2]! << 8) |
      source[offset + 3]!) >>>
    0
  );
}

function makeChunk(type: string, body: Uint8Array): Uint8Array {
  if (type.length !== 4) {
    throw previewError("PNG_INVALID_CHUNK_TYPE", "PNG chunk type must be 4 ASCII bytes.", 4, type.length);
  }
  const chunk = new Uint8Array(12 + body.length);
  writeU32BE(chunk, 0, body.length);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i) & 0xff;
  }
  chunk.set(body, 8);
  const crc = crc32(chunk, 4, 8 + body.length);
  writeU32BE(chunk, 8 + body.length, crc);
  return chunk;
}

function checkDimensions(width: number, height: number, pixelCap: number): number {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw previewError("PNG_INVALID_DIMENSIONS", "PNG dimensions must be positive safe integers.", ">= 1", `${width}x${height}`);
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw previewError("PNG_DIMENSION_LIMIT", `PNG dimension exceeds maximum ${MAX_DIMENSION}.`, MAX_DIMENSION, Math.max(width, height));
  }
  const totalPixels = width * height;
  if (!Number.isSafeInteger(totalPixels) || totalPixels > pixelCap) {
    throw previewError("PNG_PIXEL_LIMIT", "PNG pixel count exceeds configured limit.", pixelCap, totalPixels);
  }
  return totalPixels;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-TS RGBA8 PNG encoder using node:zlib (deflate level 9, windowBits 15, memLevel 8).
 * Emits signature, IHDR (8-bit RGBA, non-interlaced), one IDAT, and empty IEND (CRC AE426082).
 */
export function png(i: ImageData, l: Limits): Bytes {
  const totalPixels = checkDimensions(i.width, i.height, l.pixels);
  const expectedRgba = totalPixels * 4;
  if (!Number.isSafeInteger(expectedRgba) || i.rgba.byteLength !== expectedRgba) {
    throw previewError("PNG_RGBA_LENGTH", "RGBA buffer byte length must equal width * height * 4.", expectedRgba, i.rgba.byteLength);
  }

  const rowStride = i.width * 4;
  const rawStride = rowStride + 1;
  const rawLength = rawStride * i.height;
  if (!Number.isSafeInteger(rawLength)) {
    throw previewError("PNG_RAW_OVERFLOW", "Uncompressed PNG scanline buffer overflows safe integer range.", Number.MAX_SAFE_INTEGER, rawLength);
  }

  const raw = new Uint8Array(rawLength);
  for (let y = 0; y < i.height; y++) {
    const dstRow = y * rawStride;
    raw[dstRow] = 0; // Filter type 0: None
    const srcStart = y * rowStride;
    raw.set(i.rgba.subarray(srcStart, srcStart + rowStride), dstRow + 1);
  }

  const ihdrBody = new Uint8Array(13);
  writeU32BE(ihdrBody, 0, i.width);
  writeU32BE(ihdrBody, 4, i.height);
  ihdrBody[8] = 8; // bit depth
  ihdrBody[9] = 6; // color type RGBA
  ihdrBody[10] = 0; // compression method deflate
  ihdrBody[11] = 0; // filter method adaptive
  ihdrBody[12] = 0; // interlace method none

  const compressed = deflateSync(raw, {
    level: 9,
    windowBits: 15,
    memLevel: 8,
    strategy: constants.Z_DEFAULT_STRATEGY,
  });

  const ihdr = makeChunk("IHDR", ihdrBody);
  const idat = makeChunk("IDAT", new Uint8Array(compressed.buffer, compressed.byteOffset, compressed.byteLength));
  const iend = makeChunk("IEND", new Uint8Array(0));

  const outLength = PNG_SIGNATURE.length + ihdr.length + idat.length + iend.length;
  if (l.memberBytes > 0 && outLength > l.memberBytes) {
    throw previewError("PNG_MEMBER_LIMIT", "Encoded PNG exceeds memberBytes limit.", l.memberBytes, outLength);
  }

  const out = new Uint8Array(outLength);
  let pos = 0;
  out.set(PNG_SIGNATURE, pos);
  pos += PNG_SIGNATURE.length;
  out.set(ihdr, pos);
  pos += ihdr.length;
  out.set(idat, pos);
  pos += idat.length;
  out.set(iend, pos);
  return out;
}

/**
 * Pure-TS RGBA8 PNG decoder with strict signature, chunk order, CRC32, and bounded inflation checks.
 */
export function pixels(b: Bytes, l: Limits): ImageData {
  if (l.memberBytes > 0 && b.byteLength > l.memberBytes) {
    throw previewError("PNG_MEMBER_LIMIT", "PNG input exceeds memberBytes limit.", l.memberBytes, b.byteLength);
  }
  if (b.byteLength < PNG_SIGNATURE.length) {
    throw previewError("PNG_TRUNCATED", "PNG input is shorter than the 8-byte signature.", PNG_SIGNATURE.length, b.byteLength);
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (b[i] !== PNG_SIGNATURE[i]) {
      throw previewError("PNG_BAD_SIGNATURE", "PNG signature bytes do not match.", "89504e470d0a1a0a", b[i] ?? null);
    }
  }

  let offset = PNG_SIGNATURE.length;
  let chunkIndex = 0;
  let width = 0;
  let height = 0;
  let sawIhdr = false;
  let sawIend = false;
  const idatParts: Uint8Array[] = [];
  let totalIdat = 0;

  while (offset < b.byteLength) {
    if (offset + 12 > b.byteLength) {
      throw previewError("PNG_TRUNCATED_CHUNK", "PNG chunk header or CRC is truncated.", offset + 12, b.byteLength);
    }
    const len = readU32BE(b, offset);
    const bodyStart = offset + 8;
    const bodyEnd = bodyStart + len;
    const crcStart = bodyEnd;
    const nextOffset = crcStart + 4;
    if (!Number.isSafeInteger(nextOffset) || nextOffset > b.byteLength) {
      throw previewError("PNG_CHUNK_OVERFLOW", "PNG chunk extends past end of file.", b.byteLength, nextOffset);
    }

    const type = String.fromCharCode(b[offset + 4]!, b[offset + 5]!, b[offset + 6]!, b[offset + 7]!);
    const expectedCrc = readU32BE(b, crcStart);
    const actualCrc = crc32(b, offset + 4, bodyEnd);
    if (actualCrc !== expectedCrc) {
      throw previewError(
        "PNG_CRC_MISMATCH",
        `CRC32 mismatch in PNG chunk ${type}.`,
        expectedCrc.toString(16).toUpperCase().padStart(8, "0"),
        actualCrc.toString(16).toUpperCase().padStart(8, "0"),
      );
    }

    if (chunkIndex === 0) {
      if (type !== "IHDR") {
        throw previewError("PNG_CHUNK_ORDER", "First PNG chunk must be IHDR.", "IHDR", type);
      }
      if (len !== 13) {
        throw previewError("PNG_BAD_IHDR", "IHDR chunk length must be 13 bytes.", 13, len);
      }
      width = readU32BE(b, bodyStart);
      height = readU32BE(b, bodyStart + 4);
      const bitDepth = b[bodyStart + 8]!;
      const colorType = b[bodyStart + 9]!;
      const compression = b[bodyStart + 10]!;
      const filter = b[bodyStart + 11]!;
      const interlace = b[bodyStart + 12]!;

      checkDimensions(width, height, l.pixels);
      if (bitDepth !== 8 || colorType !== 6 || compression !== 0 || filter !== 0 || interlace !== 0) {
        throw previewError(
          "PNG_UNSUPPORTED_FORMAT",
          "Only 8-bit non-interlaced RGBA PNG (color type 6) is supported.",
          "depth=8,type=6,comp=0,filter=0,interlace=0",
          `depth=${bitDepth},type=${colorType},comp=${compression},filter=${filter},interlace=${interlace}`,
        );
      }
      sawIhdr = true;
    } else if (type === "IHDR") {
      throw previewError("PNG_DUPLICATE_IHDR", "PNG contains more than one IHDR chunk.", 1, chunkIndex + 1);
    } else if (type === "IDAT") {
      if (!sawIhdr) {
        throw previewError("PNG_CHUNK_ORDER", "IDAT appeared before IHDR.", "IHDR", "IDAT");
      }
      const part = b.subarray(bodyStart, bodyEnd);
      totalIdat += part.byteLength;
      if (!Number.isSafeInteger(totalIdat) || (l.memberBytes > 0 && totalIdat > l.memberBytes)) {
        throw previewError("PNG_IDAT_LIMIT", "Combined IDAT size exceeds limit.", l.memberBytes, totalIdat);
      }
      idatParts.push(part);
    } else if (type === "IEND") {
      if (len !== 0) {
        throw previewError("PNG_BAD_IEND", "IEND chunk must have zero length.", 0, len);
      }
      sawIend = true;
      offset = nextOffset;
      break;
    } else {
      throw previewError("PNG_UNEXPECTED_CHUNK", `Unexpected PNG chunk ${type}.`, "IHDR|IDAT|IEND", type);
    }

    chunkIndex++;
    offset = nextOffset;
  }

  if (!sawIhdr || !sawIend) {
    throw previewError("PNG_MISSING_CHUNKS", "PNG is missing required IHDR or IEND chunk.", "IHDR+IEND", `ihdr=${sawIhdr},iend=${sawIend}`);
  }
  if (offset !== b.byteLength) {
    throw previewError("PNG_TRAILING_BYTES", "PNG has trailing bytes after IEND.", offset, b.byteLength);
  }
  if (idatParts.length === 0) {
    throw previewError("PNG_MISSING_IDAT", "PNG contains no IDAT chunks.", ">= 1", 0);
  }

  const combinedIdat = new Uint8Array(totalIdat);
  let idatPos = 0;
  for (const part of idatParts) {
    combinedIdat.set(part, idatPos);
    idatPos += part.byteLength;
  }

  const rowStride = width * 4;
  const rawStride = rowStride + 1;
  const expectedRawLen = rawStride * height;
  if (!Number.isSafeInteger(expectedRawLen)) {
    throw previewError("PNG_RAW_OVERFLOW", "Expected PNG scanline buffer overflows safe integer range.", Number.MAX_SAFE_INTEGER, expectedRawLen);
  }
  if (l.expandedBytes > 0 && expectedRawLen > l.expandedBytes) {
    throw previewError("PNG_EXPANDED_LIMIT", "Inflated PNG scanlines exceed expandedBytes limit.", l.expandedBytes, expectedRawLen);
  }

  let inflated: Buffer;
  try {
    inflated = inflateSync(combinedIdat, { maxOutputLength: expectedRawLen });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw previewError("PNG_INFLATE_FAILED", `Failed to inflate PNG IDAT stream: ${detail}`, expectedRawLen, detail);
  }

  if (inflated.byteLength !== expectedRawLen) {
    throw previewError("PNG_BAD_INFLATED_LENGTH", "Inflated PNG stream length does not match scanlines.", expectedRawLen, inflated.byteLength);
  }

  const out = new Uint8Array(rowStride * height);
  const bpp = 4;

  for (let y = 0; y < height; y++) {
    const rawRow = y * rawStride;
    const filter = inflated[rawRow]!;
    const outRow = y * rowStride;
    const prevRow = (y - 1) * rowStride;

    if (filter > 4) {
      throw previewError("PNG_BAD_FILTER", `Invalid PNG scanline filter type ${filter} at row ${y}.`, "0..4", filter);
    }

    for (let x = 0; x < rowStride; x++) {
      const rawVal = inflated[rawRow + 1 + x]!;
      const left = x >= bpp ? out[outRow + x - bpp]! : 0;
      const up = y > 0 ? out[prevRow + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? out[prevRow + x - bpp]! : 0;

      let recon = rawVal;
      switch (filter) {
        case 0:
          recon = rawVal;
          break;
        case 1:
          recon = (rawVal + left) & 0xff;
          break;
        case 2:
          recon = (rawVal + up) & 0xff;
          break;
        case 3:
          recon = (rawVal + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          recon = (rawVal + paethPredictor(left, up, upLeft)) & 0xff;
          break;
      }
      out[outRow + x] = recon;
    }
  }

  return { width, height, rgba: out };
}
