import { randomBytes } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  link,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { HmdError } from "./errors.ts";
import type { Bytes, FileData, Limits, Path, Root } from "./types.ts";

const RESERVED_WIN = /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9]|lpt[0-9])(?:\..*)?$/i;

function isInside(parent: string, target: string): boolean {
  let normParent = path.resolve(parent);
  let normTarget = path.resolve(target);
  if (
    process.platform === "win32" &&
    /^[A-Za-z]:/.test(normParent) &&
    /^[A-Za-z]:/.test(normTarget)
  ) {
    normParent = normParent[0]!.toLowerCase() + normParent.slice(1);
    normTarget = normTarget[0]!.toLowerCase() + normTarget.slice(1);
  }
  const rel = path.relative(normParent, normTarget);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

async function checkParentChain(
  root: Root,
  safeRel: Path,
  allowMissing: boolean,
  stage: string,
): Promise<{ deepestExisting: string; parentMissing: boolean }> {
  const segments = safeRel.split("/");
  const parentSegments = segments.slice(0, -1);
  let cur: string = root;
  let deepestExisting: string = root;
  let parentMissing = false;

  for (const seg of parentSegments) {
    const next = path.resolve(cur, seg);
    if (!isInside(root, next)) {
      throw new HmdError({
        exit: 3,
        code: "FS_SCOPE_REFUSED",
        stage,
        message: "Parent path escapes root boundary.",
        path: safeRel,
        span: null,
        profile: null,
        expected: root,
        observed: next,
        retryable: false,
      });
    }
    if (!parentMissing) {
      try {
        const lst = await lstat(next);
        if (lst.isSymbolicLink()) {
          throw new HmdError({
            exit: 3,
            code: "FS_SYMLINK_REJECTED",
            stage,
            message: `Symbolic link or junction rejected in parent path: "${seg}".`,
            path: safeRel,
            span: null,
            profile: null,
            expected: "directory",
            observed: "symlink",
            retryable: false,
          });
        }
        if (!lst.isDirectory()) {
          throw new HmdError({
            exit: 2,
            code: "FS_PARENT_NOT_DIR",
            stage,
            message: `Parent path segment is not a directory: "${seg}".`,
            path: safeRel,
            span: null,
            profile: null,
            expected: "directory",
            observed: "non-directory",
            retryable: false,
          });
        }
        const rp = await realpath(next);
        if (!isInside(root, rp)) {
          throw new HmdError({
            exit: 3,
            code: "FS_SCOPE_REFUSED",
            stage,
            message: "Resolved parent path escapes root boundary.",
            path: safeRel,
            span: null,
            profile: null,
            expected: root,
            observed: rp,
            retryable: false,
          });
        }
        deepestExisting = rp;
      } catch (err) {
        if (err instanceof HmdError) throw err;
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" && allowMissing) {
          parentMissing = true;
        } else {
          throw err;
        }
      }
    }
    cur = next;
  }

  return { deepestExisting, parentMissing };
}

async function renameWithRetry(from: string, to: string, safeDest: Path): Promise<void> {
  const delays = [25, 50];
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST" || code === "ENOTEMPTY") {
        throw new HmdError({
          exit: 6,
          code: "DESTINATION_EXISTS",
          stage: "publish",
          message: `Destination already exists: "${safeDest}".`,
          path: safeDest,
          span: null,
          profile: null,
          expected: "absent destination",
          observed: "exists",
          retryable: false,
        });
      }
      if (
        process.platform === "win32" &&
        (code === "EPERM" || code === "EBUSY") &&
        attempt < delays.length
      ) {
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        continue;
      }
      if (code === "EPERM") {
        try {
          await lstat(to);
          throw new HmdError({
            exit: 6,
            code: "DESTINATION_EXISTS",
            stage: "publish",
            message: `Destination already exists: "${safeDest}".`,
            path: safeDest,
            span: null,
            profile: null,
            expected: "absent destination",
            observed: "exists",
            retryable: false,
          });
        } catch (lstatErr) {
          if (lstatErr instanceof HmdError) throw lstatErr;
        }
      }
      throw err;
    }
  }
}

export function member(s: string): Path {
  if (s.length === 0 || s.length > 240) {
    throw new HmdError({
      exit: 2,
      code: "FS_INVALID_MEMBER",
      stage: "fs-safe",
      message: "Member path length must be 1..240.",
      path: s,
      span: null,
      profile: null,
      expected: "1..240 chars",
      observed: s.length,
      retryable: false,
    });
  }
  if (
    s.startsWith("/") ||
    s.endsWith("/") ||
    s.includes("\\") ||
    s.includes("//") ||
    s.includes(":") ||
    /[\x00-\x1f\x7f*?"<>|]/.test(s)
  ) {
    throw new HmdError({
      exit: 3,
      code: "FS_UNSAFE_MEMBER",
      stage: "fs-safe",
      message: `Unsafe member path rejected: "${s}".`,
      path: s,
      span: null,
      profile: null,
      expected: "portable relative slash path",
      observed: s,
      retryable: false,
    });
  }
  const segments = s.split("/");
  for (const seg of segments) {
    if (
      seg.length === 0 ||
      seg === "." ||
      seg === ".." ||
      seg.endsWith(".") ||
      seg.endsWith(" ") ||
      RESERVED_WIN.test(seg)
    ) {
      throw new HmdError({
        exit: 3,
        code: "FS_UNSAFE_MEMBER",
        stage: "fs-safe",
        message: `Unsafe member segment "${seg}" in path "${s}".`,
        path: s,
        span: null,
        profile: null,
        expected: "safe non-reserved segment",
        observed: seg,
        retryable: false,
      });
    }
  }
  return s as Path;
}

export async function resolveRoot(
  targetPath: string,
  allowed: readonly string[],
): Promise<Root> {
  if (targetPath.length === 0 || allowed.length === 0) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "fs-safe",
      message: "Root path and allowlist must be non-empty.",
      path: targetPath,
      span: null,
      profile: null,
      expected: "allowlisted existing directory",
      observed: targetPath,
      retryable: false,
    });
  }
  const resolvedTarget = await realpath(path.resolve(targetPath));
  const st = await stat(resolvedTarget);
  if (!st.isDirectory()) {
    throw new HmdError({
      exit: 3,
      code: "FS_ROOT_NOT_DIR",
      stage: "fs-safe",
      message: "Resolved root is not a directory.",
      path: resolvedTarget,
      span: null,
      profile: null,
      expected: "directory",
      observed: "non-directory",
      retryable: false,
    });
  }
  let ok = false;
  for (const allow of allowed) {
    const resolvedAllow = await realpath(path.resolve(allow));
    if (isInside(resolvedAllow, resolvedTarget)) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "fs-safe",
      message: "Resolved root is outside all allowed directories.",
      path: resolvedTarget,
      span: null,
      profile: null,
      expected: [...allowed],
      observed: resolvedTarget,
      retryable: false,
    });
  }
  return resolvedTarget as Root;
}

export async function read(root: Root, p: Path, max: number): Promise<Bytes> {
  const safe = member(p);
  const full = path.resolve(root, safe);
  if (!isInside(root, full)) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "fs-safe",
      message: "Path escapes root boundary.",
      path: safe,
      span: null,
      profile: null,
      expected: root,
      observed: full,
      retryable: false,
    });
  }
  await checkParentChain(root, safe, false, "fs-safe");
  const lst = await lstat(full);
  if (lst.isSymbolicLink()) {
    throw new HmdError({
      exit: 3,
      code: "FS_SYMLINK_REJECTED",
      stage: "fs-safe",
      message: "Symbolic link rejected.",
      path: safe,
      span: null,
      profile: null,
      expected: "regular file",
      observed: "symlink",
      retryable: false,
    });
  }
  if (!lst.isFile()) {
    throw new HmdError({
      exit: 2,
      code: "FS_NOT_FILE",
      stage: "fs-safe",
      message: "Expected regular file.",
      path: safe,
      span: null,
      profile: null,
      expected: "regular file",
      observed: "non-file",
      retryable: false,
    });
  }
  if (lst.size > max) {
    throw new HmdError({
      exit: 6,
      code: "FS_SIZE_LIMIT",
      stage: "fs-safe",
      message: "File exceeds maximum allowed byte count.",
      path: safe,
      span: null,
      profile: null,
      expected: { max },
      observed: { size: lst.size },
      retryable: false,
    });
  }
  const realFull = await realpath(full);
  if (!isInside(root, realFull)) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "fs-safe",
      message: "Real path escapes root boundary.",
      path: safe,
      span: null,
      profile: null,
      expected: root,
      observed: realFull,
      retryable: false,
    });
  }
  const openFlags =
    fsConstants.O_RDONLY | (process.platform !== "win32" ? (fsConstants.O_NOFOLLOW ?? 0) : 0);
  const fh = await open(realFull, openFlags);
  try {
    const fst = await fh.stat();
    if (!fst.isFile()) {
      throw new HmdError({
        exit: 2,
        code: "FS_NOT_FILE",
        stage: "fs-safe",
        message: "Expected regular file.",
        path: safe,
        span: null,
        profile: null,
        expected: "regular file",
        observed: "non-file",
        retryable: false,
      });
    }
    if (fst.size > max) {
      throw new HmdError({
        exit: 6,
        code: "FS_SIZE_LIMIT",
        stage: "fs-safe",
        message: "File exceeds maximum allowed byte count.",
        path: safe,
        span: null,
        profile: null,
        expected: { max },
        observed: { size: fst.size },
        retryable: false,
      });
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const chunkCap = 65536;
    while (true) {
      const remaining = max + 1 - total;
      const toRead = Math.min(chunkCap, remaining);
      const buf = new Uint8Array(toRead);
      const { bytesRead } = await fh.read(buf, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > max) {
        throw new HmdError({
          exit: 6,
          code: "FS_SIZE_LIMIT",
          stage: "fs-safe",
          message: "File exceeds maximum allowed byte count.",
          path: safe,
          span: null,
          profile: null,
          expected: { max },
          observed: { size: total },
          retryable: false,
        });
      }
      chunks.push(bytesRead === buf.byteLength ? buf : buf.subarray(0, bytesRead));
    }
    if (chunks.length === 0) return new Uint8Array(0);
    if (chunks.length === 1) return chunks[0]!;
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.byteLength;
    }
    return out;
  } finally {
    await fh.close();
  }
}

export async function scan(root: Root, l: Limits): Promise<readonly FileData[]> {
  const results: FileData[] = [];
  let totalBytes = 0;

  async function walk(relDir: string): Promise<void> {
    const absDir = relDir === "" ? root : path.resolve(root, relDir);
    const entries = await readdir(absDir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const ent of entries) {
      const rel = relDir === "" ? ent.name : `${relDir}/${ent.name}`;
      const abs = path.resolve(root, rel);
      const lst = await lstat(abs);
      if (lst.isSymbolicLink()) {
        throw new HmdError({
          exit: 3,
          code: "FS_SYMLINK_REJECTED",
          stage: "fs-safe",
          message: `Symbolic link rejected during scan: "${rel}".`,
          path: rel,
          span: null,
          profile: null,
          expected: "regular file or directory",
          observed: "symlink",
          retryable: false,
        });
      }
      if (lst.isDirectory()) {
        await walk(rel);
      } else if (lst.isFile()) {
        if (results.length >= l.files) {
          throw new HmdError({
            exit: 6,
            code: "FS_FILE_LIMIT",
            stage: "fs-safe",
            message: "Scan exceeded configured file count limit.",
            path: rel,
            span: null,
            profile: null,
            expected: { maxFiles: l.files },
            observed: results.length + 1,
            retryable: false,
          });
        }
        const safePath = member(rel);
        const bytes = await read(root, safePath, l.memberBytes);
        totalBytes += bytes.byteLength;
        if (totalBytes > l.expandedBytes) {
          throw new HmdError({
            exit: 6,
            code: "FS_EXPANDED_LIMIT",
            stage: "fs-safe",
            message: "Scan exceeded cumulative byte limit.",
            path: rel,
            span: null,
            profile: null,
            expected: { maxExpandedBytes: l.expandedBytes },
            observed: totalBytes,
            retryable: false,
          });
        }
        results.push({ path: safePath, bytes });
      }
    }
  }

  await walk("");
  return results;
}

export async function commit(
  root: Root,
  dest: Path,
  files: readonly FileData[],
  single: boolean,
  verify: (stage: Root) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const safeDest = member(dest);
  const absDest = path.resolve(root, safeDest);
  if (!isInside(root, absDest)) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "fs-safe",
      message: "Commit destination escapes root.",
      path: safeDest,
      span: null,
      profile: null,
      expected: root,
      observed: absDest,
      retryable: false,
    });
  }

  // Validate file paths and detect Windows case-insensitive collisions before touching disk
  if (single) {
    if (files.length !== 1) {
      throw new HmdError({
        exit: 2,
        code: "FS_SINGLE_COUNT",
        stage: "publish",
        message: "Single-file commit requires exactly one file.",
        path: safeDest,
        span: null,
        profile: null,
        expected: 1,
        observed: files.length,
        retryable: false,
      });
    }
    member(files[0]!.path);
  } else {
    const seenFiles = new Map<string, string>();
    const seenDirs = new Set<string>();
    for (const f of files) {
      const safeRel = member(f.path);
      const lower = safeRel.toLowerCase();
      const existing = seenFiles.get(lower);
      if (existing !== undefined) {
        throw new HmdError({
          exit: 2,
          code: "FS_CASE_COLLISION",
          stage: "publish",
          message: `Case-insensitive file path collision between "${existing}" and "${safeRel}".`,
          path: safeRel,
          span: null,
          profile: null,
          expected: "unique case-insensitive member paths",
          observed: { existing, duplicate: safeRel },
          retryable: false,
        });
      }
      if (seenDirs.has(lower)) {
        throw new HmdError({
          exit: 2,
          code: "FS_CASE_COLLISION",
          stage: "publish",
          message: `File path collides with directory prefix: "${safeRel}".`,
          path: safeRel,
          span: null,
          profile: null,
          expected: "disjoint file and directory paths",
          observed: safeRel,
          retryable: false,
        });
      }
      const parts = lower.split("/");
      let prefix = "";
      for (let i = 0; i < parts.length - 1; i++) {
        prefix = i === 0 ? parts[i]! : `${prefix}/${parts[i]!}`;
        if (seenFiles.has(prefix)) {
          throw new HmdError({
            exit: 2,
            code: "FS_CASE_COLLISION",
            stage: "publish",
            message: `Directory prefix "${prefix}" collides with existing file.`,
            path: safeRel,
            span: null,
            profile: null,
            expected: "disjoint file and directory paths",
            observed: { dir: prefix, file: safeRel },
            retryable: false,
          });
        }
        seenDirs.add(prefix);
      }
      seenFiles.set(lower, safeRel);
    }
  }

  // Walk and lstat every existing parent segment, rejecting symlinks/junctions
  const { deepestExisting, parentMissing } = await checkParentChain(root, safeDest, true, "publish");
  const realExisting = await realpath(deepestExisting);
  if (!isInside(root, realExisting)) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "publish",
      message: "Existing parent directory escapes root.",
      path: safeDest,
      span: null,
      profile: null,
      expected: root,
      observed: realExisting,
      retryable: false,
    });
  }

  // Refuse existing destination (no-replace)
  if (!parentMissing) {
    try {
      await lstat(absDest);
      throw new HmdError({
        exit: 6,
        code: "DESTINATION_EXISTS",
        stage: "publish",
        message: `Destination already exists: "${safeDest}".`,
        path: safeDest,
        span: null,
        profile: null,
        expected: "absent destination",
        observed: "exists",
        retryable: false,
      });
    } catch (err) {
      if (err instanceof HmdError) throw err;
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") throw err;
    }
  }

  // Create missing parent dirs BEFORE creating staging directory
  const parentDir = path.dirname(absDest);
  if (parentMissing) {
    await mkdir(parentDir, { recursive: true });
  }
  const realParent = await realpath(parentDir);
  if (!isInside(root, realParent)) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "publish",
      message: "Resolved parent directory escapes root.",
      path: safeDest,
      span: null,
      profile: null,
      expected: root,
      observed: realParent,
      retryable: false,
    });
  }

  const stageName = `.hmd-stage-${randomBytes(12).toString("hex")}`;
  const stageDir = path.resolve(realParent, stageName);
  await mkdir(stageDir, { recursive: false });
  const stageRoot = (await realpath(stageDir)) as Root;
  if (!isInside(root, stageRoot)) {
    throw new HmdError({
      exit: 3,
      code: "FS_SCOPE_REFUSED",
      stage: "publish",
      message: "Staging directory escapes root boundary.",
      path: safeDest,
      span: null,
      profile: null,
      expected: root,
      observed: stageRoot,
      retryable: false,
    });
  }

  try {
    if (single) {
      const f = files[0]!;
      const destBase = path.basename(safeDest);
      const outPath = path.resolve(stageRoot, destBase);
      const fh = await open(outPath, "wx");
      try {
        await fh.writeFile(f.bytes);
        await fh.sync();
      } finally {
        await fh.close();
      }
      if (signal.aborted) {
        throw new HmdError({
          exit: 5,
          code: "CANCELLED",
          stage: "publish",
          message: "Commit aborted before verification.",
          path: safeDest,
          span: null,
          profile: null,
          expected: "active signal",
          observed: "aborted",
          retryable: false,
        });
      }
      await verify(stageRoot);
      if (signal.aborted) {
        throw new HmdError({
          exit: 5,
          code: "CANCELLED",
          stage: "publish",
          message: "Commit aborted before publish.",
          path: safeDest,
          span: null,
          profile: null,
          expected: "active signal",
          observed: "aborted",
          retryable: false,
        });
      }
      try {
        await link(outPath, absDest);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "EEXIST") {
          throw new HmdError({
            exit: 6,
            code: "DESTINATION_EXISTS",
            stage: "publish",
            message: `Destination already exists: "${safeDest}".`,
            path: safeDest,
            span: null,
            profile: null,
            expected: "absent destination",
            observed: "exists",
            retryable: false,
          });
        }
        throw err;
      }
      await unlink(outPath).catch(() => undefined);
      await rm(stageRoot, { recursive: true, force: true }).catch(() => undefined);
    } else {
      for (const f of files) {
        if (signal.aborted) {
          throw new HmdError({
            exit: 5,
            code: "CANCELLED",
            stage: "publish",
            message: "Commit aborted during staging.",
            path: f.path,
            span: null,
            profile: null,
            expected: "active signal",
            observed: "aborted",
            retryable: false,
          });
        }
        const safeRel = member(f.path);
        const outPath = path.resolve(stageRoot, safeRel);
        if (!isInside(stageRoot, outPath)) {
          throw new HmdError({
            exit: 3,
            code: "FS_SCOPE_REFUSED",
            stage: "publish",
            message: "Staged file escapes staging directory.",
            path: safeRel,
            span: null,
            profile: null,
            expected: stageRoot,
            observed: outPath,
            retryable: false,
          });
        }
        await mkdir(path.dirname(outPath), { recursive: true });
        const fh = await open(outPath, "wx");
        try {
          await fh.writeFile(f.bytes);
          await fh.sync();
        } finally {
          await fh.close();
        }
      }
      if (signal.aborted) {
        throw new HmdError({
          exit: 5,
          code: "CANCELLED",
          stage: "publish",
          message: "Commit aborted before verification.",
          path: safeDest,
          span: null,
          profile: null,
          expected: "active signal",
          observed: "aborted",
          retryable: false,
        });
      }
      await verify(stageRoot);
      if (signal.aborted) {
        throw new HmdError({
          exit: 5,
          code: "CANCELLED",
          stage: "publish",
          message: "Commit aborted before publish.",
          path: safeDest,
          span: null,
          profile: null,
          expected: "active signal",
          observed: "aborted",
          retryable: false,
        });
      }
      await renameWithRetry(stageRoot, absDest, safeDest);
    }
  } catch (err) {
    await rm(stageRoot, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
}
