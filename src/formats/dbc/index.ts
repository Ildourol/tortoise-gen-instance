import { checkedSize, view } from "../../core/binary.ts";
import { HmdError } from "../../core/errors.ts";
import type {
  Bytes,
  Edit,
  Finding,
  J,
  Layout,
  Length,
  Model,
  Offset,
  RecordData,
  Scene,
  Span,
  Spec,
} from "../../core/types.ts";

const HEADER_SIZE = 20;
const MAGIC_WDBC = "WDBC";
const FIELD_SIZE = 4;

type ColKind = "u32" | "i32" | "f32" | "string";

type ColDef = {
  readonly index: number;
  readonly name: string;
  readonly kind: ColKind;
};

type TableDef = {
  readonly table: string;
  readonly fieldCount: number;
  readonly recordSize: number;
  readonly columns: readonly ColDef[];
  readonly idColumn: string;
  readonly stringIndices: readonly number[];
  readonly floatIndices: readonly number[];
};

const LOCALES = [
  "enUS",
  "koKR",
  "frFR",
  "deDE",
  "zhCN",
  "zhTW",
  "esES",
  "esMX",
] as const;

function makeLoc(startIndex: number, prefix: string): ColDef[] {
  const cols: ColDef[] = [];
  for (let i = 0; i < LOCALES.length; i++) {
    cols.push({
      index: startIndex + i,
      name: `${prefix}_${LOCALES[i]}`,
      kind: "string",
    });
  }
  cols.push({
    index: startIndex + 8,
    name: `${prefix}_flags`,
    kind: "u32",
  });
  return cols;
}

function makeTable(table: string, columns: readonly ColDef[]): TableDef {
  for (let i = 0; i < columns.length; i++) {
    if (columns[i]!.index !== i) {
      throw new Error(`Descriptor ${table} column index mismatch at ${i}`);
    }
  }
  const stringIndices: number[] = [];
  const floatIndices: number[] = [];
  for (const col of columns) {
    if (col.kind === "string") stringIndices.push(col.index);
    if (col.kind === "f32") floatIndices.push(col.index);
  }
  return {
    table,
    fieldCount: columns.length,
    recordSize: columns.length * FIELD_SIZE,
    columns,
    idColumn: columns[0]!.name,
    stringIndices,
    floatIndices,
  };
}

const TABLE_MAP = makeTable("Map", [
  { index: 0, name: "ID", kind: "u32" },
  { index: 1, name: "Directory", kind: "string" },
  { index: 2, name: "InstanceType", kind: "u32" },
  { index: 3, name: "PVP", kind: "u32" },
  ...makeLoc(4, "MapName"),
  { index: 13, name: "MinLevel", kind: "i32" },
  { index: 14, name: "MaxLevel", kind: "i32" },
  { index: 15, name: "MaxPlayers", kind: "i32" },
  { index: 16, name: "Unknown16", kind: "i32" },
  { index: 17, name: "Unknown17", kind: "i32" },
  { index: 18, name: "Unknown18", kind: "i32" },
  { index: 19, name: "AreaTableID", kind: "u32" },
  ...makeLoc(20, "MapDescription0"),
  ...makeLoc(29, "MapDescription1"),
  { index: 38, name: "LoadingScreenID", kind: "u32" },
  { index: 39, name: "RaidOffset", kind: "i32" },
  { index: 40, name: "Unknown40", kind: "i32" },
  { index: 41, name: "Unknown41", kind: "i32" },
]);

const TABLE_AREA = makeTable("AreaTable", [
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
  ...makeLoc(11, "AreaName"),
  { index: 20, name: "FactionGroupMask", kind: "u32" },
  // NOTE: WoWDBDefs vs wow_dbc disagree on AreaTable build-5875 field indices 21..24
  // (LiquidTypeID/MinElevation/AmbientMultiplier/LightID). Treat as provisional until
  // verified against a real target build-7272 DBC capture.
  { index: 21, name: "LiquidTypeID", kind: "u32" },
  { index: 22, name: "MinElevation", kind: "i32" },
  { index: 23, name: "AmbientMultiplier", kind: "f32" },
  { index: 24, name: "LightID", kind: "u32" },
]);

const TABLE_LOADING_SCREENS = makeTable("LoadingScreens", [
  { index: 0, name: "ID", kind: "u32" },
  { index: 1, name: "Name", kind: "string" },
  { index: 2, name: "FileName", kind: "string" },
]);

const TABLE_LIGHT = makeTable("Light", [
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
]);

const TABLE_LIGHT_PARAMS = makeTable("LightParams", [
  { index: 0, name: "ID", kind: "u32" },
  { index: 1, name: "HighlightSky", kind: "u32" },
  { index: 2, name: "LightSkyboxID", kind: "u32" },
  { index: 3, name: "Glow", kind: "f32" },
  { index: 4, name: "WaterShallowAlpha", kind: "f32" },
  { index: 5, name: "WaterDeepAlpha", kind: "f32" },
  { index: 6, name: "OceanShallowAlpha", kind: "f32" },
  { index: 7, name: "OceanDeepAlpha", kind: "f32" },
  { index: 8, name: "Flags", kind: "u32" },
]);

const TABLE_LIGHT_INT_BAND = makeTable("LightIntBand", [
  { index: 0, name: "ID", kind: "u32" },
  { index: 1, name: "Num", kind: "i32" },
  ...Array.from({ length: 16 }, (_, i): ColDef => ({
    index: 2 + i,
    name: `Time${i}`,
    kind: "i32",
  })),
  ...Array.from({ length: 16 }, (_, i): ColDef => ({
    index: 18 + i,
    name: `Data${i}`,
    kind: "i32",
  })),
]);

const TABLES: ReadonlyMap<string, TableDef> = new Map([
  ["map", TABLE_MAP],
  ["areatable", TABLE_AREA],
  ["loadingscreens", TABLE_LOADING_SCREENS],
  ["light", TABLE_LIGHT],
  ["lightparams", TABLE_LIGHT_PARAMS],
  ["lightintband", TABLE_LIGHT_INT_BAND],
]);

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function normalizeTableName(raw: string): string {
  const base = raw.replace(/^.*[\\/]/, "");
  return base.toLowerCase().endsWith(".dbc")
    ? base.slice(0, -4).toLowerCase()
    : base.toLowerCase();
}

function resolveTable(table: string | null, s: Spec): TableDef {
  if (table === null || table.trim() === "") {
    throw new HmdError({
      exit: 2,
      code: "DBC_TABLE_REQUIRED",
      stage: "dbc",
      message: "DBC table name is required in spec.table.",
      path: null,
      span: null,
      profile: s.ctx.profile.profileId as Spec["ctx"]["profile"]["profileId"] & { readonly __brand: "profile" },
      expected: [...TABLES.values()].map((t) => t.table),
      observed: table,
      retryable: false,
    });
  }
  const key = normalizeTableName(table);
  const def = TABLES.get(key);
  if (!def) {
    throw new HmdError({
      exit: 2,
      code: "DBC_UNKNOWN_TABLE",
      stage: "dbc",
      message: `Unsupported or unverified WDBC table descriptor: ${table}`,
      path: table,
      span: null,
      profile: s.ctx.profile.profileId as Spec["ctx"]["profile"]["profileId"] & { readonly __brand: "profile" },
      expected: [...TABLES.values()].map((t) => t.table),
      observed: table,
      retryable: false,
    });
  }
  return def;
}

function compareUtf8Bytes(a: Bytes, b: Bytes): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const diff = a[i]! - b[i]!;
    if (diff !== 0) return diff;
  }
  return a.length - b.length;
}

type ParsedHeader = {
  readonly recordCount: number;
  readonly fieldCount: number;
  readonly recordSize: number;
  readonly stringBlockSize: number;
  readonly stringStart: number;
};

function parseHeader(b: Bytes, table: string | null, s: Spec): ParsedHeader {
  const cap = s.ctx.limits.memberBytes;
  if (b.byteLength > cap) {
    throw new HmdError({
      exit: 6,
      code: "DBC_SIZE_LIMIT",
      stage: "dbc",
      message: "WDBC file exceeds memberBytes limit.",
      path: table,
      span: null,
      profile: s.ctx.profile.profileId as never,
      expected: { max: cap },
      observed: { byteLength: b.byteLength },
      retryable: false,
    });
  }
  if (b.byteLength < HEADER_SIZE) {
    throw new HmdError({
      exit: 2,
      code: "DBC_HEADER_TRUNCATED",
      stage: "dbc",
      message: "WDBC buffer is shorter than 20-byte header.",
      path: table,
      span: { tag: "header", start: 0 as Offset, size: b.byteLength as Length, parent: null },
      profile: s.ctx.profile.profileId as never,
      expected: { minBytes: HEADER_SIZE },
      observed: { byteLength: b.byteLength },
      retryable: false,
    });
  }
  const magic = String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!);
  if (magic !== MAGIC_WDBC) {
    throw new HmdError({
      exit: 2,
      code: "DBC_BAD_MAGIC",
      stage: "dbc",
      message: "Invalid WDBC magic bytes.",
      path: table,
      span: { tag: "header", start: 0 as Offset, size: 4 as Length, parent: null },
      profile: s.ctx.profile.profileId as never,
      expected: MAGIC_WDBC,
      observed: magic,
      retryable: false,
    });
  }
  const dv = view(b, 0, HEADER_SIZE);
  const recordCount = dv.getUint32(4, true);
  const fieldCount = dv.getUint32(8, true);
  const recordSize = dv.getUint32(12, true);
  const stringBlockSize = dv.getUint32(16, true);

  const recordsBytes = checkedSize(recordCount, recordSize, cap);
  const expectedSize = BigInt(HEADER_SIZE) + BigInt(recordsBytes) + BigInt(stringBlockSize);
  if (expectedSize !== BigInt(b.byteLength)) {
    throw new HmdError({
      exit: 2,
      code: "TARGET_DBC_ROW_COUNT_INVALID",
      stage: "dbc",
      message: "WDBC file length does not match header (20 + recordCount * recordSize + stringBlockSize).",
      path: table,
      span: { tag: "header", start: 0 as Offset, size: HEADER_SIZE as Length, parent: null },
      profile: s.ctx.profile.profileId as never,
      expected: expectedSize.toString(),
      observed: b.byteLength,
      retryable: false,
    });
  }

  if (stringBlockSize < 1) {
    throw new HmdError({
      exit: 2,
      code: "DBC_EMPTY_STRING_BLOCK",
      stage: "dbc",
      message: "WDBC string block must contain at least the leading NUL byte at offset 0.",
      path: table,
      span: {
        tag: "string_block",
        start: (HEADER_SIZE + recordsBytes) as Offset,
        size: stringBlockSize as Length,
        parent: null,
      },
      profile: s.ctx.profile.profileId as never,
      expected: { minBytes: 1 },
      observed: { stringBlockSize },
      retryable: false,
    });
  }

  const stringStart = HEADER_SIZE + recordsBytes;
  if (b[stringStart] !== 0) {
    throw new HmdError({
      exit: 2,
      code: "DBC_STRING_OFFSET_ZERO_NONEMPTY",
      stage: "dbc",
      message: "WDBC string block offset 0 must be a NUL byte.",
      path: table,
      span: {
        tag: "string_block",
        start: stringStart as Offset,
        size: stringBlockSize as Length,
        parent: null,
      },
      profile: s.ctx.profile.profileId as never,
      expected: 0,
      observed: b[stringStart] ?? null,
      retryable: false,
    });
  }

  return { recordCount, fieldCount, recordSize, stringBlockSize, stringStart };
}

function decodeStringAt(
  b: Bytes,
  stringStart: number,
  stringBlockSize: number,
  offset: number,
  table: string,
  rowIndex: number,
  colName: string,
  s: Spec,
): string {
  if (offset >= stringBlockSize) {
    throw new HmdError({
      exit: 2,
      code: "DBC_STRING_OFFSET_OOB",
      stage: "dbc",
      message: `String offset ${offset} in ${table} row ${rowIndex} (${colName}) exceeds string block size ${stringBlockSize}.`,
      path: table,
      span: {
        tag: "string_block",
        start: stringStart as Offset,
        size: stringBlockSize as Length,
        parent: null,
      },
      profile: s.ctx.profile.profileId as never,
      expected: { maxExclusive: stringBlockSize },
      observed: offset,
      retryable: false,
    });
  }
  const absStart = stringStart + offset;
  const absEnd = stringStart + stringBlockSize;
  let nulPos = -1;
  for (let i = absStart; i < absEnd; i++) {
    if (b[i] === 0) {
      nulPos = i;
      break;
    }
  }
  if (nulPos === -1) {
    throw new HmdError({
      exit: 2,
      code: "DBC_STRING_UNTERMINATED",
      stage: "dbc",
      message: `String at offset ${offset} in ${table} row ${rowIndex} (${colName}) is not NUL-terminated.`,
      path: table,
      span: {
        tag: "string_block",
        start: absStart as Offset,
        size: (absEnd - absStart) as Length,
        parent: null,
      },
      profile: s.ctx.profile.profileId as never,
      expected: "NUL terminator within string block",
      observed: offset,
      retryable: false,
    });
  }
  const slice = b.subarray(absStart, nulPos);
  try {
    return utf8Decoder.decode(slice);
  } catch {
    throw new HmdError({
      exit: 2,
      code: "DBC_INVALID_UTF8",
      stage: "dbc",
      message: `String at offset ${offset} in ${table} row ${rowIndex} (${colName}) is not valid UTF-8.`,
      path: table,
      span: {
        tag: "string_block",
        start: absStart as Offset,
        size: slice.byteLength as Length,
        parent: null,
      },
      profile: s.ctx.profile.profileId as never,
      expected: "valid UTF-8",
      observed: offset,
      retryable: false,
    });
  }
}

function makeSpans(byteLength: number, recordCount: number, recordSize: number, stringBlockSize: number): Span[] {
  const recordsSize = recordCount * recordSize;
  return [
    { tag: "WDBC", start: 0 as Offset, size: byteLength as Length, parent: null },
    { tag: "header", start: 0 as Offset, size: HEADER_SIZE as Length, parent: 0 },
    { tag: "records", start: HEADER_SIZE as Offset, size: recordsSize as Length, parent: 0 },
    {
      tag: "string_block",
      start: (HEADER_SIZE + recordsSize) as Offset,
      size: stringBlockSize as Length,
      parent: 0,
    },
  ];
}

function readIdsFromSibling(bytes: Bytes, table: string, s: Spec): Set<number> {
  const ids = new Set<number>();
  try {
    const def = resolveTable(table, s);
    const header = parseHeader(bytes, def.table, s);
    if (header.fieldCount !== def.fieldCount || header.recordSize !== def.recordSize) {
      return ids;
    }
    for (let r = 0; r < header.recordCount; r++) {
      const dv = view(bytes, HEADER_SIZE + r * header.recordSize, FIELD_SIZE);
      ids.add(dv.getUint32(0, true));
    }
  } catch {
    // Sibling validation errors are handled when inspecting that sibling directly.
  }
  return ids;
}

function getNumericField(rec: RecordData, name: string): number | null {
  const v = rec.fields[name];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function writeField(dv: DataView, byteOffset: number, col: ColDef, value: J | undefined): void {
  const num = typeof value === "number" && Number.isFinite(value) ? value : 0;
  switch (col.kind) {
    case "u32":
      dv.setUint32(byteOffset, num >>> 0, true);
      return;
    case "i32":
      dv.setInt32(byteOffset, num | 0, true);
      return;
    case "f32":
      dv.setFloat32(byteOffset, typeof value === "number" ? value : 0, true);
      return;
    case "string":
      dv.setUint32(byteOffset, num >>> 0, true);
      return;
  }
}

export function descriptor(table: string, s: Spec): readonly string[] {
  const def = resolveTable(table, s);
  return def.columns.map((c) => c.name);
}

export function read(b: Bytes, s: Spec): Model {
  const def = resolveTable(s.table, s);
  const header = parseHeader(b, def.table, s);
  if (header.fieldCount !== def.fieldCount || header.recordSize !== def.recordSize) {
    throw new HmdError({
      exit: 2,
      code: "DBC_LAYOUT_MISMATCH",
      stage: "dbc",
      message: `WDBC layout mismatch for ${def.table}: expected ${def.fieldCount} fields / ${def.recordSize} bytes, got ${header.fieldCount} fields / ${header.recordSize} bytes.`,
      path: def.table,
      span: { tag: "header", start: 0 as Offset, size: HEADER_SIZE as Length, parent: null },
      profile: s.ctx.profile.profileId as never,
      expected: { fieldCount: def.fieldCount, recordSize: def.recordSize },
      observed: { fieldCount: header.fieldCount, recordSize: header.recordSize },
      retryable: false,
    });
  }

  const stringCache = new Map<number, string>();
  const records: RecordData[] = [];

  for (let r = 0; r < header.recordCount; r++) {
    const start = HEADER_SIZE + r * header.recordSize;
    const payload = b.slice(start, start + header.recordSize);
    const dv = view(payload, 0, header.recordSize);
    const fields: Record<string, J> = {};

    for (const col of def.columns) {
      const off = col.index * FIELD_SIZE;
      switch (col.kind) {
        case "u32":
          fields[col.name] = dv.getUint32(off, true);
          break;
        case "i32":
          fields[col.name] = dv.getInt32(off, true);
          break;
        case "f32":
          fields[col.name] = dv.getFloat32(off, true);
          break;
        case "string": {
          const strOff = dv.getUint32(off, true);
          let cached = stringCache.get(strOff);
          if (cached === undefined) {
            cached = decodeStringAt(
              b,
              header.stringStart,
              header.stringBlockSize,
              strOff,
              def.table,
              r,
              col.name,
              s,
            );
            stringCache.set(strOff, cached);
          }
          fields[col.name] = cached;
          break;
        }
      }
    }

    records.push({
      tag: def.table,
      key: String(r),
      fields,
      payload,
    });
  }

  return {
    family: "dbc",
    version: MAGIC_WDBC,
    records,
    spans: makeSpans(b.byteLength, header.recordCount, header.recordSize, header.stringBlockSize),
    dependencies: [],
    bounds: null,
    faces: [],
    original: b.slice(),
  };
}

export function validate(m: Model, s: Spec): readonly Finding[] {
  const def = resolveTable(s.table, s);
  const findings: Finding[] = [];

  if (m.family !== "dbc" || m.version !== MAGIC_WDBC) {
    findings.push({
      code: "DBC_MODEL_INVALID",
      severity: "error",
      phase: "verify",
      message: `Expected dbc/WDBC model, got ${m.family}/${m.version}.`,
    });
    return findings;
  }

  const ownIds = new Set<number>();
  const parentMap = new Map<number, number>();

  for (let i = 0; i < m.records.length; i++) {
    const rec = m.records[i]!;
    if (rec.tag !== def.table) {
      findings.push({
        code: "DBC_RECORD_TAG_MISMATCH",
        severity: "error",
        phase: "verify",
        message: `Record ${rec.key} has tag ${rec.tag}, expected ${def.table}.`,
        instancePath: `/records/${i}`,
      });
    }
    if (rec.payload.byteLength !== 0 && rec.payload.byteLength !== def.recordSize) {
      findings.push({
        code: "DBC_RECORD_SIZE_MISMATCH",
        severity: "error",
        phase: "verify",
        message: `Record ${rec.key} payload length ${rec.payload.byteLength} does not match ${def.recordSize}.`,
        instancePath: `/records/${i}`,
      });
    }

    const id = getNumericField(rec, def.idColumn);
    if (id === null || !Number.isInteger(id) || id < 0 || id > 0xffffffff) {
      findings.push({
        code: "DBC_INVALID_ID",
        severity: "error",
        phase: "verify",
        message: `Record ${rec.key} has invalid primary key ID.`,
        instancePath: `/records/${i}`,
      });
    } else if (ownIds.has(id)) {
      findings.push({
        code: "DBC_DUPLICATE_ID",
        severity: "error",
        phase: "verify",
        message: `Duplicate ${def.table} ID ${id} at record ${rec.key}.`,
        instancePath: `/records/${i}`,
        objectId: String(id),
      });
    } else {
      ownIds.add(id);
    }

    for (const col of def.columns) {
      const val = rec.fields[col.name];
      if (col.kind === "f32" && typeof val === "number" && !Number.isFinite(val)) {
        findings.push({
          code: "DBC_NONFINITE_FLOAT",
          severity: "error",
          phase: "verify",
          message: `Non-finite float in ${def.table} row ${rec.key} column ${col.name}.`,
          instancePath: `/records/${i}/${col.name}`,
        });
      }
      if (col.kind === "string" && val !== undefined && typeof val !== "string") {
        findings.push({
          code: "DBC_INVALID_STRING",
          severity: "error",
          phase: "verify",
          message: `Expected string in ${def.table} row ${rec.key} column ${col.name}.`,
          instancePath: `/records/${i}/${col.name}`,
        });
      }
    }

    if (def.table === "AreaTable" && id !== null) {
      const parentId = getNumericField(rec, "ParentAreaID") ?? 0;
      parentMap.set(id, parentId);
    }

    if (def.table === "LightIntBand") {
      const num = getNumericField(rec, "Num") ?? -1;
      if (!Number.isInteger(num) || num < 0 || num > 16) {
        findings.push({
          code: "DBC_BAND_COUNT_INVALID",
          severity: "error",
          phase: "verify",
          message: `LightIntBand row ${rec.key} has Num=${num}; expected integer in 0..16.`,
          instancePath: `/records/${i}/Num`,
        });
      } else {
        let prevTime: number | null = null;
        for (let t = 0; t < num; t++) {
          const curTime = getNumericField(rec, `Time${t}`) ?? 0;
          if (prevTime !== null && curTime <= prevTime) {
            findings.push({
              code: "DBC_BAND_TIME_ORDER",
              severity: "error",
              phase: "verify",
              message: `LightIntBand row ${rec.key} active times are not strictly ascending at Time${t} (${curTime} <= ${prevTime}).`,
              instancePath: `/records/${i}/Time${t}`,
            });
          }
          prevTime = curTime;
        }
      }
    }
  }

  // Self-referencing parent cycle & missing parent FK check for AreaTable
  if (def.table === "AreaTable") {
    for (const [id, parentId] of parentMap.entries()) {
      if (parentId === 0) continue;
      if (!ownIds.has(parentId)) {
        findings.push({
          code: "DBC_MISSING_FK",
          severity: "error",
          phase: "verify",
          message: `AreaTable ${id} references missing ParentAreaID ${parentId}.`,
          objectId: String(id),
        });
        continue;
      }
      const seen = new Set<number>([id]);
      let cur = parentId;
      while (cur !== 0) {
        if (seen.has(cur)) {
          findings.push({
            code: "DBC_PARENT_CYCLE",
            severity: "error",
            phase: "verify",
            message: `AreaTable parent cycle detected involving ID ${id} -> ${cur}.`,
            objectId: String(id),
          });
          break;
        }
        seen.add(cur);
        const next = parentMap.get(cur);
        if (next === undefined) break;
        cur = next;
      }
    }
  }

  // Cross-table FK closure against siblings
  const siblingIds = new Map<string, Set<number>>();
  for (const sib of s.siblings) {
    const key = normalizeTableName(sib.path);
    if (TABLES.has(key)) {
      siblingIds.set(key, readIdsFromSibling(sib.bytes, key, s));
    }
  }

  const checkFk = (tableKey: string, fkId: number, rowKey: string, ownerId: number | null, colName: string) => {
    if (fkId === 0) return;
    const targets = siblingIds.get(tableKey);
    if (!targets) return;
    if (!targets.has(fkId)) {
      findings.push({
        code: "DBC_MISSING_FK",
        severity: "error",
        phase: "verify",
        message: `${def.table} row ${rowKey} (ID ${ownerId ?? "?"}) ${colName}=${fkId} missing from ${tableKey}.dbc.`,
        objectId: ownerId !== null ? String(ownerId) : rowKey,
      });
    }
  };

  for (const rec of m.records) {
    const ownerId = getNumericField(rec, def.idColumn);
    if (def.table === "Map") {
      checkFk("areatable", getNumericField(rec, "AreaTableID") ?? 0, rec.key, ownerId, "AreaTableID");
      checkFk("loadingscreens", getNumericField(rec, "LoadingScreenID") ?? 0, rec.key, ownerId, "LoadingScreenID");
    } else if (def.table === "AreaTable") {
      checkFk("map", getNumericField(rec, "ContinentID") ?? 0, rec.key, ownerId, "ContinentID");
      checkFk("light", getNumericField(rec, "LightID") ?? 0, rec.key, ownerId, "LightID");
    } else if (def.table === "Light") {
      checkFk("map", getNumericField(rec, "ContinentID") ?? 0, rec.key, ownerId, "ContinentID");
      for (let k = 0; k < 5; k++) {
        checkFk("lightparams", getNumericField(rec, `LightParamsID${k}`) ?? 0, rec.key, ownerId, `LightParamsID${k}`);
      }
    }
  }

  return findings;
}

type PlannedStrings = {
  readonly block: Bytes;
  readonly offsets: ReadonlyMap<string, number>;
};

function buildStringBlock(records: readonly RecordData[], def: TableDef): PlannedStrings {
  const unique = new Map<string, Bytes>();
  for (const rec of records) {
    for (const colIdx of def.stringIndices) {
      const col = def.columns[colIdx]!;
      const val = rec.fields[col.name];
      const str = typeof val === "string" ? val : "";
      if (str !== "" && !unique.has(str)) {
        unique.set(str, utf8Encoder.encode(str));
      }
    }
  }

  const sorted = [...unique.entries()].sort((a, b) => compareUtf8Bytes(a[1], b[1]));
  let totalSize = 1; // offset 0 = "" (0x00)
  for (const [, bytes] of sorted) {
    totalSize += bytes.byteLength + 1;
  }

  const block = new Uint8Array(totalSize);
  const offsets = new Map<string, number>([["", 0]]);
  let cursor = 1;
  for (const [str, bytes] of sorted) {
    block.set(bytes, cursor);
    block[cursor + bytes.byteLength] = 0;
    offsets.set(str, cursor);
    cursor += bytes.byteLength + 1;
  }

  return { block, offsets };
}

export function planLayout(m: Model, s: Spec): Layout {
  const def = resolveTable(s.table, s);
  const cap = s.ctx.limits.memberBytes;
  const stringPlan = buildStringBlock(m.records, def);
  const recordsBytes = checkedSize(m.records.length, def.recordSize, cap);
  const totalSize = checkedSize(1, HEADER_SIZE + recordsBytes + stringPlan.block.byteLength, cap);
  const spans = makeSpans(totalSize, m.records.length, def.recordSize, stringPlan.block.byteLength);
  return {
    size: totalSize,
    spans,
    model: m,
  };
}

export function write(l: Layout, s: Spec): Bytes {
  const def = resolveTable(s.table, s);
  const cap = s.ctx.limits.memberBytes;
  const records = l.model.records;
  const stringPlan = buildStringBlock(records, def);
  const recordsBytes = checkedSize(records.length, def.recordSize, cap);
  const totalSize = checkedSize(1, HEADER_SIZE + recordsBytes + stringPlan.block.byteLength, cap);

  const out = new Uint8Array(totalSize);
  out[0] = 0x57; // W
  out[1] = 0x44; // D
  out[2] = 0x42; // B
  out[3] = 0x43; // C

  const headerDv = view(out, 0, HEADER_SIZE);
  headerDv.setUint32(4, records.length, true);
  headerDv.setUint32(8, def.fieldCount, true);
  headerDv.setUint32(12, def.recordSize, true);
  headerDv.setUint32(16, stringPlan.block.byteLength, true);

  for (let r = 0; r < records.length; r++) {
    const rec = records[r]!;
    const rowStart = HEADER_SIZE + r * def.recordSize;
    const hasRawPayload = rec.payload.byteLength === def.recordSize;
    if (hasRawPayload) {
      out.set(rec.payload, rowStart);
    }
    const rowDv = view(out, rowStart, def.recordSize);

    for (const col of def.columns) {
      const off = col.index * FIELD_SIZE;
      if (col.kind === "string") {
        const val = rec.fields[col.name];
        const str = typeof val === "string" ? val : "";
        const strOffset = stringPlan.offsets.get(str) ?? 0;
        rowDv.setUint32(off, strOffset, true);
      } else if (!hasRawPayload) {
        writeField(rowDv, off, col, rec.fields[col.name]);
      }
    }
  }

  out.set(stringPlan.block, HEADER_SIZE + recordsBytes);
  return out;
}

export function rebuild(b: Bytes, e: readonly Edit[], s: Spec): Bytes {
  const def = resolveTable(s.table, s);
  const base = read(b, s);
  const working: RecordData[] = [...base.records];

  for (const edit of e) {
    if (edit.op === "remove") {
      const idx = working.findIndex((r) => r.tag === edit.tag && r.key === edit.key);
      if (idx === -1) {
        throw new HmdError({
          exit: 2,
          code: "DBC_EDIT_TARGET_MISSING",
          stage: "dbc",
          message: `Cannot remove missing record ${edit.tag}:${edit.key}.`,
          path: def.table,
          span: null,
          profile: s.ctx.profile.profileId as never,
          expected: `${edit.tag}:${edit.key}`,
          observed: null,
          retryable: false,
        });
      }
      working.splice(idx, 1);
    } else if (edit.op === "replace") {
      const idx = working.findIndex((r) => r.tag === edit.record.tag && r.key === edit.record.key);
      if (idx === -1) {
        throw new HmdError({
          exit: 2,
          code: "DBC_EDIT_TARGET_MISSING",
          stage: "dbc",
          message: `Cannot replace missing record ${edit.record.tag}:${edit.record.key}.`,
          path: def.table,
          span: null,
          profile: s.ctx.profile.profileId as never,
          expected: `${edit.record.tag}:${edit.record.key}`,
          observed: null,
          retryable: false,
        });
      }
      const prev = working[idx]!;
      const mergedFields: Record<string, J> = { ...prev.fields, ...edit.record.fields };
      const payload =
        edit.record.payload.byteLength === def.recordSize
          ? edit.record.payload.slice()
          : new Uint8Array(0);
      working[idx] = {
        tag: prev.tag,
        key: prev.key,
        fields: mergedFields,
        payload,
      };
    } else if (edit.op === "insert") {
      const nextKey = String(working.length);
      working.push({
        tag: def.table,
        key: edit.record.key || nextKey,
        fields: { ...edit.record.fields },
        payload:
          edit.record.payload.byteLength === def.recordSize
            ? edit.record.payload.slice()
            : new Uint8Array(0),
      });
    }
  }

  const rekeyed: RecordData[] = working.map((r, i) => ({
    tag: r.tag,
    key: String(i),
    fields: r.fields,
    payload: r.payload,
  }));

  const nextModel: Model = {
    family: "dbc",
    version: MAGIC_WDBC,
    records: rekeyed,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };

  return write(planLayout(nextModel, s), s);
}

export function fromScene(scene: Scene, s: Spec): Model {
  const def = resolveTable(s.table ?? "Map", s);
  const bpMap = scene.input.blueprint.map;
  const records: RecordData[] = [];

  if (def.table === "Map") {
    const mapId =
      scene.allocation.ids.get("map/" + String(bpMap["id"] ?? scene.input.blueprint.projectId)) ??
      (typeof bpMap["id"] === "number" ? bpMap["id"] : 60001);
    const directory =
      typeof bpMap["directory"] === "string"
        ? bpMap["directory"]
        : scene.input.blueprint.projectId;
    const name =
      typeof bpMap["name"] === "string" ? bpMap["name"] : directory;
    const fields: Record<string, J> = {
      ID: mapId,
      Directory: directory,
      InstanceType: typeof bpMap["instanceType"] === "number" ? bpMap["instanceType"] : 1,
      PVP: 0,
      MapName_enUS: name,
      MapName_flags: 0x00ff01fe,
      MinLevel: typeof bpMap["minLevel"] === "number" ? bpMap["minLevel"] : 1,
      MaxLevel: typeof bpMap["maxLevel"] === "number" ? bpMap["maxLevel"] : 60,
      MaxPlayers: typeof bpMap["maxPlayers"] === "number" ? bpMap["maxPlayers"] : 5,
      AreaTableID: typeof bpMap["areaTableId"] === "number" ? bpMap["areaTableId"] : 0,
      LoadingScreenID: typeof bpMap["loadingScreenId"] === "number" ? bpMap["loadingScreenId"] : 0,
      RaidOffset: 0,
    };
    records.push({
      tag: def.table,
      key: "0",
      fields,
      payload: new Uint8Array(0),
    });
  } else if (def.table === "AreaTable") {
    const mapId =
      scene.allocation.ids.get("map/" + String(bpMap["id"] ?? scene.input.blueprint.projectId)) ??
      (typeof bpMap["id"] === "number" ? bpMap["id"] : 60001);
    const areas = scene.input.blueprint.areas ?? [];
    for (let i = 0; i < areas.length; i++) {
      const area = areas[i]!;
      const rawId = area["id"];
      const areaId =
        (typeof rawId === "string" ? scene.allocation.ids.get("area/" + rawId) : undefined) ??
        (typeof area["areaId"] === "number" ? area["areaId"] : 66001 + i);
      const areaName = typeof area["name"] === "string" ? area["name"] : String(rawId ?? `Area ${areaId}`);
      records.push({
        tag: def.table,
        key: String(i),
        fields: {
          ID: areaId,
          ContinentID: mapId,
          ParentAreaID: typeof area["parentAreaId"] === "number" ? area["parentAreaId"] : 0,
          AreaBit: i,
          Flags: typeof area["flags"] === "number" ? area["flags"] : 0,
          AreaName_enUS: areaName,
          AreaName_flags: 0x00ff01fe,
          AmbientMultiplier: 1.0,
          LightID: typeof area["lightId"] === "number" ? area["lightId"] : 0,
        },
        payload: new Uint8Array(0),
      });
    }
  } else if (def.table === "LoadingScreens") {
    const screenId = typeof bpMap["loadingScreenId"] === "number" ? bpMap["loadingScreenId"] : 0;
    if (screenId > 0) {
      records.push({
        tag: def.table,
        key: "0",
        fields: {
          ID: screenId,
          Name: String(bpMap["name"] ?? scene.input.blueprint.projectId),
          FileName: `Interface\\GLUES\\LOADING\\${scene.input.blueprint.projectId}.blp`,
        },
        payload: new Uint8Array(0),
      });
    }
  }

  const model: Model = {
    family: "dbc",
    version: MAGIC_WDBC,
    records,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
  return planLayout(model, { ...s, table: def.table }).model;
}
