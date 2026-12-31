# 02 · Terrain, Heightfield & Water

## Single Source of Truth (`src/geometry/heightfield.ts`)
- Never duplicate `terrainHeight(wx, wy)` across JS builders and Python SQL scripts.
- Define one `HeightfieldSpec` with typed zones (`plateau`, `basin`, `rect-plateau`, `channel`) and optional outer `dunes`.
- Use `evaluateHeightfield(spec, wx, wy)` for:
  1. ADT `MCVT` vertex heights (145 vertices per chunk, relative to chunk `zBase`).
  2. Every `MDDF` (M2) and `MODF` (WMO) `wz` placement.
  3. Every SQL `creature.position_z` spawn row.
- Verify non-flatness with `sampleHeightfieldStats()` — require `spanZ >= 6 yd` for dungeons (`isFlat === false`).

## WoW 1.12.1 `MCAL` & `MCNK` Rules (Critical!)
- **`MCAL` axis orientation (prevents checkerboard chunk stripes!):**
  - In WoW 1.12.1, **row (`ay`, `0..63`) runs along decreasing world `X` from `posX`**.
  - **column (`ax`, `0..63`) runs along decreasing world `Y` from `posY`**.
  - Always use: `wx = posX - (ay / 63) * CHUNK_SIZE; wy = posY - (ax / 63) * CHUNK_SIZE;`.
- **Mandatory `MCNK` alpha flag:** Always set `MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP` (`0x8000`) on chunks that contain 4-bit packed 2048-byte `MCAL` layers.
- **Exact `MCNK` header offsets (prevents `ERROR #132` crash!):**
  - `ofsAlpha` = `0x24`, `sizeAlpha` = `0x28`, `areaId` = `0x34`, `nMapObjRefs` = `0x38`, `holes` = `0x3C` (`0` unless explicitly carving).
- **Smooth blending:** Use wide `smoothstep` transitions (`16–24 yd` fade bands) across chunk boundaries so cobblestone, carved tile, sand, and grass blend organically.

## Texture Palette & Water (`MCLQ`)
- **Prefer muted, natural tones:**
  - Desert sand: `Tileset\Tanaris\TanarisSandBase01.blp`
  - City slab floor: `Tileset\AraithiHighlands\ArathiHighlandsCityFloor.blp` *(note exact MPQ typo `AraithiHighlands`)*
  - Carved boss dais: `Tileset\The Badlands\CobraPillarTile01.blp`
  - Oasis/canal grass: `Tileset\Barrens\BarrensBaseGrass.blp` *(avoid neon-green `ThousandNeedlesGrass.blp`)*
- **Liquid (`MCLQ`):** Scooped basins (`oasis`, `canals`) sit `1.8–2.5 yd` below `WATER_LEVEL`, using `804`-byte Vanilla `MCLQ` payloads (never WotLK+ `MH2O`). Set `MCNK_FLAG_LIQUID_WATER` (`0x04`).

## V7 Terrain & `MCAL` / `MCSH` Tooling (Upstream-Aligned)
- **Nearest-lattice 4-bit `MCAL` rounding (`alphaToNibble`):**
  - Use `Math.floor((v + 8) / 17)` instead of bit-truncation (`v >>> 4`) in `src/compiler/terrain.ts` and `src/compiler/terrain-tools.ts` (per `stonegiant` `2675c52`) so `0..255` alpha values map accurately onto the 16-level `0..15` nibble lattice without systematic darkening.
  - Interpolate `0..63` alpha texels into `0..8` chunk grid coordinates using exact `(x * 8) / 63` scaling (avoiding integer/off-by-one drift across chunk seams).
- **4096-byte uncompressed `MCAL` slice handling:** `reconstructTerrainFromAdt` handles both 2048-byte 4-bit packed and 4096-byte uncompressed `MCAL` slices cleanly when round-tripping existing ADTs.
- **`MCSH` 64×64 shadow map baking (`bakeTerrainHeightShadows`):**
  - Bakes per-chunk 64×64 heightfield shadow maps using default sun direction **`35.4°` elevation / `-44.7°` azimuth**.
  - **No edge-row duplication** (per `salmiak-celguar` `92e42a1`), preserving accurate chunk-boundary shadow continuity.
- **Terrain authoring helpers (`src/compiler/terrain-tools.ts`):**
  - `computeChunkNormals145` — recomputes 145-vertex `MCNR` chunk normals from the heightfield.
  - `applyLinearGrade` — linear ramp/slope grading across a target region.
  - `sculptHeightGrid` & `blurHeightGrid` — localized raise/lower sculpting and smoothing passes.
  - `carveTerrainHoleMask` & `lowResHolesFromHighRes` — high-res hole mask carving and downsampling to `MCNK.holes`.
  - `computeChunkMccv` — generates per-vertex `MCCV` color/shading values.
  - `pruneAndDedupeChunkLayers` — removes empty/duplicate texture layers to keep `MCLY` compact and deterministic.
  - `paintRoadVisibleWeight` — paints blended road alpha weights onto the chunk layer stack.

## V7 Water & `MCLQ` Verification (`src/geometry/water-tools.ts`, `src/formats/adt/`)
- **Clean-room water/river toolset (`src/geometry/water-tools.ts`):**
  - `floodFillBasin` — expands liquid coverage across contiguous depressed terrain basins.
  - `walkRiverBanks` — traces opposing bank contours along river channels.
  - `deriveWaterRamp` — computes smooth water-level elevation gradients between river control points.
  - `fitSurfacePlane` — fits a best-fit surface plane across target liquid vertices.
  - `cropDryLiquidCells` — strips submerged-flag liquid cells that sit above terrain height.
  - `computeShorelineDepthBytes` — computes per-vertex shoreline depth bytes from terrain-to-liquid delta, replacing the flat constant `0x80` depth byte.
- **`MCLQ` depth vs. UV vertex union (`src/formats/adt/diff-and-id.ts`):**
  - Properly discriminates the 8-byte vertex payload union: **water/ocean** records carry depth bytes; **lava / slime / green-lava (`15`)** records carry UV scroll/coordinate fields.
- **ADT verifier guards (`src/formats/adt/verify.ts`):**
  - Enforces the mandatory `MCNK` `0x8000` (`MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP`) flag on chunks with packed `MCAL` layers.
  - Emits an **orphaned `MCLQ` warning** when liquid chunks lack a matching `MCNK` liquid flag or reference dry/unbacked cells.
