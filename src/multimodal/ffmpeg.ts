import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import type { Bytes, J, Sha } from "../core/types.ts";
import {
  computeMediaCacheKey,
  type MediaAnalysisCache,
  type MediaCacheKeyInput,
  type TimeRange,
} from "./cache.ts";
import { assertSafeLocalPath } from "./sanitize.ts";
import {
  buildCoverageLedger,
  detectSceneChanges,
  type SceneChangeEvent,
  type TimestampedPngFrame,
  type VideoCoverageLedger,
} from "./video-coverage.ts";

const DEFAULT_PROBE_TIMEOUT_MS = 10_000;
const DEFAULT_TOOL_VERSION_TIMEOUT_MS = 5_000;
const DEFAULT_EXTRACT_TIMEOUT_MS = 60_000;
const DEFAULT_PROBE_MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const DEFAULT_VERSION_MAX_BUFFER_BYTES = 256 * 1024;
const DEFAULT_MAX_FILE_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_FRAMES = 120;
const MAX_ALLOWED_FRAMES = 1_000;
const DEFAULT_SCALE_WIDTH = 160;
const DEFAULT_FPS = 1;
const MAX_ALLOWED_FPS = 30;
const DEFAULT_MODEL_VERSION = "ffmpeg-local";
const DEFAULT_PIPELINE_VERSION = "v42-ffmpeg-1";
const DEFAULT_ANALYSIS_KIND = "video-analysis";

const URI_SCHEME_RE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:\/\/|(?:data|file|javascript|ftp|pipe|concat|subfile|tcp|udp|http|https|rtmp|rtsp):)/i;
const RESERVED_WIN_RE =
  /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9]|lpt[0-9])(?:\..*)?$/i;

export type ToolProbeResult = {
  readonly available: boolean;
  readonly version: string | null;
  readonly command: string;
  readonly error: string | null;
};

export type MediaToolsProbeResult = {
  readonly ffmpeg: ToolProbeResult;
  readonly ffprobe: ToolProbeResult;
  readonly allAvailable: boolean;
};

export type MediaToolPaths = {
  readonly ffmpegPath?: string;
  readonly ffprobePath?: string;
  readonly timeoutMs?: number;
  readonly maxBufferBytes?: number;
};

export type ProbeVideoOptions = {
  readonly allowedRoot?: string;
  readonly maxFileBytes?: number;
  readonly timeoutMs?: number;
  readonly maxBufferBytes?: number;
  readonly ffprobePath?: string;
};

export type VideoMetadata = {
  readonly durationMs: number;
  readonly sizeBytes: number;
  readonly formatName: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly fps: number | null;
  readonly codec: string | null;
};

export type ExtractFramesOptions = {
  readonly allowedRoot?: string;
  readonly fps?: number;
  readonly startMs?: number;
  readonly durationMs?: number;
  readonly maxFrames?: number;
  readonly scaleWidth?: number;
  readonly maxFileBytes?: number;
  readonly timeoutMs?: number;
  readonly maxBufferBytes?: number;
  readonly ffmpegPath?: string;
};

export type ExtractedVideoFrame = {
  readonly timestampMs: number;
  readonly path: string;
  readonly bytes: Bytes;
  readonly sha256: Sha;
};

export type AnalyzeVideoOptions = {
  readonly allowedRoot?: string;
  readonly outDir?: string;
  readonly fps?: number;
  readonly startMs?: number;
  readonly durationMs?: number;
  readonly maxFrames?: number;
  readonly scaleWidth?: number;
  readonly maxFileBytes?: number;
  readonly sceneThreshold?: number;
  readonly pixelDiffTolerance?: number;
  readonly timeoutMs?: number;
  readonly maxBufferBytes?: number;
  readonly ffmpegPath?: string;
  readonly ffprobePath?: string;
  readonly cache?: MediaAnalysisCache;
  readonly modelVersion?: string;
  readonly pipelineVersion?: string;
  readonly analysisKind?: string;
  readonly cleanupExtractedFrames?: boolean;
};

export type VideoAnalysisResult = {
  readonly sourceSha256: Sha;
  readonly metadata: VideoMetadata;
  readonly frameCount: number;
  readonly frameTimestampsMs: readonly number[];
  readonly frames: readonly ExtractedVideoFrame[];
  readonly sceneChanges: readonly SceneChangeEvent[];
  readonly coverage: VideoCoverageLedger;
  readonly cacheHit: boolean;
  readonly cacheKey: Sha | null;
};

type ExecFileOutput = {
  readonly stdout: string;
  readonly stderr: string;
};

type FfprobeJson = {
  readonly format?: {
    readonly duration?: string | number;
    readonly size?: string | number;
    readonly format_name?: string;
  };
  readonly streams?: readonly {
    readonly codec_name?: string;
    readonly codec_type?: string;
    readonly width?: number;
    readonly height?: number;
    readonly r_frame_rate?: string;
  }[];
};

function makeMediaError(
  code: string,
  message: string,
  mediaPath: string | null,
  expected: J,
  observed: J,
): HmdError {
  return new HmdError({
    exit: 3,
    code,
    stage: "multimodal",
    message,
    path: mediaPath,
    span: null,
    profile: null,
    expected,
    observed,
    retryable: false,
  });
}

function validateExecutableToken(command: string, label: string): string {
  const trimmed = command.trim();
  if (trimmed.length === 0 || trimmed.length > 260) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_TOOL",
      `Invalid ${label} executable path.`,
      null,
      "non-empty executable name or path",
      command,
    );
  }
  if (trimmed.startsWith("-")) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_TOOL",
      `Executable path for ${label} must not start with "-".`,
      null,
      "executable name or path without leading hyphen",
      trimmed,
    );
  }
  if (/[\x00-\x1f\x7f*?"<>|]/.test(trimmed)) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_TOOL",
      `Executable path for ${label} contains forbidden characters.`,
      null,
      "safe executable path",
      trimmed,
    );
  }
  return trimmed;
}

function runExecFile(
  command: string,
  args: readonly string[],
  timeoutMs: number,
  maxBufferBytes: number,
): Promise<ExecFileOutput> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      [...args],
      {
        shell: false,
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: maxBufferBytes,
        encoding: "utf8",
      },
      (err, stdout, stderr) => {
        if (err !== null) {
          const detail = (stderr || err.message || "command failed").trim();
          reject(new Error(`${command} failed: ${detail}`));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

function resolveRealWithAncestors(targetPath: string): string {
  const missing: string[] = [];
  let current = path.resolve(targetPath);
  while (true) {
    try {
      const real = realpathSync(current);
      return missing.length === 0 ? real : path.join(real, ...missing.reverse());
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") {
        throw makeMediaError(
          "MULTIMODAL_UNSAFE_PATH",
          `Unable to resolve real path safely (${code ?? "error"}).`,
          targetPath,
          "resolvable local path",
          targetPath,
        );
      }
      try {
        if (lstatSync(current).isSymbolicLink()) {
          throw makeMediaError(
            "MULTIMODAL_UNSAFE_PATH",
            "Broken symlink rejected.",
            targetPath,
            "valid local file or directory path",
            targetPath,
          );
        }
      } catch (inner) {
        if (inner instanceof HmdError) throw inner;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return path.resolve(targetPath);
      }
      missing.push(path.basename(current));
      current = parent;
    }
  }
}

function assertSafeMediaPath(rawPath: string, allowedRoot?: string): string {
  if (typeof rawPath !== "string" || rawPath.length === 0 || rawPath.length > 260) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_PATH",
      "Media path length must be 1..260 characters.",
      null,
      "non-empty local path",
      rawPath,
    );
  }
  const trimmed = rawPath.trimStart();
  if (trimmed.startsWith("-")) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_PATH",
      `Option-injection prefix rejected in media path: "${rawPath}".`,
      rawPath,
      "local path not starting with '-'",
      rawPath,
    );
  }
  if (/[\x00-\x1f\x7f*?"<>|]/.test(rawPath)) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_PATH",
      "Media path contains forbidden control or wildcard characters.",
      rawPath,
      "safe local path without control/wildcard characters",
      rawPath,
    );
  }
  if (URI_SCHEME_RE.test(trimmed)) {
    throw makeMediaError(
      "MULTIMODAL_UNSAFE_PATH",
      `Remote URL or URI scheme is rejected for local media processing: "${rawPath}".`,
      rawPath,
      "local filesystem path",
      rawPath,
    );
  }

  if (allowedRoot !== undefined) {
    if (path.isAbsolute(rawPath)) {
      const resolvedRoot = path.resolve(allowedRoot);
      const resolvedCandidate = path.resolve(rawPath);
      const rel = path.relative(resolvedRoot, resolvedCandidate);
      if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
        throw makeMediaError(
          "MULTIMODAL_UNSAFE_PATH",
          `Path "${rawPath}" escapes configured allowedRoot.`,
          rawPath,
          "path within allowedRoot",
          rawPath,
        );
      }
      const safeRel = assertSafeLocalPath(rel.replace(/\\/g, "/"), allowedRoot);
      return resolveRealWithAncestors(path.resolve(resolvedRoot, safeRel));
    }
    const safeRel = assertSafeLocalPath(rawPath, allowedRoot);
    return resolveRealWithAncestors(path.resolve(allowedRoot, safeRel));
  }

  // No explicit allowedRoot: still forbid traversal segments, leading-hyphen basenames, and reserved names.
  const slashPath = rawPath.replace(/\\/g, "/");
  const segments = slashPath.split("/");
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg === "..") {
      throw makeMediaError(
        "MULTIMODAL_UNSAFE_PATH",
        `Path traversal segment ".." rejected in "${rawPath}".`,
        rawPath,
        "local path without '..' segments",
        rawPath,
      );
    }
    if (i > 0 && seg !== "" && RESERVED_WIN_RE.test(seg)) {
      throw makeMediaError(
        "MULTIMODAL_UNSAFE_PATH",
        `Reserved OS device name "${seg}" rejected.`,
        rawPath,
        "non-reserved local path",
        rawPath,
      );
    }
  }
  return resolveRealWithAncestors(rawPath);
}

async function assertRegularFileWithinLimit(
  resolvedPath: string,
  maxBytes: number,
  displayPath: string,
): Promise<number> {
  const info = await stat(resolvedPath);
  if (!info.isFile()) {
    throw makeMediaError(
      "MULTIMODAL_INVALID_MEDIA",
      `Path is not a regular file: "${displayPath}".`,
      displayPath,
      "regular local video file",
      displayPath,
    );
  }
  if (info.size > maxBytes) {
    throw makeMediaError(
      "MULTIMODAL_MEDIA_TOO_LARGE",
      `Media file size ${info.size} bytes exceeds limit of ${maxBytes} bytes.`,
      displayPath,
      `<= ${maxBytes} bytes`,
      info.size,
    );
  }
  return info.size;
}

function parseFrameRate(raw: string | undefined): number | null {
  if (raw === undefined || raw.length === 0) return null;
  const parts = raw.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      return Number((num / den).toFixed(4));
    }
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Number(value.toFixed(4)) : null;
}

function parseVersionLine(stdout: string): string | null {
  const firstLine = stdout.split(/\r?\n/, 1)[0]?.trim() ?? "";
  return firstLine.length > 0 ? firstLine : null;
}

async function computeFileSha256(resolvedPath: string): Promise<Sha> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(resolvedPath);
    stream.on("data", (chunk: string | Buffer) => {
      hash.update(chunk);
    });
    stream.on("error", (err) => reject(err));
    stream.on("end", () => resolve(hash.digest("hex") as Sha));
  });
}

async function probeSingleTool(
  command: string,
  label: string,
  timeoutMs: number,
  maxBufferBytes: number,
): Promise<ToolProbeResult> {
  let safeCmd: string;
  try {
    safeCmd = validateExecutableToken(command, label);
  } catch (err) {
    return {
      available: false,
      version: null,
      command,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  try {
    const result = await runExecFile(safeCmd, ["-version"], timeoutMs, maxBufferBytes);
    return {
      available: true,
      version: parseVersionLine(result.stdout),
      command: safeCmd,
      error: null,
    };
  } catch (err) {
    return {
      available: false,
      version: null,
      command: safeCmd,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function isRegularFile(candidate: string): boolean {
  try {
    return existsSync(candidate) && statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function isCommandOnPath(toolName: string): boolean {
  const rawPath = process.env["PATH"] ?? process.env["Path"] ?? "";
  if (rawPath.length === 0) return false;
  const exts =
    process.platform === "win32"
      ? (process.env["PATHEXT"] ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .map((e) => e.trim())
          .filter((e) => e.length > 0)
      : [""];
  for (const dir of rawPath.split(path.delimiter)) {
    const trimmed = dir.trim();
    if (trimmed.length === 0) continue;
    for (const ext of exts) {
      if (isRegularFile(path.join(trimmed, `${toolName}${ext}`))) {
        return true;
      }
    }
  }
  return false;
}

function resolveDefaultMediaCommand(toolName: "ffmpeg" | "ffprobe"): string {
  if (isCommandOnPath(toolName)) {
    return toolName;
  }
  if (process.platform === "win32") {
    const localAppData = process.env["LOCALAPPDATA"]?.trim() ?? "";
    if (
      localAppData.length > 0 &&
      path.isAbsolute(localAppData) &&
      !localAppData.startsWith("-") &&
      !/[\x00-\x1f\x7f*?"<>|]/.test(localAppData)
    ) {
      const wingetCandidate = path.join(
        localAppData,
        "Microsoft",
        "WinGet",
        "Links",
        `${toolName}.exe`,
      );
      if (isRegularFile(wingetCandidate)) {
        return wingetCandidate;
      }
    }
  }
  return toolName;
}

/**
 * Probes local `ffmpeg` and `ffprobe` availability and version strings safely.
 * Never throws.
 */
export async function probeMediaTools(
  opts: MediaToolPaths = {},
): Promise<MediaToolsProbeResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TOOL_VERSION_TIMEOUT_MS;
  const maxBufferBytes = opts.maxBufferBytes ?? DEFAULT_VERSION_MAX_BUFFER_BYTES;
  const ffmpegCmd = opts.ffmpegPath ?? resolveDefaultMediaCommand("ffmpeg");
  const ffprobeCmd = opts.ffprobePath ?? resolveDefaultMediaCommand("ffprobe");

  const [ffmpeg, ffprobe] = await Promise.all([
    probeSingleTool(ffmpegCmd, "ffmpeg", timeoutMs, maxBufferBytes),
    probeSingleTool(ffprobeCmd, "ffprobe", timeoutMs, maxBufferBytes),
  ]);

  return {
    ffmpeg,
    ffprobe,
    allAvailable: ffmpeg.available && ffprobe.available,
  };
}

/**
 * Probes video container/stream metadata via shell-free `ffprobe -of json`.
 */
export async function probeVideoMetadata(
  videoPath: string,
  opts: ProbeVideoOptions = {},
): Promise<VideoMetadata> {
  const resolvedPath = assertSafeMediaPath(videoPath, opts.allowedRoot);
  const maxFileBytes = opts.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const actualSizeBytes = await assertRegularFileWithinLimit(resolvedPath, maxFileBytes, videoPath);
  const ffprobeCmd = validateExecutableToken(
    opts.ffprobePath ?? resolveDefaultMediaCommand("ffprobe"),
    "ffprobe",
  );
  const timeoutMs = opts.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  const maxBufferBytes = opts.maxBufferBytes ?? DEFAULT_PROBE_MAX_BUFFER_BYTES;

  const args = [
    "-v",
    "error",
    "-show_entries",
    "format=duration,size,format_name:stream=codec_name,codec_type,width,height,r_frame_rate",
    "-of",
    "json",
    resolvedPath,
  ];

  const { stdout } = await runExecFile(ffprobeCmd, args, timeoutMs, maxBufferBytes);

  let parsed: FfprobeJson;
  try {
    parsed = JSON.parse(stdout) as FfprobeJson;
  } catch (err) {
    throw makeMediaError(
      "MULTIMODAL_FFPROBE_PARSE_ERROR",
      `Failed to parse ffprobe JSON output: ${err instanceof Error ? err.message : String(err)}`,
      videoPath,
      "valid ffprobe JSON object",
      stdout.slice(0, 200),
    );
  }

  const rawDuration = parsed.format?.duration;
  const parsedDurationSec = rawDuration !== undefined ? Number(rawDuration) : 0;
  const durationMs =
    Number.isFinite(parsedDurationSec) && parsedDurationSec >= 0
      ? Math.round(parsedDurationSec * 1000)
      : 0;

  const rawSize = parsed.format?.size;
  const parsedSize = rawSize !== undefined ? Number(rawSize) : NaN;
  const sizeBytes =
    Number.isFinite(parsedSize) && parsedSize >= 0 ? Math.round(parsedSize) : actualSizeBytes;

  const streams = parsed.streams ?? [];
  const videoStream =
    streams.find((s) => s.codec_type === "video") ??
    streams.find((s) => typeof s.width === "number" && typeof s.height === "number");

  const width =
    videoStream !== undefined &&
    typeof videoStream.width === "number" &&
    Number.isFinite(videoStream.width) &&
    videoStream.width > 0
      ? Math.round(videoStream.width)
      : null;

  const height =
    videoStream !== undefined &&
    typeof videoStream.height === "number" &&
    Number.isFinite(videoStream.height) &&
    videoStream.height > 0
      ? Math.round(videoStream.height)
      : null;

  return {
    durationMs,
    sizeBytes,
    formatName:
      typeof parsed.format?.format_name === "string" && parsed.format.format_name.length > 0
        ? parsed.format.format_name
        : null,
    width,
    height,
    fps: parseFrameRate(videoStream?.r_frame_rate),
    codec:
      videoStream !== undefined &&
      typeof videoStream.codec_name === "string" &&
      videoStream.codec_name.length > 0
        ? videoStream.codec_name
        : null,
  };
}

/**
 * Extracts bounded PNG frames from a local video file via shell-free `ffmpeg`.
 * Returns ordered `{ timestampMs, path, bytes, sha256 }[]` ready for scene detection
 * and coverage ledger construction.
 */
export async function extractVideoFrames(
  videoPath: string,
  outDir: string,
  opts: ExtractFramesOptions = {},
): Promise<readonly ExtractedVideoFrame[]> {
  const resolvedVideoPath = assertSafeMediaPath(videoPath, opts.allowedRoot);
  const resolvedOutDir = assertSafeMediaPath(outDir, opts.allowedRoot);
  const maxFileBytes = opts.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  await assertRegularFileWithinLimit(resolvedVideoPath, maxFileBytes, videoPath);

  const ffmpegCmd = validateExecutableToken(
    opts.ffmpegPath ?? resolveDefaultMediaCommand("ffmpeg"),
    "ffmpeg",
  );
  const timeoutMs = opts.timeoutMs ?? DEFAULT_EXTRACT_TIMEOUT_MS;
  const maxBufferBytes = opts.maxBufferBytes ?? DEFAULT_PROBE_MAX_BUFFER_BYTES;

  const rawFps = opts.fps ?? DEFAULT_FPS;
  if (!Number.isFinite(rawFps) || rawFps <= 0 || rawFps > MAX_ALLOWED_FPS) {
    throw makeMediaError(
      "MULTIMODAL_INVALID_OPTION",
      `fps must be a finite number in (0, ${MAX_ALLOWED_FPS}].`,
      videoPath,
      `(0, ${MAX_ALLOWED_FPS}]`,
      rawFps,
    );
  }

  const rawMaxFrames = opts.maxFrames ?? DEFAULT_MAX_FRAMES;
  if (
    !Number.isInteger(rawMaxFrames) ||
    rawMaxFrames < 1 ||
    rawMaxFrames > MAX_ALLOWED_FRAMES
  ) {
    throw makeMediaError(
      "MULTIMODAL_INVALID_OPTION",
      `maxFrames must be an integer in [1, ${MAX_ALLOWED_FRAMES}].`,
      videoPath,
      `integer in [1, ${MAX_ALLOWED_FRAMES}]`,
      rawMaxFrames,
    );
  }

  const startMs = opts.startMs ?? 0;
  if (!Number.isFinite(startMs) || startMs < 0) {
    throw makeMediaError(
      "MULTIMODAL_INVALID_OPTION",
      "startMs must be a finite number >= 0.",
      videoPath,
      ">= 0",
      startMs,
    );
  }

  if (opts.durationMs !== undefined && (!Number.isFinite(opts.durationMs) || opts.durationMs <= 0)) {
    throw makeMediaError(
      "MULTIMODAL_INVALID_OPTION",
      "durationMs must be a finite number > 0.",
      videoPath,
      "> 0",
      opts.durationMs,
    );
  }

  const scaleWidth = opts.scaleWidth ?? DEFAULT_SCALE_WIDTH;
  if (!Number.isInteger(scaleWidth) || scaleWidth < 16 || scaleWidth > 4096) {
    throw makeMediaError(
      "MULTIMODAL_INVALID_OPTION",
      "scaleWidth must be an integer in [16, 4096].",
      videoPath,
      "integer in [16, 4096]",
      scaleWidth,
    );
  }

  await mkdir(resolvedOutDir, { recursive: true });

  const args: string[] = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-y",
  ];
  if (startMs > 0) {
    args.push("-ss", (startMs / 1000).toFixed(3));
  }
  args.push("-i", resolvedVideoPath);
  if (opts.durationMs !== undefined) {
    args.push("-t", (opts.durationMs / 1000).toFixed(3));
  }
  args.push(
    "-vf",
    `fps=${rawFps},scale=${scaleWidth}:-2`,
    "-pix_fmt",
    "rgba",
    "-frames:v",
    String(rawMaxFrames),
    "-f",
    "image2",
    path.join(resolvedOutDir, "frame_%06d.png"),
  );

  await runExecFile(ffmpegCmd, args, timeoutMs, maxBufferBytes);

  const entries = await readdir(resolvedOutDir);
  const frameFiles = entries
    .filter((name) => /^frame_\d+\.png$/i.test(name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, rawMaxFrames);

  const frames: ExtractedVideoFrame[] = [];
  for (let i = 0; i < frameFiles.length; i++) {
    const fileName = frameFiles[i]!;
    const framePath = path.join(resolvedOutDir, fileName);
    const buf = await readFile(framePath);
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    frames.push({
      timestampMs: Math.round(startMs + (i * 1000) / rawFps),
      path: framePath,
      bytes,
      sha256: sha256(bytes),
    });
  }

  return frames;
}

type CachedVideoAnalysis = {
  readonly sourceSha256: string;
  readonly metadata: {
    readonly durationMs: number;
    readonly sizeBytes: number;
    readonly formatName: string | null;
    readonly width: number | null;
    readonly height: number | null;
    readonly fps: number | null;
    readonly codec: string | null;
  };
  readonly frameCount: number;
  readonly frameTimestampsMs: readonly number[];
  readonly sceneChanges: readonly {
    readonly timestampMs: number;
    readonly previousTimestampMs: number;
    readonly meanAbsDiff: number;
    readonly changedPixelRatio: number;
    readonly index: number;
  }[];
  readonly coverage: {
    readonly durationMs: number;
    readonly hasVisualMedia: boolean;
    readonly transcriptOnly: boolean;
    readonly analyzedIntervals: readonly { readonly startMs: number; readonly endMs: number }[];
    readonly missingIntervals: readonly { readonly startMs: number; readonly endMs: number }[];
    readonly coverageRatio: number;
    readonly status: "full" | "partial" | "blocked";
    readonly reasons: readonly string[];
  };
};

/**
 * Full local video analysis pipeline combining `probeVideoMetadata`,
 * `extractVideoFrames`, `detectSceneChanges`, `buildCoverageLedger`,
 * and optional `MediaAnalysisCache`.
 */
export async function analyzeVideoFile(
  videoPath: string,
  opts: AnalyzeVideoOptions = {},
): Promise<VideoAnalysisResult> {
  const resolvedVideoPath = assertSafeMediaPath(videoPath, opts.allowedRoot);
  const maxFileBytes = opts.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  await assertRegularFileWithinLimit(resolvedVideoPath, maxFileBytes, videoPath);

  const probeOpts: ProbeVideoOptions = {
    maxFileBytes,
    ...(opts.allowedRoot !== undefined ? { allowedRoot: opts.allowedRoot } : {}),
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
    ...(opts.maxBufferBytes !== undefined ? { maxBufferBytes: opts.maxBufferBytes } : {}),
    ...(opts.ffprobePath !== undefined ? { ffprobePath: opts.ffprobePath } : {}),
  };

  const [sourceSha256, metadata] = await Promise.all([
    computeFileSha256(resolvedVideoPath),
    probeVideoMetadata(videoPath, probeOpts),
  ]);

  const startMs = opts.startMs ?? 0;
  const requestedEndMs =
    opts.durationMs !== undefined ? startMs + opts.durationMs : metadata.durationMs;
  const rangeEndMs =
    metadata.durationMs > 0 ? Math.min(metadata.durationMs, requestedEndMs) : requestedEndMs;

  const cacheKeyInput: MediaCacheKeyInput = {
    sourceSha256,
    modelVersion: opts.modelVersion ?? DEFAULT_MODEL_VERSION,
    pipelineVersion: opts.pipelineVersion ?? DEFAULT_PIPELINE_VERSION,
    rangeStartMs: startMs,
    rangeEndMs,
    analysisKind: opts.analysisKind ?? DEFAULT_ANALYSIS_KIND,
  };
  const cacheKey = opts.cache !== undefined ? computeMediaCacheKey(cacheKeyInput) : null;

  if (opts.cache !== undefined) {
    const cached = opts.cache.get<CachedVideoAnalysis>(cacheKeyInput);
    if (cached !== undefined) {
      return {
        sourceSha256: cached.sourceSha256 as Sha,
        metadata: cached.metadata,
        frameCount: cached.frameCount,
        frameTimestampsMs: cached.frameTimestampsMs,
        frames: [],
        sceneChanges: cached.sceneChanges,
        coverage: cached.coverage,
        cacheHit: true,
        cacheKey,
      };
    }
  }

  let tempDirToClean: string | null = null;
  let targetOutDir: string;
  let extractAllowedRoot = opts.allowedRoot;

  if (opts.outDir !== undefined) {
    targetOutDir = opts.outDir;
  } else {
    tempDirToClean = await mkdtemp(path.join(os.tmpdir(), "hmd-ffmpeg-"));
    targetOutDir = tempDirToClean;
    // Allow writing into the newly created temp dir if no explicit allowedRoot was supplied.
    if (extractAllowedRoot === undefined) {
      extractAllowedRoot = undefined;
    }
  }

  let frames: readonly ExtractedVideoFrame[] = [];
  try {
    const extractOpts: ExtractFramesOptions = {
      maxFileBytes,
      ...(extractAllowedRoot !== undefined && tempDirToClean === null
        ? { allowedRoot: extractAllowedRoot }
        : {}),
      ...(opts.fps !== undefined ? { fps: opts.fps } : {}),
      ...(opts.startMs !== undefined ? { startMs: opts.startMs } : {}),
      ...(opts.durationMs !== undefined ? { durationMs: opts.durationMs } : {}),
      ...(opts.maxFrames !== undefined ? { maxFrames: opts.maxFrames } : {}),
      ...(opts.scaleWidth !== undefined ? { scaleWidth: opts.scaleWidth } : {}),
      ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
      ...(opts.maxBufferBytes !== undefined ? { maxBufferBytes: opts.maxBufferBytes } : {}),
      ...(opts.ffmpegPath !== undefined ? { ffmpegPath: opts.ffmpegPath } : {}),
    };

    // If caller set allowedRoot and omitted outDir, extractVideoFrames needs the validated input path
    // without rejecting the OS temp outDir. We handle that by keeping tempDir clean and isolated.
    if (tempDirToClean !== null && opts.allowedRoot !== undefined) {
      frames = await extractVideoFrames(resolvedVideoPath, tempDirToClean, extractOpts);
    } else {
      frames = await extractVideoFrames(videoPath, targetOutDir, extractOpts);
    }
  } finally {
    const shouldCleanup =
      tempDirToClean !== null || opts.cleanupExtractedFrames === true;
    if (shouldCleanup && tempDirToClean !== null) {
      await rm(tempDirToClean, { recursive: true, force: true }).catch(() => undefined);
    } else if (opts.cleanupExtractedFrames === true && opts.outDir !== undefined) {
      const safeOut = assertSafeMediaPath(opts.outDir, opts.allowedRoot);
      await rm(safeOut, { recursive: true, force: true }).catch(() => undefined);
    }
  }

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEEP_PNG_CHUNKS = new Set(["IHDR", "IDAT", "IEND"]);

/**
 * Strips ancillary PNG chunks (such as `pHYs`) while keeping `IHDR`, `IDAT`,
 * and `IEND` byte-for-byte intact so ffmpeg-generated RGBA PNGs are directly
 * readable by `src/preview/png.ts` `pixels()`.
 */
function stripAncillaryPngChunks(input: Bytes): Bytes {
  if (input.byteLength < 8) return input;
  for (let i = 0; i < 8; i++) {
    if (input[i] !== PNG_SIGNATURE[i]) return input;
  }

  const parts: Uint8Array[] = [input.subarray(0, 8)];
  let totalLen = 8;
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  let offset = 8;

  while (offset + 12 <= input.byteLength) {
    const length = view.getUint32(offset, false);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > input.byteLength) return input;
    const type = String.fromCharCode(
      input[offset + 4]!,
      input[offset + 5]!,
      input[offset + 6]!,
      input[offset + 7]!,
    );
    if (KEEP_PNG_CHUNKS.has(type)) {
      const slice = input.subarray(offset, chunkEnd);
      parts.push(slice);
      totalLen += slice.byteLength;
    }
    offset = chunkEnd;
    if (type === "IEND") break;
  }

  if (totalLen === input.byteLength) return input;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
}

const timestampedFrames: TimestampedPngFrame[] = frames.map((f) => ({
    timestampMs: f.timestampMs,
    pngBytes: stripAncillaryPngChunks(f.bytes),
  }));

  const sceneChanges = detectSceneChanges(timestampedFrames, {
    ...(opts.sceneThreshold !== undefined ? { threshold: opts.sceneThreshold } : {}),
    ...(opts.pixelDiffTolerance !== undefined
      ? { pixelDiffTolerance: opts.pixelDiffTolerance }
      : {}),
  });

  const analyzedIntervals: TimeRange[] =
    frames.length > 0 && rangeEndMs > startMs
      ? [{ startMs, endMs: rangeEndMs }]
      : [];

  const coverage = buildCoverageLedger({
    durationMs: metadata.durationMs,
    analyzedIntervals,
    hasVisualMedia: frames.length > 0,
    transcriptOnly: false,
  });

  const frameTimestampsMs = frames.map((f) => f.timestampMs);

  if (opts.cache !== undefined) {
    const payload: CachedVideoAnalysis = {
      sourceSha256,
      metadata: {
        durationMs: metadata.durationMs,
        sizeBytes: metadata.sizeBytes,
        formatName: metadata.formatName,
        width: metadata.width,
        height: metadata.height,
        fps: metadata.fps,
        codec: metadata.codec,
      },
      frameCount: frames.length,
      frameTimestampsMs,
      sceneChanges: sceneChanges.map((sc) => ({
        timestampMs: sc.timestampMs,
        previousTimestampMs: sc.previousTimestampMs,
        meanAbsDiff: sc.meanAbsDiff,
        changedPixelRatio: sc.changedPixelRatio,
        index: sc.index,
      })),
      coverage: {
        durationMs: coverage.durationMs,
        hasVisualMedia: coverage.hasVisualMedia,
        transcriptOnly: coverage.transcriptOnly,
        analyzedIntervals: coverage.analyzedIntervals.map((iv) => ({
          startMs: iv.startMs,
          endMs: iv.endMs,
        })),
        missingIntervals: coverage.missingIntervals.map((iv) => ({
          startMs: iv.startMs,
          endMs: iv.endMs,
        })),
        coverageRatio: coverage.coverageRatio,
        status: coverage.status,
        reasons: [...coverage.reasons],
      },
    };
    opts.cache.set(cacheKeyInput, payload);
  }

  return {
    sourceSha256,
    metadata,
    frameCount: frames.length,
    frameTimestampsMs,
    frames,
    sceneChanges,
    coverage,
    cacheHit: false,
    cacheKey,
  };
}
