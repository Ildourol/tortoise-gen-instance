import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonical, sha256 } from "../core/hash.ts";
import type { J, Sha } from "../core/types.ts";
import { MediaAnalysisCache, detectSceneChanges } from "../multimodal/index.ts";
import { renderInspectionHtml } from "../preview/html.ts";
import {
  generateBspDungeon,
  generateCaveAutomata,
  generateGraphDungeon,
  validateSpatialGraph,
} from "../reconstruction/index.ts";
import {
  DEMO_MODEL_VERSION,
  DEMO_PIPELINE_VERSION,
  buildSyntheticFrameSequence,
} from "./demo.ts";

export interface DungeonBenchmarkEntry {
  readonly tier: "small" | "medium" | "large";
  readonly seed: number;
  readonly durationMs: number;
  readonly heapDeltaBytes: number;
  readonly bspRooms: number;
  readonly graphRooms: number;
  readonly caveWalkableCells: number;
  readonly htmlBytes: number;
  readonly graphValid: boolean;
  readonly outputSha256: Sha;
  readonly sameSha256: boolean;
}

export interface MediaBenchmarkEntry {
  readonly tier: "short" | "medium" | "long";
  readonly frameCount: number;
  readonly sceneChangeCount: number;
  readonly coldDurationMs: number;
  readonly warmDurationMs: number;
  readonly heapDeltaBytes: number;
  readonly coldHits: number;
  readonly coldMisses: number;
  readonly warmHits: number;
  readonly warmMisses: number;
  readonly warmHitRate: number;
  readonly outputSha256: Sha;
  readonly sameSha256: boolean;
}

export interface BenchmarkReport {
  readonly schemaVersion: 1;
  readonly pipelineVersion: string;
  readonly nodeVersion: string;
  readonly totalDurationMs: number;
  readonly dungeons: readonly DungeonBenchmarkEntry[];
  readonly media: readonly MediaBenchmarkEntry[];
  readonly allDeterministic: boolean;
}

function roundMs(ms: number): number {
  return Math.round(ms * 1000) / 1000;
}

function runDungeonTier(
  tier: "small" | "medium" | "large",
  seed: number,
  params: {
    readonly widthYards: number;
    readonly lengthYards: number;
    readonly maxDepth: number;
    readonly mainPathLength: number;
    readonly branchingWings: number;
    readonly caveSize: number;
  },
): DungeonBenchmarkEntry {
  const execute = (): {
    bspRooms: number;
    graphRooms: number;
    caveWalkableCells: number;
    htmlBytes: number;
    graphValid: boolean;
    digest: Sha;
  } => {
    const bsp = generateBspDungeon({
      seed,
      widthYards: params.widthYards,
      lengthYards: params.lengthYards,
      minLeafSizeYards: 24,
      maxDepth: params.maxDepth,
    });
    const proc = generateGraphDungeon({
      seed: seed + 1,
      mainPathLength: params.mainPathLength,
      branchingWings: params.branchingWings,
      wingLength: 2,
      includeLoops: true,
      includeSecrets: true,
    });
    const cave = generateCaveAutomata({
      seed: seed + 2,
      width: params.caveSize,
      height: params.caveSize,
      steps: 3,
    });
    const validation = validateSpatialGraph(proc);
    const html = renderInspectionHtml({
      title: `Benchmark ${tier} (${seed})`,
      graph: proc,
    });
    const digest = sha256(
      canonical({
        bspRooms: bsp.rooms.map((r) => r.id),
        procRooms: proc.rooms.map((r) => r.id),
        caveWalkableCells: cave.walkableCells,
        htmlSha: sha256(new TextEncoder().encode(html)),
        valid: validation.valid,
      }),
    );
    return {
      bspRooms: bsp.rooms.length,
      graphRooms: proc.rooms.length,
      caveWalkableCells: cave.walkableCells,
      htmlBytes: Buffer.byteLength(html, "utf8"),
      graphValid: validation.valid,
      digest,
    };
  };

  const heapBefore = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  const first = execute();
  const durationMs = roundMs(performance.now() - t0);
  const heapDeltaBytes = process.memoryUsage().heapUsed - heapBefore;

  // Deterministic equivalence check
  const second = execute();

  return {
    tier,
    seed,
    durationMs,
    heapDeltaBytes,
    bspRooms: first.bspRooms,
    graphRooms: first.graphRooms,
    caveWalkableCells: first.caveWalkableCells,
    htmlBytes: first.htmlBytes,
    graphValid: first.graphValid,
    outputSha256: first.digest,
    sameSha256: first.digest === second.digest,
  };
}

function runMediaTier(
  tier: "short" | "medium" | "long",
  frameCount: number,
): MediaBenchmarkEntry {
  const frames = buildSyntheticFrameSequence(frameCount, 16, 16, 1000);
  const cache = new MediaAnalysisCache({ maxEntries: 64, maxBytes: 4 * 1024 * 1024 });
  const key = {
    sourceSha256: sha256(
      canonical(frames.map((f) => [f.timestampMs, sha256(f.pngBytes)])),
    ),
    modelVersion: DEMO_MODEL_VERSION,
    pipelineVersion: DEMO_PIPELINE_VERSION,
    rangeStartMs: 0,
    rangeEndMs: (frameCount - 1) * 1000,
    analysisKind: `scene-changes-${tier}`,
  };

  const heapBefore = process.memoryUsage().heapUsed;
  const tCold0 = performance.now();
  let coldRes = cache.get(key);
  if (coldRes === undefined) {
    coldRes = detectSceneChanges(frames, { threshold: 18 }) as unknown as J;
    cache.set(key, coldRes, 1000);
  }
  const coldDurationMs = roundMs(performance.now() - tCold0);
  const coldStats = cache.stats();

  const tWarm0 = performance.now();
  const warmRes = cache.get(key);
  const warmDurationMs = roundMs(performance.now() - tWarm0);
  const warmStats = cache.stats();
  const heapDeltaBytes = process.memoryUsage().heapUsed - heapBefore;

  const coldDigest = sha256(canonical(coldRes));
  const warmDigest = sha256(canonical(warmRes ?? null));
  const warmHits = warmStats.hits - coldStats.hits;
  const warmMisses = warmStats.misses - coldStats.misses;
  const warmHitRate = warmHits + warmMisses > 0 ? warmHits / (warmHits + warmMisses) : 0;

  const sceneChangeCount = Array.isArray(coldRes) ? coldRes.length : 0;

  return {
    tier,
    frameCount,
    sceneChangeCount,
    coldDurationMs,
    warmDurationMs,
    heapDeltaBytes,
    coldHits: coldStats.hits,
    coldMisses: coldStats.misses,
    warmHits,
    warmMisses,
    warmHitRate,
    outputSha256: coldDigest,
    sameSha256: coldDigest === warmDigest,
  };
}

export function runBenchmarks(): BenchmarkReport {
  const totalStart = performance.now();

  const dungeons: DungeonBenchmarkEntry[] = [
    runDungeonTier("small", 10100, {
      widthYards: 120,
      lengthYards: 120,
      maxDepth: 2,
      mainPathLength: 4,
      branchingWings: 1,
      caveSize: 20,
    }),
    runDungeonTier("medium", 20200, {
      widthYards: 220,
      lengthYards: 220,
      maxDepth: 3,
      mainPathLength: 8,
      branchingWings: 2,
      caveSize: 32,
    }),
    runDungeonTier("large", 30300, {
      widthYards: 360,
      lengthYards: 360,
      maxDepth: 4,
      mainPathLength: 14,
      branchingWings: 4,
      caveSize: 48,
    }),
  ];

  const media: MediaBenchmarkEntry[] = [
    runMediaTier("short", 4),
    runMediaTier("medium", 8),
    runMediaTier("long", 16),
  ];

  const allDeterministic =
    dungeons.every((d) => d.sameSha256) && media.every((m) => m.sameSha256);

  return {
    schemaVersion: 1,
    pipelineVersion: DEMO_PIPELINE_VERSION,
    nodeVersion: process.version,
    totalDurationMs: roundMs(performance.now() - totalStart),
    dungeons,
    media,
    allDeterministic,
  };
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const report = runBenchmarks();
  console.log(JSON.stringify(report, null, 2));
}
