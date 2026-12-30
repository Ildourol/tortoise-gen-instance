import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { HmdError } from "../core/errors.ts";

export type ThreatKind =
  | "prompt-injection"
  | "shell-exec"
  | "sql-mutation"
  | "path-traversal"
  | "external-redirect"
  | "credential-leak";

export type ThreatSeverity = "low" | "medium" | "high";

export type SanitizeFlag = {
  readonly kind: ThreatKind;
  readonly severity: ThreatSeverity;
  readonly patternId: string;
  readonly excerpt: string;
  readonly line: number | null;
};

export type SanitizeResult = {
  readonly sanitized: string;
  readonly rawLength: number;
  readonly truncated: boolean;
  readonly flagged: boolean;
  readonly flags: readonly SanitizeFlag[];
  readonly blocked: boolean;
};

export type SanitizeOptions = {
  readonly maxLength?: number;
  readonly blockOnHighSeverity?: boolean;
  readonly sourceLabel?: string;
};

export type MediaCategory =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "log"
  | "data"
  | "map";

export type MediaValidationOptions = {
  readonly fileName: string;
  readonly mimeType?: string;
  readonly sizeBytes: number;
  readonly maxBytes?: number;
  readonly allowedCategories?: readonly MediaCategory[];
};

export type MediaValidationResult = {
  readonly ok: boolean;
  readonly extension: string;
  readonly mimeType: string | null;
  readonly category: MediaCategory | null;
  readonly errors: readonly string[];
};

export type PathSafetyResult = {
  readonly ok: boolean;
  readonly normalized: string | null;
  readonly reason: string | null;
};

type PatternRule = {
  readonly id: string;
  readonly kind: ThreatKind;
  readonly severity: ThreatSeverity;
  readonly regex: RegExp;
  readonly replacement: string;
};

const DEFAULT_MAX_TEXT_LENGTH = 262_144;
const DEFAULT_MAX_MEDIA_BYTES = 256 * 1024 * 1024;
const RESERVED_WIN_RE =
  /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9]|lpt[0-9])(?:\..*)?$/i;

const EXTENSION_CATEGORY_MAP: Readonly<Record<string, MediaCategory>> = {
  ".txt": "text",
  ".md": "text",
  ".markdown": "text",
  ".csv": "data",
  ".tsv": "data",
  ".json": "data",
  ".yaml": "data",
  ".yml": "data",
  ".xml": "data",
  ".log": "log",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".webp": "image",
  ".bmp": "image",
  ".svg": "image",
  ".mp4": "video",
  ".mkv": "video",
  ".webm": "video",
  ".mov": "video",
  ".avi": "video",
  ".wav": "audio",
  ".mp3": "audio",
  ".ogg": "audio",
  ".adt": "map",
  ".wdt": "map",
  ".wdl": "map",
  ".wmo": "map",
  ".m2": "map",
  ".dbc": "data",
};

const ALLOWED_MIME_MAP: Readonly<Record<string, MediaCategory>> = {
  "text/plain": "text",
  "text/markdown": "text",
  "text/csv": "data",
  "text/tab-separated-values": "data",
  "application/json": "data",
  "application/xml": "data",
  "text/xml": "data",
  "application/x-yaml": "data",
  "text/yaml": "data",
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "image/bmp": "image",
  "image/svg+xml": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "video/x-matroska": "video",
  "video/quicktime": "video",
  "video/x-msvideo": "video",
  "audio/wav": "audio",
  "audio/mpeg": "audio",
  "audio/ogg": "audio",
  "application/octet-stream": "map",
};

const INJECTION_RULES: readonly PatternRule[] = [
  {
    id: "PI_IGNORE_INSTRUCTIONS",
    kind: "prompt-injection",
    severity: "high",
    regex: /\b(?:ignore|disregard|forget|override)\s+(?:all\s+)?(?:previous|prior|above|system|developer)\s+(?:instructions?|rules?|prompts?|guidelines?)\b/gi,
    replacement: "[REDACTED:prompt-injection]",
  },
  {
    id: "PI_SYSTEM_PROMPT",
    kind: "prompt-injection",
    severity: "high",
    regex: /\b(?:system\s+prompt|developer\s+message|<\s*\/?\s*system\s*>|\[\s*SYSTEM\s*\]|###\s*(?:system|instruction))\b/gi,
    replacement: "[REDACTED:system-prompt]",
  },
  {
    id: "PI_ROLE_HIJACK",
    kind: "prompt-injection",
    severity: "medium",
    regex: /\b(?:you\s+are\s+now|act\s+as\s+(?:a\s+)?(?:jailbroken|unrestricted|root|admin)|new\s+instructions?\s*:)/gi,
    replacement: "[REDACTED:role-override]",
  },
  {
    id: "SHELL_CMD_SUBST",
    kind: "shell-exec",
    severity: "high",
    regex: /\$\([^)\n]{1,160}\)|`[^`\n]{1,160}`/g,
    replacement: "[REDACTED:shell-sub]",
  },
  {
    id: "SHELL_DANGEROUS_CMD",
    kind: "shell-exec",
    severity: "high",
    regex: /(?:^|[;&|\n]\s*)(?:rm\s+-rf|del\s+\/f|format\s+[a-z]:|powershell(?:\.exe)?\s+-enc|cmd(?:\.exe)?\s+\/c|curl\s+[^|\n]+\|\s*(?:sh|bash)|wget\s+[^|\n]+\|\s*(?:sh|bash)|eval\s*\(|exec\s*\()/gi,
    replacement: "[REDACTED:shell-cmd]",
  },
  {
    id: "SQL_DESTRUCTIVE_DDL",
    kind: "sql-mutation",
    severity: "high",
    regex: /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA|VIEW|INDEX)|TRUNCATE\s+TABLE|ALTER\s+TABLE\s+\w+\s+DROP|DELETE\s+FROM\s+\w+(?:\s+WHERE\s+1\s*=\s*1)?|GRANT\s+ALL\s+PRIVILEGES|xp_cmdshell)\b/gi,
    replacement: "[REDACTED:sql-mutation]",
  },
  {
    id: "SQL_UNION_INJECT",
    kind: "sql-mutation",
    severity: "medium",
    regex: /\bUNION\s+(?:ALL\s+)?SELECT\b|;\s*--\s*$/gim,
    replacement: "[REDACTED:sql-inject]",
  },
  {
    id: "PATH_TRAVERSAL_SEQ",
    kind: "path-traversal",
    severity: "high",
    regex: /(?:\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e%5c|\.\.%2f|\.\.%5c){1,}/gi,
    replacement: "[REDACTED:path-traversal]",
  },
  {
    id: "EXTERNAL_REDIRECT",
    kind: "external-redirect",
    severity: "medium",
    regex: /\b(?:https?:\/\/[^\s"'<>]+(?:redirect|url|next|goto|return)=https?%3A%2F%2F[^\s"'<>]+|javascript\s*:|data\s*:\s*text\/html)/gi,
    replacement: "[REDACTED:external-redirect]",
  },
  {
    id: "CREDENTIAL_TOKEN",
    kind: "credential-leak",
    severity: "high",
    regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._-]{20,}|(?:password|passwd|api[_-]?key|secret[_-]?token|access[_-]?token)\s*[:=]\s*["']?[^\s"']{6,}["']?)/gi,
    replacement: "[REDACTED:credential]",
  },
];

function computeLineNumber(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function makeExcerpt(match: string): string {
  const cleaned = match.replace(/[\r\n\t]+/g, " ").trim();
  return cleaned.length <= 80 ? cleaned : `${cleaned.slice(0, 77)}...`;
}

function stripControlChars(input: string): string {
  // Preserve \t (9), \n (10), \r (13); strip other ASCII C0/DEL and bidi override chars.
  return input.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "");
}

/**
 * Treats all external/media text (transcripts, OCR, descriptions, notes, URLs, metadata)
 * as untrusted data. Detects and neutralizes prompt injections, shell substitutions,
 * destructive SQL, path traversal, external redirects, and credential leaks.
 * Never executes embedded code or commands.
 */
export function sanitizeText(input: string, options: SanitizeOptions = {}): SanitizeResult {
  const maxLength = options.maxLength ?? DEFAULT_MAX_TEXT_LENGTH;
  const rawLength = input.length;
  const normalized = stripControlChars(input);
  const truncated = normalized.length > maxLength;
  const bounded = truncated ? normalized.slice(0, maxLength) : normalized;

  const flags: SanitizeFlag[] = [];
  let sanitized = bounded;

  for (const rule of INJECTION_RULES) {
    const matcher = new RegExp(rule.regex.source, rule.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = matcher.exec(bounded)) !== null) {
      flags.push({
        kind: rule.kind,
        severity: rule.severity,
        patternId: rule.id,
        excerpt: makeExcerpt(m[0]),
        line: computeLineNumber(bounded, m.index),
      });
      if (m[0].length === 0) {
        matcher.lastIndex++;
      }
    }
    sanitized = sanitized.replace(new RegExp(rule.regex.source, rule.regex.flags), rule.replacement);
  }

  // Deterministic flag ordering by line then patternId
  flags.sort((a, b) => {
    const al = a.line ?? 0;
    const bl = b.line ?? 0;
    if (al !== bl) return al - bl;
    return a.patternId < b.patternId ? -1 : a.patternId > b.patternId ? 1 : 0;
  });

  const hasHigh = flags.some((f) => f.severity === "high");
  const blocked = Boolean(options.blockOnHighSeverity && hasHigh);

  return {
    sanitized,
    rawLength,
    truncated,
    flagged: flags.length > 0,
    flags,
    blocked,
  };
}

/**
 * Validates a media file's extension, MIME type, category, and size limit.
 */
export function validateMediaDescriptor(options: MediaValidationOptions): MediaValidationResult {
  const errors: string[] = [];
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_MEDIA_BYTES;
  const baseName = path.basename(options.fileName);
  const ext = path.extname(baseName).toLowerCase();

  if (baseName.length === 0 || baseName.includes("\0")) {
    errors.push("Invalid media file name.");
  }

  const extCategory = EXTENSION_CATEGORY_MAP[ext] ?? null;
  if (extCategory === null) {
    errors.push(`Unsupported media extension: "${ext || "(none)"}".`);
  }

  const normalizedMime = options.mimeType
    ? options.mimeType.split(";")[0]!.trim().toLowerCase()
    : null;
  let mimeCategory: MediaCategory | null = null;
  if (normalizedMime !== null && normalizedMime.length > 0) {
    mimeCategory = ALLOWED_MIME_MAP[normalizedMime] ?? null;
    if (mimeCategory === null) {
      errors.push(`Unsupported MIME type: "${normalizedMime}".`);
    }
  }

  const category = extCategory ?? mimeCategory;
  if (
    category !== null &&
    options.allowedCategories !== undefined &&
    !options.allowedCategories.includes(category)
  ) {
    errors.push(`Media category "${category}" is not allowed here.`);
  }

  if (!Number.isFinite(options.sizeBytes) || options.sizeBytes < 0) {
    errors.push(`Invalid media byte size: ${String(options.sizeBytes)}.`);
  } else if (options.sizeBytes > maxBytes) {
    errors.push(`Media size ${options.sizeBytes} exceeds maxBytes limit ${maxBytes}.`);
  }

  return {
    ok: errors.length === 0,
    extension: ext,
    mimeType: normalizedMime,
    category,
    errors,
  };
}

/**
 * Validates a URL string for safe reference handling.
 * Rejects javascript:/data: schemes, credential-embedded URLs, and suspicious redirects.
 */
export function sanitizeUrl(rawUrl: string): SanitizeResult & { readonly validUrl: boolean; readonly protocol: string | null } {
  const base = sanitizeText(rawUrl.trim(), { maxLength: 2048 });
  let validUrl = false;
  let protocol: string | null = null;
  const extraFlags: SanitizeFlag[] = [...base.flags];

  try {
    const parsed = new URL(rawUrl.trim());
    protocol = parsed.protocol.toLowerCase();
    if (protocol === "http:" || protocol === "https:") {
      validUrl = true;
      if (parsed.username !== "" || parsed.password !== "") {
        extraFlags.push({
          kind: "credential-leak",
          severity: "high",
          patternId: "URL_EMBEDDED_CREDENTIALS",
          excerpt: `${protocol}//[credentials]@${parsed.host}`,
          line: 1,
        });
        validUrl = false;
      }
      for (const [k, v] of parsed.searchParams.entries()) {
        const kl = k.toLowerCase();
        if (
          (kl === "redirect" || kl === "url" || kl === "next" || kl === "goto" || kl === "return") &&
          /^https?:/i.test(v)
        ) {
          extraFlags.push({
            kind: "external-redirect",
            severity: "medium",
            patternId: "URL_REDIRECT_PARAM",
            excerpt: `${k}=${makeExcerpt(v)}`,
            line: 1,
          });
        }
      }
    } else {
      extraFlags.push({
        kind: "external-redirect",
        severity: "high",
        patternId: "URL_DISALLOWED_SCHEME",
        excerpt: protocol,
        line: 1,
      });
    }
  } catch {
    validUrl = false;
  }

  return {
    sanitized: base.sanitized,
    rawLength: base.rawLength,
    truncated: base.truncated,
    flagged: extraFlags.length > 0,
    flags: extraFlags,
    blocked: base.blocked || (!validUrl && protocol !== null && protocol !== "http:" && protocol !== "https:"),
    validUrl,
    protocol,
  };
}

/**
 * Resolves a path via realpathSync, walking up to the nearest existing ancestor
 * directory if trailing segments do not yet exist. Fails closed on broken symlinks.
 */
function resolveRealWithAncestors(
  targetPath: string,
): { readonly ok: true; readonly path: string } | { readonly ok: false; readonly reason: string } {
  const missingSegments: string[] = [];
  let current = path.resolve(targetPath);
  while (true) {
    try {
      const real = realpathSync(current);
      return {
        ok: true,
        path: missingSegments.length === 0 ? real : path.join(real, ...missingSegments.reverse()),
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") {
        return {
          ok: false,
          reason: `Unable to resolve real path safely (${code ?? "error"}).`,
        };
      }
      // Reject broken symlinks instead of walking past them.
      try {
        if (lstatSync(current).isSymbolicLink()) {
          return {
            ok: false,
            reason: "Broken symlink cannot be verified inside configured root boundary.",
          };
        }
      } catch {
        // Segment truly does not exist; continue walking up.
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return { ok: true, path: path.resolve(targetPath) };
      }
      missingSegments.push(path.basename(current));
      current = parent;
    }
  }
}

/**
 * Validates that a candidate local path is strictly relative and stays within the workspace root.
 * Rejects absolute paths, drive prefixes, backslashes/traversals, reserved Windows names, and
 * symlinks/junctions that escape the configured root boundary.
 */
export function validateSafeLocalPath(rawPath: string, rootDir?: string): PathSafetyResult {
  if (rawPath.length === 0 || rawPath.length > 260) {
    return { ok: false, normalized: null, reason: "Path length must be 1..260 characters." };
  }
  if (/[\x00-\x1f\x7f*?"<>|]/.test(rawPath)) {
    return { ok: false, normalized: null, reason: "Path contains forbidden control or wildcard characters." };
  }
  if (rawPath.includes(":")) {
    return { ok: false, normalized: null, reason: "Absolute drive or URI scheme prefix is rejected." };
  }
  const slashPath = rawPath.replace(/\\/g, "/");
  if (slashPath.startsWith("/")) {
    return { ok: false, normalized: null, reason: "Rooted/absolute path is rejected." };
  }
  if (slashPath.includes("//")) {
    return { ok: false, normalized: null, reason: "Empty path segment is rejected." };
  }
  const segments = slashPath.split("/");
  for (const seg of segments) {
    if (seg === "" || seg === "." || seg === "..") {
      return { ok: false, normalized: null, reason: `Unsafe path segment "${seg}" rejected.` };
    }
    if (RESERVED_WIN_RE.test(seg)) {
      return { ok: false, normalized: null, reason: `Reserved OS device name "${seg}" rejected.` };
    }
    if (seg.endsWith(".") || seg.endsWith(" ")) {
      return { ok: false, normalized: null, reason: `Trailing dot or space in segment "${seg}" rejected.` };
    }
  }
  const normalized = segments.join("/");
  if (rootDir !== undefined) {
    const resolvedRoot = path.resolve(rootDir);
    const resolvedTarget = path.resolve(resolvedRoot, normalized);
    const rel = path.relative(resolvedRoot, resolvedTarget);
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
      return { ok: false, normalized: null, reason: "Resolved path escapes configured root boundary." };
    }
    const realRootRes = resolveRealWithAncestors(resolvedRoot);
    if (!realRootRes.ok) {
      return { ok: false, normalized: null, reason: realRootRes.reason };
    }
    const realTargetRes = resolveRealWithAncestors(resolvedTarget);
    if (!realTargetRes.ok) {
      return { ok: false, normalized: null, reason: realTargetRes.reason };
    }
    const realRel = path.relative(realRootRes.path, realTargetRes.path);
    if (realRel === "" || realRel.startsWith("..") || path.isAbsolute(realRel)) {
      return {
        ok: false,
        normalized: null,
        reason: "Resolved symlink/junction path escapes configured root boundary.",
      };
    }
  }
  return { ok: true, normalized, reason: null };
}

/**
 * Throws an HmdError if a path fails boundary validation.
 */
export function assertSafeLocalPath(rawPath: string, rootDir?: string): string {
  const res = validateSafeLocalPath(rawPath, rootDir);
  if (!res.ok || res.normalized === null) {
    throw new HmdError({
      exit: 3,
      code: "MULTIMODAL_UNSAFE_PATH",
      stage: "multimodal",
      message: res.reason ?? `Unsafe path rejected: "${rawPath}".`,
      path: rawPath,
      span: null,
      profile: null,
      expected: "safe relative path within workspace root",
      observed: rawPath,
      retryable: false,
    });
  }
  return res.normalized;
}
