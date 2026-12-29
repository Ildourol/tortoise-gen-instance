import { view } from "../../core/binary.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Bytes,
  Finding,
  Inspection,
  Length,
  Model,
  Offset,
  Span,
  Spec,
} from "../../core/types.ts";

const HEADER_BYTES = 148;
const PALETTE_BYTES = 1024;
const MIPS_COUNT = 16;
const OFFSETS_AT = 20;
const SIZES_AT = 84;
const MAX_DIMENSION = 4096;

function calcMipDim(base: number, level: number): number {
  return Math.max(1, base >> level);
}

function calcExpectedBytes(
  encoding: number,
  alphaDepth: number,
  alphaEncoding: number,
  w: number,
  h: number,
): number {
  const px = w * h;
  if (encoding === 1) {
    if (alphaDepth === 8) return px * 2;
    if (alphaDepth === 4) return px + Math.ceil(px / 2);
    if (alphaDepth === 1) return px + Math.ceil(px / 8);
    return px;
  }
  if (encoding === 2) {
    const blocks = Math.ceil(w / 4) * Math.ceil(h / 4);
    const bsz = alphaEncoding === 7 || (alphaEncoding === 1 && alphaDepth > 1) ? 16 : 8;
    return blocks * bsz;
  }
  if (encoding === 3) return px * 4;
  return 0;
}

export function inspect(b: Bytes, s: Spec): Inspection {
  const digest = sha256(b);
  const findings: Finding[] = [];
  const spans: Span[] = [];
  let mipCount = 0;

  if (b.byteLength < HEADER_BYTES) {
    findings.push({
      code: "BLP_VERIFY_TRUNCATED",
      severity: "error",
      phase: "verify",
      message: `BLP2 file too short (${b.byteLength} < ${HEADER_BYTES}).`,
    });
    return {
      sha256: digest,
      byteCount: b.byteLength,
      family: "blp",
      version: "unknown",
      spans,
      counts: { header: 0, palette: 0, mips: 0 },
      dependencies: [],
      bounds: null,
      findings,
      coverage: "unverified",
      header: null,
      members: [],
      unnamedBlocks: [],
    };
  }

  const magic = String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!);
  if (magic !== "BLP2") {
    findings.push({
      code: "BLP_VERIFY_MAGIC",
      severity: "error",
      phase: "verify",
      message: `Invalid BLP2 magic "${magic}".`,
    });
  }

  const dv = view(b, 0, HEADER_BYTES);
  const type = dv.getUint32(4, true);
  const encoding = b[8]!;
  const alphaDepth = b[9]!;
  const alphaEncoding = b[10]!;
  const hasMips = b[11]!;
  const width = dv.getUint32(12, true);
  const height = dv.getUint32(16, true);

  spans.push({
    tag: "HEADER",
    start: 0 as Offset,
    size: HEADER_BYTES as Length,
    parent: null,
  });

  if (type !== 1) {
    findings.push({
      code: "BLP_VERIFY_TYPE",
      severity: "error",
      phase: "verify",
      message: `Unsupported BLP2 type ${type} (expected 1).`,
    });
  }
  if (encoding !== 1 && encoding !== 2 && encoding !== 3) {
    findings.push({
      code: "BLP_VERIFY_ENCODING",
      severity: "error",
      phase: "verify",
      message: `Unsupported BLP2 encoding ${encoding}.`,
    });
  }
  if (alphaDepth !== 0 && alphaDepth !== 1 && alphaDepth !== 4 && alphaDepth !== 8) {
    findings.push({
      code: "BLP_VERIFY_ALPHA_DEPTH",
      severity: "error",
      phase: "verify",
      message: `Invalid BLP2 alphaDepth ${alphaDepth} (expected 0|1|4|8).`,
    });
  }
  if (alphaEncoding !== 0 && alphaEncoding !== 1 && alphaEncoding !== 7 && alphaEncoding !== 8) {
    findings.push({
      code: "BLP_VERIFY_ALPHA_ENCODING",
      severity: "error",
      phase: "verify",
      message: `Invalid BLP2 alphaEncoding ${alphaEncoding} (expected 0|1|7|8).`,
    });
  }
  if (width === 0 || height === 0 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
    findings.push({
      code: "BLP_VERIFY_DIMENSIONS",
      severity: "error",
      phase: "verify",
      message: `Invalid BLP2 dimensions ${width}x${height}.`,
    });
  } else if (width * height > s.ctx.limits.pixels) {
    findings.push({
      code: "BLP_VERIFY_PIXEL_LIMIT",
      severity: "error",
      phase: "verify",
      message: `BLP2 pixel count ${width * height} exceeds limit ${s.ctx.limits.pixels}.`,
    });
  }

  let paletteCount = 0;
  if (b.byteLength >= HEADER_BYTES + PALETTE_BYTES) {
    paletteCount = 1;
    spans.push({
      tag: "PALETTE",
      start: HEADER_BYTES as Offset,
      size: PALETTE_BYTES as Length,
      parent: 0,
    });
  } else if (encoding === 1) {
    findings.push({
      code: "BLP_VERIFY_PALETTE_MISSING",
      severity: "error",
      phase: "verify",
      message: "Palettized BLP2 missing 1024-byte palette.",
    });
  }

  let hasMip0 = false;
  for (let i = 0; i < MIPS_COUNT; i++) {
    const off = dv.getUint32(OFFSETS_AT + i * 4, true);
    const sz = dv.getUint32(SIZES_AT + i * 4, true);
    if (off === 0 && sz === 0) continue;
    if (i === 0) hasMip0 = true;
    mipCount++;

    if (off < HEADER_BYTES || sz === 0 || BigInt(off) + BigInt(sz) > BigInt(b.byteLength)) {
      findings.push({
        code: "BLP_VERIFY_MIP_OOB",
        severity: "error",
        phase: "verify",
        message: `Mip ${i} span (${off}+${sz}) is invalid or out of bounds (${b.byteLength}).`,
      });
      continue;
    }

    if (encoding === 1 && off < HEADER_BYTES + PALETTE_BYTES) {
      findings.push({
        code: "BLP_VERIFY_MIP_PALETTE_OVERLAP",
        severity: "error",
        phase: "verify",
        message: `Palettized mip ${i} offset ${off} overlaps reserved palette region [${HEADER_BYTES}, ${HEADER_BYTES + PALETTE_BYTES}).`,
      });
      continue;
    }

    spans.push({
      tag: "MIP",
      start: off as Offset,
      size: sz as Length,
      parent: 0,
    });

    if (width > 0 && height > 0 && (encoding === 1 || encoding === 2 || encoding === 3)) {
      const mw = calcMipDim(width, i);
      const mh = calcMipDim(height, i);
      const minBytes = calcExpectedBytes(encoding, alphaDepth, alphaEncoding, mw, mh);
      if (sz < minBytes) {
        findings.push({
          code: "BLP_VERIFY_MIP_SIZE",
          severity: "error",
          phase: "verify",
          message: `Mip ${i} size ${sz} < expected minimum ${minBytes} for ${mw}x${mh}.`,
        });
      }
    }
  }

  if (!hasMip0) {
    findings.push({
      code: "BLP_VERIFY_MIP0_MISSING",
      severity: "error",
      phase: "verify",
      message: "BLP2 file is missing mip level 0.",
    });
  }

  const hasError = findings.some((f) => f.severity === "error");
  return {
    sha256: digest,
    byteCount: b.byteLength,
    family: "blp",
    version: "2",
    spans,
    counts: { header: 1, palette: paletteCount, mips: mipCount },
    dependencies: [],
    bounds: null,
    findings,
    coverage: hasError ? "unverified" : "complete",
    header: {
      magic,
      type,
      encoding,
      alphaDepth,
      alphaEncoding,
      hasMips,
      width,
      height,
      mipCount,
    },
    members: [],
    unnamedBlocks: [],
  };
}

export function verify(b: Bytes, expected: Model, s: Spec): Inspection {
  const base = inspect(b, s);
  const findings: Finding[] = [...base.findings];

  if (expected.family !== "blp") {
    findings.push({
      code: "BLP_VERIFY_FAMILY_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `Expected model family "blp", got "${expected.family}".`,
    });
    return { ...base, findings, coverage: "unverified" };
  }

  const expHeader = expected.records.find((r) => r.tag === "HEADER");
  const obsHeader = base.header as Readonly<Record<string, number | string>> | null;
  if (!expHeader || !obsHeader) {
    findings.push({
      code: "BLP_VERIFY_HEADER_MISSING",
      severity: "error",
      phase: "verify",
      message: "Missing HEADER record for BLP2 verification.",
    });
    return { ...base, findings, coverage: "unverified" };
  }

  const keys = ["encoding", "alphaDepth", "alphaEncoding", "width", "height"] as const;
  for (const k of keys) {
    const ev = expHeader.fields[k];
    const ov = obsHeader[k];
    if (ev !== ov) {
      findings.push({
        code: "BLP_VERIFY_HEADER_MISMATCH",
        severity: "error",
        phase: "verify",
        message: `BLP2 header field "${k}" mismatch: expected ${String(ev)}, observed ${String(ov)}.`,
      });
    }
  }

  const expMips = expected.records.filter((r) => r.tag === "MIP");
  const obsMipCount = Number(obsHeader["mipCount"]);
  if (expMips.length !== obsMipCount) {
    findings.push({
      code: "BLP_VERIFY_MIP_COUNT_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `BLP2 mip count mismatch: expected ${expMips.length}, observed ${obsMipCount}.`,
    });
  } else if (b.byteLength >= HEADER_BYTES) {
    const dv = view(b, 0, HEADER_BYTES);
    for (const em of expMips) {
      const level = Number(em.fields["level"]);
      if (level < 0 || level >= MIPS_COUNT) continue;
      const off = dv.getUint32(OFFSETS_AT + level * 4, true);
      const sz = dv.getUint32(SIZES_AT + level * 4, true);
      if (sz !== em.payload.byteLength) {
        findings.push({
          code: "BLP_VERIFY_MIP_LEN_MISMATCH",
          severity: "error",
          phase: "verify",
          message: `Mip ${level} length mismatch: expected ${em.payload.byteLength}, observed ${sz}.`,
        });
        continue;
      }
      if (BigInt(off) + BigInt(sz) <= BigInt(b.byteLength)) {
        const obsSlice = b.subarray(off, off + sz);
        for (let j = 0; j < sz; j++) {
          if (obsSlice[j] !== em.payload[j]) {
            findings.push({
              code: "BLP_VERIFY_MIP_DATA_MISMATCH",
              severity: "error",
              phase: "verify",
              message: `Mip ${level} byte mismatch at offset ${j}.`,
            });
            break;
          }
        }
      }
    }
  }

  const hasError = findings.some((f) => f.severity === "error");
  return {
    ...base,
    findings,
    coverage: hasError ? "unverified" : "complete",
  };
}
