import { lstatSync, realpathSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { HmdError } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type { Bytes, Sha } from "../core/types.ts";
import {
  assertSafeLocalPath,
  sanitizeText,
  sanitizeUrl,
  validateMediaDescriptor,
  type SanitizeFlag,
} from "./sanitize.ts";

export type SourceKind =
  | "description"
  | "design-doc"
  | "screenshot"
  | "concept-art"
  | "sketch"
  | "floor-plan"
  | "minimap"
  | "local-video"
  | "youtube-url"
  | "walkthrough"
  | "boss-guide"
  | "combat-log"
  | "existing-map"
  | "asset-catalog"
  | "waypoint-data"
  | "encounter-script";

export type AccessStatus = "accessible" | "partial" | "blocked";

export type RangeSlice = {
  readonly start: number;
  readonly end: number;
  readonly unit: "ms" | "page" | "line";
};

export type SourceOverride = {
  readonly field: string;
  readonly value: string;
  readonly reason: string;
};

export type MultimodalSourceInput = {
  readonly id: string;
  readonly kind: SourceKind;
  readonly label: string;
  readonly priority?: number;
  readonly scope?: string;
  readonly includeRanges?: readonly RangeSlice[];
  readonly excludeRanges?: readonly RangeSlice[];
  readonly exclusions?: readonly string[];
  readonly overrides?: readonly SourceOverride[];
  readonly rawBytes?: Bytes;
  readonly rawText?: string;
  readonly localPath?: string;
  readonly remoteUrl?: string;
  readonly mimeType?: string;
  readonly userProvidedTranscript?: string;
  readonly userProvidedFramesCount?: number;
  readonly notes?: string;
};

export type DerivedMetadata = {
  readonly byteLength: number;
  readonly charLength: number | null;
  readonly mimeType: string | null;
  readonly extension: string | null;
  readonly isVisualSource: boolean;
  readonly hasVisualMedia: boolean;
  readonly hasTranscriptOnly: boolean;
  readonly sanitizedNotes: string | null;
  readonly securityFlags: readonly SanitizeFlag[];
};

export type IngestedSource = {
  readonly id: string;
  readonly kind: SourceKind;
  readonly label: string;
  readonly priority: number;
  readonly scope: string;
  readonly accessStatus: AccessStatus;
  readonly accessReason: string | null;
  readonly sourceSha256: Sha;
  readonly rawOrigin: "buffer" | "text" | "local-file" | "remote-url" | "metadata-only";
  readonly remoteUrl: string | null;
  readonly localPath: string | null;
  readonly includeRanges: readonly RangeSlice[];
  readonly excludeRanges: readonly RangeSlice[];
  readonly exclusions: readonly string[];
  readonly overrides: readonly SourceOverride[];
  readonly sanitizedText: string | null;
  readonly rawBytes: Bytes | null;
  readonly derived: DerivedMetadata;
};

export type IngestBatchOptions = {
  readonly workspaceRoot?: string;
  readonly maxBytesPerSource?: number;
  readonly defaultPriority?: number;
};

export type IngestBatchResult = {
  readonly sources: readonly IngestedSource[];
  readonly accessibleCount: number;
  readonly partialCount: number;
  readonly blockedCount: number;
  readonly flaggedCount: number;
  readonly batchSha256: Sha;
};

const VISUAL_KINDS: ReadonlySet<SourceKind> = new Set([
  "screenshot",
  "concept-art",
  "sketch",
  "floor-plan",
  "minimap",
  "local-video",
  "youtube-url",
]);

const REMOTE_VIDEO_KINDS: ReadonlySet<SourceKind> = new Set(["youtube-url"]);

const DEFAULT_PRIORITY_BY_KIND: Readonly<Record<SourceKind, number>> = {
  description: 90,
  "design-doc": 85,
  "existing-map": 80,
  "floor-plan": 80,
  minimap: 75,
  "encounter-script": 75,
  "waypoint-data": 70,
  "asset-catalog": 70,
  "combat-log": 70,
  "local-video": 65,
  screenshot: 65,
  sketch: 60,
  "boss-guide": 55,
  walkthrough: 50,
  "concept-art": 45,
  "youtube-url": 40,
};

function isYouTubeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtu.be"
    );
  } catch {
    return false;
  }
}

function encodeUtf8(text: string): Bytes {
  return new TextEncoder().encode(text);
}

/**
 * Ingests a single multimodal source safely without bypassing remote DRM, anti-bot,
 * or access controls. Marks inaccessible remote media honestly as "blocked" or "partial".
 */
export async function ingestSource(
  input: MultimodalSourceInput,
  options: IngestBatchOptions = {},
): Promise<IngestedSource> {
  const priority = input.priority ?? options.defaultPriority ?? DEFAULT_PRIORITY_BY_KIND[input.kind];
  const scope = input.scope ?? "global";
  const includeRanges = input.includeRanges ? [...input.includeRanges] : [];
  const excludeRanges = input.excludeRanges ? [...input.excludeRanges] : [];
  const exclusions = input.exclusions ? [...input.exclusions] : [];
  const overrides = input.overrides ? [...input.overrides] : [];
  const isVisualSource = VISUAL_KINDS.has(input.kind);

  const securityFlags: SanitizeFlag[] = [];
  let sanitizedNotes: string | null = null;
  if (input.notes !== undefined) {
    const sn = sanitizeText(input.notes, { sourceLabel: `${input.id}:notes` });
    sanitizedNotes = sn.sanitized;
    securityFlags.push(...sn.flags);
  }

  // Handle remote URL / YouTube sources with strict no-bypass policy
  if (REMOTE_VIDEO_KINDS.has(input.kind) || (input.remoteUrl !== undefined && isYouTubeUrl(input.remoteUrl))) {
    const rawUrl = input.remoteUrl ?? "";
    const urlCheck = sanitizeUrl(rawUrl);
    securityFlags.push(...urlCheck.flags);

    let sanitizedTranscript: string | null = null;
    if (input.userProvidedTranscript !== undefined) {
      const tr = sanitizeText(input.userProvidedTranscript, {
        sourceLabel: `${input.id}:transcript`,
      });
      sanitizedTranscript = tr.sanitized;
      securityFlags.push(...tr.flags);
    }

    const hasUserFrames = (input.userProvidedFramesCount ?? 0) > 0;
    const hasLocalFallback = input.rawBytes !== undefined || input.localPath !== undefined;

    let accessStatus: AccessStatus = "blocked";
    let accessReason: string | null =
      "Remote video access is blocked (never bypasses DRM, anti-bot, or access controls). " +
      "Please provide a permitted local video file, extracted frame PNGs, or a transcript.";

    if (hasLocalFallback) {
      accessStatus = "accessible";
      accessReason = null;
    } else if (sanitizedTranscript !== null || hasUserFrames) {
      accessStatus = "partial";
      accessReason = hasUserFrames
        ? "Remote video stream is unavailable; operating on user-provided frames only."
        : "Remote video stream is unavailable; operating on user-provided transcript only (not visual coverage).";
    }

    const digestPayload = canonical({
      id: input.id,
      kind: input.kind,
      remoteUrl: urlCheck.sanitized,
      transcript: sanitizedTranscript,
      userProvidedFramesCount: input.userProvidedFramesCount ?? 0,
    });
    const sourceSha256 = input.rawBytes !== undefined ? sha256(input.rawBytes) : sha256(digestPayload);

    return {
      id: input.id,
      kind: input.kind,
      label: input.label,
      priority,
      scope,
      accessStatus,
      accessReason,
      sourceSha256,
      rawOrigin: input.rawBytes !== undefined ? "buffer" : "remote-url",
      remoteUrl: urlCheck.validUrl ? rawUrl.trim() : urlCheck.sanitized,
      localPath: null,
      includeRanges,
      excludeRanges,
      exclusions,
      overrides,
      sanitizedText: sanitizedTranscript,
      rawBytes: input.rawBytes ?? null,
      derived: {
        byteLength: input.rawBytes?.byteLength ?? digestPayload.byteLength,
        charLength: sanitizedTranscript?.length ?? null,
        mimeType: input.mimeType ?? null,
        extension: null,
        isVisualSource: true,
        hasVisualMedia: hasLocalFallback || hasUserFrames,
        hasTranscriptOnly: sanitizedTranscript !== null && !hasLocalFallback && !hasUserFrames,
        sanitizedNotes,
        securityFlags,
      },
    };
  }

  // Handle direct buffer input
  if (input.rawBytes !== undefined) {
    const ext = input.localPath ? path.extname(input.localPath).toLowerCase() : null;
    const digest = sha256(input.rawBytes);
    const hasVisualMedia = isVisualSource && input.rawBytes.byteLength > 0;
    let sanitizedText: string | null = null;
    if (input.rawText !== undefined) {
      const st = sanitizeText(input.rawText, { sourceLabel: input.id });
      sanitizedText = st.sanitized;
      securityFlags.push(...st.flags);
    }

    return {
      id: input.id,
      kind: input.kind,
      label: input.label,
      priority,
      scope,
      accessStatus: "accessible",
      accessReason: null,
      sourceSha256: digest,
      rawOrigin: "buffer",
      remoteUrl: null,
      localPath: input.localPath ?? null,
      includeRanges,
      excludeRanges,
      exclusions,
      overrides,
      sanitizedText,
      rawBytes: input.rawBytes,
      derived: {
        byteLength: input.rawBytes.byteLength,
        charLength: sanitizedText?.length ?? null,
        mimeType: input.mimeType ?? null,
        extension: ext,
        isVisualSource,
        hasVisualMedia,
        hasTranscriptOnly: false,
        sanitizedNotes,
        securityFlags,
      },
    };
  }

  // Handle local workspace file
  if (input.localPath !== undefined) {
    const safeRel = assertSafeLocalPath(input.localPath, options.workspaceRoot);
    const maxBytes = options.maxBytesPerSource ?? 128 * 1024 * 1024;
    const descriptor = validateMediaDescriptor({
      fileName: safeRel,
      ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
      sizeBytes: 0,
      maxBytes,
    });

    const fullPath = options.workspaceRoot
      ? path.resolve(options.workspaceRoot, safeRel)
      : path.resolve(safeRel);
    // Verify symlink/junction resolution and check byte size BEFORE reading into memory.
    const lstat = lstatSync(fullPath);
    const resolved = realpathSync(fullPath);
    if (options.workspaceRoot !== undefined) {
      const realRoot = realpathSync(path.resolve(options.workspaceRoot));
      const realRel = path.relative(realRoot, resolved);
      if (realRel === "" || realRel.startsWith("..") || path.isAbsolute(realRel)) {
        throw new HmdError({
          exit: 3,
          code: "MULTIMODAL_UNSAFE_PATH",
          stage: "multimodal",
          message: `Resolved path for "${input.localPath}" escapes workspace root boundary.`,
          path: input.localPath,
          span: null,
          profile: null,
          expected: "safe relative path within workspace root",
          observed: input.localPath,
          retryable: false,
        });
      }
    }
    const stat = lstat.isSymbolicLink() ? statSync(resolved) : lstat;
    const preSizeCheck = validateMediaDescriptor({
      fileName: safeRel,
      ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
      sizeBytes: stat.size,
      maxBytes,
    });
    if (!preSizeCheck.ok) {
      return {
        id: input.id,
        kind: input.kind,
        label: input.label,
        priority,
        scope,
        accessStatus: "blocked",
        accessReason: preSizeCheck.errors.join(" "),
        sourceSha256: sha256(
          canonical({
            id: input.id,
            kind: input.kind,
            localPath: safeRel,
            byteLength: stat.size,
            reason: "pre-read-validation-failed",
          }),
        ),
        rawOrigin: "local-file",
        remoteUrl: null,
        localPath: safeRel,
        includeRanges,
        excludeRanges,
        exclusions,
        overrides,
        sanitizedText: null,
        rawBytes: null,
        derived: {
          byteLength: stat.size,
          charLength: null,
          mimeType: descriptor.mimeType,
          extension: descriptor.extension || null,
          isVisualSource,
          hasVisualMedia: false,
          hasTranscriptOnly: false,
          sanitizedNotes,
          securityFlags,
        },
      };
    }

    const fileBuf = await readFile(resolved);
    const bytes = new Uint8Array(fileBuf.buffer, fileBuf.byteOffset, fileBuf.byteLength);
    const sizeCheck = validateMediaDescriptor({
      fileName: safeRel,
      ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
      sizeBytes: bytes.byteLength,
      maxBytes,
    });

    if (!sizeCheck.ok) {
      return {
        id: input.id,
        kind: input.kind,
        label: input.label,
        priority,
        scope,
        accessStatus: "blocked",
        accessReason: sizeCheck.errors.join(" "),
        sourceSha256: sha256(bytes),
        rawOrigin: "local-file",
        remoteUrl: null,
        localPath: safeRel,
        includeRanges,
        excludeRanges,
        exclusions,
        overrides,
        sanitizedText: null,
        rawBytes: null,
        derived: {
          byteLength: bytes.byteLength,
          charLength: null,
          mimeType: descriptor.mimeType,
          extension: descriptor.extension || null,
          isVisualSource,
          hasVisualMedia: false,
          hasTranscriptOnly: false,
          sanitizedNotes,
          securityFlags,
        },
      };
    }

    const isTextLike =
      descriptor.category === "text" ||
      descriptor.category === "log" ||
      descriptor.category === "data";
    let sanitizedText: string | null = null;
    if (isTextLike) {
      const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      const st = sanitizeText(decoded, { sourceLabel: input.id });
      sanitizedText = st.sanitized;
      securityFlags.push(...st.flags);
    }

    return {
      id: input.id,
      kind: input.kind,
      label: input.label,
      priority,
      scope,
      accessStatus: "accessible",
      accessReason: null,
      sourceSha256: sha256(bytes),
      rawOrigin: "local-file",
      remoteUrl: null,
      localPath: safeRel,
      includeRanges,
      excludeRanges,
      exclusions,
      overrides,
      sanitizedText,
      rawBytes: bytes,
      derived: {
        byteLength: bytes.byteLength,
        charLength: sanitizedText?.length ?? null,
        mimeType: descriptor.mimeType,
        extension: descriptor.extension || null,
        isVisualSource,
        hasVisualMedia: isVisualSource && !isTextLike,
        hasTranscriptOnly: false,
        sanitizedNotes,
        securityFlags,
      },
    };
  }

  // Handle text-only input (descriptions, transcripts, guides, combat logs)
  if (input.rawText !== undefined) {
    const rawBytes = encodeUtf8(input.rawText);
    const st = sanitizeText(input.rawText, { sourceLabel: input.id });
    securityFlags.push(...st.flags);

    return {
      id: input.id,
      kind: input.kind,
      label: input.label,
      priority,
      scope,
      accessStatus: "accessible",
      accessReason: null,
      sourceSha256: sha256(rawBytes),
      rawOrigin: "text",
      remoteUrl: null,
      localPath: null,
      includeRanges,
      excludeRanges,
      exclusions,
      overrides,
      sanitizedText: st.sanitized,
      rawBytes: null,
      derived: {
        byteLength: rawBytes.byteLength,
        charLength: st.sanitized.length,
        mimeType: input.mimeType ?? "text/plain",
        extension: null,
        isVisualSource,
        hasVisualMedia: false,
        hasTranscriptOnly: isVisualSource,
        sanitizedNotes,
        securityFlags,
      },
    };
  }

  // Fallback: metadata-only (no payload provided)
  const metaDigest = sha256(
    canonical({
      id: input.id,
      kind: input.kind,
      label: input.label,
      scope,
    }),
  );

  return {
    id: input.id,
    kind: input.kind,
    label: input.label,
    priority,
    scope,
    accessStatus: "blocked",
    accessReason: "No raw bytes, text, local path, or permitted media was provided for this source.",
    sourceSha256: metaDigest,
    rawOrigin: "metadata-only",
    remoteUrl: input.remoteUrl ?? null,
    localPath: null,
    includeRanges,
    excludeRanges,
    exclusions,
    overrides,
    sanitizedText: null,
    rawBytes: null,
    derived: {
      byteLength: 0,
      charLength: null,
      mimeType: input.mimeType ?? null,
      extension: null,
      isVisualSource,
      hasVisualMedia: false,
      hasTranscriptOnly: false,
      sanitizedNotes,
      securityFlags,
    },
  };
}

/**
 * Ingests multiple multimodal sources deterministically sorted by priority (desc) then id (asc).
 */
export async function ingestSources(
  inputs: readonly MultimodalSourceInput[],
  options: IngestBatchOptions = {},
): Promise<IngestBatchResult> {
  const results: IngestedSource[] = [];
  for (const inp of inputs) {
    results.push(await ingestSource(inp, options));
  }

  results.sort((a, b) => {
    if (a.priority !== b.priority) return b.priority - a.priority;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  let accessibleCount = 0;
  let partialCount = 0;
  let blockedCount = 0;
  let flaggedCount = 0;

  for (const s of results) {
    if (s.accessStatus === "accessible") accessibleCount++;
    else if (s.accessStatus === "partial") partialCount++;
    else blockedCount++;
    if (s.derived.securityFlags.length > 0) flaggedCount++;
  }

  const batchSha256 = sha256(
    canonical(
      results.map((r) => ({
        id: r.id,
        kind: r.kind,
        priority: r.priority,
        accessStatus: r.accessStatus,
        sourceSha256: r.sourceSha256,
      })),
    ),
  );

  return {
    sources: results,
    accessibleCount,
    partialCount,
    blockedCount,
    flaggedCount,
    batchSha256,
  };
}
