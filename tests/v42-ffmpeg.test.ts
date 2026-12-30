import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { HmdError } from "../src/core/errors.ts";
import { MediaAnalysisCache } from "../src/multimodal/cache.ts";
import {
  analyzeVideoFile,
  extractVideoFrames,
  probeMediaTools,
  probeVideoMetadata,
} from "../src/multimodal/ffmpeg.ts";

function createSyntheticColorChangeMp4(outPath: string, ffmpegCommand: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=160x120:d=1:r=4",
      "-f",
      "lavfi",
      "-i",
      "color=c=red:s=160x120:d=1:r=4",
      "-filter_complex",
      "[0:v][1:v]concat=n=2:v=1:a=0[v]",
      "-map",
      "[v]",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-movflags",
      "+faststart",
      outPath,
    ];
    execFile(
      ffmpegCommand,
      args,
      { shell: false, windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err !== null) {
          reject(new Error(`Failed to generate synthetic test MP4: ${(stderr || err.message).trim()}`));
          return;
        }
        resolve();
      },
    );
  });
}

describe("V4.2 real ffmpeg/ffprobe integration", () => {
  it("reports tool availability via probeMediaTools without throwing", async () => {
    const probe = await probeMediaTools();
    assert.equal(typeof probe.ffmpeg.available, "boolean");
    assert.equal(typeof probe.ffprobe.available, "boolean");
    assert.equal(probe.allAvailable, probe.ffmpeg.available && probe.ffprobe.available);
    if (probe.allAvailable) {
      assert.ok(probe.ffmpeg.version !== null && probe.ffmpeg.version.length > 0);
      assert.ok(probe.ffprobe.version !== null && probe.ffprobe.version.length > 0);
    }

    // Missing executable must never throw.
    const missing = await probeMediaTools({
      ffmpegPath: "hmd_definitely_nonexistent_ffmpeg_bin",
      ffprobePath: "hmd_definitely_nonexistent_ffprobe_bin",
    });
    assert.equal(missing.allAvailable, false);
    assert.equal(missing.ffmpeg.available, false);
    assert.equal(missing.ffprobe.available, false);
    assert.ok(missing.ffmpeg.error !== null);
  });

  it("refuses option-injection prefixes, URI schemes, and path traversal", async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "hmd-ffmpeg-guard-"));
    try {
      await assert.rejects(
        () => probeVideoMetadata("-f", { allowedRoot: tmpDir }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
      await assert.rejects(
        () => probeVideoMetadata("-i input.mp4"),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
      await assert.rejects(
        () => probeVideoMetadata("../escape.mp4", { allowedRoot: tmpDir }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
      await assert.rejects(
        () => probeVideoMetadata("../escape.mp4"),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
      await assert.rejects(
        () => probeVideoMetadata("https://example.com/video.mp4"),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
      await assert.rejects(
        () => extractVideoFrames("video.mp4", "-f", { allowedRoot: tmpDir }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
      await assert.rejects(
        () => extractVideoFrames("video.mp4", "../outside", { allowedRoot: tmpDir }),
        (err: unknown) => err instanceof HmdError && err.problem.code === "MULTIMODAL_UNSAFE_PATH",
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("probes metadata, extracts PNG frames, detects scene change, builds honest coverage, and hits cache", async (t) => {
    const tools = await probeMediaTools();
    if (!tools.allAvailable) {
      t.skip("ffmpeg/ffprobe not installed on this host");
      return;
    }

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "hmd-ffmpeg-test-"));
    try {
      const mp4Path = path.join(tmpDir, "blue_to_red.mp4");
      await createSyntheticColorChangeMp4(mp4Path, tools.ffmpeg.command);

      const meta = await probeVideoMetadata("blue_to_red.mp4", { allowedRoot: tmpDir });
      assert.ok(meta.durationMs >= 1800 && meta.durationMs <= 2200, `Unexpected durationMs: ${meta.durationMs}`);
      assert.ok(meta.sizeBytes > 0);
      assert.equal(meta.width, 160);
      assert.equal(meta.height, 120);
      assert.equal(meta.codec, "h264");
      assert.ok(meta.fps !== null && meta.fps > 0);

      const frames = await extractVideoFrames("blue_to_red.mp4", "frames", {
        allowedRoot: tmpDir,
        fps: 2,
        maxFrames: 10,
        scaleWidth: 160,
      });
      assert.ok(frames.length >= 3, `Expected >= 3 extracted frames, got ${frames.length}`);
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i]!;
        assert.ok(f.bytes.byteLength > 0);
        // PNG magic header: 0x89 0x50 0x4E 0x47
        assert.equal(f.bytes[0], 0x89);
        assert.equal(f.bytes[1], 0x50);
        assert.equal(f.bytes[2], 0x4e);
        assert.equal(f.bytes[3], 0x47);
        assert.equal(f.sha256.length, 64);
        if (i > 0) {
          assert.ok(f.timestampMs > frames[i - 1]!.timestampMs);
        }
      }

      // Full-timeline analysis with warm cache verification.
      const cache = new MediaAnalysisCache();
      const first = await analyzeVideoFile("blue_to_red.mp4", {
        allowedRoot: tmpDir,
        outDir: "analysis-frames",
        fps: 2,
        maxFrames: 10,
        scaleWidth: 160,
        sceneThreshold: 25,
        cache,
      });
      assert.equal(first.cacheHit, false);
      assert.ok(first.frameCount >= 3);
      assert.ok(first.frames.length === first.frameCount);
      assert.ok(
        first.sceneChanges.length >= 1,
        `Expected real blue->red scene change detection, got ${first.sceneChanges.length}`,
      );
      assert.equal(first.coverage.hasVisualMedia, true);
      assert.equal(first.coverage.transcriptOnly, false);
      assert.equal(first.coverage.status, "full");
      assert.equal(first.coverage.coverageRatio, 1);
      assert.equal(first.cacheKey?.length, 64);

      const second = await analyzeVideoFile("blue_to_red.mp4", {
        allowedRoot: tmpDir,
        outDir: "analysis-frames",
        fps: 2,
        maxFrames: 10,
        scaleWidth: 160,
        sceneThreshold: 25,
        cache,
      });
      assert.equal(second.cacheHit, true);
      assert.equal(second.cacheKey, first.cacheKey);
      assert.equal(second.frameCount, first.frameCount);
      assert.deepEqual(second.sceneChanges, first.sceneChanges);
      assert.deepEqual(second.coverage, first.coverage);
      assert.equal(cache.stats().hits, 1);
      assert.equal(cache.stats().misses, 1);

      // Partial window analysis must honestly report "partial" coverage.
      const partial = await analyzeVideoFile("blue_to_red.mp4", {
        allowedRoot: tmpDir,
        fps: 2,
        startMs: 0,
        durationMs: 1000,
        maxFrames: 10,
        scaleWidth: 160,
      });
      assert.equal(partial.coverage.status, "partial");
      assert.ok(partial.coverage.coverageRatio > 0 && partial.coverage.coverageRatio < 1);
      assert.ok(partial.coverage.missingIntervals.length >= 1);
      t.diagnostic(
        `ffmpeg=${tools.ffmpeg.version ?? "unknown"} | durationMs=${meta.durationMs} | extractedFrames=${frames.length} | sceneChanges=${first.sceneChanges.length} | partialRatio=${partial.coverage.coverageRatio}`,
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
