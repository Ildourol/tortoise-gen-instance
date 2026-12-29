import { member } from "../core/fs-safe.ts";
import { sha256 } from "../core/hash.ts";
import type {
  Bytes,
  Catalog,
  Ctx,
  Doc,
  FileData,
  J,
  Model,
  RecordData,
  Spec,
} from "../core/types.ts";
import { encode as encodeBlp } from "../formats/blp/index.ts";
import { planLayout as planDbc, write as writeDbc } from "../formats/dbc/index.ts";
import { index } from "./index.ts";

const latin1Encoder = new TextEncoder();

function makeChunk(tag: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  // WMO chunk IDs are stored reversed in little-endian ("MVER" -> "REVM")
  out[0] = tag.charCodeAt(3);
  out[1] = tag.charCodeAt(2);
  out[2] = tag.charCodeAt(1);
  out[3] = tag.charCodeAt(0);
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(4, payload.byteLength, true);
  out.set(payload, 8);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const p of parts) {
    out.set(p, cursor);
    cursor += p.byteLength;
  }
  return out;
}

function writeBox(dv: DataView, offset: number, min: readonly [number, number, number], max: readonly [number, number, number]): void {
  dv.setFloat32(offset, min[0], true);
  dv.setFloat32(offset + 4, min[1], true);
  dv.setFloat32(offset + 8, min[2], true);
  dv.setFloat32(offset + 12, max[0], true);
  dv.setFloat32(offset + 16, max[1], true);
  dv.setFloat32(offset + 20, max[2], true);
}

function buildWmoRoot(
  wmoId: number,
  nGroups: number,
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  textures: readonly string[],
  doodads: readonly string[],
): Bytes {
  const mverData = new Uint8Array(4);
  new DataView(mverData.buffer).setUint32(0, 17, true);

  const mohdData = new Uint8Array(64);
  const hdv = new DataView(mohdData.buffer);
  hdv.setUint32(0, textures.length, true); // nMaterials
  hdv.setUint32(4, nGroups, true); // nGroups
  hdv.setUint32(8, 0, true); // nPortals
  hdv.setUint32(12, 0, true); // nLights
  hdv.setUint32(16, doodads.length, true); // nDoodadNames
  hdv.setUint32(20, 0, true); // nDoodadDefs
  hdv.setUint32(24, 1, true); // nDoodadSets
  hdv.setUint32(32, wmoId, true); // wmoId
  writeBox(hdv, 36, min, max);
  hdv.setUint16(60, 0, true); // flags

  const mogiData = new Uint8Array(nGroups * 32);
  for (let i = 0; i < nGroups; i++) {
    const gdv = new DataView(mogiData.buffer, i * 32, 32);
    gdv.setUint32(0, 0x00002000, true); // flags (indoor)
    writeBox(gdv, 4, min, max);
    gdv.setInt32(28, -1, true); // name offset
  }

  const motxStr = textures.length > 0 ? textures.join("\0") + "\0" : "\0";
  const modnStr = doodads.length > 0 ? doodads.join("\0") + "\0" : "\0";

  return concatBytes([
    makeChunk("MVER", mverData),
    makeChunk("MOHD", mohdData),
    makeChunk("MOGI", mogiData),
    makeChunk("MOTX", latin1Encoder.encode(motxStr)),
    makeChunk("MODN", latin1Encoder.encode(modnStr)),
  ]);
}

function buildWmoGroup(
  uniqueId: number,
  min: readonly [number, number, number],
  max: readonly [number, number, number],
): Bytes {
  const mverData = new Uint8Array(4);
  new DataView(mverData.buffer).setUint32(0, 17, true);

  // Simple 2-triangle quad floor at min[2]
  const movtData = new Uint8Array(4 * 12);
  const vdv = new DataView(movtData.buffer);
  const verts: readonly [number, number, number][] = [
    [min[0], min[1], min[2]],
    [max[0], min[1], min[2]],
    [max[0], max[1], min[2]],
    [min[0], max[1], min[2]],
  ];
  for (let i = 0; i < verts.length; i++) {
    vdv.setFloat32(i * 12, verts[i]![0], true);
    vdv.setFloat32(i * 12 + 4, verts[i]![1], true);
    vdv.setFloat32(i * 12 + 8, verts[i]![2], true);
  }

  const moviData = new Uint8Array(6 * 2);
  const idv = new DataView(moviData.buffer);
  const indices = [0, 1, 2, 0, 2, 3];
  for (let i = 0; i < indices.length; i++) {
    idv.setUint16(i * 2, indices[i]!, true);
  }

  const subChunks = concatBytes([
    makeChunk("MOVT", movtData),
    makeChunk("MOVI", moviData),
  ]);

  const mogpHeader = new Uint8Array(68);
  const hdv = new DataView(mogpHeader.buffer);
  hdv.setUint32(8, 0x00002000, true); // flags
  writeBox(gdvOf(mogpHeader), 12, min, max);
  hdv.setUint32(56, uniqueId, true);

  return concatBytes([
    makeChunk("MVER", mverData),
    makeChunk("MOGP", concatBytes([mogpHeader, subChunks])),
  ]);
}

function gdvOf(buf: Uint8Array): DataView {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
}

function buildM2(
  name: string,
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  texturePath: string,
): Bytes {
  const headerSize = 0x104;
  const nameBytes = latin1Encoder.encode(name + "\0");
  const texBytes = latin1Encoder.encode(texturePath + "\0");
  const texTableSize = 16;
  const colVertsCount = 3;
  const colTrisCount = 3;
  const colVertsSize = colVertsCount * 12;
  const colTrisSize = colTrisCount * 2;

  const nameOff = headerSize;
  const texTableOff = nameOff + nameBytes.byteLength;
  const texNameOff = texTableOff + texTableSize;
  const colVertsOff = texNameOff + texBytes.byteLength;
  const colTrisOff = colVertsOff + colVertsSize;
  const total = colTrisOff + colTrisSize;

  const out = new Uint8Array(total);
  const dv = gdvOf(out);
  out[0] = 0x4d; // 'M'
  out[1] = 0x44; // 'D'
  out[2] = 0x32; // '2'
  out[3] = 0x30; // '0'
  dv.setUint32(0x04, 256, true); // 1.12.1 MD20 v256
  dv.setUint32(0x08, nameBytes.byteLength, true);
  dv.setUint32(0x0c, nameOff, true);
  dv.setUint32(0x5c, 1, true); // textureCount
  dv.setUint32(0x60, texTableOff, true);
  writeBox(dv, 0xb4, min, max);
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
  dv.setFloat32(0xcc, radius, true);
  writeBox(dv, 0xd0, min, max);
  dv.setFloat32(0xe8, radius, true);
  dv.setUint32(0xec, colTrisCount, true);
  dv.setUint32(0xf0, colTrisOff, true);
  dv.setUint32(0xf4, colVertsCount, true);
  dv.setUint32(0xf8, colVertsOff, true);

  out.set(nameBytes, nameOff);
  // Texture entry: type(0), flags(4), nameLen(8), nameOff(12)
  dv.setUint32(texTableOff + 8, texBytes.byteLength, true);
  dv.setUint32(texTableOff + 12, texNameOff, true);
  out.set(texBytes, texNameOff);

  // Simple triangle for collision bounds check
  dv.setFloat32(colVertsOff, min[0], true);
  dv.setFloat32(colVertsOff + 4, min[1], true);
  dv.setFloat32(colVertsOff + 8, min[2], true);
  dv.setFloat32(colVertsOff + 12, max[0], true);
  dv.setFloat32(colVertsOff + 16, min[1], true);
  dv.setFloat32(colVertsOff + 20, min[2], true);
  dv.setFloat32(colVertsOff + 24, max[0], true);
  dv.setFloat32(colVertsOff + 28, max[1], true);
  dv.setFloat32(colVertsOff + 32, max[2], true);

  dv.setUint16(colTrisOff, 0, true);
  dv.setUint16(colTrisOff + 2, 1, true);
  dv.setUint16(colTrisOff + 4, 2, true);

  return out;
}

function makeSolidTexture(r: number, g: number, b: number, c: Ctx): Bytes {
  const width = 4;
  const height = 4;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  const spec: Spec = { ctx: c, table: "bgra", siblings: [] };
  return encodeBlp({ width, height, rgba }, null, spec);
}

function buildDbcTable(table: string, records: readonly RecordData[], c: Ctx): Bytes {
  const spec: Spec = { ctx: c, table, siblings: [] };
  const model: Model = {
    family: "dbc",
    version: "WDBC",
    records,
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
  return writeDbc(planDbc(model, spec), spec);
}

function makeRecord(tag: string, key: string, fields: Readonly<Record<string, J>>): RecordData {
  return { tag, key, fields, payload: new Uint8Array(0) };
}

function makeMetaModel(family: Model["family"], version: string, tag: string, fields: Readonly<Record<string, J>>): Model {
  return {
    family,
    version,
    records: [makeRecord(tag, "0", fields)],
    spans: [],
    dependencies: [],
    bounds: null,
    faces: [],
    original: null,
  };
}

function isTurtleProfile(c: Ctx): boolean {
  const pid = c.target.profileId.toLowerCase();
  return (
    pid.includes("turtle") ||
    c.target.client.family === "turtle" ||
    c.target.client.build === 7272
  );
}

export function synthetic(c: Ctx): Catalog {
  const turtle = isTurtleProfile(c);
  const dialectId = turtle ? "turtle-1-18-1" : "vmangos-1-12-1";
  const evidenceId = turtle ? "syn-turtle-7272" : "syn-vanilla-5875";
  const sourceAlias = turtle ? "synthetic-turtle-7272" : "synthetic-vanilla-5875";

  const files: FileData[] = [];

  // 1. Terrain textures (BLP2)
  files.push(
    { path: member("Tileset/Synthetic/stone_floor.blp"), bytes: makeSolidTexture(110, 112, 118, c) },
    { path: member("Tileset/Synthetic/granite_wall.blp"), bytes: makeSolidTexture(86, 88, 96, c) },
    { path: member("Tileset/Synthetic/moss_cobble.blp"), bytes: makeSolidTexture(74, 102, 78, c) },
    { path: member("Tileset/Synthetic/vault_trim.blp"), bytes: makeSolidTexture(152, 132, 92, c) },
  );
  if (turtle) {
    files.push({
      path: member("Tileset/Synthetic/turtle_slate.blp"),
      bytes: makeSolidTexture(56, 98, 94, c),
    });
  }

  // 2. M2 Props (MD20 v256)
  files.push(
    {
      path: member("World/Generic/Synthetic/pillar.m2"),
      bytes: buildM2("pillar", [-1, -1, 0], [1, 1, 8], "Tileset/Synthetic/granite_wall.blp"),
    },
    {
      path: member("World/Generic/Synthetic/brazier.m2"),
      bytes: buildM2("brazier", [-0.75, -0.75, 0], [0.75, 0.75, 2.5], "Tileset/Synthetic/vault_trim.blp"),
    },
    {
      path: member("World/Generic/Synthetic/door_iron.m2"),
      bytes: buildM2("door_iron", [-2.5, -0.4, 0], [2.5, 0.4, 5], "Tileset/Synthetic/granite_wall.blp"),
    },
    {
      path: member("World/Generic/Synthetic/chest_vault.m2"),
      bytes: buildM2("chest_vault", [-0.8, -0.5, 0], [0.8, 0.5, 1.0], "Tileset/Synthetic/vault_trim.blp"),
    },
    {
      path: member("World/Generic/Synthetic/portal_gate.m2"),
      bytes: buildM2("portal_gate", [-2.0, -0.5, 0], [2.0, 0.5, 4.5], "Tileset/Synthetic/stone_floor.blp"),
    },
  );
  if (turtle) {
    files.push({
      path: member("World/Generic/Synthetic/lantern_jade.m2"),
      bytes: buildM2("lantern_jade", [-0.5, -0.5, 0], [0.5, 0.5, 2.2], "Tileset/Synthetic/turtle_slate.blp"),
    });
  }

  // 3. Original Halls / WMOs (WMO v17 root + groups)
  files.push(
    {
      path: member("World/wmo/Synthetic/VaultHall.wmo"),
      bytes: buildWmoRoot(
        9001,
        2,
        [-24, -24, 0],
        [24, 24, 12],
        ["Tileset/Synthetic/stone_floor.blp", "Tileset/Synthetic/granite_wall.blp"],
        ["World/Generic/Synthetic/pillar.m2", "World/Generic/Synthetic/brazier.m2"],
      ),
    },
    {
      path: member("World/wmo/Synthetic/VaultHall_000.wmo"),
      bytes: buildWmoGroup(90010, [-24, -24, 0], [0, 24, 12]),
    },
    {
      path: member("World/wmo/Synthetic/VaultHall_001.wmo"),
      bytes: buildWmoGroup(90011, [0, -24, 0], [24, 24, 12]),
    },
    {
      path: member("World/wmo/Synthetic/SanctumChamber.wmo"),
      bytes: buildWmoRoot(
        9002,
        1,
        [-16, -16, 0],
        [16, 16, 10],
        ["Tileset/Synthetic/moss_cobble.blp"],
        ["World/Generic/Synthetic/brazier.m2"],
      ),
    },
    {
      path: member("World/wmo/Synthetic/SanctumChamber_000.wmo"),
      bytes: buildWmoGroup(90020, [-16, -16, 0], [16, 16, 10]),
    },
    // Deliberately incomplete WMO (declares 2 groups, provides only _000.wmo)
    {
      path: member("World/wmo/Synthetic/IncompleteWing.wmo"),
      bytes: buildWmoRoot(
        9003,
        2,
        [-12, -12, 0],
        [12, 12, 8],
        ["Tileset/Synthetic/stone_floor.blp"],
        [],
      ),
    },
    {
      path: member("World/wmo/Synthetic/IncompleteWing_000.wmo"),
      bytes: buildWmoGroup(90030, [-12, -12, 0], [0, 12, 8]),
    },
  );
  if (turtle) {
    files.push(
      {
        path: member("World/wmo/Synthetic/TurtleGrotto.wmo"),
        bytes: buildWmoRoot(
          9004,
          1,
          [-20, -20, 0],
          [20, 20, 11],
          ["Tileset/Synthetic/turtle_slate.blp"],
          ["World/Generic/Synthetic/lantern_jade.m2"],
        ),
      },
      {
        path: member("World/wmo/Synthetic/TurtleGrotto_000.wmo"),
        bytes: buildWmoGroup(90040, [-20, -20, 0], [20, 20, 11]),
      },
    );
  }

  // 4. WDBC Metadata Tables with FK closure
  const mapId = turtle ? 60002 : 60001;
  const mapDir = turtle ? "TurtleGrotto" : "SyntheticVault";
  const mapName = turtle ? "Turtle Grotto (Synthetic)" : "Synthetic Vault";

  files.push(
    {
      path: member("DBFilesClient/LoadingScreens.dbc"),
      bytes: buildDbcTable(
        "LoadingScreens",
        [
          makeRecord("LoadingScreens", "0", {
            ID: 901,
            Name: mapName,
            FileName: `Interface\\GLUES\\LOADING\\${mapDir}.blp`,
          }),
        ],
        c,
      ),
    },
    {
      path: member("DBFilesClient/LightParams.dbc"),
      bytes: buildDbcTable(
        "LightParams",
        [
          makeRecord("LightParams", "0", {
            ID: 901,
            HighlightSky: 0,
            LightSkyboxID: 0,
            Glow: 0.5,
            WaterShallowAlpha: 0.5,
            WaterDeepAlpha: 0.85,
            OceanShallowAlpha: 0.5,
            OceanDeepAlpha: 0.85,
            Flags: 0,
          }),
        ],
        c,
      ),
    },
    {
      path: member("DBFilesClient/LightIntBand.dbc"),
      bytes: buildDbcTable(
        "LightIntBand",
        [
          makeRecord("LightIntBand", "0", {
            ID: 901,
            Num: 2,
            Time0: 0,
            Time1: 2880,
            Data0: 0x00405060,
            Data1: 0x00405060,
          }),
        ],
        c,
      ),
    },
    {
      path: member("DBFilesClient/Light.dbc"),
      bytes: buildDbcTable(
        "Light",
        [
          makeRecord("Light", "0", {
            ID: 901,
            ContinentID: mapId,
            X: 0,
            Y: 0,
            Z: 0,
            FalloffStart: 50,
            FalloffEnd: 150,
            LightParamsID0: 901,
            LightParamsID1: 0,
            LightParamsID2: 0,
            LightParamsID3: 0,
            LightParamsID4: 0,
          }),
        ],
        c,
      ),
    },
    {
      path: member("DBFilesClient/AreaTable.dbc"),
      bytes: buildDbcTable(
        "AreaTable",
        [
          makeRecord("AreaTable", "0", {
            ID: 66001,
            ContinentID: mapId,
            ParentAreaID: 0,
            AreaBit: 0,
            Flags: 0,
            ExplorationLevel: 60,
            AreaName_enUS: mapName,
            AreaName_flags: 0,
            AmbientMultiplier: 1.0,
            LightID: 901,
          }),
          makeRecord("AreaTable", "1", {
            ID: 66002,
            ContinentID: mapId,
            ParentAreaID: 66001,
            AreaBit: 1,
            Flags: 0,
            ExplorationLevel: 60,
            AreaName_enUS: "Sanctum Hall",
            AreaName_flags: 0,
            AmbientMultiplier: 1.0,
            LightID: 901,
          }),
        ],
        c,
      ),
    },
    {
      path: member("DBFilesClient/Map.dbc"),
      bytes: buildDbcTable(
        "Map",
        [
          makeRecord("Map", "0", {
            ID: mapId,
            Directory: mapDir,
            InstanceType: 1,
            PVP: 0,
            MapName_enUS: mapName,
            MapName_flags: 0,
            MinLevel: 55,
            MaxLevel: 60,
            MaxPlayers: 5,
            AreaTableID: 66001,
            LoadingScreenID: 901,
            RaidOffset: 0,
          }),
        ],
        c,
      ),
    },
  );

  // Index all binary assets via the real indexer
  const indexed = index(files, c);

  // Rewrite sources to mark synthetic provenance
  const synthSources: Record<string, J>[] = [
    {
      id: sourceAlias,
      kind: "synthetic",
      sha256: sha256(latin1Encoder.encode(`${c.target.profileId}:${c.target.client.build}`)),
      evidenceId,
    },
  ];

  // Rewrite sourceAlias on binary entries to match synthSources
  const baseEntries: Record<string, J>[] = indexed.document.entries.map((e) => {
    const cloned: Record<string, J> = { ...e, sourceAlias };
    if (Array.isArray(e["dependencies"])) {
      cloned["dependencies"] = (e["dependencies"] as readonly Record<string, J>[]).map((d) =>
        "sourceAlias" in d ? { ...d, sourceAlias } : d,
      );
    }
    const details = e["details"] as Record<string, J> | undefined;
    if (details && Array.isArray(details["groups"])) {
      cloned["details"] = {
        ...details,
        groups: (details["groups"] as readonly Record<string, J>[]).map((g) => ({
          ...g,
          sourceAlias,
        })),
      };
    }
    return cloned;
  });

  // 5. Add Creatures, GameObjects (doors, chests, portals), and Spells
  const models = new Map<string, Model>(indexed.models);

  const creatures: readonly { id: string; displayId: number; modelDataId: number; entry: number; modelAssetId: string; note: string }[] = [
    { id: "creature-vault-guard", displayId: 70001, modelDataId: 1001, entry: 61001, modelAssetId: "pillar", note: "Synthetic melee trash guard" },
    { id: "creature-vault-warden", displayId: 70002, modelDataId: 1002, entry: 61002, modelAssetId: "pillar", note: "Synthetic dungeon boss" },
    { id: "creature-vault-scout", displayId: 70003, modelDataId: 1003, entry: 61003, modelAssetId: "pillar", note: "Synthetic patrol scout" },
    ...(turtle
      ? [{ id: "creature-turtle-sentinel", displayId: 70004, modelDataId: 1004, entry: 61004, modelAssetId: "lantern-jade", note: "Synthetic Turtle sentinel" }]
      : []),
  ];

  for (const cr of creatures) {
    baseEntries.push({
      id: cr.id,
      kind: "creature",
      sourceAlias,
      locator: { type: "numeric-lookup", table: "CreatureDisplayInfo", id: cr.displayId },
      provenance: { evidenceId, method: "synthetic" },
      geometryStatus: "unavailable",
      resolutionStatus: "resolved",
      details: {
        modelDataId: cr.modelDataId,
        modelAssetId: cr.modelAssetId,
        serverTemplate: { dialectId, entry: cr.entry, evidenceId },
        bindingScopeNote: cr.note,
      },
    });
    models.set(
      `creature/${cr.id}`,
      makeMetaModel("m2", "synthetic", "CREATURE", {
        id: cr.id,
        displayId: cr.displayId,
        modelDataId: cr.modelDataId,
        entry: cr.entry,
        modelAssetId: cr.modelAssetId,
      }),
    );
  }

  const gameObjects: readonly { id: string; displayId: number; entry: number; modelAssetId: string; note: string }[] = [
    { id: "go-iron-door", displayId: 80001, entry: 180001, modelAssetId: "door-iron", note: "Synthetic sealed iron door" },
    { id: "go-vault-chest", displayId: 80002, entry: 180002, modelAssetId: "chest-vault", note: "Synthetic reward chest" },
    { id: "go-exit-portal", displayId: 80003, entry: 180003, modelAssetId: "portal-gate", note: "Synthetic exit portal" },
  ];

  for (const go of gameObjects) {
    baseEntries.push({
      id: go.id,
      kind: "gameobject",
      sourceAlias,
      locator: { type: "numeric-lookup", table: "GameObjectDisplayInfo", id: go.displayId },
      provenance: { evidenceId, method: "synthetic" },
      geometryStatus: "bounds-only",
      resolutionStatus: "resolved",
      details: {
        modelAssetId: go.modelAssetId,
        displayLinkEvidenceId: evidenceId,
        serverTemplate: { dialectId, entry: go.entry, evidenceId },
        bindingScopeNote: go.note,
      },
    });
    models.set(
      `gameobject/${go.id}`,
      makeMetaModel("m2", "synthetic", "GAMEOBJECT", {
        id: go.id,
        displayId: go.displayId,
        entry: go.entry,
        modelAssetId: go.modelAssetId,
      }),
    );
  }

  const spells: readonly { id: string; spellId: number; school: string; effectCount: number }[] = [
    { id: "spell-iron-strike", spellId: 90001, school: "physical", effectCount: 1 },
    { id: "spell-wardens-nova", spellId: 90002, school: "shadow", effectCount: 2 },
    { id: "spell-vault-recall", spellId: 90003, school: "arcane", effectCount: 1 },
  ];

  for (const sp of spells) {
    baseEntries.push({
      id: sp.id,
      kind: "spell",
      sourceAlias,
      locator: { type: "numeric-lookup", table: "Spell", id: sp.spellId },
      provenance: { evidenceId, method: "synthetic" },
      geometryStatus: "not-applicable",
      resolutionStatus: "resolved",
      details: {
        school: sp.school,
        effectCount: sp.effectCount,
        layoutEvidenceId: evidenceId,
      },
    });
    models.set(
      `spell/${sp.id}`,
      makeMetaModel("dbc", "synthetic", "SPELL", {
        id: sp.id,
        spellId: sp.spellId,
        school: sp.school,
        effectCount: sp.effectCount,
      }),
    );
  }

  const docObj = indexed.document as unknown as Record<string, J>;
  const document = {
    schemaVersion: 1 as const,
    catalogId: turtle ? "synthetic-turtle-7272" : "synthetic-vanilla-5875",
    profileId: docObj["profileId"] ?? (turtle ? "fixture-turtle-7272" : "vanilla-5875"),
    evidenceMode: "synthetic" as const,
    sources: synthSources,
    entries: baseEntries,
  } as unknown as Doc<"v1/asset-catalog">;

  return {
    document,
    files: indexed.files,
    models,
  };
}
