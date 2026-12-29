import { deflateSync, inflateSync } from "node:zlib";
import { checkedSize, view } from "../../core/binary.ts";
import { HmdError } from "../../core/errors.ts";
import { member } from "../../core/fs-safe.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Bytes,
  Edit,
  FileData,
  Finding,
  Layout,
  Length,
  Model,
  Offset,
  Path,
  RecordData,
  Span,
  Spec,
} from "../../core/types.ts";

const MPQ_MAGIC = 0x1a51504d; // "MPQ\x1a" little-endian
const MPQ_USER_DATA_MAGIC = 0x1b51504d; // "MPQ\x1b" little-endian
const HEADER_SIZE = 32;
const FORMAT_VERSION_V1 = 0;
const SECTOR_SIZE_SHIFT = 3; // 512 << 3 = 4096
const SECTOR_SIZE = 512 << SECTOR_SIZE_SHIFT;
const MAX_UINT32 = 0xffffffff;

const HASH_ENTRY_SIZE = 16;
const BLOCK_ENTRY_SIZE = 16;
const HASH_EMPTY = 0xffffffff;
const HASH_DELETED = 0xfffffffe;

const HASH_OFFSET = 0;
const HASH_NAME_A = 1;
const HASH_NAME_B = 2;
const HASH_FILE_KEY = 3;

const FLAG_IMPLODE = 0x00000100;
const FLAG_COMPRESS = 0x00000200;
const FLAG_ENCRYPTED = 0x00010000;
const FLAG_FIX_KEY = 0x00020000;
const FLAG_SINGLE_UNIT = 0x01000000;
const FLAG_DELETE_MARKER = 0x02000000;
const FLAG_SECTOR_CRC = 0x04000000;
const FLAG_EXISTS = 0x80000000;

const COMPRESSION_ZLIB = 0x02;

const LISTFILE_NAME = "(listfile)";
const RESERVED_NAMES = new Set([
  "(listfile)",
  "(attributes)",
  "(signature)",
  "(patch_metadata)",
]);

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const utf8Encoder = new TextEncoder();

function buildCryptTable(): Uint32Array {
  const table = new Uint32Array(0x500);
  let seed = 0x00100001;
  for (let i = 0; i < 0x100; i++) {
    for (let j = 0, index = i; j < 5; j++, index += 0x100) {
      seed = (seed * 125 + 3) % 0x2aaaab;
      const high = (seed & 0xffff) << 16;
      seed = (seed * 125 + 3) % 0x2aaaab;
      table[index] = (high | (seed & 0xffff)) >>> 0;
    }
  }
  return table;
}

const CRYPT_TABLE = buildCryptTable();

function hashString(text: string, hashType: number): number {
  let seed1 = 0x7fed7fed;
  let seed2 = 0xeeeeeeee;
  for (let i = 0; i < text.length; i++) {
    let ch = text.charCodeAt(i);
    if (ch >= 97 && ch <= 122) {
      ch -= 32;
    } else if (ch === 0x2f) {
      ch = 0x5c;
    }
    if (ch > 0x7f) {
      throw mpqError(
        2,
        "MPQ_NON_ASCII_NAME",
        `Archive member name contains non-ASCII character: "${text}".`,
        text,
        null,
        "ASCII path",
        text,
      );
    }
    seed1 = (CRYPT_TABLE[(hashType << 8) + ch]! ^ ((seed1 + seed2) >>> 0)) >>> 0;
    seed2 = (ch + seed1 + seed2 + (seed2 << 5) + 3) >>> 0;
  }
  return seed1 >>> 0;
}

function cryptBlock(data: Uint8Array, keyInit: number, encrypt: boolean): void {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let key = keyInit >>> 0;
  let seed = 0xeeeeeeee;
  const words = data.byteLength >>> 2;
  for (let i = 0; i < words; i++) {
    seed = (seed + CRYPT_TABLE[0x400 + (key & 0xff)]!) >>> 0;
    const input = dv.getUint32(i * 4, true);
    const output = (input ^ ((key + seed) >>> 0)) >>> 0;
    dv.setUint32(i * 4, output, true);
    const plain = encrypt ? input : output;
    key = ((((~key << 21) >>> 0) + 0x11111111) | (key >>> 11)) >>> 0;
    seed = (plain + seed + (seed << 5) + 3) >>> 0;
  }
}

const HASH_TABLE_KEY = hashString("(hash table)", HASH_FILE_KEY);
const BLOCK_TABLE_KEY = hashString("(block table)", HASH_FILE_KEY);

function mpqError(
  exit: 1 | 2 | 3 | 4 | 5 | 6,
  code: string,
  message: string,
  path: string | null,
  span: Span | null,
  expected: string | number | boolean | null,
  observed: string | number | boolean | null,
): HmdError {
  return new HmdError({
    exit,
    code,
    stage: "mpq",
    message,
    path,
    span,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function normalizeToArchivePath(raw: string, allowReserved: boolean): string {
  const withBackslash = raw.replaceAll("/", "\\");
  if (withBackslash.length === 0 || withBackslash.length > 240) {
    throw mpqError(
      2,
      "MPQ_INVALID_NAME",
      `Archive member name length must be 1..240: "${raw}".`,
      raw,
      null,
      "1..240 ASCII chars",
      withBackslash.length,
    );
  }
  for (let i = 0; i < withBackslash.length; i++) {
    const ch = withBackslash.charCodeAt(i);
    if (ch < 0x20 || ch > 0x7e) {
      throw mpqError(
        2,
        "MPQ_INVALID_NAME",
        `Archive member name must be printable ASCII: "${raw}".`,
        raw,
        null,
        "printable ASCII (0x20..0x7e)",
        `0x${ch.toString(16)}`,
      );
    }
  }
  const upper = withBackslash.toUpperCase();
  const lower = withBackslash.toLowerCase();
  if (RESERVED_NAMES.has(lower)) {
    if (!allowReserved) {
      throw mpqError(
        3,
        "MPQ_RESERVED_NAME",
        `Reserved archive member name is not permitted on input: "${raw}".`,
        raw,
        null,
        "non-reserved member path",
        raw,
      );
    }
    return lower;
  }
  if (upper.startsWith("\\") || upper.endsWith("\\") || upper.includes("\\\\")) {
    throw mpqError(
      3,
      "MPQ_INVALID_NAME",
      `Archive member path has invalid separators: "${raw}".`,
      raw,
      null,
      "relative backslash path",
      raw,
    );
  }
  const asSlash = withBackslash.replaceAll("\\", "/");
  member(asSlash);
  return withBackslash;
}

function toMemberPath(archivePath: string): Path {
  return member(archivePath.replaceAll("\\", "/"));
}

function compareArchivePathsUpper(a: string, b: string): number {
  const au = a.toUpperCase();
  const bu = b.toUpperCase();
  const n = Math.min(au.length, bu.length);
  for (let i = 0; i < n; i++) {
    const ac = au.charCodeAt(i);
    const bc = bu.charCodeAt(i);
    if (ac !== bc) return ac - bc;
  }
  if (au.length !== bu.length) return au.length - bu.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

function nextPowerOfTwo(n: number): number {
  let p = 8;
  while (p < n) {
    if (p > MAX_UINT32 / 2) {
      throw mpqError(
        6,
        "MPQ_HASH_TABLE_OVERFLOW",
        "Hash table size exceeds u32 capacity.",
        null,
        null,
        `<= ${MAX_UINT32}`,
        n,
      );
    }
    p *= 2;
  }
  return p;
}

function checkU32(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_UINT32) {
    throw mpqError(
      6,
      "MPQ_U32_OVERFLOW",
      `${label} exceeds unsigned 32-bit range.`,
      null,
      null,
      `0..${MAX_UINT32}`,
      value,
    );
  }
  return value;
}

type BlockEntry = {
  readonly index: number;
  readonly offset: number;
  readonly compressedSize: number;
  readonly size: number;
  readonly flags: number;
};

type HashEntry = {
  readonly hashA: number;
  readonly hashB: number;
  readonly locale: number;
  readonly platform: number;
  readonly reserved: number;
  readonly blockIndex: number;
};

type ParsedArchive = {
  readonly sectorSize: number;
  readonly archiveSize: number;
  readonly hashTablePos: number;
  readonly blockTablePos: number;
  readonly hashTableSize: number;
  readonly blockTableSize: number;
  readonly hashes: readonly HashEntry[];
  readonly blocks: readonly BlockEntry[];
};

function parseArchiveStructure(b: Bytes, s: Spec): ParsedArchive {
  if (b.byteLength < HEADER_SIZE) {
    throw mpqError(
      2,
      "MPQ_TRUNCATED_HEADER",
      "MPQ buffer is smaller than the 32-byte v1 header.",
      null,
      { tag: "HDR", start: 0 as Offset, size: b.byteLength as Length, parent: null },
      HEADER_SIZE,
      b.byteLength,
    );
  }
  const hdr = view(b, 0, HEADER_SIZE);
  const magic = hdr.getUint32(0, true);
  if (magic === MPQ_USER_DATA_MAGIC) {
    throw mpqError(
      2,
      "MPQ_USER_DATA_UNSUPPORTED",
      "MPQ user-data prefix header is not supported.",
      null,
      { tag: "HDR", start: 0 as Offset, size: HEADER_SIZE as Length, parent: null },
      MPQ_MAGIC,
      magic,
    );
  }
  if (magic !== MPQ_MAGIC) {
    throw mpqError(
      2,
      "MPQ_BAD_MAGIC",
      `Invalid MPQ magic: 0x${magic.toString(16)}.`,
      null,
      { tag: "HDR", start: 0 as Offset, size: 4 as Length, parent: null },
      MPQ_MAGIC,
      magic,
    );
  }
  const headerSize = hdr.getUint32(4, true);
  if (headerSize < HEADER_SIZE) {
    throw mpqError(
      2,
      "MPQ_BAD_HEADER_SIZE",
      `Invalid MPQ header size: ${headerSize}.`,
      null,
      { tag: "HDR", start: 4 as Offset, size: 4 as Length, parent: null },
      HEADER_SIZE,
      headerSize,
    );
  }
  const archiveSize = hdr.getUint32(8, true);
  if (archiveSize > b.byteLength || archiveSize < headerSize) {
    throw mpqError(
      2,
      "MPQ_BAD_ARCHIVE_SIZE",
      `MPQ header archiveSize (${archiveSize}) does not fit in buffer (${b.byteLength}).`,
      null,
      { tag: "HDR", start: 8 as Offset, size: 4 as Length, parent: null },
      b.byteLength,
      archiveSize,
    );
  }
  const formatVersion = hdr.getUint16(12, true);
  if (formatVersion !== FORMAT_VERSION_V1) {
    throw mpqError(
      2,
      "MPQ_UNSUPPORTED_VERSION",
      `Unsupported MPQ format version: ${formatVersion}. Only format 0 (v1) is supported.`,
      null,
      { tag: "HDR", start: 12 as Offset, size: 2 as Length, parent: null },
      FORMAT_VERSION_V1,
      formatVersion,
    );
  }
  const sectorSizeShift = hdr.getUint16(14, true);
  if (sectorSizeShift > 16) {
    throw mpqError(
      6,
      "MPQ_BAD_SECTOR_SHIFT",
      `MPQ sectorSizeShift (${sectorSizeShift}) exceeds safe limit.`,
      null,
      { tag: "HDR", start: 14 as Offset, size: 2 as Length, parent: null },
      "<= 16",
      sectorSizeShift,
    );
  }
  const sectorSize = 512 << sectorSizeShift;
  const hashTablePos = hdr.getUint32(16, true);
  const blockTablePos = hdr.getUint32(20, true);
  const hashTableSize = hdr.getUint32(24, true);
  const blockTableSize = hdr.getUint32(28, true);

  const maxTableEntries = Math.max(1024, s.ctx.limits.files * 64);
  const hashTableBytes = checkedSize(
    hashTableSize,
    HASH_ENTRY_SIZE,
    Math.min(archiveSize, checkedSize(maxTableEntries, HASH_ENTRY_SIZE, MAX_UINT32)),
  );
  const blockTableBytes = checkedSize(
    blockTableSize,
    BLOCK_ENTRY_SIZE,
    Math.min(archiveSize, checkedSize(maxTableEntries, BLOCK_ENTRY_SIZE, MAX_UINT32)),
  );

  if (hashTableSize === 0) {
    throw mpqError(
      2,
      "MPQ_EMPTY_HASH_TABLE",
      "MPQ hash table size must be positive.",
      null,
      { tag: "HASH", start: hashTablePos as Offset, size: 0 as Length, parent: 0 },
      ">= 1",
      0,
    );
  }
  if (
    hashTablePos < HEADER_SIZE ||
    BigInt(hashTablePos) + BigInt(hashTableBytes) > BigInt(archiveSize)
  ) {
    throw mpqError(
      2,
      "MPQ_BAD_HASH_TABLE_SPAN",
      "MPQ hash table span is out of archive bounds.",
      null,
      {
        tag: "HASH",
        start: hashTablePos as Offset,
        size: hashTableBytes as Length,
        parent: 0,
      },
      `${HEADER_SIZE}..${archiveSize}`,
      `${hashTablePos}..${hashTablePos + hashTableBytes}`,
    );
  }
  if (
    blockTablePos < HEADER_SIZE ||
    BigInt(blockTablePos) + BigInt(blockTableBytes) > BigInt(archiveSize)
  ) {
    throw mpqError(
      2,
      "MPQ_BAD_BLOCK_TABLE_SPAN",
      "MPQ block table span is out of archive bounds.",
      null,
      {
        tag: "BLOCK",
        start: blockTablePos as Offset,
        size: blockTableBytes as Length,
        parent: 0,
      },
      `${HEADER_SIZE}..${archiveSize}`,
      `${blockTablePos}..${blockTablePos + blockTableBytes}`,
    );
  }

  const hashBytes = new Uint8Array(hashTableBytes);
  hashBytes.set(b.subarray(hashTablePos, hashTablePos + hashTableBytes));
  cryptBlock(hashBytes, HASH_TABLE_KEY, false);
  const hashView = view(hashBytes, 0, hashTableBytes);
  const hashes: HashEntry[] = [];
  for (let i = 0; i < hashTableSize; i++) {
    const base = i * HASH_ENTRY_SIZE;
    hashes.push({
      hashA: hashView.getUint32(base, true),
      hashB: hashView.getUint32(base + 4, true),
      locale: hashView.getUint16(base + 8, true),
      platform: hashView.getUint8(base + 10),
      reserved: hashView.getUint8(base + 11),
      blockIndex: hashView.getUint32(base + 12, true),
    });
  }

  const blockBytes = new Uint8Array(blockTableBytes);
  blockBytes.set(b.subarray(blockTablePos, blockTablePos + blockTableBytes));
  cryptBlock(blockBytes, BLOCK_TABLE_KEY, false);
  const blockView = view(blockBytes, 0, blockTableBytes);
  const blocks: BlockEntry[] = [];
  for (let i = 0; i < blockTableSize; i++) {
    const base = i * BLOCK_ENTRY_SIZE;
    const offset = blockView.getUint32(base, true);
    const compressedSize = blockView.getUint32(base + 4, true);
    const size = blockView.getUint32(base + 8, true);
    const flags = blockView.getUint32(base + 12, true);
    if (flags & FLAG_EXISTS) {
      if (
        offset < HEADER_SIZE ||
        BigInt(offset) + BigInt(compressedSize) > BigInt(archiveSize)
      ) {
        throw mpqError(
          2,
          "MPQ_BAD_BLOCK_SPAN",
          `Block ${i} span [${offset}, ${offset + compressedSize}) is outside archive bounds.`,
          null,
          {
            tag: "BLOCK",
            start: offset as Offset,
            size: compressedSize as Length,
            parent: 0,
          },
          `${HEADER_SIZE}..${archiveSize}`,
          `${offset}..${offset + compressedSize}`,
        );
      }
    }
    blocks.push({ index: i, offset, compressedSize, size, flags });
  }

  return {
    sectorSize,
    archiveSize,
    hashTablePos,
    blockTablePos,
    hashTableSize,
    blockTableSize,
    hashes,
    blocks,
  };
}

function findHashEntry(
  archive: ParsedArchive,
  name: string,
): { readonly hash: HashEntry; readonly block: BlockEntry } | null {
  const count = archive.hashTableSize;
  const start = hashString(name, HASH_OFFSET) % count;
  const targetA = hashString(name, HASH_NAME_A);
  const targetB = hashString(name, HASH_NAME_B);
  let fallback: { readonly hash: HashEntry; readonly block: BlockEntry } | null = null;
  for (let n = 0; n < count; n++) {
    const idx = (start + n) % count;
    const entry = archive.hashes[idx]!;
    if (entry.blockIndex === HASH_EMPTY) {
      break;
    }
    if (entry.blockIndex === HASH_DELETED) {
      continue;
    }
    if (entry.hashA !== targetA || entry.hashB !== targetB) {
      continue;
    }
    if (entry.blockIndex >= archive.blockTableSize) {
      throw mpqError(
        2,
        "MPQ_BAD_BLOCK_INDEX",
        `Hash entry ${idx} references out-of-range block index ${entry.blockIndex}.`,
        name,
        null,
        `< ${archive.blockTableSize}`,
        entry.blockIndex,
      );
    }
    const block = archive.blocks[entry.blockIndex]!;
    if (!(block.flags & FLAG_EXISTS)) {
      continue;
    }
    if (block.flags & FLAG_DELETE_MARKER) {
      return null;
    }
    if (entry.locale === 0 && entry.platform === 0) {
      return { hash: entry, block };
    }
    if (fallback === null) {
      fallback = { hash: entry, block };
    }
  }
  return fallback;
}

function decompressSector(
  sectorData: Bytes,
  expectedSize: number,
  name: string,
): Bytes {
  if (sectorData.byteLength === 0) {
    throw mpqError(
      2,
      "MPQ_EMPTY_COMPRESSED_SECTOR",
      `Compressed sector for "${name}" is empty.`,
      name,
      null,
      ">= 1 byte",
      0,
    );
  }
  const mask = sectorData[0]!;
  if (mask !== COMPRESSION_ZLIB) {
    throw mpqError(
      2,
      "MPQ_UNSUPPORTED_CODEC",
      `Unsupported compression mask 0x${mask.toString(16)} in "${name}".`,
      name,
      null,
      COMPRESSION_ZLIB,
      mask,
    );
  }
  const payload = sectorData.subarray(1);
  let inflated: Buffer;
  try {
    inflated = inflateSync(payload, { maxOutputLength: expectedSize });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw mpqError(
      6,
      "MPQ_INFLATE_FAILED",
      `Failed to inflate sector for "${name}": ${msg}`,
      name,
      null,
      expectedSize,
      "inflate error",
    );
  }
  if (inflated.byteLength !== expectedSize) {
    throw mpqError(
      2,
      "MPQ_SECTOR_SIZE_MISMATCH",
      `Inflated sector length mismatch for "${name}": expected ${expectedSize}, got ${inflated.byteLength}.`,
      name,
      null,
      expectedSize,
      inflated.byteLength,
    );
  }
  const out = new Uint8Array(expectedSize);
  out.set(inflated);
  return out;
}

function extractBlockBytes(
  b: Bytes,
  archive: ParsedArchive,
  block: BlockEntry,
  name: string,
  limitsMemberBytes: number,
): Bytes {
  if (block.flags & FLAG_IMPLODE) {
    throw mpqError(
      2,
      "MPQ_UNSUPPORTED_CODEC",
      `PKWARE implode codec is not supported for "${name}".`,
      name,
      null,
      "raw or zlib",
      "implode",
    );
  }
  if (block.size > limitsMemberBytes) {
    throw mpqError(
      6,
      "MPQ_MEMBER_SIZE_LIMIT",
      `Member "${name}" exceeds memberBytes limit (${block.size} > ${limitsMemberBytes}).`,
      name,
      { tag: "FILE", start: block.offset as Offset, size: block.compressedSize as Length, parent: 0 },
      limitsMemberBytes,
      block.size,
    );
  }
  if (block.size === 0) {
    if (block.compressedSize !== 0) {
      throw mpqError(
        2,
        "MPQ_BAD_EMPTY_FILE",
        `Empty member "${name}" has non-zero compressedSize (${block.compressedSize}).`,
        name,
        { tag: "FILE", start: block.offset as Offset, size: block.compressedSize as Length, parent: 0 },
        0,
        block.compressedSize,
      );
    }
    return new Uint8Array(0);
  }

  let fileKey = 0;
  if (block.flags & FLAG_ENCRYPTED) {
    const slashIdx = Math.max(name.lastIndexOf("\\"), name.lastIndexOf("/"));
    const baseName = name.slice(slashIdx + 1);
    fileKey = hashString(baseName, HASH_FILE_KEY);
    if (block.flags & FLAG_FIX_KEY) {
      fileKey = ((fileKey + block.offset) ^ block.size) >>> 0;
    }
  }

  const rawBlock = b.subarray(block.offset, block.offset + block.compressedSize);

  if (block.flags & FLAG_SINGLE_UNIT) {
    const copy = new Uint8Array(rawBlock.byteLength);
    copy.set(rawBlock);
    if (block.flags & FLAG_ENCRYPTED) {
      cryptBlock(copy, fileKey, false);
    }
    if ((block.flags & FLAG_COMPRESS) && copy.byteLength < block.size) {
      return decompressSector(copy, block.size, name);
    }
    if (copy.byteLength !== block.size) {
      throw mpqError(
        2,
        "MPQ_RAW_SIZE_MISMATCH",
        `Single-unit raw size mismatch for "${name}".`,
        name,
        null,
        block.size,
        copy.byteLength,
      );
    }
    return copy;
  }

  if (!(block.flags & FLAG_COMPRESS)) {
    if (block.compressedSize !== block.size) {
      throw mpqError(
        2,
        "MPQ_RAW_SIZE_MISMATCH",
        `Raw block "${name}" has compressedSize (${block.compressedSize}) != size (${block.size}).`,
        name,
        { tag: "FILE", start: block.offset as Offset, size: block.compressedSize as Length, parent: 0 },
        block.size,
        block.compressedSize,
      );
    }
    const out = new Uint8Array(block.size);
    out.set(rawBlock);
    if (block.flags & FLAG_ENCRYPTED) {
      const sectors = Math.ceil(block.size / archive.sectorSize);
      for (let s = 0; s < sectors; s++) {
        const start = s * archive.sectorSize;
        const end = Math.min(block.size, start + archive.sectorSize);
        cryptBlock(out.subarray(start, end), (fileKey + s) >>> 0, false);
      }
    }
    return out;
  }

  const sectorCount = Math.ceil(block.size / archive.sectorSize);
  const hasCrc = (block.flags & FLAG_SECTOR_CRC) !== 0;
  const tableEntryCount = sectorCount + 1 + (hasCrc ? 1 : 0);
  const tableBytesLen = checkedSize(tableEntryCount, 4, block.compressedSize);
  if (block.compressedSize < tableBytesLen) {
    throw mpqError(
      2,
      "MPQ_BAD_SECTOR_TABLE",
      `Sector offset table for "${name}" exceeds compressedSize.`,
      name,
      { tag: "FILE", start: block.offset as Offset, size: block.compressedSize as Length, parent: 0 },
      `>= ${tableBytesLen}`,
      block.compressedSize,
    );
  }
  const tableBytes = new Uint8Array(tableBytesLen);
  tableBytes.set(rawBlock.subarray(0, tableBytesLen));
  if (block.flags & FLAG_ENCRYPTED) {
    cryptBlock(tableBytes, (fileKey - 1) >>> 0, false);
  }
  const tableView = view(tableBytes, 0, tableBytesLen);
  const offsets: number[] = [];
  for (let i = 0; i <= sectorCount; i++) {
    offsets.push(tableView.getUint32(i * 4, true));
  }
  if (offsets[0]! !== tableBytesLen) {
    throw mpqError(
      2,
      "MPQ_BAD_SECTOR_OFFSET",
      `First sector offset for "${name}" (${offsets[0]}) does not equal table length (${tableBytesLen}).`,
      name,
      { tag: "FILE", start: block.offset as Offset, size: block.compressedSize as Length, parent: 0 },
      tableBytesLen,
      offsets[0]!,
    );
  }
  if (!hasCrc && offsets[sectorCount]! !== block.compressedSize) {
    throw mpqError(
      2,
      "MPQ_BAD_SECTOR_OFFSET",
      `Last sector offset for "${name}" (${offsets[sectorCount]}) does not equal compressedSize (${block.compressedSize}).`,
      name,
      { tag: "FILE", start: block.offset as Offset, size: block.compressedSize as Length, parent: 0 },
      block.compressedSize,
      offsets[sectorCount]!,
    );
  }

  const out = new Uint8Array(block.size);
  for (let s = 0; s < sectorCount; s++) {
    const start = offsets[s]!;
    const end = offsets[s + 1]!;
    if (end < start || end > block.compressedSize) {
      throw mpqError(
        2,
        "MPQ_NON_MONOTONIC_SECTOR",
        `Sector ${s} span [${start}, ${end}) is invalid for "${name}".`,
        name,
        { tag: "FILE", start: (block.offset + start) as Offset, size: Math.max(0, end - start) as Length, parent: 0 },
        `${start}..${block.compressedSize}`,
        `${start}..${end}`,
      );
    }
    const expected = Math.min(archive.sectorSize, block.size - s * archive.sectorSize);
    const sectorCopy = new Uint8Array(end - start);
    sectorCopy.set(rawBlock.subarray(start, end));
    if (block.flags & FLAG_ENCRYPTED) {
      cryptBlock(sectorCopy, (fileKey + s) >>> 0, false);
    }
    if (sectorCopy.byteLength < expected) {
      const dec = decompressSector(sectorCopy, expected, name);
      out.set(dec, s * archive.sectorSize);
    } else if (sectorCopy.byteLength === expected) {
      out.set(sectorCopy, s * archive.sectorSize);
    } else {
      throw mpqError(
        2,
        "MPQ_SECTOR_OVERFLOW",
        `Stored sector ${s} for "${name}" (${sectorCopy.byteLength}) exceeds expected size (${expected}).`,
        name,
        null,
        `<= ${expected}`,
        sectorCopy.byteLength,
      );
    }
  }
  return out;
}

function parseListfile(bytes: Bytes): readonly string[] {
  let text: string;
  try {
    text = utf8Decoder.decode(bytes);
  } catch {
    throw mpqError(
      2,
      "MPQ_BAD_LISTFILE",
      "(listfile) is not valid UTF-8.",
      LISTFILE_NAME,
      null,
      "UTF-8 ASCII lines",
      "invalid bytes",
    );
  }
  const lines = text.split(/\r?\n/);
  const result: string[] = [];
  for (const line of lines) {
    if (line.length === 0) continue;
    result.push(normalizeToArchivePath(line, true));
  }
  return result;
}

type PreparedEntry = {
  readonly archivePath: string;
  readonly memberPath: Path;
  readonly raw: Bytes;
  readonly stored: Bytes;
  readonly flags: number;
};

function encodeMember(archivePath: string, rawInput: Bytes): PreparedEntry {
  const raw = new Uint8Array(rawInput.byteLength);
  raw.set(rawInput);
  const memberPath = toMemberPath(archivePath);

  if (raw.byteLength === 0) {
    return {
      archivePath,
      memberPath,
      raw,
      stored: new Uint8Array(0),
      flags: FLAG_EXISTS,
    };
  }

  const sectorCount = Math.ceil(raw.byteLength / SECTOR_SIZE);
  const sectors: Bytes[] = [];
  let payloadTotal = 0;

  for (let s = 0; s < sectorCount; s++) {
    const start = s * SECTOR_SIZE;
    const end = Math.min(raw.byteLength, start + SECTOR_SIZE);
    const slice = raw.subarray(start, end);
    const deflated = deflateSync(slice, { level: 9 });
    if (1 + deflated.byteLength < slice.byteLength) {
      const packed = new Uint8Array(1 + deflated.byteLength);
      packed[0] = COMPRESSION_ZLIB;
      packed.set(deflated, 1);
      sectors.push(packed);
      payloadTotal += packed.byteLength;
    } else {
      const copy = new Uint8Array(slice.byteLength);
      copy.set(slice);
      sectors.push(copy);
      payloadTotal += copy.byteLength;
    }
  }

  const tableBytesLen = (sectorCount + 1) * 4;
  const compressedTotal = tableBytesLen + payloadTotal;

  if (compressedTotal < raw.byteLength) {
    const stored = new Uint8Array(compressedTotal);
    const dv = new DataView(stored.buffer, stored.byteOffset, stored.byteLength);
    let cursor = tableBytesLen;
    dv.setUint32(0, cursor, true);
    for (let s = 0; s < sectorCount; s++) {
      const sec = sectors[s]!;
      stored.set(sec, cursor);
      cursor += sec.byteLength;
      dv.setUint32((s + 1) * 4, cursor, true);
    }
    return {
      archivePath,
      memberPath,
      raw,
      stored,
      flags: FLAG_EXISTS | FLAG_COMPRESS,
    };
  }

  return {
    archivePath,
    memberPath,
    raw,
    stored: raw,
    flags: FLAG_EXISTS,
  };
}

function buildPreparedEntries(
  inputs: readonly { readonly path: string; readonly bytes: Bytes }[],
  s: Spec,
): readonly PreparedEntry[] {
  const seenUpper = new Set<string>();
  const normalized: { readonly archivePath: string; readonly bytes: Bytes }[] = [];

  for (const item of inputs) {
    const archivePath = normalizeToArchivePath(item.path, false);
    const upper = archivePath.toUpperCase();
    if (seenUpper.has(upper)) {
      throw mpqError(
        2,
        "MPQ_DUPLICATE_MEMBER",
        `Duplicate archive member path (case-insensitive): "${archivePath}".`,
        item.path,
        null,
        "unique case-insensitive ASCII path",
        archivePath,
      );
    }
    seenUpper.add(upper);
    if (item.bytes.byteLength > s.ctx.limits.memberBytes) {
      throw mpqError(
        6,
        "MPQ_MEMBER_SIZE_LIMIT",
        `Member "${archivePath}" exceeds memberBytes limit.`,
        item.path,
        null,
        s.ctx.limits.memberBytes,
        item.bytes.byteLength,
      );
    }
    normalized.push({ archivePath, bytes: item.bytes });
  }

  const allPaths = [...normalized.map((e) => e.archivePath), LISTFILE_NAME].sort(
    compareArchivePathsUpper,
  );
  if (allPaths.length > s.ctx.limits.files) {
    throw mpqError(
      6,
      "MPQ_FILE_LIMIT",
      `Archive member count (${allPaths.length}) exceeds files limit (${s.ctx.limits.files}).`,
      null,
      null,
      s.ctx.limits.files,
      allPaths.length,
    );
  }

  const listfileText = allPaths.join("\r\n") + "\r\n";
  const listfileBytes = utf8Encoder.encode(listfileText);
  const byUpper = new Map<string, Bytes>();
  for (const item of normalized) {
    byUpper.set(item.archivePath.toUpperCase(), item.bytes);
  }
  byUpper.set(LISTFILE_NAME.toUpperCase(), listfileBytes);

  let cumulativeBytes = 0;
  const prepared: PreparedEntry[] = [];
  for (const archivePath of allPaths) {
    const raw = byUpper.get(archivePath.toUpperCase())!;
    cumulativeBytes += raw.byteLength;
    if (cumulativeBytes > s.ctx.limits.expandedBytes) {
      throw mpqError(
        6,
        "MPQ_EXPANDED_LIMIT",
        `Cumulative archive content size (${cumulativeBytes}) exceeds expandedBytes limit (${s.ctx.limits.expandedBytes}).`,
        archivePath,
        null,
        s.ctx.limits.expandedBytes,
        cumulativeBytes,
      );
    }
    prepared.push(encodeMember(archivePath, raw));
  }
  return prepared;
}

function assembleArchiveBytes(
  prepared: readonly PreparedEntry[],
): { readonly bytes: Bytes; readonly spans: readonly Span[]; readonly records: readonly RecordData[] } {
  const blockCount = prepared.length;
  const hashTableSize = nextPowerOfTwo(Math.max(8, 2 * blockCount));
  const hashTableBytesLen = checkU32(hashTableSize * HASH_ENTRY_SIZE, "hashTableBytes");
  const blockTableBytesLen = checkU32(blockCount * BLOCK_ENTRY_SIZE, "blockTableBytes");

  let cursor = HEADER_SIZE;
  const spans: Span[] = [];
  const records: RecordData[] = [];
  const blockOffsets: number[] = [];

  for (let i = 0; i < prepared.length; i++) {
    const entry = prepared[i]!;
    checkU32(cursor, "memberOffset");
    checkU32(entry.stored.byteLength, "memberStoredSize");
    checkU32(entry.raw.byteLength, "memberSize");
    blockOffsets.push(cursor);
    spans.push({
      tag: "FILE",
      start: cursor as Offset,
      size: entry.stored.byteLength as Length,
      parent: 0,
    });
    records.push({
      tag: "FILE",
      key: String(i),
      fields: {
        path: entry.memberPath,
        archivePath: entry.archivePath,
        size: entry.raw.byteLength,
        compressedSize: entry.stored.byteLength,
        flags: entry.flags >>> 0,
        locale: 0,
        platform: 0,
        sha256: sha256(entry.raw),
      },
      payload: entry.raw,
    });
    cursor += entry.stored.byteLength;
    checkU32(cursor, "archiveCursor");
  }

  const hashTablePos = checkU32(cursor, "hashTablePos");
  cursor = checkU32(cursor + hashTableBytesLen, "blockTablePos");
  const blockTablePos = cursor;
  const archiveSize = checkU32(cursor + blockTableBytesLen, "archiveSize");

  const out = new Uint8Array(archiveSize);
  const hdr = new DataView(out.buffer, out.byteOffset, HEADER_SIZE);
  hdr.setUint32(0, MPQ_MAGIC, true);
  hdr.setUint32(4, HEADER_SIZE, true);
  hdr.setUint32(8, archiveSize, true);
  hdr.setUint16(12, FORMAT_VERSION_V1, true);
  hdr.setUint16(14, SECTOR_SIZE_SHIFT, true);
  hdr.setUint32(16, hashTablePos, true);
  hdr.setUint32(20, blockTablePos, true);
  hdr.setUint32(24, hashTableSize, true);
  hdr.setUint32(28, blockCount, true);

  for (let i = 0; i < prepared.length; i++) {
    out.set(prepared[i]!.stored, blockOffsets[i]!);
  }

  const hashBuf = new Uint8Array(hashTableBytesLen);
  hashBuf.fill(0xff);
  const hashView = new DataView(hashBuf.buffer, hashBuf.byteOffset, hashBuf.byteLength);

  for (let i = 0; i < prepared.length; i++) {
    const entry = prepared[i]!;
    const start = hashString(entry.archivePath, HASH_OFFSET) % hashTableSize;
    const hashA = hashString(entry.archivePath, HASH_NAME_A);
    const hashB = hashString(entry.archivePath, HASH_NAME_B);
    let placed = false;
    for (let attempt = 0; attempt < hashTableSize; attempt++) {
      const idx = (start + attempt) % hashTableSize;
      const base = idx * HASH_ENTRY_SIZE;
      if (hashView.getUint32(base + 12, true) === HASH_EMPTY) {
        hashView.setUint32(base, hashA, true);
        hashView.setUint32(base + 4, hashB, true);
        hashView.setUint16(base + 8, 0, true);
        hashView.setUint8(base + 10, 0);
        hashView.setUint8(base + 11, 0);
        hashView.setUint32(base + 12, i, true);
        placed = true;
        break;
      }
    }
    if (!placed) {
      throw mpqError(
        6,
        "MPQ_HASH_TABLE_FULL",
        `Unable to place "${entry.archivePath}" in hash table.`,
        entry.archivePath,
        null,
        "open hash slot",
        "full",
      );
    }
  }
  cryptBlock(hashBuf, HASH_TABLE_KEY, true);
  out.set(hashBuf, hashTablePos);

  const blockBuf = new Uint8Array(blockTableBytesLen);
  const blockView = new DataView(blockBuf.buffer, blockBuf.byteOffset, blockBuf.byteLength);
  for (let i = 0; i < prepared.length; i++) {
    const entry = prepared[i]!;
    const base = i * BLOCK_ENTRY_SIZE;
    blockView.setUint32(base, blockOffsets[i]!, true);
    blockView.setUint32(base + 4, entry.stored.byteLength, true);
    blockView.setUint32(base + 8, entry.raw.byteLength, true);
    blockView.setUint32(base + 12, entry.flags >>> 0, true);
  }
  cryptBlock(blockBuf, BLOCK_TABLE_KEY, true);
  out.set(blockBuf, blockTablePos);

  const allSpans: Span[] = [
    { tag: "HDR", start: 0 as Offset, size: HEADER_SIZE as Length, parent: null },
    ...spans,
    {
      tag: "HASH",
      start: hashTablePos as Offset,
      size: hashTableBytesLen as Length,
      parent: 0,
    },
    {
      tag: "BLOCK",
      start: blockTablePos as Offset,
      size: blockTableBytesLen as Length,
      parent: 0,
    },
  ];

  return { bytes: out, spans: allSpans, records };
}

export function read(b: Bytes, s: Spec): Model {
  const original = new Uint8Array(b.byteLength);
  original.set(b);
  const archive = parseArchiveStructure(original, s);

  const listfileFound = findHashEntry(archive, LISTFILE_NAME);
  if (listfileFound === null) {
    throw mpqError(
      2,
      "MPQ_MISSING_LISTFILE",
      "MPQ archive is missing (listfile).",
      LISTFILE_NAME,
      null,
      LISTFILE_NAME,
      "absent",
    );
  }
  const listfileBytes = extractBlockBytes(
    original,
    archive,
    listfileFound.block,
    LISTFILE_NAME,
    s.ctx.limits.memberBytes,
  );
  const listedPaths = parseListfile(listfileBytes);

  if (listedPaths.length > s.ctx.limits.files) {
    throw mpqError(
      6,
      "MPQ_FILE_LIMIT",
      `Archive (listfile) entry count (${listedPaths.length}) exceeds files limit (${s.ctx.limits.files}).`,
      LISTFILE_NAME,
      null,
      s.ctx.limits.files,
      listedPaths.length,
    );
  }

  const records: RecordData[] = [];
  const spans: Span[] = [
    { tag: "HDR", start: 0 as Offset, size: HEADER_SIZE as Length, parent: null },
  ];
  const dependencies: Path[] = [];
  const seenBlocks = new Set<number>();
  let cumulativeBytes = 0;

  for (let i = 0; i < listedPaths.length; i++) {
    const archivePath = listedPaths[i]!;
    const found = findHashEntry(archive, archivePath);
    if (found === null) {
      throw mpqError(
        2,
        "MPQ_LISTFILE_DANGLING",
        `(listfile) references missing member "${archivePath}".`,
        archivePath,
        null,
        "existing hash entry",
        "missing",
      );
    }
    if (seenBlocks.has(found.block.index)) {
      continue;
    }
    seenBlocks.add(found.block.index);
    const data = extractBlockBytes(
      original,
      archive,
      found.block,
      archivePath,
      s.ctx.limits.memberBytes,
    );
    cumulativeBytes += data.byteLength;
    if (cumulativeBytes > s.ctx.limits.expandedBytes) {
      throw mpqError(
        6,
        "MPQ_EXPANDED_LIMIT",
        `Cumulative extracted bytes (${cumulativeBytes}) exceed expandedBytes limit (${s.ctx.limits.expandedBytes}).`,
        archivePath,
        null,
        s.ctx.limits.expandedBytes,
        cumulativeBytes,
      );
    }
    const memberPath = toMemberPath(archivePath);
    dependencies.push(memberPath);
    spans.push({
      tag: "FILE",
      start: found.block.offset as Offset,
      size: found.block.compressedSize as Length,
      parent: 0,
    });
    records.push({
      tag: "FILE",
      key: String(records.length),
      fields: {
        path: memberPath,
        archivePath,
        size: found.block.size,
        compressedSize: found.block.compressedSize,
        flags: found.block.flags >>> 0,
        locale: found.hash.locale,
        platform: found.hash.platform,
        sha256: sha256(data),
      },
      payload: data,
    });
  }

  spans.push({
    tag: "HASH",
    start: archive.hashTablePos as Offset,
    size: (archive.hashTableSize * HASH_ENTRY_SIZE) as Length,
    parent: 0,
  });
  spans.push({
    tag: "BLOCK",
    start: archive.blockTablePos as Offset,
    size: (archive.blockTableSize * BLOCK_ENTRY_SIZE) as Length,
    parent: 0,
  });

  return {
    family: "mpq",
    version: "1.0",
    records,
    spans,
    dependencies,
    bounds: null,
    faces: [],
    original,
  };
}

export function validate(m: Model, s: Spec): readonly Finding[] {
  const findings: Finding[] = [];
  if (m.family !== "mpq") {
    findings.push({
      code: "MPQ_WRONG_FAMILY",
      severity: "error",
      phase: "verify",
      message: `Expected model family "mpq", got "${m.family}".`,
    });
    return findings;
  }
  const seen = new Set<string>();
  let totalBytes = 0;
  for (const rec of m.records) {
    if (rec.tag !== "FILE") {
      findings.push({
        code: "MPQ_UNKNOWN_RECORD_TAG",
        severity: "error",
        phase: "structure",
        message: `Unexpected record tag "${rec.tag}" in MPQ model.`,
      });
      continue;
    }
    const rawPath =
      typeof rec.fields["archivePath"] === "string"
        ? rec.fields["archivePath"]
        : typeof rec.fields["path"] === "string"
          ? rec.fields["path"]
          : null;
    if (rawPath === null) {
      findings.push({
        code: "MPQ_MISSING_PATH",
        severity: "error",
        phase: "structure",
        message: `Record "${rec.key}" is missing a path field.`,
      });
      continue;
    }
    let normalized: string;
    try {
      normalized = normalizeToArchivePath(rawPath, true);
    } catch (err) {
      findings.push({
        code: err instanceof HmdError ? err.problem.code : "MPQ_INVALID_NAME",
        severity: "error",
        phase: "structure",
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }
    const upper = normalized.toUpperCase();
    if (seen.has(upper)) {
      findings.push({
        code: "MPQ_DUPLICATE_MEMBER",
        severity: "error",
        phase: "structure",
        message: `Duplicate archive member "${normalized}".`,
      });
    }
    seen.add(upper);
    if (rec.payload.byteLength > s.ctx.limits.memberBytes) {
      findings.push({
        code: "MPQ_MEMBER_SIZE_LIMIT",
        severity: "error",
        phase: "structure",
        message: `Member "${normalized}" exceeds memberBytes limit.`,
      });
    }
    totalBytes += rec.payload.byteLength;
  }
  if (m.records.length > s.ctx.limits.files) {
    findings.push({
      code: "MPQ_FILE_LIMIT",
      severity: "error",
      phase: "structure",
      message: `Archive member count (${m.records.length}) exceeds files limit (${s.ctx.limits.files}).`,
    });
  }
  if (totalBytes > s.ctx.limits.expandedBytes) {
    findings.push({
      code: "MPQ_EXPANDED_LIMIT",
      severity: "error",
      phase: "structure",
      message: `Cumulative member size (${totalBytes}) exceeds expandedBytes limit (${s.ctx.limits.expandedBytes}).`,
    });
  }
  return findings;
}

export function planLayout(m: Model, s: Spec): Layout {
  if (m.family !== "mpq") {
    throw mpqError(
      2,
      "MPQ_WRONG_FAMILY",
      `Expected model family "mpq", got "${m.family}".`,
      null,
      null,
      "mpq",
      m.family,
    );
  }
  const userInputs: { readonly path: string; readonly bytes: Bytes }[] = [];
  for (const rec of m.records) {
    if (rec.tag !== "FILE") {
      throw mpqError(
        2,
        "MPQ_UNKNOWN_RECORD_TAG",
        `Unexpected record tag "${rec.tag}".`,
        null,
        null,
        "FILE",
        rec.tag,
      );
    }
    const rawPath =
      typeof rec.fields["path"] === "string"
        ? rec.fields["path"]
        : typeof rec.fields["archivePath"] === "string"
          ? rec.fields["archivePath"]
          : null;
    if (rawPath === null) {
      throw mpqError(
        2,
        "MPQ_MISSING_PATH",
        `Record "${rec.key}" is missing a path field.`,
        null,
        null,
        "string path",
        null,
      );
    }
    if (rawPath.replaceAll("/", "\\").toLowerCase() === LISTFILE_NAME) {
      continue;
    }
    userInputs.push({ path: rawPath, bytes: rec.payload });
  }

  const prepared = buildPreparedEntries(userInputs, s);
  const assembled = assembleArchiveBytes(prepared);
  const dependencies = prepared.map((e) => e.memberPath);

  const plannedModel: Model = {
    family: "mpq",
    version: "1.0",
    records: assembled.records,
    spans: assembled.spans,
    dependencies,
    bounds: null,
    faces: [],
    original: null,
  };

  return {
    size: assembled.bytes.byteLength as Length,
    spans: assembled.spans,
    model: plannedModel,
  };
}

export function write(l: Layout, s: Spec): Bytes {
  const userInputs: { readonly path: string; readonly bytes: Bytes }[] = [];
  for (const rec of l.model.records) {
    const rawPath =
      typeof rec.fields["path"] === "string"
        ? rec.fields["path"]
        : typeof rec.fields["archivePath"] === "string"
          ? rec.fields["archivePath"]
          : null;
    if (rawPath === null) {
      throw mpqError(
        2,
        "MPQ_MISSING_PATH",
        `Layout record "${rec.key}" is missing a path field.`,
        null,
        null,
        "string path",
        null,
      );
    }
    if (rawPath.replaceAll("/", "\\").toLowerCase() === LISTFILE_NAME) {
      continue;
    }
    userInputs.push({ path: rawPath, bytes: rec.payload });
  }
  const prepared = buildPreparedEntries(userInputs, s);
  const assembled = assembleArchiveBytes(prepared);
  return assembled.bytes;
}

export function rebuild(b: Bytes, e: readonly Edit[], s: Spec): Bytes {
  const current = read(b, s);
  const mutable: RecordData[] = current.records.filter((r) => {
    const rawPath =
      typeof r.fields["archivePath"] === "string"
        ? r.fields["archivePath"]
        : typeof r.fields["path"] === "string"
          ? r.fields["path"]
          : "";
    return rawPath.replaceAll("/", "\\").toLowerCase() !== LISTFILE_NAME;
  });

  for (const edit of e) {
    if (edit.op === "remove") {
      const idx = mutable.findIndex((r) => r.tag === edit.tag && r.key === edit.key);
      if (idx < 0) {
        throw mpqError(
          2,
          "MPQ_EDIT_NOT_FOUND",
          `Cannot remove missing record ${edit.tag}:${edit.key}.`,
          null,
          null,
          `${edit.tag}:${edit.key}`,
          "absent",
        );
      }
      mutable.splice(idx, 1);
    } else if (edit.op === "replace") {
      const idx = mutable.findIndex(
        (r) => r.tag === edit.record.tag && r.key === edit.record.key,
      );
      if (idx < 0) {
        throw mpqError(
          2,
          "MPQ_EDIT_NOT_FOUND",
          `Cannot replace missing record ${edit.record.tag}:${edit.record.key}.`,
          null,
          null,
          `${edit.record.tag}:${edit.record.key}`,
          "absent",
        );
      }
      mutable[idx] = edit.record;
    } else {
      mutable.push({
        ...edit.record,
        key: String(mutable.length),
      });
    }
  }

  const nextModel: Model = {
    family: "mpq",
    version: "1.0",
    records: mutable,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
  const layout = planLayout(nextModel, s);
  return write(layout, s);
}

export function pack(files: readonly FileData[], s: Spec): Bytes {
  const prepared = buildPreparedEntries(files, s);
  const assembled = assembleArchiveBytes(prepared);
  return assembled.bytes;
}

export function extract(b: Bytes, s: Spec): readonly FileData[] {
  const model = read(b, s);
  const out: FileData[] = [];
  for (const rec of model.records) {
    const p = rec.fields["path"] as Path;
    const copy = new Uint8Array(rec.payload.byteLength);
    copy.set(rec.payload);
    out.push({ path: p, bytes: copy });
  }
  return out;
}
