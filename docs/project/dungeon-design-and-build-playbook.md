# Dungeon, Raid & Outdoor Area Design / Build Playbook

> **Purpose:** Reusable engineering playbook + copy-paste prompt captured from real **V1 → V9** lessons building *Lost City of the Tol'vir* (`Map 60002`) in `hmd` for WoW 1.12.1 / Turtle WoW. Use this for the next **dungeon**, **raid**, or **outdoor world zone**.

---

## 1. Copy-Paste Prompt for a New Dungeon / Raid / World Area

```text
Build a new WoW 1.12.1 / Turtle WoW [dungeon | raid | outdoor area] named "<NAME>" (Map <ID>) inside this workspace using hmd.

Follow docs/project/dungeon-design-and-build-playbook.md:
1. Reference & Layout: If a local reference video is provided, extract 1 frame every 5 seconds with FFmpeg into local-data/ and inspect frames across EVERY room/wing before placing anything.
2. Multi-Tier Terrain: Define a single shared HeightfieldSpec in src/geometry/heightfield.ts (non-flat: stepped entrances, recessed channels/canals, raised boss daises, undulating outer terrain, MCLQ water where appropriate). Use it as the sole source of truth for ADT MCVT, M2/WMO Z seating, and SQL spawn position_z.
3. Verified Assets ONLY: Verify every MTEX, MMDX, and MWMO path verbatim against the real client MPQs (texture.MPQ, model.MPQ, wmo.MPQ) using src/assets/verify-mpq.ts BEFORE packing. Never guess subfolder names. Never use indoor/zone-scale WMOs as courtyard props.
4. Correct WoW 1.12.1 ADT Binary Layout:
   - Exact MCNK header offsets (ofsAlpha at 0x24, sizeAlpha at 0x28, nMapObjRefs at 0x38, holes at 0x3C = 0).
   - Set MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP (0x8000) on all chunks with packed 4-bit MCAL.
   - Sample MCAL row/col along world X/Y properly (ay -> decreasing X from posX, ax -> decreasing Y from posY) to prevent chunk checkerboard stripes.
   - Set MODF offset 0x3E = 0 (never WotLK scale 1024).
   - Preserve Map.dbc, AreaTable.dbc, and full md5translate.trs.
5. Theme Decoration & Enclosures: Frame rooms with scaled-up perimeter walls (1.5x–1.6x) and flanking bastion WMOs, colonnades, braziers/lamps, statues, vegetation rings, and area-specific clutter (crates, barrels, pottery, tents). Leave clear boss sightlines and bridge openings.
6. Spawns, Packs & Loot: Populate 30–60+ spawns (friendly questgiver at entrance, trash packs in every room, bosses on distinct daises). Add real existing item_template drops to BOTH bosses (rares + epic chase + normal green gear + potions + gold) AND trash mobs (green gear + cloth/leather + potions + coins).
7. Validation & Multi-Pass Audit: Run validateAdt() (0 errors), extractAdtAssetPools(), buildAuditLoopReport(), and renderHeightfieldSvg(). Test live coordinates/spawns with turtle-agent.exe (remember it is headless — request one real WoW client screenshot to visually verify MCAL blending and wall silhouettes).
```

---

## 2. Hard-Won Technical Rules (V1 → V9 Lessons)

| Area | Bug We Actually Hit | Correct Rule Going Forward |
|---|---|---|
| **Terrain Flatness** | V1–V6 were flat at `z = 10.0` across almost the entire map. | Always use multi-tier `HeightfieldSpec` (`spanZ >= 6–10 yd` for dungeons, `12–30 yd` for raids/outdoor zones). |
| **Ground Checkerboard Stripes** | V8 had sharp striped green/cobblestone seams at chunk borders. | In WoW 1.12.1 `MCAL`, **row (`ay`) = decreasing world `X`**, **col (`ax`) = decreasing world `Y`**. Always use wide `smoothstep` transitions. |
| **Silent Missing Walls** | V6 shipped 7 wrong `MMDX` subfolders (e.g., `QuirajWall` instead of `QuirajRuins`); WoW silently skips missing models! | Always verify every `MTEX`/`MMDX`/`MWMO` path verbatim against `texture.MPQ`/`model.MPQ`/`wmo.MPQ`. |
| **Wall Silhouette Too Thin** | At `scale = 1024`, thin dungeon walls looked completely open from afar. | Use `scale = 1500–1700` on perimeter walls + flanking bastion tower WMOs (`QuirajTowerBase.wmo`) at corners and mid-spans. |
| **Harsh Ground Textures** | `ThousandNeedlesGrass.blp` looked neon green under stone bridges. | Prefer muted natural tones (`BarrensBaseGrass.blp`, `TanarisSandBase01.blp`, `ArathiHighlandsCityFloor.blp`, `CobraPillarTile01.blp`). |
| **`ERROR #132` Client Crash** | V4 shifted `MCNK` header offsets `0x24–0x3C` by `+4`, missed `0x8000` alpha flag, and wrote `1024` into `MODF` `0x3E`. | Always run `validateAdt()` from `src/formats/adt/index.ts` and require **`0` errors**. |
| **Zone-Scale / Indoor WMOs** | `Ahn_Qirajwall01..03.wmo` were `436–1,012 yd` wide; `ZulGurubRuins02.wmo` was flagged indoor (`0x2005`). | Read real `MOHD` bounding boxes and `MOGP` outdoor flags before placing any WMO. |
| **Empty Loot & Sparse Mobs** | V1–V6 had `loot_id = 0` on all bosses and only 18 spawns. | Populate **both** bosses and trash in `creature_loot_template` using verified `item_template` IDs + appropriate `gold_min`/`gold_max`. |
| **Stale Server State** | Live `turtle-agent.exe` saw old V1 spawns until `mangosd` restarted. | Always restart `mangosd` (or `.reload creature_loot_template`) after DB updates, then re-verify live. |

---

## 3. Scaling From Dungeon → Raid → Outdoor World Area

- **5-Player Dungeon (1 ADT tile, e.g., `32,32`):**
  - `250–350` M2 props, `20–30` outdoor WMOs, `30–50` spawns, `3–5` bosses.
  - Boss loot: `4` rares + `1` epic chase + `2` greens + potions (`50s–2g50s`). Trash: `8` greens (`10%` group) + cloth/leather/potions.
- **Raid (2–4 adjacent ADT tiles):**
  - Separate `HeightfieldSpec` bounds with **bit-for-bit identical heights across tile seams** (sample shared world `(wx, wy)`).
  - `600–1,200` M2 props, `50–100` WMOs, `80–150+` spawns, `6–10` bosses, epic-primary boss loot tables.
- **Outdoor World Area (4–16+ ADT tiles):**
  - Keep dune/hill macro-relief continuous (`spanZ = 20–60 yd`), reserve flat settlements/roads with `rect-plateau` zones, and place `AreaTable.dbc` subzones cleanly per chunk `areaId`.
