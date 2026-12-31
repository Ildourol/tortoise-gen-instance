import { view } from "../../core/binary.ts";
import { rational } from "../../core/coords.ts";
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
  Q,
  Span,
  Spec,
} from "../../core/types.ts";

const ADT_VERSION = 18;
const MCNK_COUNT = 256;
const MHDR_PAYLOAD_SIZE = 64;
const MCIN_ENTRY_SIZE = 16;
const MCIN_PAYLOAD_SIZE = MCNK_COUNT * MCIN_ENTRY_SIZE;
const MCNK_HEADER_SIZE = 128;
const MCVT_COUNT = 145;
const MCVT_SIZE = MCVT_COUNT * 4;
const MCNR_DATA_SIZE = MCVT_COUNT * 3;
const MCNR_PADDED_SIZE = MCNR_DATA_SIZE + 13;
const MCLY_ENTRY_SIZE = 16;
const MCLQ_LAYER_SIZE = 804;
const MCLQ_VERTICES = 81;
const MCLQ_CELLS = 64;
const MCLQ_MAX_FLOWS = 2;
const MCLQ_PREFIX_720 = 720;
const MCAL_SAMPLE_COUNT = 4096;
const MCAL_PACKED_SIZE = 2048;
const MCAL_DIRECT_SIZE = 4096;
const MCSE_ENTRY_SIZE = 28;
const MDDF_ENTRY_SIZE = 36;
const MODF_ENTRY_SIZE = 64;

const MCNK_FLAG_LIQUID_WATER = 0x04;
const MCNK_FLAG_LIQUID_OCEAN = 0x08;
const MCNK_FLAG_LIQUID_MAGMA = 0x10;
const MCNK_FLAG_LIQUID_SLIME = 0x20;
const MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP = 0x8000;
const MCLY_FLAG_USE_ALPHA = 0x100;
const MCLY_FLAG_ALPHA_COMPRESSED = 0x200;

const KNOWN_ROOT_TAGS = new Set([
  "MVER",
  "MHDR",
  "MCIN",
  "MTEX",
  "MMDX",
  "MMID",
  "MWMO",
  "MWID",
  "MDDF",
  "MODF",
  "MFBO",
  "MTXF",
  "MCNK",
]);

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function readTag(b: Bytes, offset: number): string {
  const dv = view(b, offset, 4);
  return String.fromCharCode(
    dv.getUint8(3),
    dv.getUint8(2),
    dv.getUint8(1),
    dv.getUint8(0),
  );
}

function parseStrings(payload: Bytes): readonly string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < payload.byteLength; i++) {
    if (payload[i] === 0) {
      if (i > start) {
        out.push(utf8Decoder.decode(payload.subarray(start, i)));
      }
      start = i + 1;
    }
  }
  if (start < payload.byteLength) {
    out.push(utf8Decoder.decode(payload.subarray(start, payload.byteLength)));
  }
  return out;
}

function safePath(raw: string): Path | null {
  try {
    return member(raw.replace(/\\/g, "/"));
  } catch {
    return null;
  }
}

function toQ(n: number): Q {
  return rational(BigInt(Math.round(n * 65536)), 65536n);
}

function checkAlphaRle(slice: Bytes): string | null {
  let si = 0;
  let di = 0;
  while (di < MCAL_SAMPLE_COUNT) {
    if (si >= slice.byteLength) return "RLE stream truncated before 4096 samples.";
    const ctrl = slice[si++]!;
    const isRepeat = (ctrl & 0x80) !== 0;
    const count = ctrl & 0x7f;
    if (count === 0) return "RLE run length is zero.";
    if (di + count > MCAL_SAMPLE_COUNT) return "RLE output exceeds 4096 samples.";
    if (isRepeat) {
      if (si >= slice.byteLength) return "RLE repeat run missing value byte.";
      si++;
    } else {
      if (si + count > slice.byteLength) return "RLE literal run truncated.";
      si += count;
    }
    di += count;
  }
  if (si !== slice.byteLength) return `RLE stream left ${slice.byteLength - si} unconsumed bytes.`;
  return null;
}

function liquidFlagCount(flags: number): number {
  let c = 0;
  if ((flags & MCNK_FLAG_LIQUID_WATER) !== 0) c++;
  if ((flags & MCNK_FLAG_LIQUID_OCEAN) !== 0) c++;
  if ((flags & MCNK_FLAG_LIQUID_MAGMA) !== 0) c++;
  if ((flags & MCNK_FLAG_LIQUID_SLIME) !== 0) c++;
  return c;
}

function addFinding(
  findings: Finding[],
  code: string,
  severity: "error" | "warning" | "info",
  message: string,
): void {
  findings.push({ code, severity, phase: "verify", message });
}

export function inspect(b: Bytes, _s: Spec): Inspection {
  const digest = sha256(b);
  const findings: Finding[] = [];
  const spans: Span[] = [];
  const counts: Record<string, number> = {};
  const dependencies: Path[] = [];
  const depSet = new Set<string>();
  const unnamedBlocks: number[] = [];

  let version = "unknown";
  let headerObj: Record<string, J> = {};
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let hasBounds = false;

  let mhdrPayloadStart: number | null = null;
  let mhdrOffsets: Record<string, number> = {};
  let mcinAbsEntries: { offset: number; size: number }[] = [];
  const rootOffsets = new Map<string, number>();

  let cursor = 0;
  let mcnkSeen = 0;

  while (cursor < b.byteLength) {
    if (cursor + 8 > b.byteLength) {
      addFinding(findings, "ADT_TRUNCATED_HEADER", "error", `Truncated chunk header at byte ${cursor}.`);
      break;
    }
    const tag = readTag(b, cursor);
    const size = view(b, cursor + 4, 4).getUint32(0, true);
    const payloadStart = cursor + 8;
    const payloadEnd = payloadStart + size;

    counts[tag] = (counts[tag] ?? 0) + 1;
    if (!KNOWN_ROOT_TAGS.has(tag)) {
      unnamedBlocks.push(cursor);
    }

    if (tag === "MH2O") {
      addFinding(
        findings,
        "ADT_MH2O_UNSUPPORTED",
        "error",
        `Unsupported MH2O chunk found at offset ${cursor}; Vanilla 1.12.1 requires MCLQ.`,
      );
    }

    if (payloadEnd > b.byteLength) {
      addFinding(
        findings,
        "ADT_CHUNK_OVERFLOW",
        "error",
        `Chunk ${tag} at ${cursor} declares ${size} bytes past buffer end ${b.byteLength}.`,
      );
      break;
    }

    if (!rootOffsets.has(tag)) {
      rootOffsets.set(tag, cursor);
    }
    const rootSpanIdx = spans.length;
    spans.push({
      tag,
      start: cursor as Offset,
      size: (8 + size) as Length,
      parent: null,
    });

    const payload = b.subarray(payloadStart, payloadEnd);

    if (tag === "MVER") {
      if (size !== 4) {
        addFinding(findings, "ADT_MVER_SIZE", "error", `MVER size must be 4, got ${size}.`);
      } else {
        const v = view(payload, 0, 4).getUint32(0, true);
        version = String(v);
        if (v !== ADT_VERSION) {
          addFinding(findings, "ADT_MVER_VERSION", "error", `Expected ADT version ${ADT_VERSION}, got ${v}.`);
        }
      }
    } else if (tag === "MHDR") {
      if (size !== MHDR_PAYLOAD_SIZE) {
        addFinding(findings, "ADT_MHDR_SIZE", "error", `MHDR size must be ${MHDR_PAYLOAD_SIZE}, got ${size}.`);
      } else {
        mhdrPayloadStart = payloadStart;
        const dv = view(payload, 0, MHDR_PAYLOAD_SIZE);
        const flags = dv.getUint32(0x00, true);
        mhdrOffsets = {
          MCIN: dv.getUint32(0x04, true),
          MTEX: dv.getUint32(0x08, true),
          MMDX: dv.getUint32(0x0c, true),
          MMID: dv.getUint32(0x10, true),
          MWMO: dv.getUint32(0x14, true),
          MWID: dv.getUint32(0x18, true),
          MDDF: dv.getUint32(0x1c, true),
          MODF: dv.getUint32(0x20, true),
          MFBO: dv.getUint32(0x24, true),
          MTXF: dv.getUint32(0x2c, true),
        };
        headerObj = {
          flags,
          ...mhdrOffsets,
        };
      }
    } else if (tag === "MCIN") {
      if (size !== MCIN_PAYLOAD_SIZE) {
        addFinding(findings, "ADT_MCIN_SIZE", "error", `MCIN size must be ${MCIN_PAYLOAD_SIZE}, got ${size}.`);
      } else {
        const dv = view(payload, 0, MCIN_PAYLOAD_SIZE);
        mcinAbsEntries = [];
        for (let i = 0; i < MCNK_COUNT; i++) {
          mcinAbsEntries.push({
            offset: dv.getUint32(i * MCIN_ENTRY_SIZE, true),
            size: dv.getUint32(i * MCIN_ENTRY_SIZE + 4, true),
          });
        }
      }
    } else if (tag === "MTEX" || tag === "MMDX" || tag === "MWMO") {
      const strs = parseStrings(payload);
      counts[`${tag}_strings`] = strs.length;
      for (const s of strs) {
        const p = safePath(s);
        if (p !== null && !depSet.has(p)) {
          depSet.add(p);
          dependencies.push(p);
        }
      }
    } else if (tag === "MMID" || tag === "MWID") {
      if (size % 4 !== 0) {
        addFinding(findings, "ADT_ID_TABLE_SIZE", "error", `${tag} size ${size} is not a multiple of 4.`);
      } else {
        counts[`${tag}_entries`] = size / 4;
      }
    } else if (tag === "MDDF") {
      if (size % MDDF_ENTRY_SIZE !== 0) {
        addFinding(findings, "ADT_MDDF_SIZE", "error", `MDDF size ${size} is not a multiple of ${MDDF_ENTRY_SIZE}.`);
      } else {
        counts["MDDF_entries"] = size / MDDF_ENTRY_SIZE;
      }
    } else if (tag === "MODF") {
      if (size % MODF_ENTRY_SIZE !== 0) {
        addFinding(findings, "ADT_MODF_SIZE", "error", `MODF size ${size} is not a multiple of ${MODF_ENTRY_SIZE}.`);
      } else {
        counts["MODF_entries"] = size / MODF_ENTRY_SIZE;
      }
    } else if (tag === "MCNK") {
      if (size < MCNK_HEADER_SIZE) {
        addFinding(findings, "ADT_MCNK_SIZE", "error", `MCNK ${mcnkSeen} payload ${size} < ${MCNK_HEADER_SIZE}.`);
      } else {
        const hdrDv = view(payload, 0, MCNK_HEADER_SIZE);
        const flags = hdrDv.getUint32(0x00, true);
        const nLayers = hdrDv.getUint32(0x0c, true);
        const ofsHeight = hdrDv.getUint32(0x14, true);
        const ofsNormal = hdrDv.getUint32(0x18, true);
        const ofsLayer = hdrDv.getUint32(0x1c, true);
        const ofsRefs = hdrDv.getUint32(0x20, true);
        const ofsAlpha = hdrDv.getUint32(0x24, true);
        const sizeAlpha = hdrDv.getUint32(0x28, true);
        const ofsShadow = hdrDv.getUint32(0x2c, true);
        const sizeShadow = hdrDv.getUint32(0x30, true);
        const ofsSndEmitters = hdrDv.getUint32(0x58, true);
        const ofsLiquid = hdrDv.getUint32(0x60, true);
        const sizeLiquid = hdrDv.getUint32(0x64, true);
        const posX = hdrDv.getFloat32(0x68, true);
        const posY = hdrDv.getFloat32(0x6c, true);
        const posZ = hdrDv.getFloat32(0x70, true);
        const totalChunkLen = 8 + size;
        const minSubOff = 8 + MCNK_HEADER_SIZE;
        const checkSubOff = (name: string, off: number, sz = 0): void => {
          if (off === 0) return;
          if (off < minSubOff || off + sz > totalChunkLen || (sz === 0 && off + 8 > totalChunkLen)) {
            addFinding(
              findings,
              "ADT_MCNK_SUBCHUNK_OFFSET_OOB",
              "error",
              `MCNK ${mcnkSeen} ${name} offset=${off} size=${sz} out of chunk bounds [136, ${totalChunkLen}].`,
            );
          }
        };
        checkSubOff("ofsHeight", ofsHeight);
        checkSubOff("ofsNormal", ofsNormal);
        checkSubOff("ofsLayer", ofsLayer);
        checkSubOff("ofsRefs", ofsRefs);
        checkSubOff("ofsAlpha", ofsAlpha, sizeAlpha);
        checkSubOff("ofsShadow", ofsShadow, sizeShadow);
        checkSubOff("ofsSndEmitters", ofsSndEmitters);
        checkSubOff("ofsLiquid", ofsLiquid, sizeLiquid);
        if (Number.isFinite(posX) && Number.isFinite(posY) && Number.isFinite(posZ)) {
          hasBounds = true;
          if (posX < minX) minX = posX;
          if (posY < minY) minY = posY;
          if (posZ < minZ) minZ = posZ;
          if (posX > maxX) maxX = posX;
          if (posY > maxY) maxY = posY;
          if (posZ > maxZ) maxZ = posZ;
        }

        // Cross-check MCIN entry against physical MCNK header offset & inclusive length
        const mcinEntry = mcinAbsEntries[mcnkSeen];
        if (mcinEntry !== undefined) {
          if (mcinEntry.offset !== cursor || mcinEntry.size !== 8 + size) {
            addFinding(
              findings,
              "ADT_MCIN_POINTER_MISMATCH",
              "error",
              `MCIN[${mcnkSeen}]=(${mcinEntry.offset},${mcinEntry.size}) does not match MCNK=(${cursor},${8 + size}).`,
            );
          }
        }

        let subCursor = MCNK_HEADER_SIZE;
        let mclqLayersFound = 0;
        let mclyBytes: Bytes | null = null;
        let mcalBytes: Bytes | null = null;

        while (subCursor < payload.byteLength) {
          if (subCursor + 8 > payload.byteLength) {
            addFinding(findings, "ADT_SUBCHUNK_HEADER", "error", `Truncated subchunk header in MCNK ${mcnkSeen}.`);
            break;
          }
          const subTag = readTag(payload, subCursor);
          const subSize = view(payload, subCursor + 4, 4).getUint32(0, true);
          const subPayloadStart = subCursor + 8;
          counts[`sub:${subTag}`] = (counts[`sub:${subTag}`] ?? 0) + 1;

          if (subTag === "MH2O") {
            addFinding(findings, "ADT_MH2O_UNSUPPORTED", "error", `MH2O subchunk inside MCNK ${mcnkSeen} is forbidden.`);
            break;
          }

          if (subTag === "MCNR") {
            const physSize =
              subSize === MCNR_DATA_SIZE && subPayloadStart + MCNR_PADDED_SIZE <= payload.byteLength
                ? MCNR_PADDED_SIZE
                : subSize;
            if (subSize !== MCNR_DATA_SIZE && subSize !== MCNR_PADDED_SIZE) {
              addFinding(findings, "ADT_MCNR_SIZE", "error", `MCNR in MCNK ${mcnkSeen} has invalid size ${subSize}.`);
            }
            if (subPayloadStart + physSize > payload.byteLength) {
              addFinding(findings, "ADT_SUBCHUNK_OVERFLOW", "error", `MCNR overflows MCNK ${mcnkSeen}.`);
              break;
            }
            spans.push({
              tag: subTag,
              start: (payloadStart + subCursor) as Offset,
              size: (8 + physSize) as Length,
              parent: rootSpanIdx,
            });
            subCursor = subPayloadStart + physSize;
            continue;
          }

          if (subTag === "MCLQ") {
            let physSize = subSize;
            if (subSize === 0) {
              const expectedCount = liquidFlagCount(flags);
              if (expectedCount === 0 && (sizeLiquid === 0 || sizeLiquid === 8)) {
                physSize = 0;
              } else if (sizeLiquid > 8 && (sizeLiquid - 8) % MCLQ_LAYER_SIZE === 0) {
                physSize = sizeLiquid - 8;
              } else {
                addFinding(
                  findings,
                  "ADT_MCLQ_ZERO_SIZE",
                  "error",
                  `MCLQ in MCNK ${mcnkSeen} has zero inner size with invalid sizeLiquid=${sizeLiquid}.`,
                );
                break;
              }
            }
            if (physSize === MCLQ_PREFIX_720) {
              addFinding(
                findings,
                "ADT_MCLQ_TRUNCATED_720",
                "error",
                `MCLQ in MCNK ${mcnkSeen} is a truncated 720-byte prefix.`,
              );
              break;
            }
            if (physSize > 0 && physSize % MCLQ_LAYER_SIZE !== 0) {
              addFinding(
                findings,
                "ADT_MCLQ_SIZE",
                "error",
                `MCLQ in MCNK ${mcnkSeen} has invalid size ${physSize} (expected multiple of ${MCLQ_LAYER_SIZE}).`,
              );
              break;
            }
            if (subPayloadStart + physSize > payload.byteLength) {
              addFinding(findings, "ADT_MCLQ_OVERFLOW", "error", `MCLQ overflows MCNK ${mcnkSeen}.`);
              break;
            }

            const layerCount = physSize / MCLQ_LAYER_SIZE;
            for (let li = 0; li < layerCount; li++) {
              const lOff = subPayloadStart + li * MCLQ_LAYER_SIZE;
              const lDv = view(payload, lOff, MCLQ_LAYER_SIZE);
              const lo = lDv.getFloat32(0, true);
              const hi = lDv.getFloat32(4, true);
              if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
                addFinding(findings, "ADT_MCLQ_NONFINITE", "error", `MCLQ bounds non-finite in MCNK ${mcnkSeen}.`);
              }
              const nFlows = lDv.getUint32(8 + MCLQ_VERTICES * 8 + MCLQ_CELLS, true);
              if (nFlows > MCLQ_MAX_FLOWS) {
                addFinding(findings, "ADT_MCLQ_FLOW_COUNT", "error", `MCLQ flow count ${nFlows} > ${MCLQ_MAX_FLOWS} in MCNK ${mcnkSeen}.`);
              }
            }
            mclqLayersFound += layerCount;
            spans.push({
              tag: subTag,
              start: (payloadStart + subCursor) as Offset,
              size: (8 + physSize) as Length,
              parent: rootSpanIdx,
            });
            subCursor = subPayloadStart + physSize;
            continue;
          }

          if (subPayloadStart + subSize > payload.byteLength) {
            addFinding(findings, "ADT_SUBCHUNK_OVERFLOW", "error", `Subchunk ${subTag} overflows MCNK ${mcnkSeen}.`);
            break;
          }

          const subPayload = payload.subarray(subPayloadStart, subPayloadStart + subSize);
          if (subTag === "MCVT" && subSize !== MCVT_SIZE) {
            addFinding(findings, "ADT_MCVT_SIZE", "error", `MCVT size ${subSize} != ${MCVT_SIZE} in MCNK ${mcnkSeen}.`);
          } else if (subTag === "MCVT") {
            const mcvtDv = view(subPayload, 0, MCVT_SIZE);
            for (let i = 0; i < MCVT_COUNT; i++) {
              const h = mcvtDv.getFloat32(i * 4, true);
              if (!Number.isFinite(h)) {
                addFinding(findings, "ADT_MCVT_NONFINITE", "error", `MCVT height ${i} non-finite in MCNK ${mcnkSeen}.`);
                break;
              }
              const wz = posZ + h;
              if (wz < minZ) minZ = wz;
              if (wz > maxZ) maxZ = wz;
            }
          } else if (subTag === "MCLY") {
            mclyBytes = subPayload;
            if (subSize % MCLY_ENTRY_SIZE !== 0) {
              addFinding(findings, "ADT_MCLY_SIZE", "error", `MCLY size ${subSize} not multiple of ${MCLY_ENTRY_SIZE}.`);
            } else if (nLayers > 0 && subSize / MCLY_ENTRY_SIZE !== nLayers) {
              addFinding(findings, "ADT_MCLY_COUNT_MISMATCH", "warning", `MCLY count mismatch in MCNK ${mcnkSeen}.`);
            }
          } else if (subTag === "MCAL") {
            mcalBytes = subPayload;
          } else if (subTag === "MCSE" && subSize % MCSE_ENTRY_SIZE !== 0) {
            addFinding(findings, "ADT_MCSE_SIZE", "error", `MCSE size ${subSize} not multiple of ${MCSE_ENTRY_SIZE}.`);
          }

          spans.push({
            tag: subTag,
            start: (payloadStart + subCursor) as Offset,
            size: (8 + subSize) as Length,
            parent: rootSpanIdx,
          });
          subCursor = subPayloadStart + subSize;
        }

        // Validate MCAL slices if present
        if (mclyBytes !== null && mcalBytes !== null && mclyBytes.byteLength % MCLY_ENTRY_SIZE === 0) {
          const lc = mclyBytes.byteLength / MCLY_ENTRY_SIZE;
          const mclyDv = view(mclyBytes, 0, mclyBytes.byteLength);
          const slices: { ofs: number; compressed: boolean; useAlpha: boolean }[] = [];
          for (let l = 1; l < lc; l++) {
            const lf = mclyDv.getUint32(l * MCLY_ENTRY_SIZE + 4, true);
            const lo = mclyDv.getUint32(l * MCLY_ENTRY_SIZE + 8, true);
            slices.push({
              ofs: lo,
              compressed: (lf & MCLY_FLAG_ALPHA_COMPRESSED) !== 0,
              useAlpha: (lf & MCLY_FLAG_USE_ALPHA) !== 0,
            });
          }
          for (let si = 0; si < slices.length; si++) {
            const cur = slices[si]!;
            if (!cur.useAlpha) continue;
            let end = mcalBytes.byteLength;
            for (let ni = si + 1; ni < slices.length; ni++) {
              if (slices[ni]!.useAlpha) {
                end = slices[ni]!.ofs;
                break;
              }
            }
            if (cur.ofs > end || end > mcalBytes.byteLength) {
              addFinding(findings, "ADT_MCAL_BOUNDS", "error", `Invalid MCAL slice bounds in MCNK ${mcnkSeen}.`);
              continue;
            }
            const slice = mcalBytes.subarray(cur.ofs, end);
            if (cur.compressed) {
              const err = checkAlphaRle(slice);
              if (err !== null) {
                addFinding(findings, "ADT_MCAL_RLE_INVALID", "error", `MCNK ${mcnkSeen}: ${err}`);
              }
            } else if (slice.byteLength !== MCAL_PACKED_SIZE && slice.byteLength !== MCAL_DIRECT_SIZE) {
              addFinding(findings, "ADT_MCAL_SIZE", "error", `MCNK ${mcnkSeen} MCAL slice length ${slice.byteLength} invalid.`);
            } else if (
              slice.byteLength === MCAL_PACKED_SIZE &&
              (flags & MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP) === 0
            ) {
              addFinding(
                findings,
                "ADT_MCAL_PACKED_MISSING_DO_NOT_FIX_FLAG",
                "warning",
                `MCNK ${mcnkSeen} has a 2048-byte packed MCAL slice without MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP (0x8000).`,
              );
            }
          }
        }

        const expectedLiquids = liquidFlagCount(flags);
        if (expectedLiquids > 0 && mclqLayersFound !== expectedLiquids) {
          addFinding(
            findings,
            "ADT_MCLQ_COUNT_MISMATCH",
            "error",
            `MCNK ${mcnkSeen} expects ${expectedLiquids} MCLQ layer(s), found ${mclqLayersFound}.`,
          );
        } else if (expectedLiquids === 0 && mclqLayersFound > 0) {
          addFinding(
            findings,
            "ADT_MCLQ_ORPHANED",
            "warning",
            `MCNK ${mcnkSeen} has ${mclqLayersFound} orphaned MCLQ layer(s) with no liquid flags set.`,
          );
        }
      }
      mcnkSeen++;
    }

    cursor = payloadEnd;
  }

  // Verify MHDR relative offsets point to actual chunk header offsets
  if (mhdrPayloadStart !== null) {
    for (const [tag, rel] of Object.entries(mhdrOffsets)) {
      if (rel === 0) continue;
      const expectedAbs = rootOffsets.get(tag);
      const pointedAbs = mhdrPayloadStart + rel;
      if (expectedAbs === undefined || pointedAbs + 8 > b.byteLength) {
        addFinding(
          findings,
          "ADT_MHDR_POINTER_MISSING",
          "error",
          `MHDR ${tag} offset ${rel} resolves to ${pointedAbs}, which is absent or unreadable.`,
        );
      } else if (pointedAbs !== expectedAbs) {
        addFinding(
          findings,
          "ADT_MHDR_POINTER_MISMATCH",
          "error",
          `MHDR ${tag} offset ${rel} resolves to ${pointedAbs}, expected ${expectedAbs}.`,
        );
      }
    }
  } else {
    addFinding(findings, "ADT_MHDR_MISSING", "error", "Missing MHDR chunk.");
  }

  if ((counts["MVER"] ?? 0) !== 1) {
    addFinding(findings, "ADT_MVER_COUNT", "error", `Expected 1 MVER chunk, found ${counts["MVER"] ?? 0}.`);
  }
  if ((counts["MCIN"] ?? 0) !== 1) {
    addFinding(findings, "ADT_MCIN_COUNT", "error", `Expected 1 MCIN chunk, found ${counts["MCIN"] ?? 0}.`);
  }
  if (mcnkSeen !== MCNK_COUNT) {
    addFinding(findings, "ADT_MCNK_COUNT", "error", `Expected ${MCNK_COUNT} MCNK chunks, found ${mcnkSeen}.`);
  }

  const bounds: Box | null = hasBounds
    ? {
        min: [toQ(minX), toQ(minY), toQ(minZ)],
        max: [toQ(maxX), toQ(maxY), toQ(maxZ)],
      }
    : null;

  const hasErrors = findings.some((f) => f.severity === "error");

  return {
    sha256: digest,
    byteCount: b.byteLength,
    family: "adt",
    version,
    spans,
    counts,
    dependencies,
    bounds,
    findings,
    coverage: hasErrors ? "unverified" : "complete",
    header: headerObj,
    members: [],
    unnamedBlocks,
  };
}

function bytesEqual(a: Bytes, b: Bytes): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

interface ParsedMcnkContent {
  readonly areaId: number;
  readonly holes: number;
  readonly posXBits: number;
  readonly posYBits: number;
  readonly posZBits: number;
  readonly subs: ReadonlyMap<string, Bytes>;
}

function parseMcnkContentsFromBytes(b: Bytes): readonly ParsedMcnkContent[] {
  const out: ParsedMcnkContent[] = [];
  let cursor = 0;
  while (cursor + 8 <= b.byteLength) {
    const tag = readTag(b, cursor);
    const size = view(b, cursor + 4, 4).getUint32(0, true);
    const payloadStart = cursor + 8;
    const payloadEnd = payloadStart + size;
    if (payloadEnd > b.byteLength) break;
    if (tag === "MCNK" && size >= MCNK_HEADER_SIZE) {
      const payload = b.subarray(payloadStart, payloadEnd);
      const hdrDv = view(payload, 0, MCNK_HEADER_SIZE);
      const flags = hdrDv.getUint32(0x00, true);
      const sizeLiquid = hdrDv.getUint32(0x64, true);
      const subs = new Map<string, Bytes>();
      let sc = MCNK_HEADER_SIZE;
      while (sc + 8 <= payload.byteLength) {
        const subTag = readTag(payload, sc);
        const subSize = view(payload, sc + 4, 4).getUint32(0, true);
        const subStart = sc + 8;
        let physSize = subSize;
        if (subTag === "MCNR") {
          physSize =
            subSize === MCNR_DATA_SIZE && subStart + MCNR_PADDED_SIZE <= payload.byteLength
              ? MCNR_PADDED_SIZE
              : subSize;
        } else if (subTag === "MCLQ" && subSize === 0) {
          if (liquidFlagCount(flags) === 0 && (sizeLiquid === 0 || sizeLiquid === 8)) {
            physSize = 0;
          } else if (sizeLiquid > 8 && (sizeLiquid - 8) % MCLQ_LAYER_SIZE === 0) {
            physSize = sizeLiquid - 8;
          }
        }
        if (subStart + physSize > payload.byteLength) break;
        const subBytes = payload.subarray(subStart, subStart + physSize);
        if (subTag === "MCLQ") {
          const prev = subs.get("MCLQ");
          if (prev !== undefined) {
            const merged = new Uint8Array(prev.byteLength + subBytes.byteLength);
            merged.set(prev, 0);
            merged.set(subBytes, prev.byteLength);
            subs.set("MCLQ", merged);
          } else {
            subs.set("MCLQ", subBytes);
          }
        } else if (!subs.has(subTag)) {
          subs.set(subTag, subBytes);
        }
        sc = subStart + physSize;
      }
      out.push({
        areaId: hdrDv.getUint32(0x34, true),
        holes: hdrDv.getUint16(0x3c, true),
        posXBits: hdrDv.getUint32(0x68, true),
        posYBits: hdrDv.getUint32(0x6c, true),
        posZBits: hdrDv.getUint32(0x70, true),
        subs,
      });
    }
    cursor = payloadEnd;
  }
  return out;
}

export function verify(b: Bytes, expected: Model, s: Spec): Inspection {
  const result = inspect(b, s);
  const extra: Finding[] = [...result.findings];

  if (expected.family !== "adt") {
    addFinding(extra, "ADT_VERIFY_FAMILY", "error", `Expected model family "adt", got "${expected.family}".`);
  }
  if (result.version !== expected.version) {
    addFinding(
      extra,
      "ADT_VERIFY_VERSION",
      "error",
      `Decoded version "${result.version}" does not match expected "${expected.version}".`,
    );
  }

  const expectedGroups: { header: Bytes; subs: Map<string, Bytes> }[] = [];
  const byRootKey = new Map<string, { header: Bytes; subs: Map<string, Bytes> }>();
  for (const r of expected.records) {
    const slash = r.key.indexOf("/");
    if (slash === -1) {
      if (r.tag === "MCNK") {
        const grp = { header: r.payload, subs: new Map<string, Bytes>() };
        expectedGroups.push(grp);
        byRootKey.set(r.key, grp);
      }
    } else {
      const grp = byRootKey.get(r.key.slice(0, slash));
      if (grp !== undefined) {
        if (r.tag === "MCLQ") {
          const prev = grp.subs.get("MCLQ");
          if (prev !== undefined) {
            const merged = new Uint8Array(prev.byteLength + r.payload.byteLength);
            merged.set(prev, 0);
            merged.set(r.payload, prev.byteLength);
            grp.subs.set("MCLQ", merged);
          } else {
            grp.subs.set("MCLQ", r.payload);
          }
        } else if (!grp.subs.has(r.tag)) {
          grp.subs.set(r.tag, r.payload);
        }
      }
    }
  }

  const actualMcnks = result.counts["MCNK"] ?? 0;
  if (actualMcnks !== expectedGroups.length) {
    addFinding(
      extra,
      "ADT_VERIFY_MCNK_COUNT",
      "error",
      `Decoded MCNK count ${actualMcnks} does not match expected ${expectedGroups.length}.`,
    );
  } else {
    const actualContents = parseMcnkContentsFromBytes(b);
    const compareCount = Math.min(expectedGroups.length, actualContents.length);
    for (let i = 0; i < compareCount; i++) {
      const exp = expectedGroups[i]!;
      const act = actualContents[i]!;
      if (exp.header.byteLength >= MCNK_HEADER_SIZE) {
        const expDv = view(exp.header, 0, MCNK_HEADER_SIZE);
        const expArea = expDv.getUint32(0x34, true);
        if (act.areaId !== expArea) {
          addFinding(extra, "ADT_VERIFY_MCNK_AREA", "error", `MCNK ${i} areaId mismatch: expected ${expArea}, got ${act.areaId}.`);
        }
        const expHoles = expDv.getUint16(0x3c, true);
        if (act.holes !== expHoles) {
          addFinding(extra, "ADT_VERIFY_MCNK_HOLES", "error", `MCNK ${i} holes mismatch: expected ${expHoles}, got ${act.holes}.`);
        }
        if (
          act.posXBits !== expDv.getUint32(0x68, true) ||
          act.posYBits !== expDv.getUint32(0x6c, true) ||
          act.posZBits !== expDv.getUint32(0x70, true)
        ) {
          addFinding(extra, "ADT_VERIFY_MCNK_POS", "error", `MCNK ${i} world position mismatch.`);
        }
      }

      const subChecks: readonly [string, string][] = [
        ["MCVT", "ADT_VERIFY_MCVT_MISMATCH"],
        ["MCLY", "ADT_VERIFY_MCLY_MISMATCH"],
        ["MCAL", "ADT_VERIFY_MCAL_MISMATCH"],
        ["MCLQ", "ADT_VERIFY_MCLQ_MISMATCH"],
      ];
      for (const [tag, code] of subChecks) {
        const expSub = exp.subs.get(tag);
        const actSub = act.subs.get(tag);
        if (expSub === undefined && actSub === undefined) continue;
        if (expSub === undefined || actSub === undefined || !bytesEqual(expSub, actSub)) {
          addFinding(extra, code, "error", `MCNK ${i} ${tag} payload mismatch.`);
        }
      }

      // Compare MCNR normal data (first 435 bytes; ignore 13-byte padding if present)
      const expMcnr = exp.subs.get("MCNR");
      const actMcnr = act.subs.get("MCNR");
      if (expMcnr !== undefined || actMcnr !== undefined) {
        if (
          expMcnr === undefined ||
          actMcnr === undefined ||
          expMcnr.byteLength < MCNR_DATA_SIZE ||
          actMcnr.byteLength < MCNR_DATA_SIZE ||
          !bytesEqual(expMcnr.subarray(0, MCNR_DATA_SIZE), actMcnr.subarray(0, MCNR_DATA_SIZE))
        ) {
          addFinding(extra, "ADT_VERIFY_MCNR_MISMATCH", "error", `MCNK ${i} MCNR normal data mismatch.`);
        }
      }
    }
  }

  // Compare texture/model dependency sets
  const expectedDeps = new Set<string>(expected.dependencies);
  const actualDeps = new Set<string>(result.dependencies);
  for (const dep of expectedDeps) {
    if (!actualDeps.has(dep)) {
      addFinding(extra, "ADT_VERIFY_MISSING_DEP", "error", `Missing expected dependency "${dep}".`);
    }
  }
  for (const dep of actualDeps) {
    if (!expectedDeps.has(dep)) {
      addFinding(extra, "ADT_VERIFY_EXTRA_DEP", "error", `Unexpected dependency "${dep}".`);
    }
  }

  const hasErrors = extra.some((f) => f.severity === "error");
  return {
    ...result,
    findings: extra,
    coverage: hasErrors ? "unverified" : "complete",
  };
}
