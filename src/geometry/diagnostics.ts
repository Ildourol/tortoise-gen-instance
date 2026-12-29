import { canonical, sha256 } from "../core/hash.ts";
import type { Finding, Inputs, J, Phase, Report } from "../core/types.ts";

const PHASE_ORDER: Readonly<Record<Phase, number>> = {
  input: 0,
  structure: 1,
  normalize: 2,
  profile: 3,
  assets: 4,
  geometry: 5,
  plan: 6,
  emit: 7,
  verify: 8,
  publish: 9,
};

const ID_TOKEN_RE = /^[a-z][a-z0-9-]{0,62}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const utf8Encoder = new TextEncoder();

function compareUtf8(a: string, b: string): number {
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

function toIdToken(raw: string, fallback: string): string {
  if (ID_TOKEN_RE.test(raw)) return raw;
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "")
    .slice(0, 63);
  return ID_TOKEN_RE.test(cleaned) ? cleaned : fallback;
}

function sanitizeFinding(f: Finding): Finding {
  const out: {
    code: string;
    severity: "error" | "warning" | "info";
    phase: Phase;
    message: string;
    instancePath?: string;
    objectId?: string;
    relatedObjectIds?: readonly string[];
    tile?: { readonly tileX: number; readonly tileY: number };
    chunk?: { readonly chunkX: number; readonly chunkY: number };
    location?: {
      readonly frame:
        | "blueprint-local"
        | "wow-world"
        | "map-canonical"
        | "wmo-local"
        | "m2-local";
      readonly x: number;
      readonly y: number;
      readonly z: number;
      readonly contextRef?: string;
    };
    evidenceId?: string;
    checkId?: string;
    measurements?: readonly {
      readonly metric: string;
      readonly unit: string;
      readonly actual: number;
      readonly threshold?: number;
      readonly comparison?: "lt" | "lte" | "gt" | "gte" | "eq";
    }[];
    remediation?: {
      readonly suggestion: string;
      readonly targetPointer?: string;
      readonly actionId?: string;
      readonly recheckId?: string;
    };
  } = {
    code: f.code,
    severity: f.severity,
    phase: f.phase,
    message: f.message.slice(0, 512),
  };

  if (f.instancePath !== undefined) out.instancePath = f.instancePath;
  if (f.objectId !== undefined && ID_TOKEN_RE.test(f.objectId)) {
    out.objectId = f.objectId;
  }
  if (f.relatedObjectIds !== undefined && f.relatedObjectIds.length > 0) {
    const valid = f.relatedObjectIds.filter((id) => ID_TOKEN_RE.test(id));
    if (valid.length > 0) {
      out.relatedObjectIds = [...new Set(valid)];
    }
  }
  if (f.tile !== undefined) {
    const { tileX, tileY } = f.tile;
    if (
      Number.isInteger(tileX) &&
      tileX >= 0 &&
      tileX <= 63 &&
      Number.isInteger(tileY) &&
      tileY >= 0 &&
      tileY <= 63
    ) {
      out.tile = { tileX, tileY };
    }
  }
  if (f.chunk !== undefined) {
    const { chunkX, chunkY } = f.chunk;
    if (
      Number.isInteger(chunkX) &&
      chunkX >= 0 &&
      chunkX <= 15 &&
      Number.isInteger(chunkY) &&
      chunkY >= 0 &&
      chunkY <= 15
    ) {
      out.chunk = { chunkX, chunkY };
    }
  }
  if (f.location !== undefined) {
    const { x, y, z } = f.location;
    if (
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Number.isFinite(z) &&
      Math.abs(x) <= 1_000_000 &&
      Math.abs(y) <= 1_000_000 &&
      Math.abs(z) <= 1_000_000
    ) {
      const loc: {
        frame:
          | "blueprint-local"
          | "wow-world"
          | "map-canonical"
          | "wmo-local"
          | "m2-local";
        x: number;
        y: number;
        z: number;
        contextRef?: string;
      } = { frame: f.location.frame, x, y, z };
      if (f.location.contextRef !== undefined) {
        loc.contextRef = f.location.contextRef.slice(0, 64);
      }
      out.location = loc;
    }
  }
  if (f.evidenceId !== undefined) out.evidenceId = f.evidenceId.slice(0, 64);
  if (f.checkId !== undefined) out.checkId = f.checkId.slice(0, 64);
  if (f.measurements !== undefined && f.measurements.length > 0) {
    out.measurements = f.measurements.map((m) => {
      const item: {
        metric: string;
        unit: string;
        actual: number;
        threshold?: number;
        comparison?: "lt" | "lte" | "gt" | "gte" | "eq";
      } = {
        metric: m.metric.slice(0, 64),
        unit: m.unit.slice(0, 32),
        actual: Number.isFinite(m.actual) ? m.actual : 0,
      };
      if (m.threshold !== undefined && Number.isFinite(m.threshold)) {
        item.threshold = m.threshold;
      }
      if (m.comparison !== undefined) item.comparison = m.comparison;
      return item;
    });
  }
  if (f.remediation !== undefined) {
    const rem: {
      suggestion: string;
      targetPointer?: string;
      actionId?: string;
      recheckId?: string;
    } = {
      suggestion: f.remediation.suggestion.slice(0, 512),
    };
    if (f.remediation.targetPointer !== undefined) {
      rem.targetPointer = f.remediation.targetPointer;
    }
    if (f.remediation.actionId !== undefined) {
      rem.actionId = f.remediation.actionId.slice(0, 64);
    }
    if (f.remediation.recheckId !== undefined) {
      rem.recheckId = f.remediation.recheckId.slice(0, 64);
    }
    out.remediation = rem;
  }

  return out;
}

export function findingCanonicalKey(f: Finding): string {
  const bytes = canonical(f as unknown as J);
  return new TextDecoder().decode(bytes);
}

export function compareFindings(a: Finding, b: Finding): number {
  const pa = PHASE_ORDER[a.phase];
  const pb = PHASE_ORDER[b.phase];
  if (pa !== pb) return pa - pb;

  if (a.code !== b.code) return compareUtf8(a.code, b.code);

  const ia = a.instancePath;
  const ib = b.instancePath;
  if (ia !== ib) {
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    return compareUtf8(ia, ib);
  }

  const oa = a.objectId;
  const ob = b.objectId;
  if (oa !== ob) {
    if (oa === undefined) return -1;
    if (ob === undefined) return 1;
    return compareUtf8(oa, ob);
  }

  const tya = a.tile?.tileY;
  const tyb = b.tile?.tileY;
  if (tya !== tyb) {
    if (tya === undefined) return -1;
    if (tyb === undefined) return 1;
    return tya - tyb;
  }

  const txa = a.tile?.tileX;
  const txb = b.tile?.tileX;
  if (txa !== txb) {
    if (txa === undefined) return -1;
    if (txb === undefined) return 1;
    return txa - txb;
  }

  return compareUtf8(findingCanonicalKey(a), findingCanonicalKey(b));
}

function highestPhase(findings: readonly Finding[]): Phase {
  let best: Phase = "geometry";
  let bestOrd = PHASE_ORDER[best];
  for (const f of findings) {
    const ord = PHASE_ORDER[f.phase];
    if (ord > bestOrd) {
      best = f.phase;
      bestOrd = ord;
    }
  }
  return best;
}

export function diagnostics(i: Inputs, f: readonly Finding[]): Report {
  const sanitized = f.map(sanitizeFinding);
  const sorted = [...sanitized].sort(compareFindings);

  // Fold only byte-identical duplicates.
  const deduped: Finding[] = [];
  let prevKey: string | null = null;
  for (const item of sorted) {
    const key = findingCanonicalKey(item);
    if (key !== prevKey) {
      deduped.push(item);
      prevKey = key;
    }
  }

  let error = 0;
  let warning = 0;
  let info = 0;
  for (const item of deduped) {
    if (item.severity === "error") error++;
    else if (item.severity === "warning") warning++;
    else info++;
  }

  const projectId = toIdToken(i.blueprint.projectId, "project");
  const targetProfileId = toIdToken(i.blueprint.targetProfileId, "profile");
  const digestCandidate =
    i.digests.get("blueprint") ??
    i.digests.get("canonical") ??
    i.source.raw;
  const canonicalSha256 = SHA256_RE.test(digestCandidate)
    ? digestCandidate
    : sha256(canonical({ projectId, targetProfileId }));

  const reportId = toIdToken(`${projectId}-diagnostics`, "diagnostics-report");

  return {
    schemaVersion: 1,
    reportId,
    subject: {
      kind: "normalized",
      canonicalSha256,
      projectId,
      targetProfileId,
    },
    evidenceMode: i.ctx.profile.evidenceMode,
    phase: highestPhase(deduped),
    counts: { error, warning, info },
    findings: deduped,
  };
}
