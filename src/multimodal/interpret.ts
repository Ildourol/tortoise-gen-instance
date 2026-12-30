import type { Bytes, Limits } from "../core/types.ts";
import { pixels } from "../preview/png.ts";
import { sanitizeText, type SanitizeFlag } from "./sanitize.ts";

export type ConstraintStrength = "hard" | "preference";

export type ConstraintCategory =
  | "theme"
  | "room-count"
  | "floor-count"
  | "route-graph"
  | "encounter-count"
  | "dimensions"
  | "difficulty"
  | "group-size"
  | "pacing"
  | "mechanics"
  | "loot"
  | "quests"
  | "atmosphere"
  | "performance-limit";

export type ExtractedConstraint = {
  readonly id: string;
  readonly category: ConstraintCategory;
  readonly strength: ConstraintStrength;
  readonly value: string;
  readonly numericValue: number | null;
  readonly unit: string | null;
  readonly sourcePointer: string;
  readonly line: number;
  readonly rawExcerpt: string;
};

export type DescriptionParseResult = {
  readonly constraints: readonly ExtractedConstraint[];
  readonly hardCount: number;
  readonly preferenceCount: number;
  readonly securityFlags: readonly SanitizeFlag[];
};

export type PaletteEntry = {
  readonly hex: string;
  readonly count: number;
  readonly share: number;
};

export type RegionBrightness = {
  readonly topLeft: number;
  readonly topRight: number;
  readonly bottomLeft: number;
  readonly bottomRight: number;
  readonly horizontalBalance: "left-brighter" | "right-brighter" | "balanced";
  readonly verticalBalance: "top-brighter" | "bottom-brighter" | "balanced";
};

export type ScreenshotAnalysisResult = {
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: number;
  readonly dominantPalette: readonly PaletteEntry[];
  readonly meanLuminance: number;
  readonly luminanceStdDev: number;
  readonly contrastMood: "dark" | "moody" | "balanced" | "bright" | "high-contrast";
  readonly regionBrightness: RegionBrightness;
  readonly disclaimers: readonly string[];
};

export type LogCueKind = "cast" | "phase" | "add" | "wipe" | "reset" | "patrol" | "movement";

export type ParsedLogEvent = {
  readonly timestampMs: number | null;
  readonly rawTimestamp: string | null;
  readonly kind: LogCueKind;
  readonly actor: string | null;
  readonly abilityOrCue: string;
  readonly target: string | null;
  readonly line: number;
  readonly text: string;
};

export type TranscriptLogParseResult = {
  readonly events: readonly ParsedLogEvent[];
  readonly uniqueCasts: readonly string[];
  readonly phaseCues: readonly string[];
  readonly securityFlags: readonly SanitizeFlag[];
};

export type AssetCatalogCandidate = {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly tags?: readonly string[];
  readonly category?: string;
};

export type AssetMatchResult = {
  readonly query: string;
  readonly bestMatch: {
    readonly id: string;
    readonly path: string;
    readonly name: string;
    readonly confidence: number;
    readonly matchedTokens: readonly string[];
  } | null;
  readonly alternatives: readonly {
    readonly id: string;
    readonly path: string;
    readonly name: string;
    readonly confidence: number;
    readonly matchedTokens: readonly string[];
  }[];
  readonly inventedAssets: false;
};

const DEFAULT_IMAGE_LIMITS: Limits = {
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

const HARD_CUE_RE = /\b(?:must|required?|mandatory|exactly|at least|at most|no more than|strictly|hard cap|maximum|minimum)\b/i;
const PREF_CUE_RE = /\b(?:prefer|preferably|ideally|would like|nice to have|optional|maybe|suggest|aim for|feel like)\b/i;

function classifyStrength(line: string): ConstraintStrength {
  if (HARD_CUE_RE.test(line)) return "hard";
  if (PREF_CUE_RE.test(line)) return "preference";
  return "preference";
}

function makeExcerpt(line: string): string {
  const t = line.trim();
  return t.length <= 120 ? t : `${t.slice(0, 117)}...`;
}

/**
 * Parses natural-language dungeon/map descriptions into structured hard vs preference
 * constraints with line-level traceability pointers.
 * Runs all input through sanitizeText() first.
 */
export function parseDescription(
  rawText: string,
  sourceId = "description",
): DescriptionParseResult {
  const safe = sanitizeText(rawText, { sourceLabel: sourceId });
  const lines = safe.sanitized.split(/\r?\n/);
  const constraints: ExtractedConstraint[] = [];
  let seq = 1;

  const push = (
    category: ConstraintCategory,
    strength: ConstraintStrength,
    value: string,
    numericValue: number | null,
    unit: string | null,
    lineNo: number,
    rawLine: string,
  ): void => {
    constraints.push({
      id: `${sourceId}-c${String(seq++).padStart(3, "0")}`,
      category,
      strength,
      value: value.trim(),
      numericValue,
      unit,
      sourcePointer: `${sourceId}:L${lineNo}`,
      line: lineNo,
      rawExcerpt: makeExcerpt(rawLine),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const lineNo = i + 1;
    const strength = classifyStrength(trimmed);

    const roomMatch = /\b(\d+)\s*(?:rooms?|chambers?|halls?)\b/i.exec(trimmed);
    if (roomMatch !== null) {
      push("room-count", strength, `${roomMatch[1]} rooms`, Number(roomMatch[1]), "rooms", lineNo, trimmed);
    }

    const floorMatch = /\b(\d+)\s*(?:floors?|levels?|tiers?|storeys?|stories)\b/i.exec(trimmed);
    if (floorMatch !== null) {
      push("floor-count", strength, `${floorMatch[1]} floors`, Number(floorMatch[1]), "floors", lineNo, trimmed);
    }

    const encMatch = /\b(\d+)\s*(?:bosses?|encounters?|boss fights?)\b/i.exec(trimmed);
    if (encMatch !== null) {
      push("encounter-count", strength, `${encMatch[1]} encounters`, Number(encMatch[1]), "encounters", lineNo, trimmed);
    }

    const groupMatch = /\b(\d+)\s*(?:-\s*man|-\s*player|players?|party)\b/i.exec(trimmed);
    if (groupMatch !== null) {
      push("group-size", strength, `${groupMatch[1]} players`, Number(groupMatch[1]), "players", lineNo, trimmed);
    }

    const dimMatch = /\b(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)\s*(yards?|yd|m|meters?)?\b/i.exec(trimmed);
    if (dimMatch !== null) {
      const unit = dimMatch[3] ? dimMatch[3].toLowerCase() : "yards";
      push(
        "dimensions",
        strength,
        `${dimMatch[1]}x${dimMatch[2]} ${unit}`,
        Number(dimMatch[1]) * Number(dimMatch[2]),
        unit,
        lineNo,
        trimmed,
      );
    }

    const themeMatch = /\b(?:theme|setting|biome|style)\s*[:=]\s*([^.,;\n]+)/i.exec(trimmed);
    if (themeMatch !== null) {
      push("theme", strength, themeMatch[1]!.trim(), null, null, lineNo, trimmed);
    }

    const routeMatch = /\b(?:linear|branching|looping|hub-and-spoke|non-linear|wing)\b/i.exec(trimmed);
    if (routeMatch !== null) {
      push("route-graph", strength, routeMatch[0].toLowerCase(), null, null, lineNo, trimmed);
    }

    const diffMatch = /\b(?:easy|normal|hard|heroic|mythic|brutal|casual|entry-level|raid)\b/i.exec(trimmed);
    if (diffMatch !== null && /\b(?:difficulty|tuning|mode|tier|feeling|challenge|dungeon|raid|hard|heroic|normal|easy|mythic)\b/i.test(trimmed)) {
      push("difficulty", strength, diffMatch[0].toLowerCase(), null, null, lineNo, trimmed);
    }

    if (/\b(?:pacing|duration|minutes?|clear time|short run|long run)\b/i.test(trimmed)) {
      const minMatch = /\b(\d+)\s*(?:minutes?|mins?)\b/i.exec(trimmed);
      push(
        "pacing",
        strength,
        minMatch !== null ? `${minMatch[1]} minutes` : trimmed,
        minMatch !== null ? Number(minMatch[1]) : null,
        minMatch !== null ? "minutes" : null,
        lineNo,
        trimmed,
      );
    }

    if (/\b(?:mechanic|cleave|enrage|interrupt|soak|beam|shield|totem|phase\s*\d+)\b/i.test(trimmed)) {
      push("mechanics", strength, trimmed, null, null, lineNo, trimmed);
    }

    if (/\b(?:loot|drop|chest|reward|item)\b/i.test(trimmed)) {
      push("loot", strength, trimmed, null, null, lineNo, trimmed);
    }

    if (/\b(?:quest|objective|turn-in|escort|collect)\b/i.test(trimmed)) {
      push("quests", strength, trimmed, null, null, lineNo, trimmed);
    }

    if (/\b(?:atmosphere|mood|lighting|fog|dark|bright|ominous|eerie|warm|cold)\b/i.test(trimmed)) {
      push("atmosphere", strength, trimmed, null, null, lineNo, trimmed);
    }

    if (/\b(?:fps|triangle|poly|vertex|draw\s*call|memory|mb|budget|performance|limit)\b/i.test(trimmed)) {
      push("performance-limit", strength, trimmed, null, null, lineNo, trimmed);
    }
  }

  let hardCount = 0;
  let preferenceCount = 0;
  for (const c of constraints) {
    if (c.strength === "hard") hardCount++;
    else preferenceCount++;
  }

  return {
    constraints,
    hardCount,
    preferenceCount,
    securityFlags: safe.flags,
  };
}

function quantizeToHex(r: number, g: number, b: number): string {
  // Quantize to 16-value buckets to produce stable dominant palette swatches
  const qr = Math.min(255, Math.round(r / 16) * 16);
  const qg = Math.min(255, Math.round(g / 16) * 16);
  const qb = Math.min(255, Math.round(b / 16) * 16);
  return `#${qr.toString(16).padStart(2, "0")}${qg.toString(16).padStart(2, "0")}${qb.toString(16).padStart(2, "0")}`;
}

/**
 * Analyzes a PNG screenshot/sketch using src/preview/png.ts pixels().
 * Extracts real dimensions, aspect ratio, dominant palette hexes, luminance/contrast mood,
 * quadrant brightness layout, and explicit perspective/occlusion disclaimers.
 */
export function analyzeScreenshotPng(
  pngBytes: Bytes,
  limits: Limits = DEFAULT_IMAGE_LIMITS,
): ScreenshotAnalysisResult {
  const img = pixels(pngBytes, limits);
  const { width, height, rgba } = img;
  const totalPixels = width * height;
  const aspectRatio = height > 0 ? Number((width / height).toFixed(4)) : 0;

  const paletteCounts = new Map<string, number>();
  let lumSum = 0;
  let lumSqSum = 0;

  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);
  let tlSum = 0;
  let tlCnt = 0;
  let trSum = 0;
  let trCnt = 0;
  let blSum = 0;
  let blCnt = 0;
  let brSum = 0;
  let brCnt = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx]!;
      const g = rgba[idx + 1]!;
      const b = rgba[idx + 2]!;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      lumSum += lum;
      lumSqSum += lum * lum;

      const hex = quantizeToHex(r, g, b);
      paletteCounts.set(hex, (paletteCounts.get(hex) ?? 0) + 1);

      if (y < midY) {
        if (x < midX) {
          tlSum += lum;
          tlCnt++;
        } else {
          trSum += lum;
          trCnt++;
        }
      } else {
        if (x < midX) {
          blSum += lum;
          blCnt++;
        } else {
          brSum += lum;
          brCnt++;
        }
      }
    }
  }

  const meanLuminance = totalPixels > 0 ? lumSum / totalPixels : 0;
  const variance = totalPixels > 0 ? Math.max(0, lumSqSum / totalPixels - meanLuminance * meanLuminance) : 0;
  const luminanceStdDev = Math.sqrt(variance);

  const dominantPalette: PaletteEntry[] = [...paletteCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 6)
    .map(([hex, count]) => ({
      hex,
      count,
      share: totalPixels > 0 ? Number((count / totalPixels).toFixed(4)) : 0,
    }));

  const tl = tlCnt > 0 ? tlSum / tlCnt : meanLuminance;
  const tr = trCnt > 0 ? trSum / trCnt : meanLuminance;
  const bl = blCnt > 0 ? blSum / blCnt : meanLuminance;
  const br = brCnt > 0 ? brSum / brCnt : meanLuminance;

  const leftAvg = (tl + bl) / 2;
  const rightAvg = (tr + br) / 2;
  const topAvg = (tl + tr) / 2;
  const bottomAvg = (bl + br) / 2;

  const hDiff = leftAvg - rightAvg;
  const vDiff = topAvg - bottomAvg;

  let contrastMood: ScreenshotAnalysisResult["contrastMood"];
  if (luminanceStdDev >= 75) {
    contrastMood = "high-contrast";
  } else if (meanLuminance < 55) {
    contrastMood = "dark";
  } else if (meanLuminance < 110) {
    contrastMood = "moody";
  } else if (meanLuminance > 185) {
    contrastMood = "bright";
  } else {
    contrastMood = "balanced";
  }

  return {
    width,
    height,
    aspectRatio,
    dominantPalette,
    meanLuminance: Number(meanLuminance.toFixed(2)),
    luminanceStdDev: Number(luminanceStdDev.toFixed(2)),
    contrastMood,
    regionBrightness: {
      topLeft: Number(tl.toFixed(2)),
      topRight: Number(tr.toFixed(2)),
      bottomLeft: Number(bl.toFixed(2)),
      bottomRight: Number(br.toFixed(2)),
      horizontalBalance: Math.abs(hDiff) < 12 ? "balanced" : hDiff > 0 ? "left-brighter" : "right-brighter",
      verticalBalance: Math.abs(vDiff) < 12 ? "balanced" : vDiff > 0 ? "top-brighter" : "bottom-brighter",
    },
    disclaimers: [
      "Single 2D image cannot confirm occluded geometry, back-facing rooms, or exact world-space scale.",
      "Perspective foreshortening may distort corridor widths and room depth proportions.",
      "Lighting/contrast reflects rendered capture conditions, not necessarily final server/client fog values.",
    ],
  };
}

function parseTimestampMs(raw: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(raw.trim());
  if (m === null) return null;
  const hours = m[1] !== undefined ? Number(m[1]) : 0;
  const mins = Number(m[2]);
  const secs = Number(m[3]);
  const ms = m[4] !== undefined ? Number(m[4].padEnd(3, "0")) : 0;
  return ((hours * 60 + mins) * 60 + secs) * 1000 + ms;
}

/**
 * Parses combat logs and video transcripts into timestamped cast, phase, add, wipe/reset,
 * and movement/patrol cues. Every string passes through sanitizeText().
 */
export function parseCombatLogOrTranscript(
  rawText: string,
  sourceId = "transcript",
): TranscriptLogParseResult {
  const safe = sanitizeText(rawText, { sourceLabel: sourceId });
  const lines = safe.sanitized.split(/\r?\n/);
  const events: ParsedLogEvent[] = [];
  const castSet = new Set<string>();
  const phaseSet = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) continue;
    const lineNo = i + 1;

    const tsMatch = /^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)[\])]?\s*[-:]?\s*(.*)$/.exec(trimmed);
    const rawTimestamp = tsMatch !== null ? tsMatch[1]! : null;
    const timestampMs = rawTimestamp !== null ? parseTimestampMs(rawTimestamp) : null;
    const body = tsMatch !== null ? tsMatch[2]! : trimmed;

    // Cast pattern: "Boss casts Shadow Bolt on Tank" / "Boss begins casting Flame Breath"
    const castMatch = /^(.*?)\s+(?:begins\s+casting|casts?|channels?)\s+([^.,;]+?)(?:\s+on\s+([^.,;]+))?[.!]?$/i.exec(body);
    if (castMatch !== null) {
      const actor = castMatch[1]!.trim() || null;
      const ability = castMatch[2]!.trim();
      const target = castMatch[3]?.trim() ?? null;
      castSet.add(ability);
      events.push({
        timestampMs,
        rawTimestamp,
        kind: "cast",
        actor,
        abilityOrCue: ability,
        target,
        line: lineNo,
        text: body,
      });
      continue;
    }

    // Phase cue
    const phaseMatch = /\b(?:phase|stage|intermission)\s*(\d+|one|two|three|four|transition)\b/i.exec(body);
    if (phaseMatch !== null) {
      const cue = phaseMatch[0].trim();
      phaseSet.add(cue);
      events.push({
        timestampMs,
        rawTimestamp,
        kind: "phase",
        actor: null,
        abilityOrCue: cue,
        target: null,
        line: lineNo,
        text: body,
      });
      continue;
    }

    // Add spawn cue
    if (/\b(?:adds?\s+spawn|summons?|reinforcements?|wave\s*\d+)\b/i.test(body)) {
      events.push({
        timestampMs,
        rawTimestamp,
        kind: "add",
        actor: null,
        abilityOrCue: body,
        target: null,
        line: lineNo,
        text: body,
      });
      continue;
    }

    // Wipe / reset cue
    if (/\b(?:wipe[sd]?|evade[sd]?|reset(?:s|ting)?|combat\s+ended|pull\s+reset)\b/i.test(body)) {
      const isWipe = /\bwipe/i.test(body);
      events.push({
        timestampMs,
        rawTimestamp,
        kind: isWipe ? "wipe" : "reset",
        actor: null,
        abilityOrCue: isWipe ? "wipe" : "reset",
        target: null,
        line: lineNo,
        text: body,
      });
      continue;
    }

    // Patrol / movement cue
    if (/\b(?:patrols?|wanders?|walks?|moves?|turns?\s+(?:left|right)|opens?\s+door|staircase|elevator)\b/i.test(body)) {
      const isPatrol = /\b(?:patrol|wander)/i.test(body);
      events.push({
        timestampMs,
        rawTimestamp,
        kind: isPatrol ? "patrol" : "movement",
        actor: null,
        abilityOrCue: body,
        target: null,
        line: lineNo,
        text: body,
      });
    }
  }

  return {
    events,
    uniqueCasts: [...castSet].sort(),
    phaseCues: [...phaseSet].sort(),
    securityFlags: safe.flags,
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t.length >= 2);
}

/**
 * Matches a natural-language asset request against an explicit asset catalog.
 * Returns ranked candidate matches with confidence scores and alternatives.
 * NEVER invents asset IDs or paths that are not present in the catalog.
 */
export function matchCatalogAssets(
  query: string,
  catalog: readonly AssetCatalogCandidate[],
  maxAlternatives = 3,
): AssetMatchResult {
  const safeQuery = sanitizeText(query, { maxLength: 512 }).sanitized;
  const queryTokens = new Set(tokenize(safeQuery));

  if (queryTokens.size === 0 || catalog.length === 0) {
    return {
      query: safeQuery,
      bestMatch: null,
      alternatives: [],
      inventedAssets: false,
    };
  }

  const scored = catalog
    .map((entry) => {
      const entryTokens = new Set([
        ...tokenize(entry.name),
        ...tokenize(entry.path),
        ...(entry.category ? tokenize(entry.category) : []),
        ...(entry.tags ? entry.tags.flatMap(tokenize) : []),
      ]);
      const matchedTokens: string[] = [];
      for (const qt of queryTokens) {
        if (entryTokens.has(qt)) {
          matchedTokens.push(qt);
        }
      }
      const recall = matchedTokens.length / queryTokens.size;
      const precision = entryTokens.size > 0 ? matchedTokens.length / entryTokens.size : 0;
      const confidence = Number((recall * 0.75 + precision * 0.25).toFixed(4));
      return {
        id: entry.id,
        path: entry.path,
        name: entry.name,
        confidence,
        matchedTokens: matchedTokens.sort(),
      };
    })
    .filter((s) => s.matchedTokens.length > 0)
    .sort((a, b) => {
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const bestMatch = scored[0] ?? null;
  const alternatives = scored.slice(1, 1 + Math.max(0, maxAlternatives));

  return {
    query: safeQuery,
    bestMatch,
    alternatives,
    inventedAssets: false,
  };
}
