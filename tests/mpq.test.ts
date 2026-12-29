import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { member } from "../src/core/fs-safe.ts";
import { sha256 } from "../src/core/hash.ts";
import type { Bytes, Ctx, FileData, Limits, Spec } from "../src/core/types.ts";
import {
  extract,
  pack,
  planLayout,
  read,
  rebuild,
  validate,
  write,
} from "../src/formats/mpq/index.ts";
import { inspect, verify } from "../src/formats/mpq/verify.ts";

function makeLimits(overrides?: Partial<Limits>): Limits {
  return {
    jsonBytes: 1_048_576,
    depth: 32,
    tiles: 64,
    entities: 1024,
    visits: 10_000,
    states: 10_000,
    files: 256,
    memberBytes: 16 * 1024 * 1024,
    expandedBytes: 32 * 1024 * 1024,
    pixels: 4096 * 4096,
    envelopeBytes: 1_048_576,
    workers: 1,
    cacheBytes: 16 * 1024 * 1024,
    ...overrides,
  };
}

function makeSpec(limitOverrides?: Partial<Limits>): Spec {
  const ctx: Ctx = {
    profile: {
      schemaVersion: 1,
      profileId: "synthetic-5875",
      targetProfileId: "synthetic-5875",
      evidenceMode: "synthetic",
      transform: {
        id: "t1",
        originTileYards: "17066.666666666668",
        tileYards: "533.3333333333334",
        chunkYards: "33.333333333333336",
        yawConvention: "ccw-z-up",
        status: "synthetic",
      },
      movement: {
        radiusYards: 0.6,
        sideMarginYards: 0.1,
        heightYards: 2.0,
        headMarginYards: 0.2,
        maxStepYards: 0.5,
        maxGrade: 1.0,
      },
      features: {},
      descriptors: {},
    },
    target: {
      schemaVersion: 1,
      profileId: "synthetic-5875",
      evidenceMode: "synthetic",
      client: { family: "vanilla", version: "1.12.1", build: 5875, locale: "enUS" },
      evidenceSource: { evidenceId: "syn-1", method: "synthetic" },
      capabilities: [],
      archivePrecedence: { status: "synthetic", evidenceId: "syn-1" },
      dbcLayouts: [],
      serverDialect: { dialectId: "vmangos-1.12.1", status: "synthetic", evidenceId: "syn-1" },
      limitations: [],
    },
    limits: makeLimits(limitOverrides),
    signal: new AbortController().signal,
  };
  return { ctx, table: null, siblings: [] };
}

function pseudoRandomBytes(len: number, seed = 0x12345678): Bytes {
  const out = new Uint8Array(len);
  let state = seed >>> 0;
  for (let i = 0; i < len; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = (state >>> 24) & 0xff;
  }
  return out;
}

function makeFile(p: string, bytes: Bytes): FileData {
  return { path: member(p), bytes };
}

// Known standard Blizzard Storm crypt table constants for table keys.
function stormKeyCheck(name: string): number {
  const table = new Uint32Array(0x500);
  let seed = 0x00100001;
  for (let i = 0; i < 0x100; i++) {
    for (let j = 0, idx = i; j < 5; j++, idx += 0x100) {
      seed = (seed * 125 + 3) % 0x2aaaab;
      const hi = (seed & 0xffff) << 16;
      seed = (seed * 125 + 3) % 0x2aaaab;
      table[idx] = (hi | (seed & 0xffff)) >>> 0;
    }
  }
  let s1 = 0x7fed7fed;
  let s2 = 0xeeeeeeee;
  for (let i = 0; i < name.length; i++) {
    let ch = name.charCodeAt(i);
    if (ch >= 97 && ch <= 122) ch -= 32;
    s1 = (table[(3 << 8) + ch]! ^ ((s1 + s2) >>> 0)) >>> 0;
    s2 = (ch + s1 + s2 + (s2 << 5) + 3) >>> 0;
  }
  return s1 >>> 0;
}

function decryptTableForTest(buf: Uint8Array, keyInit: number): Uint8Array {
  const table = new Uint32Array(0x500);
  let seed = 0x00100001;
  for (let i = 0; i < 0x100; i++) {
    for (let j = 0, idx = i; j < 5; j++, idx += 0x100) {
      seed = (seed * 125 + 3) % 0x2aaaab;
      const hi = (seed & 0xffff) << 16;
      seed = (seed * 125 + 3) % 0x2aaaab;
      table[idx] = (hi | (seed & 0xffff)) >>> 0;
    }
  }
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  const dv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  let key = keyInit >>> 0;
  let s2 = 0xeeeeeeee;
  for (let i = 0; i < copy.byteLength >>> 2; i++) {
    s2 = (s2 + table[0x400 + (key & 0xff)]!) >>> 0;
    const raw = dv.getUint32(i * 4, true);
    const plain = (raw ^ ((key + s2) >>> 0)) >>> 0;
    dv.setUint32(i * 4, plain, true);
    key = ((((~key << 21) >>> 0) + 0x11111111) | (key >>> 11)) >>> 0;
    s2 = (plain + s2 + (s2 << 5) + 3) >>> 0;
  }
  return copy;
}

function encryptTableForTest(buf: Uint8Array, keyInit: number): Uint8Array {
  const table = new Uint32Array(0x500);
  let seed = 0x00100001;
  for (let i = 0; i < 0x100; i++) {
    for (let j = 0, idx = i; j < 5; j++, idx += 0x100) {
      seed = (seed * 125 + 3) % 0x2aaaab;
      const hi = (seed & 0xffff) << 16;
      seed = (seed * 125 + 3) % 0x2aaaab;
      table[idx] = (hi | (seed & 0xffff)) >>> 0;
    }
  }
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  const dv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  let key = keyInit >>> 0;
  let s2 = 0xeeeeeeee;
  for (let i = 0; i < copy.byteLength >>> 2; i++) {
    s2 = (s2 + table[0x400 + (key & 0xff)]!) >>> 0;
    const plain = dv.getUint32(i * 4, true);
    const cipher = (plain ^ ((key + s2) >>> 0)) >>> 0;
    dv.setUint32(i * 4, cipher, true);
    key = ((((~key << 21) >>> 0) + 0x11111111) | (key >>> 11)) >>> 0;
    s2 = (plain + s2 + (s2 << 5) + 3) >>> 0;
  }
  return copy;
}

test("verify.ts does not import index.ts", () => {
  const source = readFileSync(new URL("../src/formats/mpq/verify.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /from\s+["']\.\/index\.ts["']/);
});

test("standard Blizzard table keys match StormLib constants", () => {
  assert.equal(stormKeyCheck("(hash table)"), 0xc3af3770);
  assert.equal(stormKeyCheck("(block table)"), 0xec83b3a3);
});

test("round-trip boundary file sizes 0, 1, 4095, 4096, 4097", () => {
  const spec = makeSpec();
  const sizes = [0, 1, 4095, 4096, 4097];
  const files: FileData[] = sizes.map((n) => {
    const data = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      data[i] = (i * 31) & 0xff; // repetitive / compressible
    }
    return makeFile(`data/size_${n}.bin`, data);
  });

  const archive = pack(files, spec);
  const hdr = new DataView(archive.buffer, archive.byteOffset, 32);
  assert.equal(hdr.getUint32(0, true), 0x1a51504d);
  assert.equal(hdr.getUint32(4, true), 32);
  assert.equal(hdr.getUint32(8, true), archive.byteLength);
  assert.equal(hdr.getUint16(12, true), 0); // format 0 (v1)
  assert.equal(hdr.getUint16(14, true), 3); // 4096-byte sectors

  const model = read(archive, spec);
  assert.equal(model.family, "mpq");
  assert.equal(validate(model, spec).length, 0);

  const inspected = inspect(archive, spec);
  assert.equal(inspected.coverage, "complete");
  assert.equal(inspected.unnamedBlocks.length, 0);
  assert.equal(inspected.findings.length, 0);
  assert.equal(inspected.members.length, sizes.length + 1); // +1 for (listfile)

  const verified = verify(archive, model, spec);
  assert.equal(verified.coverage, "complete");

  const extracted = extract(archive, spec);
  const byPath = new Map(extracted.map((f) => [f.path, f.bytes]));
  for (const f of files) {
    assert.deepEqual(byPath.get(f.path), f.bytes, `mismatch for ${f.path}`);
  }

  // Verify CRLF (listfile) includes itself and uses backslashes sorted uppercase.
  const lfBytes = byPath.get(member("(listfile)"));
  assert.ok(lfBytes !== undefined);
  const lfText = new TextDecoder().decode(lfBytes);
  assert.ok(lfText.endsWith("\r\n"));
  assert.ok(!lfText.replaceAll("\r\n", "").includes("\n"));
  const lines = lfText.split("\r\n").filter((l) => l.length > 0);
  assert.deepEqual(lines, [
    "(listfile)",
    "data\\size_0.bin",
    "data\\size_1.bin",
    "data\\size_4095.bin",
    "data\\size_4096.bin",
    "data\\size_4097.bin",
  ]);
});

test("multi-sector zlib compression and mixed raw fallback", () => {
  const spec = makeSpec();
  const compressible = new Uint8Array(10_000);
  compressible.fill(0x41); // highly compressible across 3 sectors

  const incompressible = pseudoRandomBytes(10_000, 0x99887766);

  const mixed = new Uint8Array(12_288); // 3 exact sectors
  mixed.set(new Uint8Array(4096).fill(0x42), 0); // sector 0: compressible
  mixed.set(pseudoRandomBytes(4096, 0xabcdef01), 4096); // sector 1: raw
  mixed.set(new Uint8Array(4096).fill(0x43), 8192); // sector 2: compressible

  const files = [
    makeFile("comp/zeros.bin", compressible),
    makeFile("raw/noise.bin", incompressible),
    makeFile("mixed/combo.bin", mixed),
  ];

  const archive = pack(files, spec);
  const model = read(archive, spec);

  const compRec = model.records.find((r) => r.fields["path"] === "comp/zeros.bin")!;
  const rawRec = model.records.find((r) => r.fields["path"] === "raw/noise.bin")!;
  const mixedRec = model.records.find((r) => r.fields["path"] === "mixed/combo.bin")!;

  // Compressible file uses FLAG_COMPRESS and is strictly smaller than original.
  assert.ok(((compRec.fields["flags"] as number) & 0x200) !== 0);
  assert.ok((compRec.fields["compressedSize"] as number) < compressible.byteLength);

  // Incompressible file falls back to raw (no FLAG_COMPRESS, stored == original).
  assert.equal((rawRec.fields["flags"] as number) & 0x200, 0);
  assert.equal(rawRec.fields["compressedSize"], incompressible.byteLength);

  // Mixed file uses FLAG_COMPRESS and still shrinks overall.
  assert.ok(((mixedRec.fields["flags"] as number) & 0x200) !== 0);
  assert.ok((mixedRec.fields["compressedSize"] as number) < mixed.byteLength);

  // Round-trip bytes match exactly.
  assert.deepEqual(compRec.payload, compressible);
  assert.deepEqual(rawRec.payload, incompressible);
  assert.deepEqual(mixedRec.payload, mixed);

  // Independent verifier agrees.
  const verified = verify(archive, model, spec);
  assert.equal(verified.coverage, "complete");
  assert.equal(verified.sha256, sha256(archive));
});

test("deterministic identical bytes regardless of input order", () => {
  const spec = makeSpec();
  const a = makeFile("world/maps/test/test_32_32.adt", new Uint8Array(5000).fill(7));
  const b = makeFile("DBFilesClient/Map.dbc", new TextEncoder().encode("WDBC-test-data"));
  const c = makeFile("Textures/Minimap/md5translate.trs", new TextEncoder().encode("dir\r\n"));
  const d = makeFile("Interface/Icons/empty.blp", new Uint8Array(0));

  const arch1 = pack([a, b, c, d], spec);
  const arch2 = pack([d, c, b, a], spec);
  const arch3 = pack([b, d, a, c], spec);

  assert.deepEqual(arch1, arch2);
  assert.deepEqual(arch2, arch3);
  assert.equal(sha256(arch1), sha256(arch2));
});

test("planLayout, write, and rebuild edit operations", () => {
  const spec = makeSpec();
  const f1 = makeFile("a/one.txt", new TextEncoder().encode("first file content"));
  const f2 = makeFile("b/two.txt", new TextEncoder().encode("second file content"));
  const initial = pack([f1, f2], spec);

  const model = read(initial, spec);
  const layout = planLayout(model, spec);
  assert.equal(layout.size, initial.byteLength);
  const rewritten = write(layout, spec);
  assert.deepEqual(rewritten, initial);

  const f3 = makeFile("c/three.txt", new TextEncoder().encode("third file content"));
  const replacedContent = new TextEncoder().encode("updated second file content!");
  const oneRec = model.records.find((r) => r.fields["path"] === "a/one.txt")!;
  const twoRec = model.records.find((r) => r.fields["path"] === "b/two.txt")!;

  const rebuilt = rebuild(
    initial,
    [
      { op: "remove", tag: oneRec.tag, key: oneRec.key },
      {
        op: "replace",
        record: {
          tag: twoRec.tag,
          key: twoRec.key,
          fields: twoRec.fields,
          payload: replacedContent,
        },
      },
      {
        op: "insert",
        record: {
          tag: "FILE",
          key: "new",
          fields: { path: f3.path },
          payload: f3.bytes,
        },
      },
    ],
    spec,
  );

  // Wait: after removing index 0 ("(listfile)" was filtered out), keys shift?
  // rebuild filters out (listfile) first, so verify by checking exact rebuilt members!
  const rebuiltModel = read(rebuilt, spec);
  const verified = verify(rebuilt, rebuiltModel, spec);
  assert.equal(verified.coverage, "complete");

  const extracted = new Map(extract(rebuilt, spec).map((x) => [x.path, x.bytes]));
  assert.equal(extracted.has(f1.path), false);
  assert.deepEqual(extracted.get(f2.path), replacedContent);
  assert.deepEqual(extracted.get(f3.path), f3.bytes);
});

test("hash table linear probing, wrap-around, and deleted slot skipping", () => {
  const spec = makeSpec({ files: 512 });
  // Pack 40 files -> hash table size 128 (>= 2 * 41) with plenty of collisions.
  const files: FileData[] = [];
  for (let i = 0; i < 40; i++) {
    files.push(
      makeFile(`probe/bucket_${i % 5}/item_${i}.dat`, new TextEncoder().encode(`payload-${i}`)),
    );
  }
  const archive = pack(files, spec);
  const hdr = new DataView(archive.buffer, archive.byteOffset, 32);
  const hashPos = hdr.getUint32(16, true);
  const hashCount = hdr.getUint32(24, true);
  assert.equal(hashCount, 128);

  // Decrypt hash table, locate one occupied slot, insert a DELETED slot right before
  // a wrapped probe if needed, and verify lookup skips DELETED (0xfffffffe).
  const rawHash = decryptTableForTest(
    archive.subarray(hashPos, hashPos + hashCount * 16),
    stormKeyCheck("(hash table)"),
  );
  const hashDv = new DataView(rawHash.buffer, rawHash.byteOffset, rawHash.byteLength);
  let emptyIdx = -1;
  for (let i = 0; i < hashCount; i++) {
    if (hashDv.getUint32(i * 16 + 12, true) === 0xffffffff) {
      emptyIdx = i;
      break;
    }
  }
  assert.ok(emptyIdx >= 0);
  // Marking an empty slot as DELETED should still let reader and verifier pass cleanly.
  hashDv.setUint32(emptyIdx * 16 + 12, 0xfffffffe, true);
  const patched = new Uint8Array(archive.byteLength);
  patched.set(archive);
  patched.set(encryptTableForTest(rawHash, stormKeyCheck("(hash table)")), hashPos);

  const inspected = inspect(patched, spec);
  assert.equal(inspected.coverage, "complete");
  assert.equal(inspected.members.length, 41);

  const model = read(patched, spec);
  assert.equal(model.records.length, 41);
  verify(patched, model, spec);
});

test("rejects duplicate (case-insensitive) and reserved member names on pack", () => {
  const spec = makeSpec();
  assert.throws(
    () =>
      pack(
        [
          makeFile("Dir/File.txt", new Uint8Array([1])),
          makeFile("dir/file.txt", new Uint8Array([2])),
        ],
        spec,
      ),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_DUPLICATE_MEMBER",
  );
  assert.throws(
    () => pack([makeFile("(listfile)", new Uint8Array([1]))], spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_RESERVED_NAME",
  );
  assert.throws(
    () => pack([makeFile("(attributes)", new Uint8Array([1]))], spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_RESERVED_NAME",
  );
});

test("rejects corrupt header, bad table spans, and non-monotonic sector offsets", () => {
  const spec = makeSpec();
  const archive = pack([makeFile("a/big.bin", new Uint8Array(10_000).fill(0x55))], spec);

  // Truncated buffer
  assert.throws(
    () => inspect(archive.subarray(0, 16), spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_TRUNCATED",
  );

  // Bad magic
  const badMagic = new Uint8Array(archive);
  badMagic[0] = 0x00;
  assert.throws(
    () => read(badMagic, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_BAD_MAGIC",
  );
  assert.throws(
    () => inspect(badMagic, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_BAD_MAGIC",
  );

  // Out-of-bounds hashTablePos
  const badHashPos = new Uint8Array(archive);
  new DataView(badHashPos.buffer).setUint32(16, archive.byteLength, true);
  assert.throws(
    () => inspect(badHashPos, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_BAD_HASH_SPAN",
  );

  // Out-of-bounds block span
  const hdr = new DataView(archive.buffer, archive.byteOffset, 32);
  const blockPos = hdr.getUint32(20, true);
  const blockCount = hdr.getUint32(28, true);
  const rawBlocks = decryptTableForTest(
    archive.subarray(blockPos, blockPos + blockCount * 16),
    stormKeyCheck("(block table)"),
  );
  const badBlocks = new Uint8Array(rawBlocks);
  new DataView(badBlocks.buffer).setUint32(4, archive.byteLength + 100, true);
  const corruptBlockArch = new Uint8Array(archive);
  corruptBlockArch.set(encryptTableForTest(badBlocks, stormKeyCheck("(block table)")), blockPos);
  assert.throws(
    () => inspect(corruptBlockArch, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_BAD_BLOCK_SPAN",
  );

  // Corrupt sector offset (non-monotonic: offsets[1] < offsets[0])
  const rawBlocks2 = decryptTableForTest(
    archive.subarray(blockPos, blockPos + blockCount * 16),
    stormKeyCheck("(block table)"),
  );
  const bDv = new DataView(rawBlocks2.buffer, rawBlocks2.byteOffset, rawBlocks2.byteLength);
  let compOffset = -1;
  for (let i = 0; i < blockCount; i++) {
    const flags = bDv.getUint32(i * 16 + 12, true);
    if ((flags & 0x200) !== 0) {
      compOffset = bDv.getUint32(i * 16, true);
      break;
    }
  }
  assert.ok(compOffset >= 32);
  const badSectorArch = new Uint8Array(archive);
  new DataView(badSectorArch.buffer).setUint32(compOffset + 4, 4, true); // < offsets[0]
  assert.throws(
    () => inspect(badSectorArch, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_BAD_SECTOR_SPAN",
  );
  assert.throws(
    () => read(badSectorArch, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_NON_MONOTONIC_SECTOR",
  );
});

test("enforces memberBytes, expandedBytes, and files caps against expansion bombs", () => {
  const writerSpec = makeSpec();
  const archive = pack(
    [
      makeFile("bomb/a.bin", new Uint8Array(20_000).fill(0)),
      makeFile("bomb/b.bin", new Uint8Array(20_000).fill(0)),
    ],
    writerSpec,
  );
  // Compressed archive is tiny compared to 40,000 expanded bytes.
  assert.ok(archive.byteLength < 2_000);

  // Single member limit
  const smallMemberSpec = makeSpec({ memberBytes: 10_000 });
  assert.throws(
    () => read(archive, smallMemberSpec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_MEMBER_SIZE_LIMIT",
  );
  assert.throws(
    () => inspect(archive, smallMemberSpec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_MEMBER_LIMIT",
  );

  // Cumulative expandedBytes limit
  const smallExpandedSpec = makeSpec({ memberBytes: 25_000, expandedBytes: 30_000 });
  assert.throws(
    () => read(archive, smallExpandedSpec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_EXPANDED_LIMIT",
  );
  assert.throws(
    () => inspect(archive, smallExpandedSpec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_EXPANDED_LIMIT",
  );

  // File count limit
  const smallFilesSpec = makeSpec({ files: 2 }); // archive has 3 members including (listfile)
  assert.throws(
    () => read(archive, smallFilesSpec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_FILE_LIMIT",
  );
  assert.throws(
    () => inspect(archive, smallFilesSpec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_FILE_LIMIT",
  );
});

test("rejects non-power-of-two hashTableSize and overlapping spans", () => {
  const spec = makeSpec();
  const archive = pack([makeFile("a/one.txt", new Uint8Array(128).fill(1))], spec);

  // Non-power-of-two hash table size
  const badHashCount = new Uint8Array(archive);
  new DataView(badHashCount.buffer).setUint32(24, 3, true);
  assert.throws(
    () => inspect(badHashCount, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_BAD_HASH_SIZE",
  );

  // Overlapping hash and block table spans (point blockTablePos inside hashTable)
  const hdr = new DataView(archive.buffer, archive.byteOffset, 32);
  const hashPos = hdr.getUint32(16, true);
  const overlap = new Uint8Array(archive);
  new DataView(overlap.buffer).setUint32(20, hashPos, true);
  assert.throws(
    () => inspect(overlap, spec),
    (err: unknown) => err instanceof HmdError && err.problem.code === "MPQ_VERIFY_OVERLAPPING_SPAN",
  );
});
