# Modular Dungeon, Raid & World-Area Creation Suite

> **Purpose:** Generic, self-optimizing reference library for creating **any** custom dungeon, raid, or outdoor zone in `hmd` across any theme pack. Every agent building or optimizing content in `hmd` reads and extends these docs.

## Documents in This Suite

| File | Covers |
|---|---|
| **[01-design-and-layout.md](01-design-and-layout.md)** | Macro island/hub topology, 5-district river-island reference archetype (districts + canals + bridges), sightlines, flow, and scaling to raids / world areas. |
| **[02-terrain-and-water.md](02-terrain-and-water.md)** | Shared `HeightfieldSpec`, `MCVT` elevations, `MCLQ` water, WoW 1.12.1 `MCAL` row/col orientation (`ay -> -X`, `ax -> -Y`), `0x8000` flag, and natural texture palettes. |
| **[03-walls-wmos-and-decor.md](03-walls-wmos-and-decor.md)** | Verbatim `MTEX`/`MMDX`/`MWMO` MPQ verification, `MOHD`/`MOGP` outdoor checks, `MODF` `0x3E = 0`, wall scaling (`1.5–1.6×`), bastions, colonnades, lighting, clutter, and oasis flora. |
| **[04-creatures-bosses-and-loot.md](04-creatures-bosses-and-loot.md)** | Multi-boss roster & EventAI scripting patterns, spawn packing, Z-height seating, boss + trash `creature_loot_template` design, gold ranges, and `mangosd` reloads. |
| **[05-validation-playtest-and-release.md](05-validation-playtest-and-release.md)** | `validateAdt()`, `buildAuditLoopReport()`, `renderHeightfieldSvg()`, `turtle-agent.exe` headless sweeps, client screenshot verification, and GitHub Release publishing. |
| **[06-dungeon-archetypes-and-boss-patterns.md](06-dungeon-archetypes-and-boss-patterns.md)** | **30-agent** searchable index of Cataclysm (10), Classic (9), TBC (5), and WotLK (6) dungeon archetypes, decor kits, boss mechanics, and vMaNGOS 1.12.1 EventAI/C++ patterns. |

## Quick Workflow

1. **Research & Map:** Collect official map + video frames (`fps=1/5` via FFmpeg into `local-data/`).
2. **Non-Linear Layout:** Avoid straight-line corridors. Mix **small alcoves** (`24×24`), **medium plazas** (`48×44`), and **large boss arenas** (`72×64`) connected by bends, doglegs, stairs, and bridges (hub-and-spoke or figure-8).
3. **Heightfield:** Define one shared `HeightfieldSpec` in `src/geometry/heightfield.ts` (`spanZ >= 8 yd` for dungeons; two-step embankments and raised boss daises).
4. **Mixed-Theme Assets:** Blend complementary desert/theme asset kits (e.g., Tanaris + Uldaman + Silithus/AQ + Badlands + Barrens + Durotar + Thousand Needles) and verify every `MTEX`/`MMDX`/`MWMO` path verbatim against real client MPQs via `src/assets/verify-mpq.ts`.
5. **Build ADT + MPQ:** Run `validateAdt()` (`0` errors), preserve `Map.dbc`, `AreaTable.dbc`, and full `md5translate.trs`.
6. **DB, Scaled Mobs, Dialogue & Loot:** Sync spawns (`position_z` from `HeightfieldSpec`), match **creature scale to room size** (`0.5–0.9` small adds/scorpids/pygmies, `1.0–1.2` humanoids, `1.5–2.2` bosses), add **EventAI `creature_ai_texts` + `creature_ai_scripts` say/yell lines** (aggro, low-HP/phase, periodic, death, OOC ambient), and populate **room-tiered boss & trash loot** using real `item_template` IDs (including `Elemental Earth`/`Air` where themed).
7. **Audit & Release:** Run `buildAuditLoopReport()` (check sinuosity, creature scale diversity, say scripts, and unique doodad diversity), render `renderHeightfieldSvg()`, test with `turtle-agent.exe`, visually confirm in the WoW client, update `SHA256SUMS.txt`, and log new lessons in [../project/self-optimization-history.md](../project/self-optimization-history.md).

## Upstream Tool App Library & Multi-Stage Doc Verification

Clean-room TypeScript modules in `hmd` distill concepts from **5** audited read-only reference repos (no upstream code copied or vendored), paired with mandatory doc-usage verification:

| Clean-Room Module | Upstream Design References (Pinned Commit) | Key Capabilities |
|---|---|---|
| `src/compiler/terrain-tools.ts` | `stonegiant` (`2675c52`), `vale` (`38550d5`), `noggit-cinder` (`f0cbf27`), `salmiak-celguar` (`92e42a1`), `MangosSuperUI` / `Yafrovon` (`c04f490`) | `MCNK` terrain authoring, normals, holes, shadows, `MCCV`, alpha-layer helpers. |
| `src/geometry/water-tools.ts` | `stonegiant` (`2675c52`), `noggit-cinder` (`f0cbf27`), `vale` (`38550d5`) | Basin flood fill, river bank DDA walk, planar ramps, surface plane fit, shoreline depth. |
| `src/geometry/map-check.ts` | `noggit-cinder` (`f0cbf27`), `MangosSuperUI` / `Yafrovon` (`c04f490`) | Object grounding audit/fix, WMO overlap & duplicate detection, `G2–G14` world-pack verifier. |
| `src/formats/adt/diff-and-id.ts` | `stonegiant` (`2675c52`), `vale` (`38550d5`), `salmiak-celguar` (`92e42a1`), `MangosSuperUI` / `Yafrovon` (`c04f490`) | Index-space canonicalization, semantic diff, minted placement IDs, Vanilla ID ceilings, `MCLQ`/`MCSH` coding. |
| `src/quality/compat-112.ts` | `noggit-cinder` (`f0cbf27`), `MangosSuperUI` / `Yafrovon` (`c04f490`) | Unified Vanilla 1.12.1 compatibility linter & `C1–C16` cross-table content audit. |
| `src/server-export/sql-forward.ts` | Paired SQL contract (`hmd-sql-pair-1`) | Emits `movement_type = 2` for waypoint spawns plus `scale`, `mingold`, `maxgold` on `creature_template`. |
| `src/workflow/doc-usage-verifier.ts` | Internal `hmd` governance gate | Verifies all **13** canonical docs are consulted across **>= 2** stages (`design`, `plan`, `compile`, `validate`, `review`) with SHA-256 hashes and rule-level pass/fail evidence. |

> **Related:** [../project/dungeon-design-and-build-playbook.md](../project/dungeon-design-and-build-playbook.md) · [../project/self-optimization-history.md](../project/self-optimization-history.md)


## 20-Step Deep Multi-Round Dungeon Pipeline (~15 min)

Every complete dungeon creation or rebuild executes **4 sequential multi-agent rounds** (5 dedicated subagents per round = **20 steps**) with **6 mandatory sub-test gates (`G1–G6`)**:

| Round | Steps | Sub-Test Gate |
|---|---|---|
| **Round A: Foundation & Terrain** | 1. Online research & roster → 2. Free **3-digit Map ID (`< 1000`)** & tile `32,32` negative coords → 3. Non-linear layout graph → 4. Shared `HeightfieldSpec` terrain & ramps → 5. Smoothstep textures (`16–24 yd`) & water basins | **G1:** sinuosity `>= 1.6` · **G2:** every `MTEX` verified in real client MPQs |
| **Round B: Architecture, Decor & Population** | 6. Real `MWMO` shells & gates → 7. Hero landmarks & lighting anchors → 8. Dense multi-theme `doodad` + `scatter` → 9. Trash packs, scales & patrols (`>= 16 yd` clearance) → 10. Bosses & 1.12.1-safe multi-phase mechanics | **G3:** `validateAdt()` `0` errors + `0` missing `MMDX`/`MWMO` |
| **Round C: Rewards, Scripting, Maps & SQL** | 11. Room-tiered `lootTables` (zero orphans) & chests → 12. EventAI / `broadcast_text` / module hooks → 13. Full base `Map.dbc` (clone working row: `LoadingScreenID`, `field 16=-1`, `field 41=1.0f`, `field 5=0`) & `AreaTable.dbc` → 14. Full `md5translate.trs` + minimap BLP + world-map POI pins → 15. Paired forward/rollback SQL with real `display_id1` & `item_template` IDs | **G4:** round-trip MPQ extract & hash parity · **G5:** live DB schema/column check (`loot_id=0` on empty trash) |
| **Round D: Package, Extract, Smoke & Release** | 16. `hmd validate --tier full` (`0` errors) + `hmd compile` → 17. Pack & copy client-safe `patch-<letter>.mpq` (`AUTH-01`) → 18. Sync `server\dbc`, build `<id>3232.map`, run `MoveMapGenerator.exe <id> --tile 32,32` (`AUTH-02`) → 19. Apply SQL (`AUTH-03`), verify row counts & restart `mangosd` → 20. `npm run verify`, optimization log, gitignore check, release (`AUTH-06`/`AUTH-08`) | **G6:** `mangosd` boots past `Starting Map System` cleanly & `.go xyz` lands inside tile `32,32` |

> **Mandatory Multi-Round Execution Rule (`OPT-029`):** Do **not** rush or collapse the 20 steps into a single script. Run all 4 rounds deliberately (~15 min end-to-end budget for a full dungeon build) with real design thinking, online research, sub-tests `G1–G6`, and concrete optimizations logged at each gate.


### Flexible ~15-Minute Deep-Engineering Target (`OPT-031`)
The `~15 min` budget is a **quality target, not a strict timer** (never sleep or pad artificially). Spend real engineering time across the 20 steps on:
1. **Mix-and-Match / Revamp Mode (default opt-in, `OPT-038`):** Combine two complementary reference dungeons + an outdoor hybrid courtyard using a 5-lens multi-thinking pass (sightlines, pacing, wall enclosure, navmesh parity, asset safety).
2. Live client MPQ asset verification (`MTEX`/`MMDX`/`MWMO` byte-for-byte — zero synthetic stubs, preventing `#00FF00` green terrain & invisible objects)
3. Multi-layer per-pixel X+Y-bounded `MCAL` + `MCLQ` water + enclosed `MDDF`/`MODF` doodads/WMOs with **populated `MCRF` (`nDoodadRefs` at `0x10`, `nMapObjRefs` at `0x38`, `holes = 0` at `0x3C`)** + `auditDungeonCompleteness()` PASS
4. True height-synced server `<id>3232.map` (`V9`/`V8` float grid, `gridArea` `u16`-safe `0`, **never** copied from another map) + `MoveMapGenerator` navmesh extraction + `.tele` shortcuts in `game_tele` + `mangosd` restart check
5. Boss mechanics + `script_texts` dialogue + paired forward/rollback SQL using verified vMaNGOS columns (`display_scale1`, `spawntimesecsmin`/`spawntimesecsmax`, `gold_min`/`gold_max`, `health_multiplier`) + full `npm run verify` suite.
