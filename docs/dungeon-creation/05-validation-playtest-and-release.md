# 05 · Validation, Playtest & Release

## Automated Checks (Required Before Every Release)
1. **ADT structural check:** `validateAdt()` from `src/formats/adt/index.ts` → **`0` errors**.
2. **Asset pool check:** `extractAdtAssetPools()` + `verifyAdtAssetRefs()` → **`0` missing paths**.
3. **Terrain non-flat check:** `sampleHeightfieldStats()` → **`isFlat: false`** (`spanZ >= 6 yd` for dungeons).
4. **Multi-pass audit ledger:** `buildAuditLoopReport()` from `src/v42/audit-loop.ts` → **`latestOk: true`**, `regressions: []`.
5. **Headless visual map:** `renderHeightfieldSvg()` → inspect elevation contours, water basins, boss markers, and walk path.
6. **App test suite:** `npm run verify` → **`313/313` tests passing** (`tsc --noEmit` + `node --test` + `tsc` + CLI `--help`).

## V7 Verification Modules (Clean-Room Static Gates)
1. **Unified Vanilla 1.12.1 compatibility linter (`checkVanilla112Compat` in `src/quality/compat-112.ts`):**
   - Checks missing referenced models (`COMPAT_MISSING_MODEL`), high-res terrain holes (`COMPAT_HIGH_RES_HOLES`), unknown `AreaTable` IDs (`COMPAT_UNKNOWN_AREA_ID`), unsupported liquid IDs / `MH2O` chunks (`COMPAT_UNSUPPORTED_LIQUID`), non-zero `MODF 0x3E` (`COMPAT_MODF_0X3E_NONZERO`), packed `MCAL` missing `MCNK` flag `0x8000` (`COMPAT_MCAL_MISSING_0X8000`), and **empty `MCRF` reference sums when `MDDF`/`MODF` is non-empty (`COMPAT_EMPTY_MCRF_REFS`)**.
   - **Pre-deploy live-test hygiene:** Always restart `mangosd` after applying `map_template` SQL (it loads `map_template` once at boot; otherwise `.go xyz` returns invalid!), and always close WoW + delete `WDB/` after replacing any `patch-<letter>.mpq`.
2. **World-pack geometry verifier G2–G14 (`auditWorldPackGeometry` in `src/geometry/map-check.ts`):**
   - Runs static placement checks: `G2` WMO overlaps, `G3` duplicate WMOs, `G4` prop-inside-WMO, `G5` floating/buried objects, `G6` spawn ground clearance, `G7` patrol waypoint ground clearance, `G8` chunk seam cracks, `G9` terrain holes without WMO cover, `G10` WMO bounds validity, `G11` scale validity, `G12` spawn inside WMO bounds, `G13` duplicate consecutive patrol waypoints, and `G14` non-finite coordinate hygiene.
3. **Canonical ADT semantic diff (`canonicalizeAdtIndexSpaces`, `diffAdtSemantic` in `src/formats/adt/diff-and-id.ts`):**
   - Normalizes `MTEX`/`MMDX`/`MWMO` pools into sorted, slash-normalized, case-folded index spaces, remaps `textureRefs`/`mddfRefs`/`modfRefs`, and reports pool additions, removals, and reference changes independently of raw ordering.
4. **Mandatory multi-stage doc-usage verification (`src/workflow/doc-usage-verifier.ts`):**
   - Verifies ALL **13** canonical dungeon-creation & supporting docs (`DEFAULT_DOC_REQUIREMENTS`: 7 dungeon-creation docs + 6 supporting docs) are consulted at **>= 2 distinct stages** across `design`, `plan`, `compile`, `validate`, and `review`.
   - Enforces SHA-256 content-hash matching and rule-level `checkedRuleIds` / `passedRuleIds` evidence (`missing-stage`, `insufficient-stages`, `missing-rule`, `failed-rule`, `hash-mismatch`, `missing-hash`).

## Live Testing (`turtle-agent.exe` vs Real WoW Client)
- **`turtle-agent.exe` (headless protocol bot):**
  - Verifies login, `.tele <name>`, exact `(x, y, z)` coordinates, `falling: false`, `parse_errors: 0`, and live NPC spawn detection across rooms.
  - **Limitation:** Has **no 3D renderer** — it cannot see missing walls, `MCAL` stripes, or texture palettes.
- **Real WoW 1.12.1 Client Check:**
  - Always replace `Data/patch-b.mpq` and **delete `WDB/`** before launching.
  - Take at least one screenshot looking across the main courtyard toward a bridge/wall seam to verify `MCAL` blending, wall height/thickness, and lighting.

## Backup & Publishing Hygiene

- Check the actual storage engines before applying SQL. For MyISAM tables, a transaction rollback cannot undo writes. Capture a consistent backup and rehearse the paired forward and reverse operations on temporary copies of the live table definitions. Check exact owned IDs immediately before deployment and reconcile row state before any retry.
- Recover files immediately when a file installation fails before SQL is sent. Once SQL execution starts, preserve the installed files if the database outcome is uncertain. Read back the owned rows and classify the outcome before deciding whether to finish activation or use paired SQL and file rollback.
- Rebuild server height grids from serialized ADT vertex values and verify shared V9 seams. Compare client and server wet-cell placement when emitting `MLIQ`. Verify WMO interiors, bridge decks, and wall collision separately with compatible VMAP and MMAP output.
- Use the target extractor's dry-liquid sentinel when encoding `MLIQ`. The vMaNGOS `z1.4` terrain builder expects `-500.0` for absent liquid. Verify the resulting tile exists and contains polygons even when the extractor exits successfully. Check that the intended bridge deck, entrances, and return route share a traversable component.
- Always back up the previous `patch-b.mpq` to `artifacts/<slug>/deploy-backup/patch-b-v<N>.mpq` before overwriting.
- Never commit extracted game assets, `.mpq` files, or real credentials to Git source history.
- Publish compiled binaries (`patch-b.mpq`, `turtle-agent.exe`) only to **GitHub Releases** alongside an updated `SHA256SUMS.txt`.
- Log every internal `hmd` fix or new doc in [../project/self-optimization-history.md](../project/self-optimization-history.md).


## vMaNGOS Extractor Limitations for Custom Maps (`OPT-026`)

Verified live against `Projects Twow\vmangos-test-builds\stage-extractors\Extractors\`:
- **`MapExtractor.exe`:** Reads only `patch.MPQ` through `patch-9.MPQ` (skips `patch-a.mpq`, `patch-b.mpq`, `patch-c.mpq`, etc.) and has no single-map CLI flag.
- **`MoveMapGenerator.exe` (`contrib/mmap/src/MapBuilder.cpp` lines 162, 174, 190–209):** Hardcodes a **3-digit Map ID** (`substr(0, 3)`, `substr(3, 2)`, `substr(5, 2)`), so any custom map with a 4–5 digit ID (`>= 1000`) is skipped with `Tile [32,32] not found in valid tile range!`.
- **Long-term fix:** Patch `MapBuilder.cpp` to parse variable-width Map IDs (strip `.map` and slice the last 4 digits as `tileY` / `tileX`, the prefix as `mapID`) and rebuild `MoveMapGenerator.exe`, **or** assign custom maps unused IDs `< 1000` (e.g. `900–999`).

## Server `.map`, Navmesh, SQL & Teleport Checklist (`OPT-037` / `OPT-038`)
- **True height-synced `<id>3232.map` (never copy another map's `.map`!):** Populate the `MHGT` chunk (`V9` `129×129` + `V8` `128×128` floats, `gridHeight=minZ` at `0x38`, `gridMaxHeight=maxZ` at `0x3C`, `flags=0` at `0x34`) from the exact same `terrainHeight(wx, wy)` function used by the client ADT. Keep `gridArea` (`0x2C`) within `uint16` (`0–65535`; use `0` if custom `AreaTable` IDs exceed `65535`).
- **Regenerate navmesh after `.map` changes:** Run `MoveMapGenerator.exe <id> --tile 32,32` with piped stdin `"2\r\n\r\n"` and verify non-zero `<id>.mmap` and `<id>3232.mmtile`.
- **Verified vMaNGOS SQL column names:**
  - `creature_template`: `display_id1`, `display_scale1` (not `scale`), `health_multiplier`, `mana_multiplier`, `gold_min`, `gold_max`.
  - `creature` / `gameobject`: `spawntimesecsmin`, `spawntimesecsmax` (not `spawntimesecs`).
  - Set `wander_distance = 0` when `movement_type = 0` to eliminate `DBErrors.log` warnings.
- **Quick GM `.tele` shortcuts:** Add stage entries to `game_tele` (disjoint IDs) so testers can jump straight in with `.tele <slug>` / `_s2` / `_s3`.
- **Completeness gate (`auditDungeonCompleteness()`):** Require `ok: true`, `errorCount: 0` (`holes=0`, `missingAssetCount=0`, non-empty `MCRF`, `>= 80` doodads, `>= 6` WMOs, `>= 16` perimeter walls, bounded `MCAL`).
