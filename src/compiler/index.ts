import { createHash } from "node:crypto";
import { cmpQ, rational } from "../core/coords.ts";
import { HmdError } from "../core/errors.ts";
import { member } from "../core/fs-safe.ts";
import { canonical, sha256 } from "../core/hash.ts";
import { validate } from "../core/registry.ts";
import {
  fromScene as adtFromScene,
  planLayout as adtPlanLayout,
  read as adtRead,
  write as adtWrite,
} from "../formats/adt/index.ts";
import { verify as adtVerify } from "../formats/adt/verify.ts";
import {
  encode as blpEncode,
  read as blpRead,
  translate as blpTranslate,
} from "../formats/blp/index.ts";
import { verify as blpVerify } from "../formats/blp/verify.ts";
import {
  fromScene as dbcFromScene,
  planLayout as dbcPlanLayout,
  write as dbcWrite,
} from "../formats/dbc/index.ts";
import { verify as dbcVerify } from "../formats/dbc/verify.ts";
import {
  planLayout as wdlPlanLayout,
  sample as wdlSample,
  write as wdlWrite,
} from "../formats/wdl/index.ts";
import { verify as wdlVerify } from "../formats/wdl/verify.ts";
import {
  fromScene as wdtFromScene,
  planLayout as wdtPlanLayout,
  write as wdtWrite,
} from "../formats/wdt/index.ts";
import { verify as wdtVerify } from "../formats/wdt/verify.ts";
import { diagnostics as buildDiagnostics } from "../geometry/diagnostics.ts";
import { review as geometryReview, transformBoxCorners } from "../geometry/index.ts";
import { assemble } from "../packaging/index.ts";
import { emit as emitPlaytest } from "../playtest/plan-emitter.ts";
import { render as renderPreview } from "../preview/index.ts";
import { allocate } from "../server-export/id-allocator.ts";
import { generate as generateServer } from "../server-export/index.ts";
import type {
  ArtifactRoleV2,
  Atom,
  Blueprint,
  BlueprintV2Doc,
  Build,
  Cache,
  Ctx,
  Edge,
  Face,
  FileData,
  Finding,
  Id,
  ImageData,
  Inputs,
  J,
  Member,
  Model,
  Parsed,
  Path,
  Preview,
  Q,
  Review,
  Scene,
  Sha,
  Spec,
  Terrain,
  Tile,
  V,
  Value,
  View,
} from "../core/types.ts";
import { computeOnce } from "./cache.ts";
import { analyzeInstanceGraph } from "./instance.ts";
import { lower } from "./lower.ts";
import {
  DEFAULT_AREA_EDIT_CHUNKS,
  extractOwnedChunkSet,
  mergeTerrainChunks,
  partitionTile,
} from "./partition.ts";
import { plan } from "./plan.ts";
import { decorateRooms, type DecorationTheme } from "./decorate.ts";
import { scatterProps } from "./scatter.ts";
import {
  configFromGeneration,
  createFlatTerrain,
  generateTileTerrain,
  reconstructTerrainFromAdt,
} from "./terrain.ts";

export { atomDigest, computeOnce, invalidate, lookup, putVerified } from "./cache.ts";
export { analyzeInstanceGraph } from "./instance.ts";
export { lower } from "./lower.ts";
export {
  CHUNK_COUNT,
  DEFAULT_AREA_EDIT_CHUNKS,
  extractOwnedChunkSet,
  mergeTerrainChunks,
  partitionTile,
  TILE_DIM,
} from "./partition.ts";
export { plan } from "./plan.ts";
export { scatterProps } from "./scatter.ts";
export {
  configFromGeneration,
  createFlatTerrain,
  generateTileTerrain,
  reconstructTerrainFromAdt,
  sampleGlobalHeight,
} from "./terrain.ts";

const ALL_V2_ROLES: readonly ArtifactRoleV2[] = [
  "client-adt",
  "client-wdt",
  "client-wdl",
  "client-dbc",
  "client-blp",
  "client-minimap-index",
  "client-archive-index",
  "client-mpq",
  "client-install-notes",
  "preview-png",
  "id-allocation",
  "server-ownership",
  "server-forward-sql",
  "server-rollback-sql",
  "server-instance-module",
  "server-extractor-script",
  "server-extractor-checklist",
  "diagnostics",
  "validation-report",
  "turtle-agent-plan",
];

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `p-${cleaned || "map"}`;
  return prefixed.slice(0, 63);
}

export function load(p: Parsed, _c: Ctx): Blueprint {
  const obj = p.value;
  if (obj !== null && typeof obj === "object" && !Array.isArray(obj)) {
    const version = (obj as Record<string, J>)["schemaVersion"];
    if (version === 2) {
      return validate("blueprint", p);
    }
  }
  return validate("v1/blueprint", p);
}

export function starter(
  mode: "world" | "area" | "instance",
  slug: string,
  seed: number,
  i: Inputs,
): Blueprint {
  const projectId = sanitizeSlug(slug);
  const safeSeed = (Math.floor(seed) >>> 0) % 4294967296;
  const targetProfileId = i.ctx.target.profileId;
  const dirName = projectId.replace(/-/g, "_");

  if (mode === "world") {
    const doc: BlueprintV2Doc = {
      schemaVersion: 2,
      projectId,
      targetProfileId,
      operation: "create-map",
      map: {
        id: projectId,
        name: `${projectId} World`,
        directory: dirName,
        instanceType: 0,
        minLevel: 1,
        maxLevel: 60,
        maxPlayers: 40,
      },
      units: "yards",
      tiles: [
        { tileX: 32, tileY: 32 },
        { tileX: 33, tileY: 32 },
        { tileX: 32, tileY: 33 },
        { tileX: 33, tileY: 33 },
      ],
      areas: [{ id: `${projectId}-meadows`, name: `${projectId} Meadows`, flags: 0 }],
      placements: [
        {
          id: "outpost-tower",
          kind: "prop",
          floor: "floor-main",
          x: 116,
          y: -120,
          z: 10,
          position: { x: 116, y: -120, z: 10, orientation: 0 },
          radius: 4,
          height: 12,
        },
      ],
      portals: [
        {
          id: "entry-portal",
          role: "entrance",
          floor: "floor-main",
          x: 96,
          y: -140,
          z: 10,
          position: { x: 96, y: -140, z: 10, orientation: 0 },
          destination: { x: 96, y: -140, z: 10, orientation: 0 },
        },
      ],
      encounters: [
        {
          id: "patrol-scout",
          role: "pull",
          floor: "floor-main",
          x: 132,
          y: -140,
          z: 10,
          position: { x: 132, y: -140, z: 10, orientation: 0 },
          count: 2,
        },
        {
          id: "world-warden",
          role: "boss",
          isBoss: true,
          floor: "floor-main",
          x: 172,
          y: -140,
          z: 10,
          position: { x: 172, y: -140, z: 10, orientation: 0 },
        },
      ],
      chests: [
        {
          id: "world-cache",
          floor: "floor-main",
          x: 192,
          y: -140,
          z: 10,
          position: { x: 192, y: -140, z: 10, orientation: 0 },
          lootTableId: "default-loot",
        },
      ],
      lootTables: [
        {
          id: "default-loot",
          items: [{ itemId: 1001, chance: 1.0 }],
        },
      ],
      validation: { tier: "preflight" },
      artifactRoles: ALL_V2_ROLES,
      generation: {
        revision: "hmd-gen-1",
        seed: safeSeed,
        source: "procedural",
        operations: [
          { kind: "fbm", amplitude: 6, frequency: 0.04, octaves: 4 },
          { kind: "ridge", amplitude: 4, frequency: 0.02, octaves: 3 },
          { kind: "road", x0: 4100, y0: 4100, x1: 4220, y1: 4220, width: 5, height: 10 },
          { kind: "water", level: 7, fluid: "water" },
        ],
        scatter: [
          {
            id: "tree-scatter",
            assetId: "prop-tree",
            kind: "prop",
            count: 8,
            maxSlope: 0.3,
            avoidWater: true,
            clearanceYards: 4,
          },
          {
            id: "rock-scatter",
            assetId: "prop-rock",
            kind: "prop",
            count: 6,
            maxSlope: 0.5,
            avoidWater: true,
            clearanceYards: 3,
          },
        ],
        budgets: { maxEntities: 256, maxScatter: 64 },
        rooms: [
          {
            id: "town-square",
            kind: "room",
            floor: "floor-main",
            x: 140,
            y: -140,
            z: 10,
            width: 140,
            length: 120,
          },
        ],
        edges: [
          { id: "e-room-1", from: "entry-portal", to: "town-square", width: 6 },
          { id: "e-entry-scout", from: "entry-portal", to: "patrol-scout", width: 6 },
          { id: "e-scout-boss", from: "patrol-scout", to: "world-warden", width: 6 },
          { id: "e-boss-chest", from: "world-warden", to: "world-cache", width: 6 },
        ],
        patrols: [
          {
            id: "scout-patrol",
            floor: "floor-main",
            members: ["patrol-scout"],
            points: [
              { x: 126, y: -150, z: 10 },
              { x: 138, y: -130, z: 10 },
            ],
          },
        ],
        encounterStates: [
          { id: "entry-portal", next: "patrol-scout" },
          { id: "patrol-scout", next: "world-warden" },
          { id: "world-warden", next: "world-cache" },
        ],
      },
    };
    return doc;
  }

  if (mode === "area") {
    const doc: BlueprintV2Doc = {
      schemaVersion: 2,
      projectId,
      targetProfileId,
      operation: "edit-area",
      map: {
        id: projectId,
        name: `${projectId} Area Edit`,
        directory: dirName,
        instanceType: 0,
        minLevel: 10,
        maxLevel: 30,
        maxPlayers: 40,
      },
      units: "yards",
      tiles: [
        {
          tileX: 32,
          tileY: 32,
          owned: [...DEFAULT_AREA_EDIT_CHUNKS],
        },
      ],
      areas: [{ id: `${projectId}-camp`, name: `${projectId} Camp`, flags: 0 }],
      placements: [
        {
          id: "camp-banner",
          kind: "prop",
          floor: "floor-main",
          x: 88,
          y: -154,
          z: 10,
          position: { x: 88, y: -154, z: 10, orientation: 0 },
          radius: 1,
          height: 3,
        },
      ],
      portals: [
        {
          id: "area-entry",
          role: "entrance",
          floor: "floor-main",
          x: 78,
          y: -166,
          z: 10,
          position: { x: 78, y: -166, z: 10, orientation: 0 },
          destination: { x: 78, y: -166, z: 10, orientation: 0 },
        },
      ],
      encounters: [
        {
          id: "area-guard",
          role: "pull",
          floor: "floor-main",
          x: 94,
          y: -166,
          z: 10,
          position: { x: 94, y: -166, z: 10, orientation: 0 },
        },
        {
          id: "area-captain",
          role: "boss",
          isBoss: true,
          floor: "floor-main",
          x: 114,
          y: -166,
          z: 10,
          position: { x: 114, y: -166, z: 10, orientation: 0 },
        },
      ],
      chests: [
        {
          id: "camp-chest",
          floor: "floor-main",
          x: 124,
          y: -166,
          z: 10,
          position: { x: 124, y: -166, z: 10, orientation: 0 },
          lootTableId: "default-loot",
        },
      ],
      lootTables: [
        {
          id: "default-loot",
          items: [{ itemId: 2001, chance: 1.0 }],
        },
      ],
      validation: { tier: "preflight" },
      artifactRoles: ALL_V2_ROLES,
      generation: {
        revision: "hmd-gen-1",
        seed: safeSeed,
        source: "procedural",
        operations: [
          { kind: "plateau", cx: 4120, cy: 4136, radius: 14, height: 10, blend: 4 },
          { kind: "fbm", amplitude: 3, frequency: 0.06, octaves: 3 },
        ],
        scatter: [
          {
            id: "bush-scatter",
            assetId: "prop-bush",
            kind: "prop",
            count: 6,
            maxSlope: 0.35,
            avoidWater: true,
            clearanceYards: 3,
          },
        ],
        budgets: { maxEntities: 128, maxScatter: 32 },
        rooms: [
          {
            id: "camp-pad",
            kind: "room",
            floor: "floor-main",
            x: 100,
            y: -166,
            z: 10,
            width: 60,
            length: 60,
          },
        ],
        edges: [
          { id: "e-room-1", from: "area-entry", to: "camp-pad", width: 4 },
          { id: "e-entry-guard", from: "area-entry", to: "area-guard", width: 4 },
          { id: "e-guard-boss", from: "area-guard", to: "area-captain", width: 4 },
          { id: "e-boss-chest", from: "area-captain", to: "camp-chest", width: 4 },
        ],
        patrols: [],
        encounterStates: [
          { id: "area-entry", next: "area-guard" },
          { id: "area-guard", next: "area-captain" },
          { id: "area-captain", next: "camp-chest" },
        ],
      },
    };
    return doc;
  }

  // mode === "instance"
  const doc: BlueprintV2Doc = {
    schemaVersion: 2,
    projectId,
    targetProfileId,
    operation: "create-map",
    map: {
      id: projectId,
      name: `${projectId} Vault`,
      directory: dirName,
      instanceType: 1,
      minLevel: 20,
      maxLevel: 60,
      maxPlayers: 5,
    },
    units: "yards",
    tiles: [{ tileX: 32, tileY: 32 }],
    areas: [
      { id: `${projectId}-hall`, name: `${projectId} Hall`, flags: 0 },
      { id: `${projectId}-sanctum`, name: `${projectId} Sanctum`, flags: 0 },
    ],
    placements: [
      {
        id: "vault-gate",
        kind: "door",
        floor: "floor-main",
        x: 120,
        y: -100,
        z: 10,
        position: { x: 120, y: -100, z: 10, orientation: 0 },
        radius: 2,
        height: 4,
      },
    ],
    portals: [
      {
        id: "vault-entry",
        role: "entrance",
        floor: "floor-main",
        x: 96,
        y: -100,
        z: 10,
        position: { x: 96, y: -100, z: 10, orientation: 0 },
        destination: { x: 96, y: -100, z: 10, orientation: 0 },
      },
      {
        id: "vault-exit",
        role: "exit",
        floor: "floor-main",
        x: 216,
        y: -100,
        z: 10,
        position: { x: 216, y: -100, z: 10, orientation: 0 },
        destination: { x: 216, y: -100, z: 10, orientation: 0 },
      },
    ],
    encounters: [
      {
        id: "pull-1",
        role: "pull",
        floor: "floor-main",
        x: 134,
        y: -100,
        z: 10,
        position: { x: 134, y: -100, z: 10, orientation: 0 },
        count: 3,
      },
      {
        id: "pull-2",
        role: "pull",
        floor: "floor-main",
        x: 162,
        y: -100,
        z: 10,
        position: { x: 162, y: -100, z: 10, orientation: 0 },
        count: 3,
      },
      {
        id: "vault-boss",
        role: "boss",
        isBoss: true,
        floor: "floor-main",
        x: 190,
        y: -100,
        z: 10,
        position: { x: 190, y: -100, z: 10, orientation: 0 },
      },
    ],
    chests: [
      {
        id: "vault-chest",
        floor: "floor-main",
        x: 206,
        y: -100,
        z: 10,
        position: { x: 206, y: -100, z: 10, orientation: 0 },
        lootTableId: "vault-loot",
      },
    ],
    lootTables: [
      {
        id: "vault-loot",
        items: [{ itemId: 3001, chance: 1.0 }],
      },
    ],
    validation: { tier: "preflight" },
    artifactRoles: ALL_V2_ROLES,
    generation: {
      revision: "hmd-gen-1",
      seed: safeSeed,
      source: "procedural",
      operations: [
        { kind: "plateau", cx: 4160, cy: 4160, radius: 48, height: 10, blend: 4 },
      ],
      scatter: [
        {
          id: "pillar-scatter",
          assetId: "prop-pillar",
          kind: "prop",
          count: 4,
          maxSlope: 0.25,
          avoidWater: true,
          clearanceYards: 6,
        },
      ],
      budgets: { maxEntities: 128, maxScatter: 24 },
      rooms: [
        {
          id: "entry-hall",
          kind: "room",
          floor: "floor-main",
          x: 100,
          y: -100,
          z: 10,
          width: 44,
          length: 40,
        },
        {
          id: "pull-corridor",
          kind: "room",
          floor: "floor-main",
          x: 146,
          y: -100,
          z: 10,
          width: 56,
          length: 30,
        },
        {
          id: "boss-sanctum",
          kind: "room",
          floor: "floor-main",
          x: 198,
          y: -100,
          z: 10,
          width: 56,
          length: 44,
        },
      ],
      edges: [
        { id: "e-room-1", from: "vault-entry", to: "entry-hall", width: 6 },
        { id: "e-room-2", from: "entry-hall", to: "pull-corridor", width: 6 },
        { id: "e-room-3", from: "pull-corridor", to: "boss-sanctum", width: 6 },
        { id: "e-1", from: "vault-entry", to: "pull-1", width: 6 },
        { id: "e-2", from: "pull-1", to: "pull-2", width: 6 },
        { id: "e-3", from: "pull-2", to: "vault-boss", width: 6 },
        { id: "e-4", from: "vault-boss", to: "vault-chest", width: 6 },
        { id: "e-5", from: "vault-chest", to: "vault-exit", width: 6 },
      ],
      patrols: [
        {
          id: "corridor-patrol",
          floor: "floor-main",
          members: ["pull-1"],
          points: [
            { x: 128, y: -104, z: 10 },
            { x: 140, y: -96, z: 10 },
          ],
        },
      ],
      encounterStates: [
        { id: "vault-entry", next: "pull-1" },
        { id: "pull-1", next: "pull-2" },
        { id: "pull-2", next: "vault-boss" },
        { id: "vault-boss", next: "vault-chest" },
        { id: "vault-chest", next: "vault-exit" },
      ],
    },
  };
  return doc;
}

function makeMinimapImage(terrain: Terrain | undefined): ImageData {
  const size = 64;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let shade = 96;
      if (terrain) {
        const cx = Math.min(15, Math.floor((x * 16) / size));
        const cy = Math.min(15, Math.floor((y * 16) / size));
        const ground = terrain.chunks[cy * 16 + cx];
        const h = ground && ground.heights[0] ? Number(ground.heights[0][0]) / Number(ground.heights[0][1]) : 10;
        shade = Math.max(24, Math.min(240, Math.round(80 + h * 4)));
      }
      const off = (y * size + x) * 4;
      rgba[off] = Math.round(shade * 0.6);
      rgba[off + 1] = Math.round(shade * 0.85);
      rgba[off + 2] = Math.round(shade * 0.5);
      rgba[off + 3] = 255;
    }
  }
  return { width: size, height: size, rgba };
}

function buildCacheAtom(i: Inputs): Atom {
  const profileSha = sha256(canonical(i.ctx.profile as unknown as J));
  const targetSha = sha256(canonical(i.ctx.target as unknown as J));
  const catalogSha = sha256(canonical(i.catalog.document as unknown as J));
  const ledgerSha = sha256(canonical(i.ledger as unknown as J));
  const serverSha = i.server ? sha256(canonical(i.server as unknown as J)) : null;

  const edges: Edge[] = [
    ...i.base.map((f): Edge => [f.path, "base", sha256(f.bytes), f.bytes.byteLength]),
    ...i.catalog.files.map((f): Edge => [f.path, "catalog-file", sha256(f.bytes), f.bytes.byteLength]),
  ].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));

  return [
    "hmd-cache-1",
    "compiler-v2",
    i.blueprint.projectId,
    i.ctx.target.profileId,
    i.source.raw,
    profileSha,
    catalogSha,
    {
      targetSha,
      ledgerSha,
      serverSha,
      packSeed: i.pack.seed,
      generation:
        i.blueprint.schemaVersion === 2 && i.blueprint.generation
          ? { seed: i.blueprint.generation.seed, source: i.blueprint.generation.source }
          : { source: "flat" },
    },
    edges,
  ];
}

function defaultPreviewView(scene: Scene): View {
  let minE = 0;
  let maxE = 256;
  let minN = -256;
  let maxN = 0;
  let floor: Id = "floor-main" as Id;

  // Prefer authored structures/entities over scattered terrain props so camera frames the active layout tightly.
  const authored = scene.entities.filter((e) => !e.pointer.startsWith("/generation/scatter/"));
  const focus = authored.length > 0 ? authored : scene.entities;

  if (focus.length > 0) {
    floor = focus[0]!.floor;
    minE = Infinity;
    maxE = -Infinity;
    minN = Infinity;
    maxN = -Infinity;
    for (const e of focus) {
      const corners = transformBoxCorners(e.bounds, e.pose, scene.input.ctx);
      for (const c of corners) {
        const ce = Number(c[0][0]) / Number(c[0][1]);
        const cn = Number(c[1][0]) / Number(c[1][1]);
        if (ce < minE) minE = ce;
        if (ce > maxE) maxE = ce;
        if (cn < minN) minN = cn;
        if (cn > maxN) maxN = cn;
      }
    }
    const rawSpan = Math.max(16, maxE - minE, maxN - minN);
    const pad = Math.max(12, rawSpan * 0.12);
    minE -= pad;
    maxE += pad;
    minN -= pad;
    maxN += pad;
  }

  const width = 256;
  const height = 256;
  const gutter = 116; // >= 104px so legend labels, floor ID, and scale bar fit unclipped
  const spanE = Math.max(32, maxE - minE);
  const spanN = Math.max(32, maxN - minN);
  const span = Math.max(spanE, spanN);
  const ypp = Math.max(1 / 256, Math.ceil((span / (width - 8)) * 256) / 256);
  const viewSpanYards = width * ypp;
  const centerE = (minE + maxE) * 0.5;
  const centerN = (minN + maxN) * 0.5;
  const originE = centerE - viewSpanYards * 0.5;
  const originN = centerN + viewSpanYards * 0.5;

  return {
    floor,
    originE: rational(BigInt(Math.round(originE * 256)), 256n),
    originN: rational(BigInt(Math.round(originN * 256)), 256n),
    yardsPerPixel: rational(BigInt(Math.round(ypp * 256)), 256n),
    width,
    height,
    gutter,
  };
}

function findBaseAdt(
  baseFiles: readonly FileData[],
  dirName: string,
  tile: Tile,
): FileData | null {
  const [tx, ty] = tile;
  const exactSuffix = `/${dirName}_${tx}_${ty}.adt`.toLowerCase();
  const looseSuffix = `_${tx}_${ty}.adt`.toLowerCase();
  let looseMatch: FileData | null = null;
  for (const f of baseFiles) {
    const norm = f.path.replaceAll("\\", "/").toLowerCase();
    if (!norm.endsWith(".adt")) continue;
    if (norm.endsWith(exactSuffix)) return f;
    if (norm.endsWith(looseSuffix) && looseMatch === null) looseMatch = f;
  }
  return looseMatch;
}

function pointInFace2D(px: number, py: number, f: Face): boolean {
  const ax = Number(f.vertices[0][0][0]) / Number(f.vertices[0][0][1]);
  const ay = Number(f.vertices[0][1][0]) / Number(f.vertices[0][1][1]);
  const bx = Number(f.vertices[1][0][0]) / Number(f.vertices[1][0][1]);
  const by = Number(f.vertices[1][1][0]) / Number(f.vertices[1][1][1]);
  const cx = Number(f.vertices[2][0][0]) / Number(f.vertices[2][0][1]);
  const cy = Number(f.vertices[2][1][0]) / Number(f.vertices[2][1][1]);
  const o1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const o2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const o3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  const hasNeg = o1 < -1e-9 || o2 < -1e-9 || o3 < -1e-9;
  const hasPos = o1 > 1e-9 || o2 > 1e-9 || o3 > 1e-9;
  return !(hasNeg && hasPos);
}

function buildScatterTerrainSupportFaces(
  scattered: readonly Scene["entities"][number][],
  existingFaces: readonly Face[],
  terrains: readonly Terrain[],
  ctx: Ctx,
): readonly Face[] {
  if (scattered.length === 0 || terrains.length === 0) return [];
  const TILE_YARDS = 1600 / 3;
  const CHUNK_YARDS = 100 / 3;
  const CELL_YARDS = CHUNK_YARDS / 8;
  const terrainByKey = new Map<string, Terrain>();
  for (const t of terrains) {
    terrainByKey.set(`${t.tile[0]},${t.tile[1]}`, t);
  }
  const extra: Face[] = [];
  const emittedCells = new Set<string>();

  for (const e of scattered) {
    const corners = transformBoxCorners(e.bounds, e.pose, ctx);
    let minE = Infinity;
    let maxE = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    for (const c of corners) {
      const ce = Number(c[0][0]) / Number(c[0][1]);
      const cn = Number(c[1][0]) / Number(c[1][1]);
      if (ce < minE) minE = ce;
      if (ce > maxE) maxE = ce;
      if (cn < minN) minN = cn;
      if (cn > maxN) maxN = cn;
    }

    // If entity center is already supported by an authored room/floor face, skip.
    const midE = (minE + maxE) * 0.5;
    const midN = (minN + maxN) * 0.5;
    if (existingFaces.some((f) => f.support && f.floor === e.floor && pointInFace2D(midE, midN, f))) {
      continue;
    }

    const q = (val: number): Q => rational(BigInt(Math.round(val * 1024)), 1024n);
    const tileMinX = Math.floor(minE / TILE_YARDS + 32);
    const tileMaxX = Math.floor(maxE / TILE_YARDS + 32);
    const tileMinY = Math.floor(32 - maxN / TILE_YARDS);
    const tileMaxY = Math.floor(32 - minN / TILE_YARDS);

    for (let ty = tileMinY; ty <= tileMaxY; ty++) {
      for (let tx = tileMinX; tx <= tileMaxX; tx++) {
        const terr = terrainByKey.get(`${tx},${ty}`);
        if (!terr) continue;
        const tMinE = (tx - 32) * TILE_YARDS;
        const tMaxN = (32 - ty) * TILE_YARDS;
        const cMinX = Math.max(0, Math.floor((minE - tMinE) / CELL_YARDS));
        const cMaxX = Math.min(127, Math.floor((maxE - tMinE) / CELL_YARDS));
        const cMinY = Math.max(0, Math.floor((tMaxN - maxN) / CELL_YARDS));
        const cMaxY = Math.min(127, Math.floor((tMaxN - minN) / CELL_YARDS));

        for (let gy = cMinY; gy <= cMaxY; gy++) {
          for (let gx = cMinX; gx <= cMaxX; gx++) {
            const key = `${e.floor}:${tx}:${ty}:${gx}:${gy}`;
            if (emittedCells.has(key)) continue;
            emittedCells.add(key);

            const cx = Math.floor(gx / 8);
            const cy = Math.floor(gy / 8);
            const lx = gx % 8;
            const ly = gy % 8;
            const ground = terr.chunks[cy * 16 + cx];
            if (!ground) continue;

            const e0 = tMinE + gx * CELL_YARDS;
            const e1 = e0 + CELL_YARDS;
            const n0 = tMaxN - gy * CELL_YARDS;
            const n1 = n0 - CELL_YARDS;

            const h00 = ground.heights[ly * 17 + lx] ?? [0n, 1n];
            const h10 = ground.heights[ly * 17 + (lx + 1)] ?? [0n, 1n];
            const h01 = ground.heights[(ly + 1) * 17 + lx] ?? [0n, 1n];
            const h11 = ground.heights[(ly + 1) * 17 + (lx + 1)] ?? [0n, 1n];

            const v00: V = [q(e0), q(n0), h00];
            const v10: V = [q(e1), q(n0), h10];
            const v01: V = [q(e0), q(n1), h01];
            const v11: V = [q(e1), q(n1), h11];

            extra.push(
              { id: `terr-${tx}-${ty}-${gx}-${gy}-a` as Id, floor: e.floor, vertices: [v00, v10, v11], support: true },
              { id: `terr-${tx}-${ty}-${gx}-${gy}-b` as Id, floor: e.floor, vertices: [v00, v11, v01], support: true },
            );
          }
        }
      }
    }
  }
  return extra;
}

function makeMember(
  rawPath: string,
  bytes: Uint8Array,
  role: ArtifactRoleV2,
  logicalPath: string | null,
): Member {
  const safePath = member(rawPath);
  return {
    path: safePath,
    bytes,
    sha256: sha256(bytes),
    byteCount: bytes.byteLength,
    role,
    logicalPath,
    pairId: null,
  };
}

async function runPipeline(
  i: Inputs,
  cache: Cache | null,
  strictReadiness: boolean,
  expectedPlanSha: Sha | null,
): Promise<Build> {
  const bp = i.blueprint;
  const buildPlan = await plan(i);
  const computedPlanSha = sha256(canonical(buildPlan as unknown as J));

  if (strictReadiness) {
    if (!buildPlan.ready) {
      throw new HmdError({
        exit: 2,
        code: "BUILD_PLAN_NOT_READY",
        stage: "plan",
        message: "Build plan is not ready; blockers remain.",
        path: null,
        span: null,
        profile: i.ctx.target.profileId as never,
        expected: "ready: true",
        observed: buildPlan.blockers,
        retryable: false,
      });
    }
    if (expectedPlanSha !== null && computedPlanSha !== expectedPlanSha) {
      throw new HmdError({
        exit: 2,
        code: "BUILD_PLAN_SHA_MISMATCH",
        stage: "plan",
        message: "Expected plan SHA-256 does not match freshly computed build plan.",
        path: null,
        span: null,
        profile: i.ctx.target.profileId as never,
        expected: expectedPlanSha,
        observed: computedPlanSha,
        retryable: false,
      });
    }
  }

  const allocation = allocate(i);
  const mapKey = String(bp.map["id"] ?? bp.projectId);
  const mapId = allocation.ids.get(`map/${mapKey}`) ?? 60001;
  const dirName =
    typeof bp.map["directory"] === "string" && bp.map["directory"].length > 0
      ? bp.map["directory"]
      : bp.projectId.replace(/-/g, "_");

  // 1. Lower blueprint into canonical Scene
  const lowerWarnings: Finding[] = [];
  const lowered = lower(i, allocation, lowerWarnings);

  // 2. Instance encounter graph analysis
  const instanceGraph = analyzeInstanceGraph(bp);

  // 3. Partition + procedural terrain generation (preserving real base ADT chunks in edit-area mode)
  const spec: Spec = { ctx: i.ctx, table: null, siblings: [] };
  const gen = bp.schemaVersion === 2 ? bp.generation : undefined;
  const seed = gen?.seed ?? i.pack.seed ?? 0;
  const areaId =
    (bp.areas && bp.areas[0] && typeof bp.areas[0]["id"] === "string"
      ? allocation.ids.get(`area/${bp.areas[0]["id"]}`)
      : undefined) ?? 66001;

  const terrainConfig = configFromGeneration(
    seed,
    mapId,
    areaId,
    gen?.operations ?? [],
  );

  const terrains: Terrain[] = [];
  for (const rawTile of bp.tiles) {
    const tx = typeof rawTile["tileX"] === "number" ? rawTile["tileX"] : 32;
    const ty = typeof rawTile["tileY"] === "number" ? rawTile["tileY"] : 32;
    const tile: Tile = [tx, ty];
    const ownedSpec = extractOwnedChunkSet(bp, tile);
    const part = partitionTile(tile, ownedSpec);

    const generatedTile =
      gen?.source === "flat"
        ? createFlatTerrain(tile, areaId, 10, part.owned)
        : generateTileTerrain(tile, terrainConfig, part.owned);

    if (!part.fullTile) {
      const baseAdtFile = findBaseAdt(i.base, dirName, tile);
      const baseTile = baseAdtFile
        ? reconstructTerrainFromAdt(adtRead(baseAdtFile.bytes, spec), tile, part.preserved)
        : createFlatTerrain(tile, areaId, 10, part.preserved);
      const merged = mergeTerrainChunks(baseTile.chunks, generatedTile.chunks, part.owned);
      terrains.push({ tile, chunks: merged, owned: part.owned });
    } else {
      terrains.push(generatedTile);
    }
  }

  // 4. Deterministic prop/doodad scatter & optional room dressing
  const floorId: Id = lowered.entities[0]?.floor ?? ("floor-main" as Id);
  const scattered = scatterProps(
    seed,
    mapId,
    (gen?.scatter ?? []).filter((r) => r["kind"] !== "decorate"),
    terrains,
    lowered.routes,
    lowered.entities,
    floorId,
  );

  const decorateRule = (gen?.scatter ?? []).find(
    (r) =>
      typeof r["kind"] === "string" &&
      r["kind"] === "decorate" &&
      typeof r["theme"] === "string",
  );
  const rawDecoration = decorateRule ? (decorateRule["theme"] as string) : null;
  const decorated =
    rawDecoration === "ember-dwarven"
      ? decorateRooms(
          rawDecoration as DecorationTheme,
          seed,
          mapId,
          gen?.rooms ?? [],
          floorId,
        )
      : { entities: [] as Scene["entities"], sources: new Map<Id, string>() };

  const mergedSources = new Map<Id, string>(lowered.sources);
  for (const [k, v] of decorated.sources) {
    mergedSources.set(k, v);
  }

  const preScene: Scene = {
    ...lowered,
    terrain: terrains,
    entities: [...lowered.entities, ...scattered, ...decorated.entities],
    sources: mergedSources,
  };

  // 5. Produce client binary members (with optional content-addressed cache)
  const generateClientMembers = async (): Promise<Value> => {
    const loose: Member[] = [];
    const adtModels: Model[] = [];
    const minimapEntries: FileData[] = [];
    const findings: Finding[] = [...lowerWarnings, ...instanceGraph.findings];

    for (const t of terrains) {
      const [tx, ty] = t.tile;
      const adtModel = adtFromScene(preScene, t.tile, spec);
      const adtBytes = adtWrite(adtPlanLayout(adtModel, spec), spec);
      const adtVerifyReport = adtVerify(adtBytes, adtModel, spec);
      for (const f of adtVerifyReport.findings) findings.push(f);
      adtModels.push(adtRead(adtBytes, spec));
      const adtLogical = `World/Maps/${dirName}/${dirName}_${tx}_${ty}.adt`;
      loose.push(
        makeMember(
          `client/loose/${adtLogical.toLowerCase()}`,
          adtBytes,
          "client-adt",
          adtLogical,
        ),
      );

      // Minimap BLP2 per tile — stored at Textures/Minimap/<md5>.blp matching md5translate.trs
      const minimapImg = makeMinimapImage(t);
      const blpBytes = blpEncode(minimapImg, null, spec);
      const blpModel = blpRead(blpBytes, spec);
      const blpVerifyReport = blpVerify(blpBytes, blpModel, spec);
      for (const f of blpVerifyReport.findings) findings.push(f);
      const md5 = createHash("md5").update(blpBytes).digest("hex");
      const blpLogical = `Textures/Minimap/${md5}.blp`;
      loose.push(
        makeMember(
          `client/loose/${blpLogical.toLowerCase()}`,
          blpBytes,
          "client-blp",
          blpLogical,
        ),
      );
      minimapEntries.push({
        path: member(`Textures/Minimap/${dirName}/map${tx}_${ty}.blp`),
        bytes: blpBytes,
      });
    }

    // md5translate.trs
    if (minimapEntries.length > 0) {
      const trsBytes = blpTranslate(new Uint8Array(0), minimapEntries, spec);
      const trsLogical = "Textures/Minimap/md5translate.trs";
      loose.push(
        makeMember(
          `client/loose/${trsLogical.toLowerCase()}`,
          trsBytes,
          "client-minimap-index",
          trsLogical,
        ),
      );
    }

    // WDT
    const wdtModel = wdtFromScene(preScene, spec);
    const wdtBytes = wdtWrite(wdtPlanLayout(wdtModel, spec), spec);
    const wdtVerifyReport = wdtVerify(wdtBytes, wdtModel, spec);
    for (const f of wdtVerifyReport.findings) findings.push(f);
    const wdtLogical = `World/Maps/${dirName}/${dirName}.wdt`;
    loose.push(
      makeMember(`client/loose/${wdtLogical.toLowerCase()}`, wdtBytes, "client-wdt", wdtLogical),
    );

    // WDL (sampled from ADT models)
    const wdlModel = wdlSample(adtModels, spec);
    const wdlBytes = wdlWrite(wdlPlanLayout(wdlModel, spec), spec);
    const wdlVerifyReport = wdlVerify(wdlBytes, wdlModel, spec);
    for (const f of wdlVerifyReport.findings) findings.push(f);
    const wdlLogical = `World/Maps/${dirName}/${dirName}.wdl`;
    loose.push(
      makeMember(`client/loose/${wdlLogical.toLowerCase()}`, wdlBytes, "client-wdl", wdlLogical),
    );

    // DBC tables (Map + AreaTable)
    for (const tableName of ["Map", "AreaTable"] as const) {
      const dbcSpec: Spec = { ctx: i.ctx, table: tableName, siblings: [] };
      const dbcModel = dbcFromScene(preScene, dbcSpec);
      const dbcBytes = dbcWrite(dbcPlanLayout(dbcModel, dbcSpec), dbcSpec);
      const dbcVerifyReport = dbcVerify(dbcBytes, dbcModel, dbcSpec);
      for (const f of dbcVerifyReport.findings) findings.push(f);
      const dbcLogical = `DBFilesClient/${tableName}.dbc`;
      loose.push(
        makeMember(`client/loose/${dbcLogical.toLowerCase()}`, dbcBytes, "client-dbc", dbcLogical),
      );
    }

    return {
      members: loose,
      findings,
      sourceMapSha256: i.source.raw,
    };
  };

  const clientValue =
    cache !== null
      ? await computeOnce(cache, buildCacheAtom(i), generateClientMembers)
      : await generateClientMembers();

  // 6. Reconstruct decoded terrain from ADT bytes & run geometry.review()
  const decodedAdtModels: Model[] = [];
  const decodedTerrains: Terrain[] = [];
  for (let tIdx = 0; tIdx < terrains.length; tIdx++) {
    const t = terrains[tIdx]!;
    const [tx, ty] = t.tile;
    const expectedPath = `client/loose/World/Maps/${dirName}/${dirName}_${tx}_${ty}.adt`.toLowerCase();
    const adtMember = clientValue.members.find((m) => m.path === expectedPath);
    if (adtMember) {
      const model = adtRead(adtMember.bytes, spec);
      decodedAdtModels.push(model);
      decodedTerrains.push(reconstructTerrainFromAdt(model, t.tile, t.owned));
    } else {
      decodedTerrains.push(t);
    }
  }

  const scatterFaces = buildScatterTerrainSupportFaces(
    scattered,
    preScene.faces,
    decodedTerrains,
    i.ctx,
  );

  const decodedScene: Scene = {
    ...preScene,
    terrain: decodedTerrains,
    faces: scatterFaces.length > 0 ? [...preScene.faces, ...scatterFaces] : preScene.faces,
    tiles: decodedAdtModels,
    decoded: true,
  };

  const baseReview = geometryReview(decodedScene);
  const extraFindings: Finding[] = [...lowerWarnings, ...clientValue.findings];
  const review: Review =
    extraFindings.length > 0
      ? {
          ...baseReview,
          report: buildDiagnostics(i, [...baseReview.report.findings, ...extraFindings]),
        }
      : baseReview;

  // 7. Playtest dungeon plan emission
  const dungeon = decodedScene.entities.length > 0 ? emitPlaytest(decodedScene) : null;

  // 8. Server export (SQL forward/rollback, ownership, C++17 module)
  const serverSet = generateServer(decodedScene);

  // 9. Top-down preview PNG
  const preview: Preview = renderPreview(
    decodedScene,
    review,
    defaultPreviewView(decodedScene),
  );

  const build: Build = {
    scene: decodedScene,
    plan: buildPlan,
    review,
    members: clientValue.members,
    preview,
    server: serverSet,
    dungeon,
  };

  // Verify complete assembly (stages MPQ + archive-index + install-notes + extractors)
  // without mutating build.members (so downstream packaging.publish stays idempotent).
  if (strictReadiness) {
    assemble(build);
  }

  return build;
}

export async function evaluate(
  i: Inputs,
  cache: Cache | null,
): Promise<Build> {
  return runPipeline(i, cache, false, null);
}

export async function compile(
  i: Inputs,
  expected: Sha,
  cache: Cache | null,
): Promise<Build> {
  return runPipeline(i, cache, true, expected);
}
