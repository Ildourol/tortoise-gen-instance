import { checkedSize, view } from "../../core/binary.ts";
import { member } from "../../core/fs-safe.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Box,
  Bytes,
  Finding,
  Inspection,
  J,
  Length,
  Model,
  Offset,
  Path,
  Span,
  Spec,
} from "../../core/types.ts";

const EXPECTED_MVER = 18;
const MPHD_BYTES = 32;
const MAIN_DIM = 64;
const MAIN_COUNT = MAIN_DIM * MAIN_DIM; // 4096
const MAIN_STRIDE = 8;
const MAIN_BYTES = MAIN_COUNT * MAIN_STRIDE; // 32768
const MODF_STRIDE = 64;
const FLAG_GLOBAL_WMO = 0x1;

const latin1 = new TextDecoder("latin1");

function readTag(buf: Bytes, off: number): string {
  return (
    String.fromCharCode(buf[off + 3]!) +
    String.fromCharCode(buf[off + 2]!) +
    String.fromCharCode(buf[off + 1]!) +
    String.fromCharCode(buf[off]!)
  );
}

function splitCStringBlock(buf: Bytes): {
  readonly entries: readonly { readonly offset: number; readonly text: string }[];
  readonly unterminated: boolean;
} {
  if (buf.byteLength === 0) return { entries: [], unterminated: false };
  const entries: { offset: number; text: string }[] = [];
  let start = 0;
  for (let i = 0; i < buf.byteLength; i++) {
    if (buf[i] === 0) {
      entries.push({ offset: start, text: latin1.decode(buf.subarray(start, i)) });
      start = i + 1;
    }
  }
  return { entries, unterminated: buf[buf.byteLength - 1] !== 0 };
}

function f32ToQ(v: number): readonly [bigint, bigint] {
  if (!Number.isFinite(v)) return [0n, 1n];
  return [BigInt(Math.round(v * 1000000)), 1000000n];
}

function finding(
  code: string,
  severity: "error" | "warning" | "info",
  message: string,
): Finding {
  return { code, severity, phase: "verify", message };
}

function toMemberPath(s: string): Path | null {
  const norm = s.replace(/\\/g, "/").trim();
  if (norm.length === 0) return null;
  try {
    return member(norm);
  } catch {
    return null;
  }
}

interface ParsedWdtSummary {
  readonly spans: readonly Span[];
  readonly counts: Record<string, number>;
  readonly version: string;
  readonly mphdFlags: number;
  readonly hasMver: boolean;
  readonly hasMphd: boolean;
  readonly hasMain: boolean;
  readonly presentTiles: readonly number[];
  readonly mwmoEntries: readonly { readonly offset: number; readonly text: string }[];
  readonly mwmoUnterminated: boolean;
  readonly modfEntries: readonly {
    readonly nameId: number;
    readonly uniqueId: number;
    readonly pos: readonly [number, number, number];
    readonly rot: readonly [number, number, number];
    readonly min: readonly [number, number, number];
    readonly max: readonly [number, number, number];
    readonly flags: number;
    readonly doodadSet: number;
    readonly nameSet: number;
    readonly scale: number;
  }[];
  readonly modfRawSize: number;
  readonly dependencies: readonly Path[];
  readonly bounds: Box | null;
  readonly findings: Finding[];
}

function parseWdtIndependent(b: Bytes, s: Spec): ParsedWdtSummary {
  const cap = s.ctx.limits.memberBytes;
  const spans: Span[] = [];
  const counts: Record<string, number> = {};
  const findings: Finding[] = [];
  const deps: Path[] = [];
  const depSeen = new Set<string>();

  let version = "unknown";
  let mphdFlags = 0;
  let hasMver = false;
  let hasMphd = false;
  let hasMain = false;
  const presentTiles: number[] = [];
  let mwmoEntries: readonly { readonly offset: number; readonly text: string }[] = [];
  let mwmoUnterminated = false;
  const modfEntries: {
    nameId: number;
    uniqueId: number;
    pos: readonly [number, number, number];
    rot: readonly [number, number, number];
    min: readonly [number, number, number];
    max: readonly [number, number, number];
    flags: number;
    doodadSet: number;
    nameSet: number;
    scale: number;
  }[] = [];
  let modfRawSize = 0;
  let bounds: Box | null = null;

  let cursor = 0;
  while (cursor < b.byteLength) {
    if (cursor + 8 > b.byteLength) {
      findings.push(
        finding("WDT_VERIFY_TRUNCATED_HEADER", "error", `Truncated chunk header at byte ${cursor}.`),
      );
      break;
    }
    const tag = readTag(b, cursor);
    const hdr = view(b, cursor, 8);
    const size = hdr.getUint32(4, true);
    let total: Length;
    try {
      total = checkedSize(1, 8 + size, cap);
    } catch {
      findings.push(
        finding("WDT_VERIFY_CHUNK_TOO_LARGE", "error", `Chunk ${tag} size ${size} exceeds limit ${cap}.`),
      );
      break;
    }
    if (cursor + total > b.byteLength) {
      findings.push(
        finding(
          "WDT_VERIFY_TRUNCATED_CHUNK",
          "error",
          `Chunk ${tag} at byte ${cursor} claims ${total} bytes, only ${b.byteLength - cursor} remain.`,
        ),
      );
      break;
    }

    spans.push({ tag, start: cursor as Offset, size: total, parent: null });
    counts[tag] = (counts[tag] ?? 0) + 1;
    const payload = b.subarray(cursor + 8, cursor + 8 + size);

    if (tag === "MVER") {
      hasMver = true;
      if (size !== 4) {
        findings.push(finding("WDT_VERIFY_MVER_SIZE", "error", `MVER must be 4 bytes, got ${size}.`));
      } else {
        const v = view(payload, 0, 4).getUint32(0, true);
        version = String(v);
        if (v !== EXPECTED_MVER) {
          findings.push(finding("WDT_VERIFY_MVER_VERSION", "error", `Expected MVER 18, got ${v}.`));
        }
      }
    } else if (tag === "MPHD") {
      hasMphd = true;
      if (size !== MPHD_BYTES) {
        findings.push(finding("WDT_VERIFY_MPHD_SIZE", "error", `MPHD must be 32 bytes, got ${size}.`));
      } else {
        mphdFlags = view(payload, 0, 4).getUint32(0, true);
      }
    } else if (tag === "MAIN") {
      hasMain = true;
      if (size !== MAIN_BYTES) {
        findings.push(
          finding("WDT_VERIFY_MAIN_SIZE", "error", `MAIN must be ${MAIN_BYTES} bytes, got ${size}.`),
        );
      } else {
        const dv = view(payload, 0, MAIN_BYTES);
        for (let i = 0; i < MAIN_COUNT; i++) {
          if ((dv.getUint32(i * MAIN_STRIDE, true) & 1) !== 0) {
            presentTiles.push(i);
          }
        }
      }
    } else if (tag === "MWMO") {
      const split = splitCStringBlock(payload);
      mwmoEntries = split.entries;
      mwmoUnterminated = split.unterminated;
      for (const e of mwmoEntries) {
        const p = toMemberPath(e.text);
        if (p !== null && !depSeen.has(p)) {
          depSeen.add(p);
          deps.push(p);
        }
      }
      if (mwmoUnterminated) {
        findings.push(finding("WDT_VERIFY_MWMO_UNTERMINATED", "error", "MWMO block is not NUL-terminated."));
      }
    } else if (tag === "MODF") {
      modfRawSize = size;
      if (size % MODF_STRIDE !== 0) {
        findings.push(
          finding("WDT_VERIFY_MODF_SIZE", "error", `MODF size ${size} is not a multiple of ${MODF_STRIDE}.`),
        );
      } else {
        const count = size / MODF_STRIDE;
        for (let i = 0; i < count; i++) {
          const dv = view(payload, i * MODF_STRIDE, MODF_STRIDE);
          const entry = {
            nameId: dv.getUint32(0, true),
            uniqueId: dv.getUint32(4, true),
            pos: [dv.getFloat32(8, true), dv.getFloat32(12, true), dv.getFloat32(16, true)] as const,
            rot: [dv.getFloat32(20, true), dv.getFloat32(24, true), dv.getFloat32(28, true)] as const,
            min: [dv.getFloat32(32, true), dv.getFloat32(36, true), dv.getFloat32(40, true)] as const,
            max: [dv.getFloat32(44, true), dv.getFloat32(48, true), dv.getFloat32(52, true)] as const,
            flags: dv.getUint16(56, true),
            doodadSet: dv.getUint16(58, true),
            nameSet: dv.getUint16(60, true),
            scale: dv.getUint16(62, true),
          };
          modfEntries.push(entry);
          if (i === 0 && entry.min.every(Number.isFinite) && entry.max.every(Number.isFinite)) {
            bounds = {
              min: [f32ToQ(entry.min[0]), f32ToQ(entry.min[1]), f32ToQ(entry.min[2])],
              max: [f32ToQ(entry.max[0]), f32ToQ(entry.max[1]), f32ToQ(entry.max[2])],
            };
          }
        }
      }
    }

    cursor += total;
  }

  if (!hasMver) findings.push(finding("WDT_VERIFY_MISSING_MVER", "error", "Missing MVER chunk."));
  if (!hasMphd) findings.push(finding("WDT_VERIFY_MISSING_MPHD", "error", "Missing MPHD chunk."));
  if (!hasMain) findings.push(finding("WDT_VERIFY_MISSING_MAIN", "error", "Missing MAIN chunk."));

  const isGlobal = (mphdFlags & FLAG_GLOBAL_WMO) !== 0;
  if (isGlobal) {
    if (presentTiles.length > 0) {
      findings.push(
        finding(
          "WDT_VERIFY_MIXED_MODE",
          "error",
          `Global WMO WDT must not mark terrain tiles in MAIN (found ${presentTiles.length}).`,
        ),
      );
    }
    if (mwmoEntries.length !== 1 || mwmoEntries[0]!.text.length === 0) {
      findings.push(
        finding("WDT_VERIFY_GLOBAL_MWMO", "error", "Global WMO WDT requires exactly 1 non-empty MWMO string."),
      );
    }
    if (modfEntries.length !== 1) {
      findings.push(
        finding("WDT_VERIFY_GLOBAL_MODF", "error", `Global WMO WDT requires 1 MODF entry, got ${modfEntries.length}.`),
      );
    } else if (modfEntries[0]!.nameId !== 0) {
      findings.push(
        finding(
          "WDT_VERIFY_GLOBAL_MODF_NAMEID",
          "error",
          `Global WMO MODF nameId must be 0, got ${modfEntries[0]!.nameId}.`,
        ),
      );
    }
  } else {
    if (modfRawSize > 0) {
      findings.push(
        finding("WDT_VERIFY_MIXED_MODE", "error", `Terrain WDT must not contain MODF (${modfRawSize} bytes).`),
      );
    }
  }

  return {
    spans,
    counts,
    version,
    mphdFlags,
    hasMver,
    hasMphd,
    hasMain,
    presentTiles,
    mwmoEntries,
    mwmoUnterminated,
    modfEntries,
    modfRawSize,
    dependencies: deps,
    bounds,
    findings,
  };
}

export function inspect(b: Bytes, s: Spec): Inspection {
  const parsed = parseWdtIndependent(b, s);
  const hasErrors = parsed.findings.some((f) => f.severity === "error");
  const header: J = {
    mphdFlags: parsed.mphdFlags,
    mode: (parsed.mphdFlags & FLAG_GLOBAL_WMO) !== 0 ? "global-wmo" : "terrain",
    presentTileCount: parsed.presentTiles.length,
    presentTiles: parsed.presentTiles,
    modfCount: parsed.modfEntries.length,
    mwmoCount: parsed.mwmoEntries.length,
  };
  return {
    sha256: sha256(b),
    byteCount: b.byteLength,
    family: "wdt",
    version: parsed.version,
    spans: parsed.spans,
    counts: parsed.counts,
    dependencies: parsed.dependencies,
    bounds: parsed.bounds,
    findings: parsed.findings,
    coverage: hasErrors ? "unverified" : "complete",
    header,
    members: [],
    unnamedBlocks: [],
  };
}

function bytesEqual(a: Bytes, b: Bytes): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function verify(b: Bytes, expected: Model, s: Spec): Inspection {
  const ins = inspect(b, s);
  const findings: Finding[] = [...ins.findings];

  if (expected.family !== "wdt") {
    findings.push(
      finding("WDT_VERIFY_EXPECTED_FAMILY", "error", `Expected model family "wdt", got "${expected.family}".`),
    );
  } else {
    const parsed = parseWdtIndependent(b, s);
    // Compare MPHD flags
    const expMphd = expected.records.find((r) => r.tag === "MPHD");
    if (expMphd && expMphd.payload.byteLength === MPHD_BYTES) {
      const expFlags = view(expMphd.payload, 0, 4).getUint32(0, true);
      if (parsed.mphdFlags !== expFlags) {
        findings.push(
          finding(
            "WDT_VERIFY_MPHD_MISMATCH",
            "error",
            `MPHD flags mismatch: expected ${expFlags}, observed ${parsed.mphdFlags}.`,
          ),
        );
      }
    }

    // Compare MAIN active tiles
    const expMain = expected.records.find((r) => r.tag === "MAIN");
    if (expMain && expMain.payload.byteLength === MAIN_BYTES) {
      const expTiles: number[] = [];
      const dv = view(expMain.payload, 0, MAIN_BYTES);
      for (let i = 0; i < MAIN_COUNT; i++) {
        if ((dv.getUint32(i * MAIN_STRIDE, true) & 1) !== 0) expTiles.push(i);
      }
      if (
        expTiles.length !== parsed.presentTiles.length ||
        expTiles.some((t, i) => parsed.presentTiles[i] !== t)
      ) {
        findings.push(
          finding(
            "WDT_VERIFY_MAIN_MISMATCH",
            "error",
            `MAIN tile set mismatch: expected ${expTiles.length} tiles, observed ${parsed.presentTiles.length}.`,
          ),
        );
      }
    }

    // Compare MWMO strings
    const expMwmo = expected.records.find((r) => r.tag === "MWMO");
    if (expMwmo) {
      const expSplit = splitCStringBlock(expMwmo.payload);
      if (
        expSplit.entries.length !== parsed.mwmoEntries.length ||
        expSplit.entries.some((e, i) => parsed.mwmoEntries[i]!.text !== e.text)
      ) {
        findings.push(
          finding("WDT_VERIFY_MWMO_MISMATCH", "error", "MWMO string table does not match expected model."),
        );
      }
    }

    // Compare MODF bytes
    const expModf = expected.records.find((r) => r.tag === "MODF");
    if (expModf) {
      if (expModf.payload.byteLength !== parsed.modfRawSize) {
        findings.push(
          finding(
            "WDT_VERIFY_MODF_MISMATCH",
            "error",
            `MODF byte size mismatch: expected ${expModf.payload.byteLength}, observed ${parsed.modfRawSize}.`,
          ),
        );
      } else if (parsed.spans.some((sp) => sp.tag === "MODF")) {
        const modfSpan = parsed.spans.find((sp) => sp.tag === "MODF")!;
        const obsModf = b.subarray(modfSpan.start + 8, modfSpan.start + modfSpan.size);
        if (!bytesEqual(expModf.payload, obsModf)) {
          findings.push(
            finding("WDT_VERIFY_MODF_CONTENT_MISMATCH", "error", "MODF payload bytes do not match expected model."),
          );
        }
      }
    }
  }

  const hasErrors = findings.some((f) => f.severity === "error");
  return {
    ...ins,
    findings,
    coverage: hasErrors ? "unverified" : "complete",
  };
}
