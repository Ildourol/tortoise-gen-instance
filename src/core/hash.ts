import { createHash } from "node:crypto";
import { HmdError } from "./errors.ts";
import type { Bytes, J, Member, Sha } from "./types.ts";

const utf8Encoder = new TextEncoder();

export function sha256(b: Bytes): Sha {
  const digest = createHash("sha256").update(b).digest("hex");
  return digest as Sha;
}

function assertNoLoneSurrogates(s: string): void {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
      } else {
        throw new HmdError({
          exit: 2,
          code: "CANONICAL_LONE_SURROGATE",
          stage: "hash",
          message: "Lone high surrogate cannot be canonically serialized.",
          path: null,
          span: null,
          profile: null,
          expected: "well-formed Unicode scalar string",
          observed: `0x${code.toString(16)}`,
          retryable: false,
        });
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new HmdError({
        exit: 2,
        code: "CANONICAL_LONE_SURROGATE",
        stage: "hash",
        message: "Lone low surrogate cannot be canonically serialized.",
        path: null,
        span: null,
        profile: null,
        expected: "well-formed Unicode scalar string",
        observed: `0x${code.toString(16)}`,
        retryable: false,
      });
    }
  }
}

function compareUtf8Bytes(a: string, b: string): number {
  const ab = utf8Encoder.encode(a);
  const bb = utf8Encoder.encode(b);
  const n = Math.min(ab.length, bb.length);
  for (let i = 0; i < n; i++) {
    const av = ab[i]!;
    const bv = bb[i]!;
    if (av !== bv) return av - bv;
  }
  return ab.length - bb.length;
}

function serializeCanonicalValue(v: J, seen: Set<object>): string {
  if (v === null) return "null";
  switch (typeof v) {
    case "boolean":
      return v ? "true" : "false";
    case "number":
      if (!Number.isFinite(v)) {
        throw new HmdError({
          exit: 2,
          code: "CANONICAL_NONFINITE",
          stage: "hash",
          message: "Nonfinite number cannot be canonically serialized.",
          path: null,
          span: null,
          profile: null,
          expected: "finite number",
          observed: String(v),
          retryable: false,
        });
      }
      return Object.is(v, -0) ? "0" : JSON.stringify(v);
    case "string":
      assertNoLoneSurrogates(v);
      return JSON.stringify(v);
    case "object": {
      if (seen.has(v)) {
        throw new HmdError({
          exit: 2,
          code: "CANONICAL_CYCLE",
          stage: "hash",
          message: "Circular value cannot be canonically serialized.",
          path: null,
          span: null,
          profile: null,
          expected: "acyclic JSON",
          observed: "cycle",
          retryable: false,
        });
      }
      seen.add(v);
      try {
        if (Array.isArray(v)) {
          const parts: string[] = [];
          for (let i = 0; i < v.length; i++) {
            parts.push(serializeCanonicalValue(v[i] as J, seen));
          }
          return "[" + parts.join(",") + "]";
        }
        const rec = v as { readonly [k: string]: J };
        const rawKeys = Object.keys(rec);
        for (const k of rawKeys) {
          assertNoLoneSurrogates(k);
        }
        const keys = rawKeys.sort(compareUtf8Bytes);
        const parts: string[] = [];
        for (const k of keys) {
          parts.push(JSON.stringify(k) + ":" + serializeCanonicalValue(rec[k] as J, seen));
        }
        return "{" + parts.join(",") + "}";
      } finally {
        seen.delete(v);
      }
    }
    default:
      throw new HmdError({
        exit: 2,
        code: "CANONICAL_UNSUPPORTED_TYPE",
        stage: "hash",
        message: "Unsupported value type in canonical JSON serialization.",
        path: null,
        span: null,
        profile: null,
        expected: "JSON value",
        observed: typeof v,
        retryable: false,
      });
  }
}

export function canonical(j: J): Bytes {
  const text = serializeCanonicalValue(j, new Set()) + "\n";
  return utf8Encoder.encode(text);
}

export function inventory(m: readonly Member[]): Sha {
  const sorted = [...m].sort((a, b) => compareUtf8Bytes(a.path, b.path));
  const records: J[] = sorted.map((item) => [
    item.path,
    item.byteCount,
    item.sha256,
    item.role,
    item.logicalPath,
    item.pairId,
  ]);
  return sha256(canonical(records));
}
