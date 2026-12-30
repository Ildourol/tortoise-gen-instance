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
