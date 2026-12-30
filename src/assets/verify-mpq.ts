/**
 * ADT asset-reference verifier: extracts MTEX, MMDX, and MWMO string pools
 * directly from ADT bytes and verifies every referenced path against a real
 * client MPQ path catalog (case-insensitive, backslash/slash normalized).
 */

import type { Bytes } from "../core/types.ts";

export type AssetChunkTag = "MTEX" | "MMDX" | "MWMO";

export type AssetRefIssue = {
  readonly chunk: AssetChunkTag;
  readonly path: string;
  readonly normalized: string;
  readonly reason: "missing" | "empty" | "duplicate";
};

export type AssetVerifyReport = {
  readonly ok: boolean;
  readonly totalRefs: number;
  readonly verifiedCount: number;
  readonly missingCount: number;
  readonly duplicateCount: number;
  readonly byChunk: Readonly<Record<AssetChunkTag, { readonly total: number; readonly missing: number }>>;
  readonly issues: readonly AssetRefIssue[];
};

const TEXT_DECODER = new TextDecoder("utf-8");

export function normalizeAssetPath(raw: string): string {
  return raw.trim().replaceAll("/", "\\").replaceAll(/\\+/g, "\\").toLowerCase();
}

function readTag(bytes: Bytes, off: number): string {
  return String.fromCharCode(bytes[off + 3] ?? 0, bytes[off + 2] ?? 0, bytes[off + 1] ?? 0, bytes[off] ?? 0);
}

function parseNullTerminatedPool(payload: Bytes): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < payload.byteLength; i++) {
    if (payload[i] === 0) {
      if (i > start) {
        out.push(TEXT_DECODER.decode(payload.subarray(start, i)));
      }
      start = i + 1;
    }
  }
  if (start < payload.byteLength) {
    const tail = TEXT_DECODER.decode(payload.subarray(start));
    if (tail.length > 0) out.push(tail);
  }
  return out;
}

/**
 * Extracts raw MTEX, MMDX, and MWMO string lists from WoW 1.12.1 ADT bytes.
 */
export function extractAdtAssetPools(adtBytes: Bytes): Readonly<Record<AssetChunkTag, string[]>> {
  const pools: Record<AssetChunkTag, string[]> = { MTEX: [], MMDX: [], MWMO: [] };
  const dv = new DataView(adtBytes.buffer, adtBytes.byteOffset, adtBytes.byteLength);
  let off = 0;
  while (off + 8 <= adtBytes.byteLength) {
    const tag = readTag(adtBytes, off);
    const size = dv.getUint32(off + 4, true);
    const end = off + 8 + size;
    if (end > adtBytes.byteLength) break;
    if (tag === "MTEX" || tag === "MMDX" || tag === "MWMO") {
      pools[tag] = parseNullTerminatedPool(adtBytes.subarray(off + 8, end));
    }
    off = end;
  }
  return pools;
}

/**
 * Verifies every MTEX/MMDX/MWMO path inside an ADT against an available set of
 * archive paths (normalized case-insensitively with backslashes).
 */
export function verifyAdtAssetRefs(
  adtBytes: Bytes,
  availablePaths: Iterable<string>,
): AssetVerifyReport {
  const known = new Set<string>();
  for (const p of availablePaths) {
    known.add(normalizeAssetPath(p));
  }

  const pools = extractAdtAssetPools(adtBytes);
  const issues: AssetRefIssue[] = [];
  const byChunk: Record<AssetChunkTag, { total: number; missing: number }> = {
    MTEX: { total: 0, missing: 0 },
    MMDX: { total: 0, missing: 0 },
    MWMO: { total: 0, missing: 0 },
  };

  let totalRefs = 0;
  let verifiedCount = 0;
  let missingCount = 0;
  let duplicateCount = 0;

  for (const tag of ["MTEX", "MMDX", "MWMO"] as const) {
    const seen = new Set<string>();
    for (const raw of pools[tag]) {
      totalRefs++;
      byChunk[tag].total++;
      const norm = normalizeAssetPath(raw);
      if (norm.length === 0) {
        missingCount++;
        byChunk[tag].missing++;
        issues.push({ chunk: tag, path: raw, normalized: norm, reason: "empty" });
        continue;
      }
      if (seen.has(norm)) {
        duplicateCount++;
        issues.push({ chunk: tag, path: raw, normalized: norm, reason: "duplicate" });
      } else {
        seen.add(norm);
      }
      if (!known.has(norm)) {
        missingCount++;
        byChunk[tag].missing++;
        issues.push({ chunk: tag, path: raw, normalized: norm, reason: "missing" });
      } else {
        verifiedCount++;
      }
    }
  }

  return {
    ok: missingCount === 0,
    totalRefs,
    verifiedCount,
    missingCount,
    duplicateCount,
    byChunk,
    issues,
  };
}
