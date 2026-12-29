import { checkedSize, view } from "../../core/binary.ts";
import { sha256 } from "../../core/hash.ts";
import type {
  Bytes,
  Finding,
  Inspection,
  J,
  Length,
  Model,
  Offset,
  Span,
  Spec,
} from "../../core/types.ts";

const HEADER_BYTES = 20;
const WDBC_MAGIC = "WDBC";
const WORD_BYTES = 4;

type FieldKind = "u32" | "i32" | "f32" | "string";

type FieldSpec = {
  readonly index: number;
  readonly name: string;
  readonly kind: FieldKind;
};

type IndependentTable = {
  readonly name: string;
  readonly fields: readonly FieldSpec[];
  readonly recordSize: number;
};

const LOCALE_SUFFIXES = [
  "enUS",
  "koKR",
  "frFR",
  "deDE",
  "zhCN",
  "zhTW",
  "esES",
  "esMX",
] as const;

function locFields(start: number, prefix: string): FieldSpec[] {
  const out: FieldSpec[] = [];
  for (let i = 0; i < LOCALE_SUFFIXES.length; i++) {
    out.push({ index: start + i, name: `${prefix}_${LOCALE_SUFFIXES[i]}`, kind: "string" });
  }
  out.push({ index: start + 8, name: `${prefix}_flags`, kind: "u32" });
  return out;
}

function defineTable(name: string, fields: readonly FieldSpec[]): IndependentTable {
  return { name, fields, recordSize: fields.length * WORD_BYTES };
}

const INDEPENDENT_TABLES: ReadonlyMap<string, IndependentTable> = new Map([
  [
    "map",
    defineTable("Map", [
      { index: 0, name: "ID", kind: "u32" },
      { index: 1, name: "Directory", kind: "string" },
      { index: 2, name: "InstanceType", kind: "u32" },
      { index: 3, name: "PVP", kind: "u32" },
      ...locFields(4, "MapName"),
      { index: 13, name: "MinLevel", kind: "i32" },
      { index: 14, name: "MaxLevel", kind: "i32" },
      { index: 15, name: "MaxPlayers", kind: "i32" },
      { index: 16, name: "Unknown16", kind: "i32" },
      { index: 17, name: "Unknown17", kind: "i32" },
      { index: 18, name: "Unknown18", kind: "i32" },
      { index: 19, name: "AreaTableID", kind: "u32" },
      ...locFields(20, "MapDescription0"),
      ...locFields(29, "MapDescription1"),
      { index: 38, name: "LoadingScreenID", kind: "u32" },
      { index: 39, name: "RaidOffset", kind: "i32" },
      { index: 40, name: "Unknown40", kind: "i32" },
      { index: 41, name: "Unknown41", kind: "i32" },
    ]),
  ],
  [
    "areatable",
    defineTable("AreaTable", [
      { index: 0, name: "ID", kind: "u32" },
      { index: 1, name: "ContinentID", kind: "u32" },
      { index: 2, name: "ParentAreaID", kind: "u32" },
      { index: 3, name: "AreaBit", kind: "i32" },
      { index: 4, name: "Flags", kind: "u32" },
      { index: 5, name: "SoundProviderPref", kind: "u32" },
      { index: 6, name: "SoundProviderPrefUnderwater", kind: "u32" },
      { index: 7, name: "AmbienceID", kind: "u32" },
      { index: 8, name: "ZoneMusic", kind: "u32" },
      { index: 9, name: "IntroSound", kind: "u32" },
      { index: 10, name: "ExplorationLevel", kind: "i32" },
      ...locFields(11, "AreaName"),
      { index: 20, name: "FactionGroupMask", kind: "u32" },
      { index: 21, name: "LiquidTypeID", kind: "u32" },
      { index: 22, name: "MinElevation", kind: "i32" },
      { index: 23, name: "AmbientMultiplier", kind: "f32" },
      { index: 24, name: "LightID", kind: "u32" },
    ]),
  ],
  [
    "loadingscreens",
    defineTable("LoadingScreens", [
      { index: 0, name: "ID", kind: "u32" },
      { index: 1, name: "Name", kind: "string" },
      { index: 2, name: "FileName", kind: "string" },
    ]),
  ],
  [
    "light",
    defineTable("Light", [
      { index: 0, name: "ID", kind: "u32" },
      { index: 1, name: "ContinentID", kind: "u32" },
      { index: 2, name: "X", kind: "f32" },
      { index: 3, name: "Y", kind: "f32" },
      { index: 4, name: "Z", kind: "f32" },
      { index: 5, name: "FalloffStart", kind: "f32" },
      { index: 6, name: "FalloffEnd", kind: "f32" },
      { index: 7, name: "LightParamsID0", kind: "u32" },
      { index: 8, name: "LightParamsID1", kind: "u32" },
      { index: 9, name: "LightParamsID2", kind: "u32" },
      { index: 10, name: "LightParamsID3", kind: "u32" },
      { index: 11, name: "LightParamsID4", kind: "u32" },
    ]),
  ],
  [
    "lightparams",
    defineTable("LightParams", [
      { index: 0, name: "ID", kind: "u32" },
      { index: 1, name: "HighlightSky", kind: "u32" },
      { index: 2, name: "LightSkyboxID", kind: "u32" },
      { index: 3, name: "Glow", kind: "f32" },
      { index: 4, name: "WaterShallowAlpha", kind: "f32" },
      { index: 5, name: "WaterDeepAlpha", kind: "f32" },
      { index: 6, name: "OceanShallowAlpha", kind: "f32" },
      { index: 7, name: "OceanDeepAlpha", kind: "f32" },
      { index: 8, name: "Flags", kind: "u32" },
    ]),
  ],
  [
    "lightintband",
    defineTable("LightIntBand", [
      { index: 0, name: "ID", kind: "u32" },
      { index: 1, name: "Num", kind: "i32" },
      ...Array.from({ length: 16 }, (_, i): FieldSpec => ({
        index: 2 + i,
        name: `Time${i}`,
        kind: "i32",
      })),
      ...Array.from({ length: 16 }, (_, i): FieldSpec => ({
        index: 18 + i,
        name: `Data${i}`,
        kind: "i32",
      })),
    ]),
  ],
]);

const decoder = new TextDecoder("utf-8", { fatal: true });

function canonicalTableKey(raw: string | null): string | null {
  if (!raw) return null;
  const base = raw.replace(/^.*[\\/]/, "");
  return base.toLowerCase().endsWith(".dbc")
    ? base.slice(0, -4).toLowerCase()
    : base.toLowerCase();
}

function readCString(
  b: Bytes,
  strStart: number,
  strSize: number,
  relOffset: number,
): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly code: string; readonly message: string } {
  if (relOffset >= strSize) {
    return {
      ok: false,
      code: "DBC_STRING_OFFSET_OOB",
      message: `String offset ${relOffset} out of bounds for string block size ${strSize}.`,
    };
  }
  const absStart = strStart + relOffset;
  const absEnd = strStart + strSize;
  let nul = -1;
  for (let i = absStart; i < absEnd; i++) {
    if (b[i] === 0) {
      nul = i;
      break;
    }
  }
  if (nul === -1) {
    return {
      ok: false,
      code: "DBC_STRING_UNTERMINATED",
      message: `String at offset ${relOffset} lacks NUL terminator within string block.`,
    };
  }
  try {
    return { ok: true, value: decoder.decode(b.subarray(absStart, nul)) };
  } catch {
    return {
      ok: false,
      code: "DBC_INVALID_UTF8",
      message: `String at offset ${relOffset} is not valid UTF-8.`,
    };
  }
}

export function inspect(b: Bytes, s: Spec): Inspection {
  const digest = sha256(b);
  const findings: Finding[] = [];
  const cap = s.ctx.limits.memberBytes;
  if (b.byteLength > cap) {
    findings.push({
      code: "DBC_SIZE_LIMIT",
      severity: "error",
      phase: "verify",
      message: `WDBC byte length ${b.byteLength} exceeds memberBytes limit ${cap}.`,
    });
    return {
      sha256: digest,
      byteCount: b.byteLength,
      family: "dbc",
      version: "unknown",
      spans: [{ tag: "WDBC", start: 0 as Offset, size: b.byteLength as Length, parent: null }],
      counts: {},
      dependencies: [],
      bounds: null,
      findings,
      coverage: "unverified",
      header: null,
      members: [],
      unnamedBlocks: [],
    };
  }

  if (b.byteLength < HEADER_BYTES) {
    findings.push({
      code: "DBC_HEADER_TRUNCATED",
      severity: "error",
      phase: "verify",
      message: `WDBC header truncated: expected at least ${HEADER_BYTES} bytes, got ${b.byteLength}.`,
    });
    return {
      sha256: digest,
      byteCount: b.byteLength,
      family: "dbc",
      version: "unknown",
      spans: [{ tag: "WDBC", start: 0 as Offset, size: b.byteLength as Length, parent: null }],
      counts: {},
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
  if (magic !== WDBC_MAGIC) {
    findings.push({
      code: "DBC_BAD_MAGIC",
      severity: "error",
      phase: "verify",
      message: `Expected WDBC magic, got ${JSON.stringify(magic)}.`,
    });
    return {
      sha256: digest,
      byteCount: b.byteLength,
      family: "dbc",
      version: magic,
      spans: [{ tag: "header", start: 0 as Offset, size: HEADER_BYTES as Length, parent: null }],
      counts: {},
      dependencies: [],
      bounds: null,
      findings,
      coverage: "unverified",
      header: { magic },
      members: [],
      unnamedBlocks: [],
    };
  }

  const hdv = view(b, 0, HEADER_BYTES);
  const recordCount = hdv.getUint32(4, true);
  const fieldCount = hdv.getUint32(8, true);
  const recordSize = hdv.getUint32(12, true);
  const stringBlockSize = hdv.getUint32(16, true);
  const headerObj: J = {
    magic,
    recordCount,
    fieldCount,
    recordSize,
    stringBlockSize,
  };

  let recordsBytes = 0;
  try {
    recordsBytes = checkedSize(recordCount, recordSize, cap);
  } catch {
    findings.push({
      code: "TARGET_DBC_ROW_COUNT_INVALID",
      severity: "error",
      phase: "verify",
      message: "WDBC recordCount * recordSize overflows or exceeds limit.",
    });
    return {
      sha256: digest,
      byteCount: b.byteLength,
      family: "dbc",
      version: magic,
      spans: [{ tag: "header", start: 0 as Offset, size: HEADER_BYTES as Length, parent: null }],
      counts: { records: recordCount, fields: fieldCount },
      dependencies: [],
      bounds: null,
      findings,
      coverage: "unverified",
      header: headerObj,
      members: [],
      unnamedBlocks: [],
    };
  }

  const expectedTotal = BigInt(HEADER_BYTES) + BigInt(recordsBytes) + BigInt(stringBlockSize);
  if (expectedTotal !== BigInt(b.byteLength)) {
    findings.push({
      code: "TARGET_DBC_ROW_COUNT_INVALID",
      severity: "error",
      phase: "verify",
      message: `WDBC byte length mismatch: expected ${expectedTotal.toString()}, got ${b.byteLength}.`,
    });
  }

  const strStart = HEADER_BYTES + recordsBytes;
  if (stringBlockSize < 1) {
    findings.push({
      code: "DBC_EMPTY_STRING_BLOCK",
      severity: "error",
      phase: "verify",
      message: "WDBC string block must have at least 1 byte (leading NUL).",
    });
  } else if (strStart < b.byteLength && b[strStart] !== 0) {
    findings.push({
      code: "DBC_STRING_OFFSET_ZERO_NONEMPTY",
      severity: "error",
      phase: "verify",
      message: "WDBC string block byte 0 must be 0x00.",
    });
  }

  const spans: Span[] = [
    { tag: "WDBC", start: 0 as Offset, size: b.byteLength as Length, parent: null },
    { tag: "header", start: 0 as Offset, size: HEADER_BYTES as Length, parent: 0 },
    { tag: "records", start: HEADER_BYTES as Offset, size: recordsBytes as Length, parent: 0 },
    { tag: "string_block", start: strStart as Offset, size: stringBlockSize as Length, parent: 0 },
  ];

  const key = canonicalTableKey(s.table);
  const tableDef = key ? INDEPENDENT_TABLES.get(key) : undefined;
  let coverage: "complete" | "unverified" = "unverified";

  if (tableDef) {
    if (fieldCount !== tableDef.fields.length || recordSize !== tableDef.recordSize) {
      findings.push({
        code: "DBC_LAYOUT_MISMATCH",
        severity: "error",
        phase: "verify",
        message: `Table ${tableDef.name} expects ${tableDef.fields.length} fields / ${tableDef.recordSize} bytes, got ${fieldCount} / ${recordSize}.`,
      });
    } else if (expectedTotal === BigInt(b.byteLength) && stringBlockSize >= 1) {
      coverage = "complete";
      const ids = new Set<number>();
      const parents = new Map<number, number>();
      const uniqueStrings = new Set<number>();

      for (let r = 0; r < recordCount; r++) {
        const dv = view(b, HEADER_BYTES + r * recordSize, recordSize);
        const id = dv.getUint32(0, true);
        if (ids.has(id)) {
          findings.push({
            code: "DBC_DUPLICATE_ID",
            severity: "error",
            phase: "verify",
            message: `Duplicate ${tableDef.name} ID ${id} at row ${r}.`,
            objectId: String(id),
          });
        } else {
          ids.add(id);
        }

        for (const f of tableDef.fields) {
          const off = f.index * WORD_BYTES;
          if (f.kind === "string") {
            const strOff = dv.getUint32(off, true);
            if (!uniqueStrings.has(strOff)) {
              uniqueStrings.add(strOff);
              const res = readCString(b, strStart, stringBlockSize, strOff);
              if (!res.ok) {
                findings.push({
                  code: res.code,
                  severity: "error",
                  phase: "verify",
                  message: res.message,
                  instancePath: `/records/${r}/${f.name}`,
                });
              }
            }
          } else if (f.kind === "f32") {
            const fv = dv.getFloat32(off, true);
            if (!Number.isFinite(fv)) {
              findings.push({
                code: "DBC_NONFINITE_FLOAT",
                severity: "error",
                phase: "verify",
                message: `Non-finite float in row ${r} column ${f.name}.`,
                instancePath: `/records/${r}/${f.name}`,
              });
            }
          }
        }

        if (tableDef.name === "AreaTable") {
          parents.set(id, dv.getUint32(2 * WORD_BYTES, true));
        }

        if (tableDef.name === "LightIntBand") {
          const count = dv.getInt32(WORD_BYTES, true);
          if (count < 0 || count > 16) {
            findings.push({
              code: "DBC_BAND_COUNT_INVALID",
              severity: "error",
              phase: "verify",
              message: `LightIntBand row ${r} count ${count} outside 0..16.`,
              instancePath: `/records/${r}/Num`,
            });
          } else {
            let prev: number | null = null;
            for (let t = 0; t < count; t++) {
              const cur = dv.getInt32((2 + t) * WORD_BYTES, true);
              if (prev !== null && cur <= prev) {
                findings.push({
                  code: "DBC_BAND_TIME_ORDER",
                  severity: "error",
                  phase: "verify",
                  message: `LightIntBand row ${r} times not strictly ascending at Time${t}.`,
                  instancePath: `/records/${r}/Time${t}`,
                });
              }
              prev = cur;
            }
          }
        }
      }

      if (tableDef.name === "AreaTable") {
        for (const [id, parentId] of parents.entries()) {
          if (parentId === 0) continue;
          if (!ids.has(parentId)) {
            findings.push({
              code: "DBC_MISSING_FK",
              severity: "error",
              phase: "verify",
              message: `AreaTable ${id} references missing ParentAreaID ${parentId}.`,
              objectId: String(id),
            });
            continue;
          }
          const visited = new Set<number>([id]);
          let cur = parentId;
          while (cur !== 0) {
            if (visited.has(cur)) {
              findings.push({
                code: "DBC_PARENT_CYCLE",
                severity: "error",
                phase: "verify",
                message: `AreaTable parent cycle at ID ${id} -> ${cur}.`,
                objectId: String(id),
              });
              break;
            }
            visited.add(cur);
            const next = parents.get(cur);
            if (next === undefined) break;
            cur = next;
          }
        }
      }
    }
  }

  return {
    sha256: digest,
    byteCount: b.byteLength,
    family: "dbc",
    version: magic,
    spans,
    counts: {
      records: recordCount,
      fields: fieldCount,
      stringBlockBytes: stringBlockSize,
    },
    dependencies: [],
    bounds: null,
    findings,
    coverage,
    header: headerObj,
    members: [],
    unnamedBlocks: [],
  };
}

export function verify(b: Bytes, expected: Model, s: Spec): Inspection {
  const base = inspect(b, s);
  const findings: Finding[] = [...base.findings];

  const key = canonicalTableKey(s.table);
  const tableDef = key ? INDEPENDENT_TABLES.get(key) : undefined;
  if (!tableDef || base.coverage !== "complete") {
    return {
      ...base,
      findings,
      coverage: "unverified",
    };
  }

  const hdv = view(b, 0, HEADER_BYTES);
  const recordCount = hdv.getUint32(4, true);
  const recordSize = hdv.getUint32(12, true);
  const stringBlockSize = hdv.getUint32(16, true);
  const strStart = HEADER_BYTES + recordCount * recordSize;

  if (recordCount !== expected.records.length) {
    findings.push({
      code: "DBC_VERIFY_ROW_COUNT_MISMATCH",
      severity: "error",
      phase: "verify",
      message: `Expected ${expected.records.length} rows, decoded ${recordCount}.`,
    });
    const hasErrors = findings.some((f) => f.severity === "error");
    return { ...base, findings, coverage: hasErrors ? "unverified" : "complete" };
  }

  for (let r = 0; r < recordCount; r++) {
    const exp = expected.records[r]!;
    const rowStart = HEADER_BYTES + r * recordSize;
    const dv = view(b, rowStart, recordSize);
    const hasExpPayload = exp.payload.byteLength === recordSize;
    const expDv = hasExpPayload ? view(exp.payload, 0, recordSize) : null;

    for (const f of tableDef.fields) {
      const off = f.index * WORD_BYTES;
      if (f.kind === "string") {
        const strOff = dv.getUint32(off, true);
        const decoded = readCString(b, strStart, stringBlockSize, strOff);
        const expVal = typeof exp.fields[f.name] === "string" ? exp.fields[f.name] : "";
        if (!decoded.ok || decoded.value !== expVal) {
          findings.push({
            code: "DBC_VERIFY_VALUE_MISMATCH",
            severity: "error",
            phase: "verify",
            message: `Row ${r} column ${f.name} string mismatch: expected ${JSON.stringify(expVal)}, got ${decoded.ok ? JSON.stringify(decoded.value) : "<invalid>"}.`,
            instancePath: `/records/${r}/${f.name}`,
          });
        }
      } else if (expDv !== null) {
        const actualBits = dv.getUint32(off, true);
        const expectedBits = expDv.getUint32(off, true);
        if (actualBits !== expectedBits) {
          findings.push({
            code: "DBC_VERIFY_BITS_MISMATCH",
            severity: "error",
            phase: "verify",
            message: `Row ${r} column ${f.name} bit pattern mismatch: expected 0x${expectedBits.toString(16)}, got 0x${actualBits.toString(16)}.`,
            instancePath: `/records/${r}/${f.name}`,
          });
        }
      } else {
        const expRaw = exp.fields[f.name];
        const expNum = typeof expRaw === "number" ? expRaw : 0;
        if (f.kind === "u32") {
          const act = dv.getUint32(off, true);
          if (act !== (expNum >>> 0)) {
            findings.push({
              code: "DBC_VERIFY_VALUE_MISMATCH",
              severity: "error",
              phase: "verify",
              message: `Row ${r} column ${f.name} u32 mismatch: expected ${expNum >>> 0}, got ${act}.`,
              instancePath: `/records/${r}/${f.name}`,
            });
          }
        } else if (f.kind === "i32") {
          const act = dv.getInt32(off, true);
          if (act !== (expNum | 0)) {
            findings.push({
              code: "DBC_VERIFY_VALUE_MISMATCH",
              severity: "error",
              phase: "verify",
              message: `Row ${r} column ${f.name} i32 mismatch: expected ${expNum | 0}, got ${act}.`,
              instancePath: `/records/${r}/${f.name}`,
            });
          }
        } else if (f.kind === "f32") {
          const scratch = new ArrayBuffer(4);
          const sdv = new DataView(scratch);
          sdv.setFloat32(0, expNum, true);
          const expBits = sdv.getUint32(0, true);
          const actBits = dv.getUint32(off, true);
          if (actBits !== expBits) {
            findings.push({
              code: "DBC_VERIFY_BITS_MISMATCH",
              severity: "error",
              phase: "verify",
              message: `Row ${r} column ${f.name} f32 bit mismatch: expected 0x${expBits.toString(16)}, got 0x${actBits.toString(16)}.`,
              instancePath: `/records/${r}/${f.name}`,
            });
          }
        }
      }
    }
  }

  const hasErrors = findings.some((f) => f.severity === "error");
  return { ...base, findings, coverage: hasErrors ? "unverified" : "complete" };
}
