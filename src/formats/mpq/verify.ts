import { inflateSync } from "node:zlib";
import { checkedSize, view } from "../../core/binary.ts";
import { HmdError } from "../../core/errors.ts";
import { member } from "../../core/fs-safe.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Bytes,
  Digest,
  Finding,
  Inspection,
  Length,
  Model,
  Offset,
  Path,
  Sha,
  Span,
  Spec,
} from "../../core/types.ts";

// Independent MPQ v1 verifier: never imports ./index.ts.

const MPQ_MAGIC_LE = 0x1a51504d;
const MPQ_USER_DATA_LE = 0x1b51504d;
const MIN_HEADER_LEN = 32;
const FORMAT_V1 = 0;
const HASH_ENTRY_BYTES = 16;
const BLOCK_ENTRY_BYTES = 16;
const EMPTY_SLOT = 0xffffffff;
const DELETED_SLOT = 0xfffffffe;

const BIT_IMPLODE = 0x00000100;
const BIT_COMPRESS = 0x00000200;
const BIT_ENCRYPTED = 0x00010000;
const BIT_FIX_KEY = 0x00020000;
const BIT_SINGLE_UNIT = 0x01000000;
const BIT_DELETE_MARKER = 0x02000000;
const BIT_SECTOR_CRC = 0x04000000;
const BIT_EXISTS = 0x80000000;

const ZLIB_MASK = 0x02;
const LISTFILE = "(listfile)";
const decoder = new TextDecoder("utf-8", { fatal: true });

function initStormTable(): Uint32Array {
  const tbl = new Uint32Array(0x500);
  let state = 0x00100001;
  for (let i = 0; i < 0x100; i++) {
    let slot = i;
    for (let j = 0; j < 5; j++) {
      state = (state * 125 + 3) % 0x2aaaab;
      const hi = (state & 0xffff) << 16;
      state = (state * 125 + 3) % 0x2aaaab;
      const lo = state & 0xffff;
      tbl[slot] = (hi | lo) >>> 0;
      slot += 0x100;
    }
  }
  return tbl;
}

const STORM_TABLE = initStormTable();

function stormHash(name: string, kind: number): number {
  let s1 = 0x7fed7fed;
  let s2 = 0xeeeeeeee;
  for (let i = 0; i < name.length; i++) {
    let code = name.charCodeAt(i);
    if (code >= 0x61 && code <= 0x7a) {
      code -= 0x20;
    } else if (code === 0x2f) {
      code = 0x5c;
    }
    const mix = STORM_TABLE[(kind << 8) + (code & 0xff)]!;
    s1 = (mix ^ ((s1 + s2) >>> 0)) >>> 0;
    s2 = (code + s1 + s2 + (s2 << 5) + 3) >>> 0;
  }
  return s1 >>> 0;
}

function decryptInPlace(buf: Uint8Array, initialKey: number): void {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let key = initialKey >>> 0;
  let s2 = 0xeeeeeeee;
  const wordCount = buf.byteLength >>> 2;
  for (let i = 0; i < wordCount; i++) {
    s2 = (s2 + STORM_TABLE[0x400 + (key & 0xff)]!) >>> 0;
    const raw = dv.getUint32(i * 4, true);
    const decoded = (raw ^ ((key + s2) >>> 0)) >>> 0;
    dv.setUint32(i * 4, decoded, true);
    key = ((((~key << 21) >>> 0) + 0x11111111) | (key >>> 11)) >>> 0;
    s2 = (decoded + s2 + (s2 << 5) + 3) >>> 0;
  }
}

const KEY_HASH_TABLE = stormHash("(hash table)", 3);
const KEY_BLOCK_TABLE = stormHash("(block table)", 3);

function fail(
  exit: 2 | 3 | 4 | 6,
  code: string,
  message: string,
  path: string | null = null,
  span: Span | null = null,
): HmdError {
  return new HmdError({
    exit,
    code,
    stage: "mpq-verify",
    message,
    path,
    span,
    profile: null,
    expected: null,
    observed: null,
    retryable: false,
  });
}

type RawBlock = {
  readonly offset: number;
  readonly stored: number;
  readonly size: number;
  readonly flags: number;
};

type RawHash = {
  readonly a: number;
  readonly b: number;
  readonly locale: number;
  readonly platform: number;
  readonly blockIndex: number;
};

function lookupBlock(
  hashes: readonly RawHash[],
  blocks: readonly RawBlock[],
  name: string,
): { readonly blockIndex: number; readonly block: RawBlock; readonly locale: number } | null {
  const n = hashes.length;
  if (n === 0) return null;
  const start = stormHash(name, 0) % n;
  const wantA = stormHash(name, 1);
  const wantB = stormHash(name, 2);
  let fallback: { readonly blockIndex: number; readonly block: RawBlock; readonly locale: number } | null = null;
  for (let step = 0; step < n; step++) {
    const slot = hashes[(start + step) % n]!;
    if (slot.blockIndex === EMPTY_SLOT) break;
    if (slot.blockIndex === DELETED_SLOT) continue;
    if (slot.a !== wantA || slot.b !== wantB) continue;
    if (slot.blockIndex >= blocks.length) {
      throw fail(2, "MPQ_VERIFY_BAD_BLOCK_INDEX", `Hash slot points past block table for "${name}".`, name);
    }
    const blk = blocks[slot.blockIndex]!;
    if (!(blk.flags & BIT_EXISTS)) continue;
    if (blk.flags & BIT_DELETE_MARKER) return null;
    if (slot.locale === 0 && slot.platform === 0) {
      return { blockIndex: slot.blockIndex, block: blk, locale: slot.locale };
    }
    if (fallback === null) {
      fallback = { blockIndex: slot.blockIndex, block: blk, locale: slot.locale };
    }
  }
  return fallback;
}

function inflateExact(src: Bytes, expectedLen: number, name: string): Bytes {
  if (src.byteLength === 0) {
    throw fail(2, "MPQ_VERIFY_EMPTY_SECTOR", `Empty compressed sector in "${name}".`, name);
  }
  const mask = src[0]!;
  if (mask !== ZLIB_MASK) {
    throw fail(2, "MPQ_VERIFY_UNSUPPORTED_CODEC", `Unsupported compression mask 0x${mask.toString(16)} in "${name}".`, name);
  }
  let buf: Buffer;
  try {
    buf = inflateSync(src.subarray(1), { maxOutputLength: expectedLen });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw fail(6, "MPQ_VERIFY_INFLATE_ERROR", `Decompression failed for "${name}": ${msg}`, name);
  }
  if (buf.byteLength !== expectedLen) {
    throw fail(
      2,
      "MPQ_VERIFY_SIZE_MISMATCH",
      `Decompressed length mismatch for "${name}": got ${buf.byteLength}, expected ${expectedLen}.`,
      name,
    );
  }
  const out = new Uint8Array(expectedLen);
  out.set(buf);
  return out;
}

function readBlockPayload(
  archive: Bytes,
  sectorSize: number,
  blk: RawBlock,
  name: string,
  maxMemberBytes: number,
): Bytes {
  if (blk.flags & BIT_IMPLODE) {
    throw fail(2, "MPQ_VERIFY_UNSUPPORTED_CODEC", `PKWARE implode is unsupported in "${name}".`, name);
  }
  if (blk.size > maxMemberBytes) {
    throw fail(
      6,
      "MPQ_VERIFY_MEMBER_LIMIT",
      `Member "${name}" size ${blk.size} exceeds memberBytes limit ${maxMemberBytes}.`,
      name,
    );
  }
  if (blk.size === 0) {
    if (blk.stored !== 0) {
      throw fail(2, "MPQ_VERIFY_BAD_EMPTY_BLOCK", `Empty member "${name}" has non-zero stored size.`, name);
    }
    return new Uint8Array(0);
  }

  let key = 0;
  if (blk.flags & BIT_ENCRYPTED) {
    const slash = Math.max(name.lastIndexOf("\\"), name.lastIndexOf("/"));
    key = stormHash(name.slice(slash + 1), 3);
    if (blk.flags & BIT_FIX_KEY) {
      key = ((key + blk.offset) ^ blk.size) >>> 0;
    }
  }

  const slice = archive.subarray(blk.offset, blk.offset + blk.stored);

  if (blk.flags & BIT_SINGLE_UNIT) {
    const copy = new Uint8Array(slice.byteLength);
    copy.set(slice);
    if (blk.flags & BIT_ENCRYPTED) decryptInPlace(copy, key);
    if ((blk.flags & BIT_COMPRESS) && copy.byteLength < blk.size) {
      return inflateExact(copy, blk.size, name);
    }
    if (copy.byteLength !== blk.size) {
      throw fail(2, "MPQ_VERIFY_SIZE_MISMATCH", `Single-unit size mismatch in "${name}".`, name);
    }
    return copy;
  }

  if (!(blk.flags & BIT_COMPRESS)) {
    if (blk.stored !== blk.size) {
      throw fail(2, "MPQ_VERIFY_SIZE_MISMATCH", `Raw block size mismatch in "${name}".`, name);
    }
    const copy = new Uint8Array(blk.size);
    copy.set(slice);
    if (blk.flags & BIT_ENCRYPTED) {
      const nSec = Math.ceil(blk.size / sectorSize);
      for (let i = 0; i < nSec; i++) {
        const s = i * sectorSize;
        const e = Math.min(blk.size, s + sectorSize);
        decryptInPlace(copy.subarray(s, e), (key + i) >>> 0);
      }
    }
    return copy;
  }

  const nSec = Math.ceil(blk.size / sectorSize);
  const hasCrc = (blk.flags & BIT_SECTOR_CRC) !== 0;
  const tblLen = checkedSize(nSec + 1 + (hasCrc ? 1 : 0), 4, blk.stored);
  const tblBuf = new Uint8Array(tblLen);
  tblBuf.set(slice.subarray(0, tblLen));
  if (blk.flags & BIT_ENCRYPTED) decryptInPlace(tblBuf, (key - 1) >>> 0);
  const tblDv = view(tblBuf, 0, tblLen);

  const offsets: number[] = [];
  for (let i = 0; i <= nSec; i++) {
    offsets.push(tblDv.getUint32(i * 4, true));
  }
  if (offsets[0]! !== tblLen) {
    throw fail(2, "MPQ_VERIFY_BAD_SECTOR_TABLE", `Invalid initial sector offset in "${name}".`, name);
  }
  if (!hasCrc && offsets[nSec]! !== blk.stored) {
    throw fail(2, "MPQ_VERIFY_BAD_SECTOR_TABLE", `Final sector offset mismatch in "${name}".`, name);
  }

  const out = new Uint8Array(blk.size);
  for (let i = 0; i < nSec; i++) {
    const start = offsets[i]!;
    const end = offsets[i + 1]!;
    if (end < start || end > blk.stored) {
      throw fail(2, "MPQ_VERIFY_BAD_SECTOR_SPAN", `Corrupt sector span [${start}, ${end}) in "${name}".`, name);
    }
    const want = Math.min(sectorSize, blk.size - i * sectorSize);
    const secBuf = new Uint8Array(end - start);
    secBuf.set(slice.subarray(start, end));
    if (blk.flags & BIT_ENCRYPTED) decryptInPlace(secBuf, (key + i) >>> 0);
    if (secBuf.byteLength < want) {
      out.set(inflateExact(secBuf, want, name), i * sectorSize);
    } else if (secBuf.byteLength === want) {
      out.set(secBuf, i * sectorSize);
    } else {
      throw fail(2, "MPQ_VERIFY_SECTOR_OVERFLOW", `Stored sector exceeds expected size in "${name}".`, name);
    }
  }
  return out;
}

export function inspect(b: Bytes, s: Spec): Inspection {
  const digest: Sha = sha256(b);
  const findings: Finding[] = [];

  if (b.byteLength < MIN_HEADER_LEN) {
    throw fail(2, "MPQ_VERIFY_TRUNCATED", "Buffer too small for MPQ v1 header.");
  }
  const hdr = view(b, 0, MIN_HEADER_LEN);
  const magic = hdr.getUint32(0, true);
  if (magic === MPQ_USER_DATA_LE) {
    throw fail(2, "MPQ_VERIFY_USER_DATA", "MPQ user-data prefix is not supported.");
  }
  if (magic !== MPQ_MAGIC_LE) {
    throw fail(2, "MPQ_VERIFY_BAD_MAGIC", `Invalid MPQ magic 0x${magic.toString(16)}.`);
  }
  const headerSize = hdr.getUint32(4, true);
  const archiveSize = hdr.getUint32(8, true);
  const formatVersion = hdr.getUint16(12, true);
  const sectorShift = hdr.getUint16(14, true);
  const hashPos = hdr.getUint32(16, true);
  const blockPos = hdr.getUint32(20, true);
  const hashCount = hdr.getUint32(24, true);
  const blockCount = hdr.getUint32(28, true);

  if (headerSize < MIN_HEADER_LEN) {
    throw fail(2, "MPQ_VERIFY_BAD_HEADER", `Invalid headerSize ${headerSize}.`);
  }
  if (archiveSize < headerSize || archiveSize > b.byteLength) {
    throw fail(2, "MPQ_VERIFY_BAD_SIZE", `archiveSize (${archiveSize}) exceeds buffer (${b.byteLength}).`);
  }
  if (formatVersion !== FORMAT_V1) {
    throw fail(2, "MPQ_VERIFY_BAD_VERSION", `Unsupported format version ${formatVersion}.`);
  }
  if (sectorShift > 16) {
    throw fail(6, "MPQ_VERIFY_BAD_SECTOR_SHIFT", `sectorShift ${sectorShift} exceeds limit.`);
  }
  if (hashCount === 0) {
    throw fail(2, "MPQ_VERIFY_EMPTY_HASH", "Hash table entry count is zero.");
  }
  if ((hashCount & (hashCount - 1)) !== 0) {
    throw fail(2, "MPQ_VERIFY_BAD_HASH_SIZE", `Hash table entry count (${hashCount}) must be a power of two.`);
  }

  const sectorSize = 512 << sectorShift;
  const maxEntries = Math.max(1024, s.ctx.limits.files * 64);
  const hashBytesLen = checkedSize(
    hashCount,
    HASH_ENTRY_BYTES,
    Math.min(archiveSize, checkedSize(maxEntries, HASH_ENTRY_BYTES, 0xffffffff)),
  );
  const blockBytesLen = checkedSize(
    blockCount,
    BLOCK_ENTRY_BYTES,
    Math.min(archiveSize, checkedSize(maxEntries, BLOCK_ENTRY_BYTES, 0xffffffff)),
  );

  if (hashPos < MIN_HEADER_LEN || BigInt(hashPos) + BigInt(hashBytesLen) > BigInt(archiveSize)) {
    throw fail(2, "MPQ_VERIFY_BAD_HASH_SPAN", "Hash table span out of bounds.");
  }
  if (blockPos < MIN_HEADER_LEN || BigInt(blockPos) + BigInt(blockBytesLen) > BigInt(archiveSize)) {
    throw fail(2, "MPQ_VERIFY_BAD_BLOCK_SPAN", "Block table span out of bounds.");
  }

  // Check header/table overlaps before decrypting tables
  const tableSpans: { start: bigint; end: bigint; label: string }[] = [
    { start: 0n, end: BigInt(headerSize), label: "header" },
    { start: BigInt(hashPos), end: BigInt(hashPos) + BigInt(hashBytesLen), label: "hash table" },
    { start: BigInt(blockPos), end: BigInt(blockPos) + BigInt(blockBytesLen), label: "block table" },
  ].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (let i = 1; i < tableSpans.length; i++) {
    const prev = tableSpans[i - 1]!;
    const cur = tableSpans[i]!;
    if (prev.end > cur.start) {
      throw fail(
        2,
        "MPQ_VERIFY_OVERLAPPING_SPAN",
        `Overlapping MPQ spans: ${prev.label} [${prev.start}, ${prev.end}) overlaps ${cur.label} [${cur.start}, ${cur.end}).`,
      );
    }
  }

  if (archiveSize < b.byteLength) {
    findings.push({
      code: "MPQ_TRAILING_BYTES",
      severity: "warning",
      phase: "verify",
      message: `Archive contains ${b.byteLength - archiveSize} trailing bytes after header archiveSize.`,
    });
  }

  const hashRaw = new Uint8Array(hashBytesLen);
  hashRaw.set(b.subarray(hashPos, hashPos + hashBytesLen));
  decryptInPlace(hashRaw, KEY_HASH_TABLE);
  const hashDv = view(hashRaw, 0, hashBytesLen);
  const hashes: RawHash[] = [];
  for (let i = 0; i < hashCount; i++) {
    const off = i * HASH_ENTRY_BYTES;
    hashes.push({
      a: hashDv.getUint32(off, true),
      b: hashDv.getUint32(off + 4, true),
      locale: hashDv.getUint16(off + 8, true),
      platform: hashDv.getUint8(off + 10),
      blockIndex: hashDv.getUint32(off + 12, true),
    });
  }

  const blockRaw = new Uint8Array(blockBytesLen);
  blockRaw.set(b.subarray(blockPos, blockPos + blockBytesLen));
  decryptInPlace(blockRaw, KEY_BLOCK_TABLE);
  const blockDv = view(blockRaw, 0, blockBytesLen);
  const blocks: RawBlock[] = [];
  for (let i = 0; i < blockCount; i++) {
    const off = i * BLOCK_ENTRY_BYTES;
    const offset = blockDv.getUint32(off, true);
    const stored = blockDv.getUint32(off + 4, true);
    const size = blockDv.getUint32(off + 8, true);
    const flags = blockDv.getUint32(off + 12, true);
    if (flags & BIT_EXISTS) {
      if (offset < MIN_HEADER_LEN || BigInt(offset) + BigInt(stored) > BigInt(archiveSize)) {
        throw fail(2, "MPQ_VERIFY_BAD_BLOCK_SPAN", `Block ${i} span out of archive bounds.`);
      }
    }
    blocks.push({ offset, stored, size, flags });
  }

  // Detect overlapping table/block/header spans
  const occupied: { start: bigint; end: bigint; label: string }[] = [
    { start: 0n, end: BigInt(headerSize), label: "header" },
    { start: BigInt(hashPos), end: BigInt(hashPos) + BigInt(hashBytesLen), label: "hash table" },
    { start: BigInt(blockPos), end: BigInt(blockPos) + BigInt(blockBytesLen), label: "block table" },
  ];
  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i]!;
    if ((blk.flags & BIT_EXISTS) && blk.stored > 0) {
      occupied.push({
        start: BigInt(blk.offset),
        end: BigInt(blk.offset) + BigInt(blk.stored),
        label: `block ${i}`,
      });
    }
  }
  occupied.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (let i = 1; i < occupied.length; i++) {
    const prev = occupied[i - 1]!;
    const cur = occupied[i]!;
    if (prev.end > cur.start) {
      throw fail(
        2,
        "MPQ_VERIFY_OVERLAPPING_SPAN",
        `Overlapping MPQ spans: ${prev.label} [${prev.start}, ${prev.end}) overlaps ${cur.label} [${cur.start}, ${cur.end}).`,
      );
    }
  }

  const spans: Span[] = [
    { tag: "HDR", start: 0 as Offset, size: MIN_HEADER_LEN as Length, parent: null },
  ];
  const namedBlocks = new Set<number>();
  const members: (Digest & { readonly path: Path })[] = [];
  const dependencies: Path[] = [];
  let cumulativeBytes = 0;
  let coverage: "complete" | "unverified" = "complete";

  const listfileEntry = lookupBlock(hashes, blocks, LISTFILE);
  if (listfileEntry === null) {
    coverage = "unverified";
    findings.push({
      code: "MPQ_MISSING_LISTFILE",
      severity: "warning",
      phase: "verify",
      message: "Archive has no (listfile); completeness cannot be proven.",
    });
  } else {
    const lfBytes = readBlockPayload(
      b,
      sectorSize,
      listfileEntry.block,
      LISTFILE,
      s.ctx.limits.memberBytes,
    );
    let lfText: string;
    try {
      lfText = decoder.decode(lfBytes);
    } catch {
      throw fail(2, "MPQ_VERIFY_BAD_LISTFILE", "(listfile) contains invalid UTF-8.", LISTFILE);
    }
    const lines = lfText.split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length > s.ctx.limits.files) {
      throw fail(6, "MPQ_VERIFY_FILE_LIMIT", `(listfile) entry count exceeds files limit.`, LISTFILE);
    }
    for (const line of lines) {
      const entry = lookupBlock(hashes, blocks, line);
      if (entry === null) {
        coverage = "unverified";
        findings.push({
          code: "MPQ_LISTFILE_DANGLING",
          severity: "error",
          phase: "verify",
          message: `(listfile) entry "${line}" was not found in hash table.`,
        });
        continue;
      }
      const data = readBlockPayload(
        b,
        sectorSize,
        entry.block,
        line,
        s.ctx.limits.memberBytes,
      );
      cumulativeBytes += data.byteLength;
      if (cumulativeBytes > s.ctx.limits.expandedBytes) {
        throw fail(
          6,
          "MPQ_VERIFY_EXPANDED_LIMIT",
          `Cumulative extracted bytes (${cumulativeBytes}) exceed expandedBytes limit (${s.ctx.limits.expandedBytes}).`,
          line,
        );
      }
      if (!namedBlocks.has(entry.blockIndex)) {
        namedBlocks.add(entry.blockIndex);
        spans.push({
          tag: "FILE",
          start: entry.block.offset as Offset,
          size: entry.block.stored as Length,
          parent: 0,
        });
        const safePath = member(line.replaceAll("\\", "/"));
        dependencies.push(safePath);
        members.push({
          path: safePath,
          sha256: sha256(data),
          byteCount: data.byteLength,
        });
      }
    }
  }

  const unnamedBlocks: number[] = [];
  for (let i = 0; i < blocks.length; i++) {
    if ((blocks[i]!.flags & BIT_EXISTS) && !namedBlocks.has(i)) {
      unnamedBlocks.push(i);
    }
  }
  if (unnamedBlocks.length > 0) {
    coverage = "unverified";
    findings.push({
      code: "MPQ_UNNAMED_BLOCKS",
      severity: "warning",
      phase: "verify",
      message: `${unnamedBlocks.length} existing block(s) are not named in (listfile).`,
    });
  }

  spans.push({
    tag: "HASH",
    start: hashPos as Offset,
    size: hashBytesLen as Length,
    parent: 0,
  });
  spans.push({
    tag: "BLOCK",
    start: blockPos as Offset,
    size: blockBytesLen as Length,
    parent: 0,
  });

  return {
    sha256: digest,
    byteCount: b.byteLength,
    family: "mpq",
    version: "1.0",
    spans,
    counts: {
      blocks: blockCount,
      hashEntries: hashCount,
      members: members.length,
      unnamedBlocks: unnamedBlocks.length,
    },
    dependencies,
    bounds: null,
    findings,
    coverage,
    header: {
      magic: "MPQ\\x1a",
      headerSize,
      archiveSize,
      formatVersion,
      sectorSizeShift: sectorShift,
      sectorSize,
      hashTablePos: hashPos,
      blockTablePos: blockPos,
      hashTableSize: hashCount,
      blockTableSize: blockCount,
    },
    members,
    unnamedBlocks,
  };
}

export function verify(b: Bytes, expected: Model, s: Spec): Inspection {
  const result = inspect(b, s);
  const findings: Finding[] = [...result.findings];

  if (expected.family !== "mpq") {
    throw fail(2, "MPQ_VERIFY_WRONG_FAMILY", `Expected model family "mpq", got "${expected.family}".`);
  }

  const actualByUpper = new Map<string, Digest & { readonly path: Path }>();
  for (const m of result.members) {
    actualByUpper.set(m.path.toUpperCase(), m);
  }

  const expectedByUpper = new Map<string, { readonly path: string; readonly digest: Sha; readonly byteCount: number }>();
  for (const rec of expected.records) {
    const rawPath =
      typeof rec.fields["path"] === "string"
        ? rec.fields["path"]
        : typeof rec.fields["archivePath"] === "string"
          ? rec.fields["archivePath"].replaceAll("\\", "/")
          : null;
    if (rawPath === null) {
      findings.push({
        code: "MPQ_VERIFY_EXPECTED_NO_PATH",
        severity: "error",
        phase: "verify",
        message: `Expected record "${rec.key}" has no path field.`,
      });
      continue;
    }
    expectedByUpper.set(rawPath.toUpperCase(), {
      path: rawPath,
      digest: sha256(rec.payload),
      byteCount: rec.payload.byteLength,
    });
  }

  for (const [upper, exp] of expectedByUpper) {
    const act = actualByUpper.get(upper);
    if (act === undefined) {
      findings.push({
        code: "MPQ_VERIFY_MISSING_MEMBER",
        severity: "error",
        phase: "verify",
        message: `Expected member "${exp.path}" is missing from archive.`,
      });
      continue;
    }
    if (act.byteCount !== exp.byteCount || act.sha256 !== exp.digest) {
      findings.push({
        code: "MPQ_VERIFY_MEMBER_MISMATCH",
        severity: "error",
        phase: "verify",
        message: `Member "${exp.path}" digest or size mismatch (expected ${exp.byteCount}:${exp.digest}, got ${act.byteCount}:${act.sha256}).`,
      });
    }
  }

  for (const [upper, act] of actualByUpper) {
    if (!expectedByUpper.has(upper)) {
      findings.push({
        code: "MPQ_VERIFY_EXTRA_MEMBER",
        severity: "error",
        phase: "verify",
        message: `Unexpected member "${act.path}" present in archive.`,
      });
    }
  }

  if (findings.some((f) => f.severity === "error")) {
    throw fail(
      2,
      "MPQ_VERIFY_MISMATCH",
      `MPQ verification failed with ${findings.filter((f) => f.severity === "error").length} error(s).`,
    );
  }

  return {
    ...result,
    findings,
  };
}
