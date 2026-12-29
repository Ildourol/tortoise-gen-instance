import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { HmdError } from "../core/errors.ts";
import { commit, member, read } from "../core/fs-safe.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type {
  Atom,
  Cache,
  FileData,
  Finding,
  J,
  Member,
  Path,
  Sha,
  Value,
} from "../core/types.ts";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

// Key-specific coalescing map: concurrent computeOnce() calls for the exact
// same cache root + atom digest share one in-flight promise.
const inflight = new Map<string, Promise<Value>>();

type StoredMemberMeta = {
  readonly path: string;
  readonly role: string;
  readonly logicalPath: string | null;
  readonly pairId: string | null;
  readonly byteCount: number;
  readonly sha256: string;
};

type StoredEnvelope = {
  readonly format: "hmd-cache-1";
  readonly atomSha256: string;
  readonly sourceMapSha256: string;
  readonly findings: readonly Finding[];
  readonly members: readonly StoredMemberMeta[];
};

export function atomDigest(k: Atom): Sha {
  return sha256(canonical(k as unknown as J));
}

function entryDir(digest: Sha): Path {
  return member(`cache/${digest.slice(0, 2)}/${digest}`);
}

function metaPath(digest: Sha): Path {
  return member(`${entryDir(digest)}/meta.json`);
}

function blobPath(digest: Sha, memberSha: string): Path {
  return member(`${entryDir(digest)}/blobs/${memberSha}`);
}

function totalValueBytes(v: Value): number {
  let total = 0;
  for (const m of v.members) {
    total += m.bytes.byteLength;
  }
  return total;
}

function verifyValueIntegrity(v: Value): void {
  for (const m of v.members) {
    if (m.byteCount !== m.bytes.byteLength) {
      throw new HmdError({
        exit: 2,
        code: "CACHE_MEMBER_SIZE_MISMATCH",
        stage: "cache",
        message: `Member "${m.path}" byteCount ${m.byteCount} does not match buffer length ${m.bytes.byteLength}.`,
        path: m.path,
        span: null,
        profile: null,
        expected: m.bytes.byteLength,
        observed: m.byteCount,
        retryable: false,
      });
    }
    const actual = sha256(m.bytes);
    if (actual !== m.sha256) {
      throw new HmdError({
        exit: 2,
        code: "CACHE_MEMBER_SHA_MISMATCH",
        stage: "cache",
        message: `Member "${m.path}" SHA-256 mismatch.`,
        path: m.path,
        span: null,
        profile: null,
        expected: m.sha256,
        observed: actual,
        retryable: false,
      });
    }
  }
}

async function dirSizeBytes(dir: string): Promise<{ bytes: number; mtimeMs: number }> {
  let bytes = 0;
  let mtimeMs = 0;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      const sub = await dirSizeBytes(full);
      bytes += sub.bytes;
      if (sub.mtimeMs > mtimeMs) mtimeMs = sub.mtimeMs;
    } else if (ent.isFile()) {
      const st = await stat(full).catch(() => null);
      if (st) {
        bytes += st.size;
        if (st.mtimeMs > mtimeMs) mtimeMs = st.mtimeMs;
      }
    }
  }
  return { bytes, mtimeMs };
}

async function enforceCacheBudget(
  cacheRoot: string,
  incomingBytes: number,
  budgetBytes: number,
  skipDigest: Sha,
): Promise<void> {
  const baseDir = path.join(cacheRoot, "cache");
  const prefixes = await readdir(baseDir, { withFileTypes: true }).catch(() => []);
  const entries: { dir: string; digest: string; bytes: number; mtimeMs: number }[] = [];
  let total = 0;
  for (const p of prefixes) {
    if (!p.isDirectory()) continue;
    const pDir = path.join(baseDir, p.name);
    const digests = await readdir(pDir, { withFileTypes: true }).catch(() => []);
    for (const d of digests) {
      if (!d.isDirectory()) continue;
      if (d.name === skipDigest) continue;
      const eDir = path.join(pDir, d.name);
      const info = await dirSizeBytes(eDir);
      entries.push({ dir: eDir, digest: d.name, bytes: info.bytes, mtimeMs: info.mtimeMs });
      total += info.bytes;
    }
  }
  if (total + incomingBytes <= budgetBytes) return;
  entries.sort((a, b) =>
    a.mtimeMs !== b.mtimeMs ? a.mtimeMs - b.mtimeMs : a.digest < b.digest ? -1 : 1,
  );
  for (const ent of entries) {
    if (total + incomingBytes <= budgetBytes) break;
    await rm(ent.dir, { recursive: true, force: true }).catch(() => undefined);
    total -= ent.bytes;
  }
}

async function removeCorruptEntry(c: Cache, digest: Sha): Promise<void> {
  const full = path.join(c.root, entryDir(digest));
  await rm(full, { recursive: true, force: true }).catch(() => undefined);
}

export async function lookup(c: Cache, k: Atom): Promise<Value | null> {
  const digest = atomDigest(k);
  let metaBytes: Uint8Array;
  try {
    metaBytes = await read(c.root, metaPath(digest), c.ctx.limits.jsonBytes);
  } catch (err: unknown) {
    const code = (err as { code?: string } | null)?.code;
    if (code !== "ENOENT") {
      await removeCorruptEntry(c, digest);
    }
    return null;
  }

  let env: StoredEnvelope;
  try {
    const parsed = JSON.parse(utf8Decoder.decode(metaBytes)) as unknown;
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      (parsed as Record<string, unknown>)["format"] !== "hmd-cache-1" ||
      (parsed as Record<string, unknown>)["atomSha256"] !== digest ||
      typeof (parsed as Record<string, unknown>)["sourceMapSha256"] !== "string" ||
      !Array.isArray((parsed as Record<string, unknown>)["members"]) ||
      !Array.isArray((parsed as Record<string, unknown>)["findings"])
    ) {
      await removeCorruptEntry(c, digest);
      return null;
    }
    env = parsed as StoredEnvelope;
  } catch {
    await removeCorruptEntry(c, digest);
    return null;
  }

  const members: Member[] = [];
  for (const meta of env.members) {
    if (
      typeof meta.path !== "string" ||
      typeof meta.sha256 !== "string" ||
      typeof meta.byteCount !== "number" ||
      typeof meta.role !== "string"
    ) {
      await removeCorruptEntry(c, digest);
      return null;
    }
    let bytes: Uint8Array;
    try {
      bytes = await read(c.root, blobPath(digest, meta.sha256), c.ctx.limits.memberBytes);
    } catch {
      await removeCorruptEntry(c, digest);
      return null;
    }
    if (bytes.byteLength !== meta.byteCount) {
      await removeCorruptEntry(c, digest);
      return null;
    }
    if (sha256(bytes) !== meta.sha256) {
      await removeCorruptEntry(c, digest);
      return null;
    }
    members.push({
      path: member(meta.path),
      bytes,
      sha256: meta.sha256 as Sha,
      byteCount: meta.byteCount,
      role: meta.role,
      logicalPath: meta.logicalPath ?? null,
      pairId: meta.pairId ?? null,
    });
  }

  return {
    members,
    findings: env.findings,
    sourceMapSha256: env.sourceMapSha256 as Sha,
  };
}

export async function putVerified(c: Cache, k: Atom, v: Value): Promise<void> {
  verifyValueIntegrity(v);

  const bytesCount = totalValueBytes(v);
  if (bytesCount > c.ctx.limits.cacheBytes) {
    throw new HmdError({
      exit: 5,
      code: "CACHE_QUOTA_EXCEEDED",
      stage: "cache",
      message: `Cache entry size ${bytesCount} exceeds quota ${c.ctx.limits.cacheBytes}.`,
      path: null,
      span: null,
      profile: null,
      expected: `<= ${c.ctx.limits.cacheBytes}`,
      observed: bytesCount,
      retryable: false,
    });
  }

  const digest = atomDigest(k);
  const env: StoredEnvelope = {
    format: "hmd-cache-1",
    atomSha256: digest,
    sourceMapSha256: v.sourceMapSha256,
    findings: v.findings,
    members: v.members.map((m) => ({
      path: m.path,
      role: m.role,
      logicalPath: m.logicalPath,
      pairId: m.pairId,
      byteCount: m.byteCount,
      sha256: m.sha256,
    })),
  };

  const files: FileData[] = [];
  const seenBlobs = new Set<string>();
  for (const m of v.members) {
    if (!seenBlobs.has(m.sha256)) {
      seenBlobs.add(m.sha256);
      files.push({
        path: member(`blobs/${m.sha256}`),
        bytes: m.bytes,
      });
    }
  }
  const metaBytes = utf8Encoder.encode(JSON.stringify(env) + "\n");
  files.push({ path: member("meta.json"), bytes: metaBytes });

  let incomingBytes = metaBytes.byteLength;
  const seenSize = new Set<string>();
  for (const m of v.members) {
    if (!seenSize.has(m.sha256)) {
      seenSize.add(m.sha256);
      incomingBytes += m.bytes.byteLength;
    }
  }
  await enforceCacheBudget(c.root, incomingBytes, c.ctx.limits.cacheBytes, digest);

  const parentDir = path.join(c.root, "cache", digest.slice(0, 2));
  await mkdir(parentDir, { recursive: true });

  await commit(
    c.root,
    entryDir(digest),
    files,
    false,
    async (stageRoot) => {
      const checkMeta = await read(stageRoot, member("meta.json"), c.ctx.limits.jsonBytes);
      if (sha256(checkMeta) !== sha256(metaBytes)) {
        throw new HmdError({
          exit: 5,
          code: "CACHE_COMMIT_VERIFY_FAILED",
          stage: "cache",
          message: "Staged cache metadata digest mismatch.",
          path: "meta.json",
          span: null,
          profile: null,
          expected: sha256(metaBytes),
          observed: sha256(checkMeta),
          retryable: false,
        });
      }
    },
    c.ctx.signal,
  );
}

export async function computeOnce(
  c: Cache,
  k: Atom,
  fn: () => Promise<Value>,
): Promise<Value> {
  const hit = await lookup(c, k);
  if (hit !== null) {
    return hit;
  }

  const digest = atomDigest(k);
  const key = `${c.root}::${digest}`;
  const existing = inflight.get(key);
  if (existing !== undefined) {
    return existing;
  }

  const task = (async (): Promise<Value> => {
    const val = await fn();
    verifyValueIntegrity(val);
    if (totalValueBytes(val) <= c.ctx.limits.cacheBytes) {
      await putVerified(c, k, val);
    }
    return val;
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

export async function invalidate(c: Cache, k: Atom): Promise<void> {
  const digest = atomDigest(k);
  const full = path.join(c.root, entryDir(digest));
  await rm(full, { recursive: true, force: true });
}
