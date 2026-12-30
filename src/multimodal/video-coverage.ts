import type { Bytes, Limits } from "../core/types.ts";
import { pixels } from "../preview/png.ts";
import type { TimeRange } from "./cache.ts";

export type CoverageStatus = "full" | "partial" | "blocked";

export type VideoCoverageLedger = {
  readonly durationMs: number;
  readonly hasVisualMedia: boolean;
  readonly transcriptOnly: boolean;
  readonly analyzedIntervals: readonly TimeRange[];
  readonly missingIntervals: readonly TimeRange[];
  readonly coverageRatio: number;
  readonly status: CoverageStatus;
  readonly reasons: readonly string[];
};

export type SamplingEventKind =
  | "door"
  | "turn"
  | "floor-transition"
  | "combat"
  | "cast"
  | "patrol"
  | "scripted-event";

export type SamplingInterestWindow = {
  readonly startMs: number;
  readonly endMs: number;
  readonly kind: SamplingEventKind;
  readonly note?: string;
};

export type AdaptiveSamplingOptions = {
  readonly durationMs: number;
  readonly baselineIntervalMs?: number;
  readonly denseIntervalMs?: number;
  readonly interestWindows?: readonly SamplingInterestWindow[];
};

export type SampleTimestamp = {
  readonly timestampMs: number;
  readonly reason: "baseline" | SamplingEventKind;
};

export type VideoChunkSlice = {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly coreStartMs: number;
  readonly coreEndMs: number;
  readonly overlapBeforeMs: number;
  readonly overlapAfterMs: number;
};

export type ChunkingOptions = {
  readonly durationMs: number;
  readonly chunkDurationMs: number;
  readonly overlapMs?: number;
};

export type TimestampedPngFrame = {
  readonly timestampMs: number;
  readonly pngBytes: Bytes;
};

export type SceneChangeEvent = {
  readonly timestampMs: number;
  readonly previousTimestampMs: number;
  readonly meanAbsDiff: number;
  readonly changedPixelRatio: number;
  readonly index: number;
};

export type SceneDetectionOptions = {
  readonly threshold?: number;
  readonly pixelDiffTolerance?: number;
  readonly limits?: Limits;
};

const DEFAULT_PNG_LIMITS: Limits = {
  jsonBytes: 16 * 1024 * 1024,
  depth: 32,
  tiles: 64,
  entities: 10_000,
  visits: 100_000,
  states: 100_000,
  files: 1024,
  memberBytes: 64 * 1024 * 1024,
  expandedBytes: 128 * 1024 * 1024,
  pixels: 16_384 * 16_384,
  envelopeBytes: 16 * 1024 * 1024,
  workers: 1,
  cacheBytes: 64 * 1024 * 1024,
};

function clampAndMergeIntervals(intervals: readonly TimeRange[], durationMs: number): TimeRange[] {
  const valid: TimeRange[] = [];
  for (const iv of intervals) {
    const startMs = Math.max(0, Math.min(durationMs, iv.startMs));
    const endMs = Math.max(0, Math.min(durationMs, iv.endMs));
    if (endMs > startMs) {
      valid.push({ startMs, endMs });
    }
  }
  valid.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: TimeRange[] = [];
  for (const cur of valid) {
    const last = merged[merged.length - 1];
    if (last !== undefined && cur.startMs <= last.endMs) {
      merged[merged.length - 1] = {
        startMs: last.startMs,
        endMs: Math.max(last.endMs, cur.endMs),
      };
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

/**
 * Builds an honest full-timeline video coverage ledger.
 * Never claims "full" coverage if any gap exists or if input is transcript-only.
 */
export function buildCoverageLedger(input: {
  readonly durationMs: number;
  readonly analyzedIntervals: readonly TimeRange[];
  readonly hasVisualMedia: boolean;
  readonly transcriptOnly?: boolean;
}): VideoCoverageLedger {
  const durationMs = Math.max(0, input.durationMs);
  const transcriptOnly = Boolean(input.transcriptOnly);
  const reasons: string[] = [];

  if (!input.hasVisualMedia || transcriptOnly) {
    if (transcriptOnly) {
      reasons.push("Transcript-only input does not count as visual video coverage.");
    } else {
      reasons.push("No accessible visual video frames are available.");
    }
    return {
      durationMs,
      hasVisualMedia: input.hasVisualMedia,
      transcriptOnly,
      analyzedIntervals: [],
      missingIntervals: durationMs > 0 ? [{ startMs: 0, endMs: durationMs }] : [],
      coverageRatio: 0,
      status: "blocked",
      reasons,
    };
  }

  if (durationMs === 0) {
    return {
      durationMs: 0,
      hasVisualMedia: true,
      transcriptOnly: false,
      analyzedIntervals: [],
      missingIntervals: [],
      coverageRatio: 0,
      status: "blocked",
      reasons: ["Video duration is 0 ms."],
    };
  }

  const analyzed = clampAndMergeIntervals(input.analyzedIntervals, durationMs);
  const missing: TimeRange[] = [];
  let cursor = 0;
  let coveredMs = 0;

  for (const iv of analyzed) {
    if (iv.startMs > cursor) {
      missing.push({ startMs: cursor, endMs: iv.startMs });
    }
    coveredMs += iv.endMs - iv.startMs;
    cursor = iv.endMs;
  }
  if (cursor < durationMs) {
    missing.push({ startMs: cursor, endMs: durationMs });
  }

  const coverageRatio = Math.min(1, Math.max(0, coveredMs / durationMs));
  let status: CoverageStatus;
  if (coveredMs === 0) {
    status = "blocked";
    reasons.push("Zero visual intervals analyzed.");
  } else if (missing.length === 0) {
    status = "full";
  } else {
    status = "partial";
    reasons.push(`${missing.length} unanalyzed gap interval(s) remain on the timeline.`);
  }

  return {
    durationMs,
    hasVisualMedia: true,
    transcriptOnly: false,
    analyzedIntervals: analyzed,
    missingIntervals: missing,
    coverageRatio,
    status,
    reasons,
  };
}

/**
 * Generates an adaptive sampling timestamp plan combining a baseline interval
 * with denser sampling inside interest windows (doors, turns, floor transitions,
 * combat, casts, patrols, scripted events).
 */
export function planAdaptiveSampling(options: AdaptiveSamplingOptions): readonly SampleTimestamp[] {
  const durationMs = Math.max(0, options.durationMs);
  if (durationMs === 0) return [];

  const baselineMs = Math.max(100, options.baselineIntervalMs ?? 5000);
  const denseMs = Math.max(50, options.denseIntervalMs ?? 1000);
  const windows = options.interestWindows ?? [];

  const samplesByMs = new Map<number, "baseline" | SamplingEventKind>();

  for (let t = 0; t <= durationMs; t += baselineMs) {
    samplesByMs.set(t, "baseline");
  }
  samplesByMs.set(durationMs, "baseline");

  for (const w of windows) {
    const start = Math.max(0, Math.min(durationMs, w.startMs));
    const end = Math.max(start, Math.min(durationMs, w.endMs));
    for (let t = start; t <= end; t += denseMs) {
      // Interest event reason overrides baseline for clarity
      samplesByMs.set(t, w.kind);
    }
    samplesByMs.set(end, w.kind);
  }

  return [...samplesByMs.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([timestampMs, reason]) => ({ timestampMs, reason }));
}

/**
 * Splits a long video timeline into parallel-ready chunks with configurable boundary overlap.
 */
export function planVideoChunks(options: ChunkingOptions): readonly VideoChunkSlice[] {
  const durationMs = Math.max(0, options.durationMs);
  const chunkDurationMs = Math.max(1, options.chunkDurationMs);
  const overlapMs = Math.max(0, Math.min(options.overlapMs ?? 0, Math.floor(chunkDurationMs / 2)));

  if (durationMs === 0) return [];

  const chunks: VideoChunkSlice[] = [];
  let coreStart = 0;
  let index = 0;

  while (coreStart < durationMs) {
    const coreEnd = Math.min(durationMs, coreStart + chunkDurationMs);
    const startMs = Math.max(0, coreStart - overlapMs);
    const endMs = Math.min(durationMs, coreEnd + overlapMs);

    chunks.push({
      index,
      startMs,
      endMs,
      coreStartMs: coreStart,
      coreEndMs: coreEnd,
      overlapBeforeMs: coreStart - startMs,
      overlapAfterMs: endMs - coreEnd,
    });

    coreStart = coreEnd;
    index++;
  }

  return chunks;
}

/**
 * Detects scene changes across a sequence of timestamped PNG frames using
 * mean absolute RGB pixel difference via src/preview/png.ts pixels().
 */
export function detectSceneChanges(
  frames: readonly TimestampedPngFrame[],
  options: SceneDetectionOptions = {},
): readonly SceneChangeEvent[] {
  if (frames.length < 2) return [];

  const threshold = options.threshold ?? 18;
  const pixelDiffTolerance = options.pixelDiffTolerance ?? 24;
  const limits = options.limits ?? DEFAULT_PNG_LIMITS;

  const sorted = [...frames].sort((a, b) => a.timestampMs - b.timestampMs);
  const events: SceneChangeEvent[] = [];

  let prevFrame = sorted[0]!;
  let prevImg = pixels(prevFrame.pngBytes, limits);

  for (let i = 1; i < sorted.length; i++) {
    const curFrame = sorted[i]!;
    const curImg = pixels(curFrame.pngBytes, limits);

    const w = Math.min(prevImg.width, curImg.width);
    const h = Math.min(prevImg.height, curImg.height);
    const totalPixels = w * h;

    if (totalPixels > 0) {
      let sumAbsDiff = 0;
      let changedPixels = 0;

      for (let y = 0; y < h; y++) {
        const prevRow = y * prevImg.width * 4;
        const curRow = y * curImg.width * 4;
        for (let x = 0; x < w; x++) {
          const pi = prevRow + x * 4;
          const ci = curRow + x * 4;
          const dr = Math.abs(curImg.rgba[ci]! - prevImg.rgba[pi]!);
          const dg = Math.abs(curImg.rgba[ci + 1]! - prevImg.rgba[pi + 1]!);
          const db = Math.abs(curImg.rgba[ci + 2]! - prevImg.rgba[pi + 2]!);
          const meanCh = (dr + dg + db) / 3;
          sumAbsDiff += meanCh;
          if (meanCh >= pixelDiffTolerance) {
            changedPixels++;
          }
        }
      }

      const meanAbsDiff = sumAbsDiff / totalPixels;
      const changedPixelRatio = changedPixels / totalPixels;
      if (meanAbsDiff >= threshold) {
        events.push({
          timestampMs: curFrame.timestampMs,
          previousTimestampMs: prevFrame.timestampMs,
          meanAbsDiff: Number(meanAbsDiff.toFixed(4)),
          changedPixelRatio: Number(changedPixelRatio.toFixed(4)),
          index: i,
        });
      }
    }

    prevFrame = curFrame;
    prevImg = curImg;
  }

  return events;
}
