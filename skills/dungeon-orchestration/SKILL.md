---
name: dungeon-orchestration
description: Generic lead orchestrator role for multi-dungeon creation, multi-agent fan-out, disjoint write ownership, 12-stage universal dungeon workflow, and multi-stage doc verification via src/workflow/doc-usage-verifier.ts.
proficiency: expert
modules:
  - src/workflow/multi-agent-orchestrator.ts
  - src/workflow/doc-usage-verifier.ts
  - src/workflow/iterative-repair.ts
docs:
  - docs/dungeon-creation/README.md
  - AGENTS.md
---

# Multi-Dungeon Orchestration Skill

> **Generic Tooling Scope:** `hmd` is a reusable, theme-agnostic multi-dungeon, raid, and world-area generation tool. Never hardcode specific dungeon names, boss names, or one-off map IDs into `src/`, `skills/`, or `agents/`.

## Input
- One or more dungeon, raid, or world-area briefs (`dungeonId`, biome/theme pack, level band, target stage count).
- Allocated free 3-digit Map IDs (`< 1000` for stock `MoveMapGenerator`), client profile (e.g., 1.12.1), and isolated test constraints.
- Available subagents/workers and active wave ownership table (`src/workflow/multi-agent-orchestrator.ts`).
- Current checkpoint status from `docs/project/v42-checkpoint-ledger.md`.

## Procedure
1. **Preflight & Guards**: Confirm sole writable root (`C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`), read-only protection for `references/` and `docs/prompts/`, and exclusion of `Projects Twow`.
2. **Assign Disjoint Write Ownership**: Partition the work into non-overlapping leaf paths across specialists (`layout-and-design`, `terrain-and-water`, `decoration-and-wmo`, `scripting-mobs-and-loot`, `validation-and-release`). Never assign the same file to two concurrent writers.
3. **Execute the 12-Stage Universal Workflow**:
   1. Brief & scope freeze
   2. Concept & non-linear layout graph
   3. Archetype & native-pattern selection
   4. Shared `HeightfieldSpec` terrain sculpting
   5. Liquid/water volume placement & `MCAL`/`MCSH` baking
   6. Structural WMO shell & wall/corridor assembly
   7. Multi-theme decoration & doodad scatter
   8. Living population & trash pack placement
   9. Boss mechanics IR & dynamic event scripting
   10. Paired forward/rollback SQL generation with ID ceiling checks
   11. Geometry (`G2-G14`), content (`C1-C16`), and `compat-112` verification
   12. Doc-usage verification, iterative repair, and handoff/release gate
4. **20-Step Deep Multi-Round Dungeon Pipeline (target ~15 min — flexible quality budget, never rush)**: Every full dungeon creation/rebuild **must** run across **4 batched multi-agent rounds** (5 dedicated subagents per round = 20 distinct steps, with **6 mandatory sub-test gates** in between). The ~15 min target is for real engineering depth (live asset verification, multi-layer `MCAL`/`MCLQ`/`MDDF`/`MODF` ADT authoring, dialogue SQL, navmesh extraction, and full `npm run verify`), never artificial waiting. Each agent must audit its inputs, cite online WoW references (Wowpedia, Mobalytics, Wowhead, Icy Veins) where relevant, run its sub-test, apply concrete optimizations, and log lessons in `docs/project/self-optimization-history.md`.
   - **Round A — Foundation & Terrain (Steps 1–5):**
     1. `brief-research-agent` — **Default opt-in Mix-and-Match / Revamp Mode (`OPT-038`)**: combine two complementary reference dungeons + an outdoor hybrid courtyard (unless brief explicitly requests `mode: "scratch"`), run online research (Wowpedia/Mobalytics/Wowhead/Icy Veins), and apply a 5-lens multi-thinking pass (sightlines, pacing, wall enclosure, navmesh parity, asset safety).
     2. `map-id-coords-agent` — Reserve free **3-digit Map ID (`< 1000`)** for stock `MoveMapGenerator`, lock tile `32,32` negative world coords (`X,Y ∈ [-533.33, 0]`).
     3. `layout-graph-agent` — Non-linear rooms, doglegs, side alcoves, shortcut loop; **Sub-Test G1:** sinuosity `>= 1.6`.
     4. `ground-floor-agent` — Shared `HeightfieldSpec` terrain plateaus, stepped switchback ramps (`Z` span `>= 6–8 yd`), boss daises.
     5. `textures-water-agent` — `MCAL`/`MCSH` smoothstep blend (`16–24 yd`), water basins, shoreline depth; **Sub-Test G2:** verify every `MTEX` path exists in real client MPQs (zero synthetic stubs).
   - **Round B — Architecture, Decor & Population (Steps 6–10):**
     6. `walls-wmo-agent` — Real verified `MWMO` shells, `door` gates, collision bounds, shortcut seam ramp/trigger.
     7. `decor-hero-agent` — Focal landmarks, boss dais framing, lighting anchors (braziers/lanterns/crystals).
     8. `decor-scatter-agent` — Dense multi-theme `doodad` + `scatter` clutter (`maxScatter` headroom check); **Sub-Test G3:** `validateAdt()` `0` errors, `0` missing `MMDX`/`MWMO`, **non-zero `MCRF` refs (`nDoodadRefs` at `0x10`, `nMapObjRefs` at `0x38`, `holes = 0` at `0x3C`)**, **per-pixel X+Y-bounded `MCAL`**, and **`auditDungeonCompleteness()` PASS** (`>= 80` doodads, `>= 6` WMOs, `>= 16` perimeter walls).
     9. `creatures-patrols-agent` — Trash packs, room-size-matched `display_scale1` (`0.5–0.9` / `1.0–1.2`), patrol routes (`>= 16 yd` clearance from stationary packs/bosses).
     10. `bosses-mechanics-agent` — Boss placements (`1.5–2.2` scale), tanking/kite spacing, 1.12.1-safe multi-phase mechanics & LoS pillar usage.
   - **Round C — Rewards, Scripting, Maps & SQL (Steps 11–15):**
     11. `loot-chests-agent` — Room-tiered `lootTables` (zero orphaned tables), unique final-boss drops, unlockable chests with explicit `floor` tags.
     12. `scripts-dialogue-agent` — EventAI / `broadcast_text` / `script_texts` (never assume `creature_ai_texts` on vMaNGOS) + paired C++ instance module hooks.
     13. `dbc-merge-agent` — Clone a **verified working row** from full base `Map.dbc` (preserving `LoadingScreenID`, `field 16 = -1`, `field 41 = 1.0f`, `field 5 = 0`) and full base `AreaTable.dbc` (**never** overwrite with synthetic stubs).
     14. `minimap-worldmap-agent` — Emit tile BLP, append to **full** `md5translate.trs`, verify `WorldMapArea.dbc` / `WorldMapOverlay.dbc` / `AreaPOI.dbc` icon pins; **Sub-Test G4:** round-trip MPQ extract & hash parity.
     15. `sql-pair-agent` — Emit paired forward/rollback SQL using real verified `display_id1`, `item_template`, `gameobject_template` IDs, clean `loot_id = 0` on trash without loot rows; **Sub-Test G5:** dry-run / schema-column check (`display_id1`, `health_multiplier`, `gold_min`/`gold_max`).
   - **Round D — Packaging, Extraction, Tests & Release (Steps 16–20):**
     16. `hmd-validate-agent` — Run `hmd validate --tier full` (`0` errors) + `hmd compile` + bundle manifest SHA-256 disk check.
     17. `client-mpq-agent` — Pack client-safe `patch-<letter>.mpq`, copy to approved isolated test client `Data\` (`AUTH-01`), verify exact size & SHA-256.
     18. `server-extract-agent` — Sync merged `server\dbc`, build **true height-synced `server\maps\<id>3232.map`** from the ADT's exact `terrainHeight()` (`V9`/`V8` float grid, `gridArea` `u16`-safe `0` — never copy another map's `.map`), add `.tele` shortcuts in `game_tele`, and run `MoveMapGenerator.exe <id> --tile 32,32` with piped stdin `"2\r\n\r\n"` (`AUTH-02`).
     19. `server-db-smoke-agent` — Apply forward SQL to isolated local DB (`AUTH-03`), verify row counts & clean `DBErrors.log`, **restart `mangosd` after `map_template` SQL** (otherwise `.go xyz` returns invalid); **Sub-Test G6:** confirm `mangosd` boots past `Starting Map System` with `0` fatal errors, client `WDB/` wiped after `patch-<letter>.mpq` copy, `.go xyz` lands inside tile `32,32` with visible terrain/WMOs/doodads (not `#00FF00` green), and run playtest walk/wall-collision audit (`hmd playtest plan` + `offline-mock` rehearsal; live `turtle-agent.exe` traversal checking `falling: false`, waypoint reachability, and zero stuck/clipping errors once `AUTH-05` + runtime slot leases are granted — noting `turtle-agent` is headless and cannot visually inspect textures).
     20. `qa-release-handoff-agent` — Run `npm run verify`, update `docs/project/self-optimization-history.md`, verify `local-data/*` stays gitignored, publish clean Git commit/release (`AUTH-06`/`AUTH-08`) when approved.
5. **Multi-Stage Doc Verification**: Run `src/workflow/doc-usage-verifier.ts` at key stage transitions to confirm every agent read and applied the authoritative `docs/dungeon-creation/` rules.
6. **Self-Optimization Logging**: If any bug, gap, or improved rule is discovered inside `hmd`, apply the fix within scope and record it in `docs/project/self-optimization-history.md`.

## Validation
- Every worker reports exact files written, commands executed with exit codes, and confirmation that protected paths were untouched.
- `src/workflow/doc-usage-verifier.ts` passes with zero missing required doc citations.
- No overlapping file edits or unresolved cross-package interface mismatches exist.
- `npm run verify` passes after integration.

## Failure Handling
- **Ownership conflict / concurrent edit**: Stop both workers immediately, reconcile the file state, reassign a single sole owner, and re-run verification.
- **Stage gate failure**: Do not advance downstream stages. Route findings back to the sole owner or trigger `src/workflow/iterative-repair.ts`.
- **Missing external authorization (`AUTH-01`–`AUTH-08`)**: Stop before touching external client/server/DB paths, report the pending gate ID, and await owner approval.
