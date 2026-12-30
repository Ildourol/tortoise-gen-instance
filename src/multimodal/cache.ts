import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonical, sha256 } from "../core/hash.ts";
import type { J, Sha } from "../core/types.ts";
import { assertSafeLocalPath } from "./sanitize.ts";

export type TimeRange = {
  readonly startMs: number;
  readonly endMs: number;
};

export type MediaCacheKeyInput = {
  readonly sourceSha256: string;
  readonly modelVersion: string;
  readonly pipelineVersion: string;
  readonly rangeStartMs: number;
  readonly rangeEndMs: number;
  readonly analysisKind: string;
};

export type MediaCacheEntry<T extends J = J> = {
  readonly key: Sha;
  readonly input: MediaCacheKeyInput;
  readonly value: T;
  readonly createdAtMs: number;
  readonly byteSize: number;
};

export type MediaCacheStats = {
  readonly hits: number;
  readonly misses: number;
  readonly sets: number;
  readonly evictions: number;
  readonly entries: number;
  readonly totalBytes: number;
};

export type MediaCacheOptions = {
  readonly maxEntries?: number;
  readonly maxBytes?: number;
  readonly cacheDir?: string;
  readonly allowedRoot?: string;
};

/**
 * Computes the canonical content-addressed cache key:
 * sha256(canonical({sourceSha256, modelVersion, pipelineVersion, rangeStartMs, rangeEndMs, analysisKind}))
 */
export function computeMediaCacheKey(input: MediaCacheKeyInput): Sha {
  const payload: J = {
    sourceSha256: input.sourceSha256,
    modelVersion: input.modelVersion,
    pipelineVersion: input.pipelineVersion,
    rangeStartMs: input.rangeStartMs,
    rangeEndMs: input.rangeEndMs,
    analysisKind: input.analysisKind,
  };
  return sha256(canonical(payload));
}

function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: TimeRange[] = [sorted[0]!];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]!;
    const prev = merged[merged.length - 1]!;
    if (cur.startMs <= prev.endMs) {
      merged[merged.length - 1] = {
        startMs: prev.startMs,
        endMs: Math.max(prev.endMs, cur.endMs),
      };
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

/**
 * Content-addressed multimodal analysis cache with hit/miss tracking,
 * timestamp coverage tracking, invalidation by source digest or model/pipeline version,
 * and optional atomic file persistence inside an allowlisted workspace directory.
 */
export class MediaAnalysisCache {
  readonly #entries = new Map<string, MediaCacheEntry<J>>();
  readonly #maxEntries: number;
  readonly #maxBytes: number;
  readonly #cacheDir: string | null;
  readonly #allowedRoot: string | null;

  #hits = 0;
  #misses = 0;
  #sets = 0;
  #evictions = 0;
  #totalBytes = 0;

  constructor(options: MediaCacheOptions = {}) {
    this.#maxEntries = options.maxEntries ?? 1024;
    this.#maxBytes = options.maxBytes ?? 64 * 1024 * 1024;
    this.#allowedRoot = options.allowedRoot ?? null;
    if (options.cacheDir !== undefined) {
      if (this.#allowedRoot !== null) {
        const rel = path.isAbsolute(options.cacheDir)
          ? path.relative(path.resolve(this.#allowedRoot), path.resolve(options.cacheDir))
          : options.cacheDir;
        const safeRel = assertSafeLocalPath(rel.replace(/\\/g, "/"), this.#allowedRoot);
        this.#cacheDir = path.resolve(this.#allowedRoot, safeRel);
      } else {
        this.#cacheDir = path.resolve(options.cacheDir);
      }
    } else {
      this.#cacheDir = null;
    }
  }

  get<T extends J = J>(input: MediaCacheKeyInput): T | undefined {
    const key = computeMediaCacheKey(input);
    const entry = this.#entries.get(key);
    if (entry === undefined) {
      this.#misses++;
      return undefined;
    }
    this.#hits++;
    // Refresh insertion order for deterministic LRU behavior.
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    return entry.value as T;
  }

  has(input: MediaCacheKeyInput): boolean {
    const key = computeMediaCacheKey(input);
    return this.#entries.has(key);
  }

  set<T extends J = J>(input: MediaCacheKeyInput, value: T, nowMs = Date.now()): Sha {
    const key = computeMediaCacheKey(input);
    const encoded = canonical(value);
    const byteSize = encoded.byteLength;

    const existing = this.#entries.get(key);
    if (existing !== undefined) {
      this.#totalBytes -= existing.byteSize;
      this.#entries.delete(key);
    }

    const entry: MediaCacheEntry<J> = {
      key,
      input: { ...input },
      value,
      createdAtMs: nowMs,
      byteSize,
    };
    this.#entries.set(key, entry);
    this.#totalBytes += byteSize;
    this.#sets++;

    this.#enforceBudgets();
    return key;
  }

  #enforceBudgets(): void {
    while (
      this.#entries.size > 0 &&
      (this.#entries.size > this.#maxEntries || this.#totalBytes > this.#maxBytes)
    ) {
      const oldestKey = this.#entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.#entries.get(oldestKey);
      this.#entries.delete(oldestKey);
      if (oldest !== undefined) {
        this.#totalBytes -= oldest.byteSize;
      }
      this.#evictions++;
    }
  }

  /**
   * Returns merged timestamp intervals cached for a given source/kind/version combo.
   */
  getCoverageRanges(filter: {
    readonly sourceSha256: string;
    readonly analysisKind?: string;
    readonly modelVersion?: string;
    readonly pipelineVersion?: string;
  }): readonly TimeRange[] {
    const ranges: TimeRange[] = [];
    for (const entry of this.#entries.values()) {
      const inp = entry.input;
      if (inp.sourceSha256 !== filter.sourceSha256) continue;
      if (filter.analysisKind !== undefined && inp.analysisKind !== filter.analysisKind) continue;
      if (filter.modelVersion !== undefined && inp.modelVersion !== filter.modelVersion) continue;
      if (filter.pipelineVersion !== undefined && inp.pipelineVersion !== filter.pipelineVersion) {
        continue;
      }
      if (inp.rangeEndMs > inp.rangeStartMs) {
        ranges.push({ startMs: inp.rangeStartMs, endMs: inp.rangeEndMs });
      }
    }
    return mergeRanges(ranges);
  }

  /**
   * Invalidates all cached entries for a given source digest.
   */
  invalidateBySource(sourceSha256: string): number {
    let removed = 0;
    for (const [k, entry] of this.#entries.entries()) {
      if (entry.input.sourceSha256 === sourceSha256) {
        this.#totalBytes -= entry.byteSize;
        this.#entries.delete(k);
        removed++;
      }
    }
    return removed;
  }

  /**
   * Invalidates cached entries that do not match the active model/pipeline versions.
   */
  invalidateByVersion(active: {
    readonly modelVersion?: string;
    readonly pipelineVersion?: string;
  }): number {
    let removed = 0;
    for (const [k, entry] of this.#entries.entries()) {
      const mismatchModel =
        active.modelVersion !== undefined && entry.input.modelVersion !== active.modelVersion;
      const mismatchPipeline =
        active.pipelineVersion !== undefined &&
        entry.input.pipelineVersion !== active.pipelineVersion;
      if (mismatchModel || mismatchPipeline) {
        this.#totalBytes -= entry.byteSize;
        this.#entries.delete(k);
        removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.#entries.clear();
    this.#totalBytes = 0;
  }

  stats(): MediaCacheStats {
    return {
      hits: this.#hits,
      misses: this.#misses,
      sets: this.#sets,
      evictions: this.#evictions,
      entries: this.#entries.size,
      totalBytes: this.#totalBytes,
    };
  }

  /**
   * Atomically persists a cached entry as JSON in the configured cache directory.
   */
  async persistEntry(key: Sha): Promise<string | null> {
    if (this.#cacheDir === null) return null;
    const entry = this.#entries.get(key);
    if (entry === undefined) return null;

    await mkdir(this.#cacheDir, { recursive: true });
    const filePath = path.resolve(this.#cacheDir, `${key}.json`);
    const tmpPath = path.resolve(this.#cacheDir, `.${key}.${process.pid}.${Date.now()}.tmp`);
    const payload = canonical({
      key: entry.key,
      input: {
        sourceSha256: entry.input.sourceSha256,
        modelVersion: entry.input.modelVersion,
        pipelineVersion: entry.input.pipelineVersion,
        rangeStartMs: entry.input.rangeStartMs,
        rangeEndMs: entry.input.rangeEndMs,
        analysisKind: entry.input.analysisKind,
      },
      value: entry.value,
      createdAtMs: entry.createdAtMs,
      byteSize: entry.byteSize,
    });

    try {
      await writeFile(tmpPath, payload);
      await rename(tmpPath, filePath);
      return filePath;
    } catch (err) {
      await rm(tmpPath, { force: true }).catch(() => undefined);
      throw err;
    }
  }

  /**
   * Loads a previously persisted entry from the configured cache directory by key input.
   */
  async loadEntry<T extends J = J>(input: MediaCacheKeyInput): Promise<T | undefined> {
    if (this.#cacheDir === null) return undefined;
    const key = computeMediaCacheKey(input);
    const cached = this.#entries.get(key);
    if (cached !== undefined) {
      this.#hits++;
      return cached.value as T;
    }

    const filePath = path.resolve(this.#cacheDir, `${key}.json`);
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as MediaCacheEntry<J>;
      if (parsed.key !== key) {
        this.#misses++;
        return undefined;
      }
      this.#entries.set(key, parsed);
      this.#totalBytes += parsed.byteSize;
      this.#hits++;
      return parsed.value as T;
    } catch {
      this.#misses++;
      return undefined;
    }
  }
}
