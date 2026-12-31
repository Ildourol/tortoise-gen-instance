# Modular Dungeon, Raid & World-Area Creation Suite

> **Purpose:** Detailed, self-optimizing reference library distilled from **V1 → V9** of *Lost City of the Tol'vir* (`Map 60002`), Wowhead (`zone=5396`), Wowpedia, and the official in-game map. Every agent building or optimizing a dungeon, raid, or outdoor zone in `hmd` reads and extends these docs.

## Documents in This Suite

| File | Covers |
|---|---|
| **[01-design-and-layout.md](01-design-and-layout.md)** | Macro island/hub topology, official Tol'vir map breakdown (5 districts + canals + bridges), sightlines, flow, and scaling to raids / world areas. |
| **[02-terrain-and-water.md](02-terrain-and-water.md)** | Shared `HeightfieldSpec`, `MCVT` elevations, `MCLQ` water, WoW 1.12.1 `MCAL` row/col orientation (`ay -> -X`, `ax -> -Y`), `0x8000` flag, and natural texture palettes. |
| **[03-walls-wmos-and-decor.md](03-walls-wmos-and-decor.md)** | Verbatim `MTEX`/`MMDX`/`MWMO` MPQ verification, `MOHD`/`MOGP` outdoor checks, `MODF` `0x3E = 0`, wall scaling (`1.5–1.6×`), bastions, colonnades, lighting, clutter, and oasis flora. |
| **[04-creatures-bosses-and-loot.md](04-creatures-bosses-and-loot.md)** | Canon *Lost City of the Tol'vir* bosses & trash, spawn packing, Z-height seating, boss + trash `creature_loot_template` design, gold ranges, and `mangosd` reloads. |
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


## 10-Agent Sequential Stage-Wave Workflow

When generating or rebuilding a complete dungeon, execute **10 sequential agent waves** (one agent per stage, each validating and handing off to the next):

| Wave | Agent Role | Primary Output | Gate Before Next Wave |
|---|---|---|---|
| **Wave 1** | Ground / Floor Builder | `rooms`, `operations`, `edges`, stage Z elevations | Non-linear topology & floor heights frozen |
| **Wave 2** | Textures & Water | Texture palettes, `MCAL`/`MCSH` rules, water basins | Surface contrast & wet/dry zones documented |
| **Wave 3** | Walls, Gates & WMOs | `wmo` shells, `door` gates, shortcut barrier | Collision bounds & `floor` tags verified |
| **Wave 4** | Design & Decorations | Placed `doodad` props, lighting, `scatter` clusters | All props seated on stage floor height |
| **Wave 5** | Creatures & Patrols | Trash packs, creature scales, `patrols` | `>= 6–9 yd` clearance from unrelated spawns |
| **Wave 6** | Bosses & Mechanics | Boss arenas, `isBoss` placements, phase mechanics | Arena spacing & progression order checked |
| **Wave 7** | Loot Tables & Chests | `lootTables`, unlockable `chests`, reward tiers | Unlock links & floor tags valid |
| **Wave 8** | Scripts & Dialogue | EventAI say/yell, paired SQL, instance module | Rollback pair & ID ceiling verified |
| **Wave 9** | Connections & Transitions | `portals`, stage transitions, shortcut loops | Sinuosity `>= 1.6`, no broken links |
| **Wave 10** | Final Verifications & Tests | `validate --tier full`, `npm run check`, `compile` | `0` errors + complete bundle manifest |

> **Mandatory Multi-Round Execution Rule (`OPT-024`):** Do **not** rush or replace the 10 waves with a single script. Always spawn **5 dedicated subagents for Waves 1–5**, wait for all 5 reports, then spawn **5 dedicated subagents for Waves 6–10**. Each agent must perform real design thinking, audit upstream outputs, consult online references (Wowpedia, Mobalytics, Wowhead, Icy Veins) where relevant, and recommend/apply concrete optimizations before passing its gate.
