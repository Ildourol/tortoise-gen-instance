import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { checkedSize, view } from "../src/core/binary.ts";
import {
  addQ,
  cmpQ,
  divQ,
  floorQ,
  locate,
  mulQ,
  parseDecimalQ,
  rational,
  subQ,
  transform,
} from "../src/core/coords.ts";
import { HmdError, compare } from "../src/core/errors.ts";
import { commit, member, read, resolveRoot, scan } from "../src/core/fs-safe.ts";
import { canonical, inventory, sha256 } from "../src/core/hash.ts";
import { parse } from "../src/core/json.ts";
import { bounded, next, stream } from "../src/core/prng.ts";
import type { Ctx, Limits, Member, Pose, Problem, ProfileId, Q, V } from "../src/core/types.ts";

const LIMITS: Limits = {
  jsonBytes: 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 128,
  memberBytes: 1024 * 1024,
  expandedBytes: 4 * 1024 * 1024,
  pixels: 16384,
  envelopeBytes: 1024 * 1024,
  workers: 1,
  cacheBytes: 0,
};

const DUMMY_CTX: Ctx = {
  profile: {
    schemaVersion: 1,
    profileId: "fixture-turtle-7272",
    targetProfileId: "fixture-turtle-7272",
    evidenceMode: "synthetic",
    transform: {
      id: "synthetic-v1",
      originTileYards: "51200/3",
      tileYards: "1600/3",
      chunkYards: "100/3",
      yawConvention: "ccw-z-up",
      status: "synthetic",
    },
    movement: {
      radiusYards: 0.4,
      sideMarginYards: 0.2,
      heightYards: 2.0,
      headMarginYards: 0.2,
      maxStepYards: 1.0,
      maxGrade: 1.0,
    },
    features: {},
    descriptors: {},
  },
  target: {
    schemaVersion: 1,
    profileId: "fixture-turtle-7272",
    evidenceMode: "synthetic",
    client: { family: "turtle", version: "1.18.1", build: 7272, locale: "enUS" },
    evidenceSource: { evidenceId: "synth", method: "synthetic" },
    capabilities: [],
    archivePrecedence: { status: "synthetic", evidenceId: "synth" },
    dbcLayouts: [],
    serverDialect: { dialectId: "vmangos-unverified", status: "synthetic", evidenceId: "synth" },
    limitations: [],
  },
  limits: LIMITS,
  signal: new AbortController().signal,
};

const enc = new TextEncoder();

describe("hash", () => {
  it("computes sha256 and canonical JSON with sorted keys and single trailing LF", () => {
    const out = canonical({ z: 1, a: [true, -0, "x"] });
    assert.equal(new TextDecoder().decode(out), '{"a":[true,0,"x"],"z":1}\n');
    assert.equal(sha256(enc.encode("")), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("produces order-independent inventory digest", () => {
    const a: Member = {
      path: member("a.bin"),
      bytes: enc.encode("a"),
      sha256: sha256(enc.encode("a")),
      byteCount: 1,
      role: "diagnostics",
      logicalPath: null,
      pairId: null,
    };
    const b: Member = {
      path: member("b.bin"),
      bytes: enc.encode("b"),
      sha256: sha256(enc.encode("b")),
      byteCount: 1,
      role: "validation-report",
      logicalPath: null,
      pairId: null,
    };
    assert.equal(inventory([a, b]), inventory([b, a]));
  });

  it("rejects lone surrogates in canonical() strings and object keys", () => {
    assert.throws(
      () => canonical("\uD800"),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "CANONICAL_LONE_SURROGATE",
    );
    assert.throws(
      () => canonical("\uDC00"),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "CANONICAL_LONE_SURROGATE",
    );
    assert.throws(
      () => canonical({ "\uD800": 1 }),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "CANONICAL_LONE_SURROGATE",
    );
    // Valid surrogate pair is accepted
    assert.equal(new TextDecoder().decode(canonical("\uD83D\uDE00")), '"\uD83D\uDE00"\n');
  });
});

describe("prng", () => {
  it("matches Mulberry32 state 1 -> word 2693262067 witness", () => {
    const [_s, w] = next(1);
    assert.equal(w, 2693262067);
  });

  it("derives deterministic independent streams and bounded draws", () => {
    const s1 = stream(0, 60001, "terrain", "rule-a", 1, 2, 0, "height");
    const s2 = stream(0, 60001, "terrain", "rule-a", 1, 2, 0, "height");
    const s3 = stream(0, 60001, "terrain", "rule-a", 1, 2, 0, "jitter");
    const w1 = s1();
    const w2 = s2();
    const w3 = s3();
    assert.equal(w1, w2);
    assert.notEqual(w1, w3);
    const v = bounded(s1, 10, 64);
    assert.ok(v >= 0 && v < 10);
  });

  it("rejects non-finite seeds (NaN, Infinity, -Infinity)", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.throws(
        () => stream(bad, 1, "terrain", "rule", 0, 0, 0, "p"),
        (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "PRNG_INVALID_SEED",
      );
    }
  });
});

describe("coords (COORD-01..06)", () => {
  const T = rational(1600n, 3n);
  const C = rational(100n, 3n);
  const Z0: Q = [0n, 1n];

  it("satisfies exact rational arithmetic", () => {
    assert.deepEqual(addQ(rational(1n, 2n), rational(1n, 3n)), rational(5n, 6n));
    assert.deepEqual(subQ(rational(1n, 2n), rational(1n, 3n)), rational(1n, 6n));
    assert.deepEqual(mulQ(rational(2n, 3n), rational(3n, 4n)), rational(1n, 2n));
    assert.deepEqual(divQ(rational(2n, 3n), rational(4n, 3n)), rational(1n, 2n));
    assert.equal(floorQ(rational(-1n, 2n)), -1n);
    assert.throws(() => rational(1n, 0n), HmdError);
  });

  it("COORD-01: W -> P, L(yaw=90) -> P -> W -> D -> Chunk", () => {
    const anchorW: V = [[100n, 1n], [-200n, 1n], [20n, 1n]];
    const anchorP = transform(anchorW, "W", "P", { anchor: [Z0, Z0, Z0], yaw: Z0, scale: [1n, 1n] }, DUMMY_CTX);
    assert.deepEqual(anchorP, [[200n, 1n], [100n, 1n], [20n, 1n]]);

    const pose: Pose = { anchor: anchorP, yaw: [90n, 1n], scale: [1n, 1n] };
    const local: V = [[30n, 1n], [10n, 1n], [5n, 1n]];
    const finalP = transform(local, "L", "P", pose, DUMMY_CTX);
    assert.deepEqual(finalP, [[190n, 1n], [130n, 1n], [25n, 1n]]);

    const finalW = transform(finalP, "P", "W", pose, DUMMY_CTX);
    assert.deepEqual(finalW, [[130n, 1n], [-190n, 1n], [25n, 1n]]);

    const finalD = transform(finalP, "P", "D", pose, DUMMY_CTX);
    const ch = locate(finalD);
    assert.deepEqual(ch.tile, [32, 31]);
    assert.deepEqual(ch.local, [5, 12]);
  });

  it("COORD-02: exact tile and chunk boundaries", () => {
    const eps = parseDecimalQ("0.001");
    const y75: Q = [75n, 1n];
    assert.deepEqual(locate([subQ(T, eps), y75, Z0]), { tile: [0, 0], local: [15, 2] });
    assert.deepEqual(locate([T, y75, Z0]), { tile: [1, 0], local: [0, 2] });
    assert.deepEqual(locate([y75, subQ(C, eps), Z0]), { tile: [0, 0], local: [2, 0] });
    assert.deepEqual(locate([y75, C, Z0]), { tile: [0, 0], local: [2, 1] });
  });

  it("COORD-03: map range [0, 64*T) enforcement", () => {
    const eps = parseDecimalQ("0.001");
    const max = mulQ([64n, 1n], T);
    assert.deepEqual(locate([Z0, Z0, Z0]), { tile: [0, 0], local: [0, 0] });
    assert.deepEqual(locate([subQ(max, eps), subQ(max, eps), Z0]), { tile: [63, 63], local: [15, 15] });
    assert.throws(() => locate([rational(-1n, 1000n), Z0, Z0]), HmdError);
    assert.throws(() => locate([max, Z0, Z0]), HmdError);
  });

  it("COORD-04: eight-corner box transform & gap witness", () => {
    const pose: Pose = {
      anchor: [[200n, 1n], [100n, 1n], [20n, 1n]],
      yaw: [90n, 1n],
      scale: [1n, 1n],
    };
    const xs: Q[] = [[0n, 1n], [8n, 1n]];
    const ys: Q[] = [[-2n, 1n], [3n, 1n]];
    const zs: Q[] = [[-1n, 1n], [4n, 1n]];
    const transformed: V[] = [];
    for (const x of xs) for (const y of ys) for (const z of zs) {
      transformed.push(transform([x, y, z], "L", "P", pose, DUMMY_CTX));
    }
    const minX = transformed.reduce((a, b) => (cmpQ(a, b[0]) <= 0 ? a : b[0]), transformed[0]![0]);
    const maxX = transformed.reduce((a, b) => (cmpQ(a, b[0]) >= 0 ? a : b[0]), transformed[0]![0]);
    const minY = transformed.reduce((a, b) => (cmpQ(a, b[1]) <= 0 ? a : b[1]), transformed[0]![1]);
    const maxY = transformed.reduce((a, b) => (cmpQ(a, b[1]) >= 0 ? a : b[1]), transformed[0]![1]);
    const minZ = transformed.reduce((a, b) => (cmpQ(a, b[2]) <= 0 ? a : b[2]), transformed[0]![2]);
    const maxZ = transformed.reduce((a, b) => (cmpQ(a, b[2]) >= 0 ? a : b[2]), transformed[0]![2]);
    assert.deepEqual([minX, maxX], [[197n, 1n], [202n, 1n]]);
    assert.deepEqual([minY, maxY], [[100n, 1n], [108n, 1n]]);
    assert.deepEqual([minZ, maxZ], [[19n, 1n], [24n, 1n]]);
    const gap = subQ(minZ, parseDecimalQ("18.8"));
    assert.ok(cmpQ(gap, parseDecimalQ("0.125")) > 0);
  });

  it("guards parseDecimalQ exponent DoS bounds and short-circuits zero", () => {
    assert.deepEqual(parseDecimalQ("0e9999999"), [0n, 1n]);
    assert.deepEqual(parseDecimalQ("-0.000e-9999999"), [0n, 1n]);
    assert.throws(
      () => parseDecimalQ("1e1025"),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_DECIMAL_EXPONENT_LIMIT",
    );
    assert.throws(
      () => parseDecimalQ("1e-1025"),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_DECIMAL_EXPONENT_LIMIT",
    );
    assert.throws(
      () => parseDecimalQ(`1.${"0".repeat(1025)}`),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_DECIMAL_EXPONENT_LIMIT",
    );
  });

  it("rejects zero scale, negative/zero denominators in cmpQ, and unsupported yawConvention", () => {
    const Z0: Q = [0n, 1n];
    const zeroPose: Pose = { anchor: [Z0, Z0, Z0], yaw: Z0, scale: [0n, 1n] };
    assert.throws(
      () => transform([Z0, Z0, Z0], "L", "P", zeroPose, DUMMY_CTX),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_INVALID_SCALE",
    );
    assert.throws(
      () => transform([Z0, Z0, Z0], "P", "L", zeroPose, DUMMY_CTX),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_INVALID_SCALE",
    );

    // cmpQ with negative and zero denominators
    assert.equal(cmpQ([1n, -2n], [-1n, 2n]), 0);
    assert.equal(cmpQ([1n, -2n], [1n, 2n]), -1);
    assert.equal(cmpQ([-1n, -2n], [1n, 3n]), 1);
    assert.throws(
      () => cmpQ([1n, 0n], [1n, 1n]),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_DIV_ZERO",
    );
    assert.throws(
      () => cmpQ([1n, 1n], [1n, 0n]),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "COORD_DIV_ZERO",
    );

    // Unsupported yawConvention
    const cwCtx: Ctx = {
      ...DUMMY_CTX,
      profile: {
        ...DUMMY_CTX.profile,
        transform: { ...DUMMY_CTX.profile.transform, yawConvention: "cw-z-up" },
      },
    };
    const unitPose: Pose = { anchor: [Z0, Z0, Z0], yaw: Z0, scale: [1n, 1n] };
    assert.throws(
      () => transform([Z0, Z0, Z0], "L", "P", unitPose, cwCtx),
      (err) => err instanceof HmdError && err.problem.exit === 6 && err.problem.code === "COORD_UNSUPPORTED_YAW_CONVENTION",
    );
  });
});

describe("binary", () => {
  it("checks overflow and bounds", () => {
    assert.equal(checkedSize(16, 4, 64), 64);
    assert.throws(() => checkedSize(16, 5, 64), HmdError);
    assert.throws(() => checkedSize(Number.MAX_SAFE_INTEGER, 2, Number.MAX_SAFE_INTEGER), HmdError);
    const buf = new Uint8Array([1, 2, 3, 4]);
    const dv = view(buf, 1, 2);
    assert.equal(dv.getUint16(0, true), 0x0302);
    assert.throws(() => view(buf, 3, 2), HmdError);

    // Guard detached ArrayBuffer if runtime supports transfer()
    const raw = new ArrayBuffer(8);
    if (typeof (raw as unknown as { transfer?: () => ArrayBuffer }).transfer === "function") {
      const u8 = new Uint8Array(raw);
      (raw as unknown as { transfer: () => ArrayBuffer }).transfer();
      assert.throws(
        () => view(u8, 0, 0),
        (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "BINARY_DETACHED_BUFFER",
      );
    }
  });
});

describe("json", () => {
  it("parses strict JSON and preserves decimal lexemes as exact Q", () => {
    const p = parse(enc.encode('{"a/b": 0.2, "nested": {"x": 1.25e1}}'), LIMITS);
    assert.deepEqual(p.decimal.get("/a~1b"), rational(1n, 5n));
    assert.deepEqual(p.decimal.get("/nested/x"), rational(25n, 2n));
  });

  it("rejects BOM, duplicate keys, prototype pollution, trailing input, and malformed surrogates", () => {
    assert.throws(() => parse(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]), LIMITS), HmdError);
    assert.throws(() => parse(enc.encode('{"a":1,"a":2}'), LIMITS), HmdError);
    assert.throws(() => parse(enc.encode('{"a":1,"\\u0061":2}'), LIMITS), HmdError);
    assert.throws(() => parse(enc.encode('{"__proto__":{}}'), LIMITS), HmdError);
    assert.throws(() => parse(enc.encode('{} trailing'), LIMITS), HmdError);
    assert.throws(() => parse(enc.encode('"\\uD800"'), LIMITS), HmdError);
  });

  it("reports accurate surrogate span start, rejects extreme exponents, and uses null-proto for empty objects", () => {
    try {
      parse(enc.encode('"\\uD800"'), LIMITS);
      assert.fail("Expected JSON_MALFORMED_SURROGATE");
    } catch (err) {
      assert.ok(err instanceof HmdError);
      assert.equal(err.problem.code, "JSON_MALFORMED_SURROGATE");
      assert.equal(err.problem.span?.start, 1);
    }
    try {
      parse(enc.encode('"\\uDC00"'), LIMITS);
      assert.fail("Expected JSON_MALFORMED_SURROGATE");
    } catch (err) {
      assert.ok(err instanceof HmdError);
      assert.equal(err.problem.code, "JSON_MALFORMED_SURROGATE");
      assert.equal(err.problem.span?.start, 1);
    }
    assert.throws(
      () => parse(enc.encode("1e1025"), LIMITS),
      (err) => err instanceof HmdError && err.problem.exit === 2,
    );
    assert.throws(
      () => parse(enc.encode("1e-1025"), LIMITS),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "JSON_EXPONENT_LIMIT",
    );
    assert.throws(
      () => parse(enc.encode("0e9999"), LIMITS),
      (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "JSON_EXPONENT_LIMIT",
    );
    const empty = parse(enc.encode("{}"), LIMITS).value;
    const nonEmpty = parse(enc.encode('{"a":1}'), LIMITS).value;
    assert.equal(Object.getPrototypeOf(empty), null);
    assert.equal(Object.getPrototypeOf(nonEmpty), null);
  });
});

describe("errors", () => {
  it("orders problems deterministically by stage, path, span.start, code", () => {
    const mk = (stage: string, p: string | null, code: string): Problem => ({
      exit: 2,
      code,
      stage,
      message: "msg",
      path: p,
      span: null,
      profile: "p" as ProfileId,
      expected: null,
      observed: null,
      retryable: false,
    });
    const list = [mk("b", "a", "Z"), mk("a", "b", "A"), mk("a", "a", "B"), mk("a", "a", "A")];
    list.sort(compare);
    assert.deepEqual(list.map((x) => `${x.stage}:${x.path}:${x.code}`), ["a:a:A", "a:a:B", "a:b:A", "b:a:Z"]);
  });
});

describe("fs-safe", () => {
  it("rejects malicious member paths", () => {
    for (const bad of [
      "",
      "../x",
      "/abs",
      "a\\b",
      "a//b",
      "CON",
      "COM0",
      "LPT0",
      "CONIN$",
      "CONOUT$",
      "CLOCK$",
      "a/conin$.txt",
      "a/NUL.txt",
      "trail.",
      "trail ",
      "a:b",
    ]) {
      assert.throws(() => member(bad), HmdError, `Expected rejection for ${bad}`);
    }
    assert.equal(member("dir/file.json"), "dir/file.json");
  });

  it("stages, verifies, commits atomically, reads, scans, and refuses overwrite", async () => {
    const base = await mkdtemp(path.join(tmpdir(), "hmd-fs-"));
    try {
      const root = await resolveRoot(base, [base]);
      const payload = enc.encode("hello hmd\n");
      const signal = new AbortController().signal;
      let verified = false;
      await commit(
        root,
        member("bundle"),
        [{ path: member("a/hello.txt"), bytes: payload }],
        false,
        async (stage) => {
          const got = await read(stage, member("a/hello.txt"), 1024);
          assert.deepEqual(got, payload);
          verified = true;
        },
        signal,
      );
      assert.equal(verified, true);
      const scanned = await scan(root, LIMITS);
      assert.equal(scanned.length, 1);
      assert.equal(scanned[0]!.path, "bundle/a/hello.txt");

      // Refuses overwrite
      await assert.rejects(
        () => commit(root, member("bundle"), [{ path: member("a/hello.txt"), bytes: payload }], false, async () => {}, signal),
        HmdError,
      );

      // Failed verify cleans up staging and does not create destination
      await assert.rejects(
        () =>
          commit(
            root,
            member("failed"),
            [{ path: member("x.txt"), bytes: payload }],
            false,
            async () => {
              throw new Error("verify boom");
            },
            signal,
          ),
        /verify boom/,
      );
      await assert.rejects(() => stat(path.join(base, "failed")));
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it("commits nested nonexistent dirs, enforces single=true non-replace publish, detects case collisions, and blocks junction escapes", async () => {
    const base = await mkdtemp(path.join(tmpdir(), "hmd-fs-adv-"));
    const outside = await mkdtemp(path.join(tmpdir(), "hmd-fs-out-"));
    try {
      const root = await resolveRoot(base, [base]);
      const payload = enc.encode("nested payload\n");
      const signal = new AbortController().signal;

      // Nested nonexistent parent dir commit (multi-file)
      await commit(
        root,
        member("nested/deep/bundle"),
        [{ path: member("data.txt"), bytes: payload }],
        false,
        async (stage) => {
          const got = await read(stage, member("data.txt"), 1024);
          assert.deepEqual(got, payload);
        },
        signal,
      );
      assert.deepEqual(await read(root, member("nested/deep/bundle/data.txt"), 1024), payload);

      // Single-file commit succeeds into nested nonexistent dir and refuses TOCTOU overwrite via hardlink EEXIST
      const singleDest = member("single/dir/out.txt");
      await commit(root, singleDest, [{ path: member("out.txt"), bytes: payload }], true, async () => {}, signal);
      assert.deepEqual(await read(root, singleDest, 1024), payload);

      await assert.rejects(
        () => commit(root, singleDest, [{ path: member("out.txt"), bytes: enc.encode("other") }], true, async () => {}, signal),
        (err) => err instanceof HmdError && err.problem.exit === 6 && err.problem.code === "DESTINATION_EXISTS",
      );

      // Race during verify(): create destination concurrently before link()
      const raceDest = member("single/dir/race.txt");
      await assert.rejects(
        () =>
          commit(
            root,
            raceDest,
            [{ path: member("race.txt"), bytes: enc.encode("from-commit") }],
            true,
            async () => {
              await writeFile(path.join(base, "single", "dir", "race.txt"), "winner");
            },
            signal,
          ),
        (err) => err instanceof HmdError && err.problem.exit === 6 && err.problem.code === "DESTINATION_EXISTS",
      );
      assert.equal(await readFile(path.join(base, "single", "dir", "race.txt"), "utf8"), "winner");

      // Case-insensitive collision in file list
      await assert.rejects(
        () =>
          commit(
            root,
            member("collision"),
            [
              { path: member("Dir/File.txt"), bytes: payload },
              { path: member("dir/file.txt"), bytes: payload },
            ],
            false,
            async () => {},
            signal,
          ),
        (err) => err instanceof HmdError && err.problem.exit === 2 && err.problem.code === "FS_CASE_COLLISION",
      );

      // Bounded read with max=0 on non-empty vs empty
      const emptyDest = member("empty.txt");
      await commit(root, emptyDest, [{ path: member("empty.txt"), bytes: new Uint8Array(0) }], true, async () => {}, signal);
      assert.equal((await read(root, emptyDest, 0)).byteLength, 0);
      await assert.rejects(
        () => read(root, singleDest, 4),
        (err) => err instanceof HmdError && err.problem.exit === 6 && err.problem.code === "FS_SIZE_LIMIT",
      );

      // Junction/symlink parent escape refusal in commit() and read()
      const linkPath = path.join(base, "escape");
      await symlink(outside, linkPath, process.platform === "win32" ? "junction" : "dir");
      await assert.rejects(
        () => commit(root, member("escape/pwned"), [{ path: member("x.txt"), bytes: payload }], false, async () => {}, signal),
        (err) => err instanceof HmdError && err.problem.exit === 3 && err.problem.code === "FS_SYMLINK_REJECTED",
      );
      await writeFile(path.join(outside, "secret.txt"), "nope");
      await assert.rejects(
        () => read(root, member("escape/secret.txt"), 1024),
        (err) => err instanceof HmdError && err.problem.exit === 3 && err.problem.code === "FS_SYMLINK_REJECTED",
      );
      await assert.rejects(() => stat(path.join(outside, "pwned")));
    } finally {
      await rm(base, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
