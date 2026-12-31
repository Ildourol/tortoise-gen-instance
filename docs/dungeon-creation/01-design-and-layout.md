# 01 · Design & Layout

## Reference Archetype: Walled River-Island City (5-District Non-Linear Hub)

Instead of a straight hallway, a **walled sandstone river-island city** surrounds an elevated central sanctum with water canals and **5 distinct districts** connected by stone bridges:

1. **NW — Entrance Garrison (Entry + Boss 1):**
   - Instance portal at the north edge, stepping down into an enclosed walled courtyard.
   - **Boss 1** holds the southern plaza flanked by two statues/pillars.
   - Exits **south** (toward the *Market Terrace* / *Central Sanctum*) and **east** across a stone bridge into the *Connector Enclave*.
2. **East — Connector Enclave (Central Plaza):**
   - Elongated plaza along the eastern river bank with side alleys and a central bridge crossing **east** to the side island.
   - Connects **north** to the *Entrance Garrison*, **west** to the *Central Sanctum* approaches, and **south-west** across a short bridge to the *Market Terrace*.
3. **SE — Oasis / Side Island (Separate Island + Boss 2):**
   - Reached via a **long stone bridge** heading east/south-east across the river canal onto a lush island.
   - Winding dirt road through flora banks leading to the sanctuary where **Boss 2** guards the island.
4. **SW — Market Terrace (Bazaar + Boss 3):**
   - Wide market terrace filled with carts, tents, crates, and barrels.
   - **Boss 3** waits on a raised **west dais** flanked by curved stairs and statues.
5. **Center — Elevated Central Sanctum (Triangular Platform + Final Boss):**
   - Elevated triangular stone platform hovering at the **heart of the dungeon** between the Garrison, Enclave, and Terrace.
   - Players climb up from surrounding bridges once the wing bosses are cleared to face the **final boss**.

## General Layout Rules for Any New Dungeon / Raid / World Area

- **Avoid straight-line corridors:** Use hub-and-spoke islands, loops, or split wings connected by clear landmarks (bridges, archways, obelisks).
- **Use elevation for boss hierarchy:** Entrance slightly elevated → courtyards at mid-level → water/oasis basins below → final boss on the highest commanding platform (`+5` to `+8 yd` above main plaza).
- **Sightlines:** Frame every boss arena with twin pillars, statues, or a recessed archway so players read the room composition immediately on entry.
- **Scale targets:**
  - *5-Player Dungeon:* 1 ADT tile (`533.33 × 533.33 yd`), `3–5` bosses, `30–50` spawns.
  - *Raid:* 2–4 adjacent tiles, `6–10` bosses, `80–150+` spawns.
  - *Outdoor World Area:* 4–16+ tiles, continuous terrain ridges, settlements on `rect-plateau` pads, distinct `AreaTable.dbc` subzones.


## Multi-Stage Non-Linear Mini-Dungeon Checklist (`OPT-019`)

Validated on a 3-stage generic pattern (`Stage 1: Exterior Courtyard` -> `Stage 2: Interior Hall + Side Alcove` -> `Stage 3: Subterranean Cave` with shortcut loop):

- **Distinct elevations per stage:** Give each stage its own `floor` ID and Z height (e.g. `stage-1-exterior: 12.5`, `stage-2-interior: 14.0`, `stage-3-cave: 6.5`), and set `floor` on every portal, placement, encounter, **and chest** so collision-support checks (`SUPPORT_UNRESOLVED`) resolve cleanly.
- **Avoid straight lines:** Route stages with doglegs/90° turns, include an optional side alcove chest room, and add a locked shortcut gate back to Stage 1.
- **Patrol & pull spacing:** Keep patrol routes and connecting edges at least `6–9 yd` clear of unrelated encounter spawns to prevent `PULL_OVERLAP` errors in `hmd validate --tier full`.
- **Blueprint schema (`urn:hmd:blueprint:2`):** Do not add custom top-level properties (e.g., `creative`); keep procedural/creative budgets, scatter, patrols, rooms, and edges inside `generation`.


## Instance Map Icons & Non-Linear Structure Audit (`OPT-021`)

Reference: `https://wowpedia.fandom.com/wiki/Instance_maps` (Classic, TBC, WotLK, Cataclysm instance map layouts) and `https://mobalytics.gg/wow-forever/guides/dungeon-raid-map` (WoW Forever dungeon/raid route & boss guides: Hall of Thanes 13–18, Ruins of Lordaeron 15–20, Excavation Site 24–29, City of Dalaran 28–33, The Drowned City 35–40, Krol'dok 40–45, Alcaz Prison 48–53, Blackmaw Hold 55–60, Shaper's Terrace 58–60, Barrow Deeps 10p, Hyjal Summit 20p).

### Standard Map Icon Legend (Required on Dungeon Audits)
| Icon / Marker | Meaning in `hmd` Blueprint | Generic Example |
|---|---|---|
| **Entrance Portal (Green/Blue Swirl)** | `portals[role="entrance"]` | `<slug>-entry` |
| **Boss Skull** | `encounters[isBoss=true]` | `<boss-1>`, `<boss-2>`, `<final-boss>` |
| **Door / Locked Gate** | `placements[kind="door"]` | `<wing-gate>`, `<inner-vault-door>`, `<shortcut-gate>` |
| **Treasure / Chest** | `chests[]` | `<alcove-chest>`, `<boss-hoard-chest>` |
| **Transition / Stairs** | `portals[role="transition"]` | `<stage-1-to-2>`, `<stage-2-to-3>` |
| **Exit / Shortcut Loop** | `portals[role="exit"]` + `e-*-shortcut` | `<slug>-exit` |

### Non-Linear Structural Audit Metrics
- **Sinuosity Ratio (`totalPath / straightLineEntryToExit`):** Must be **`>= 1.6`** (reject straight-line dungeons `< 1.3`).
- **3-Stage Benchmark:** Target `>= 3.0` sinuosity with 3 stages, 4+ rooms, an optional side alcove branch (`e-*-alcove`), and a return shortcut loop (`e-*-shortcut`).


### In-Game Minimap & World Map Icon Requirements (`OPT-023`)
Every dungeon bundle must include **both** minimap and world/instance map visuals & icon pins:
- **Minimap (`Textures\Minimap\`):** Emit tile BLPs and update the **full** `md5translate.trs` index (never truncate existing entries). Ensure `client-minimap-index` and `client-blp` artifact roles are present.
- **World / Instance Map (`Interface\WorldMap\<Directory>\`):** Register `WorldMapArea.dbc` / `WorldMapOverlay.dbc` bounds for every stage/floor, and render boss skulls, entrance portal swirl, locked gates, chests, stage transitions, and shortcut exit pins matching the blueprint coordinates.

## Default Strategy: Mix-and-Match / Revamp Mode (Opt-In, Enabled by Default — `OPT-038`)

When creating any new dungeon, **prefer the Mix-and-Match / Revamp approach by default** (combining verified architectural motifs, encounter kits, and room topologies from two complementary reference dungeons plus an outdoor transition courtyard), while keeping pure scratch-built designs available when explicitly requested:

1. **Multi-Stage Hybrid Blending:** Pair distinct spatial feels across 3 stages — e.g., **Outdoor Breach/Courtyard** -> **Interior Wing/Prison/Hall** -> **Flooded Cavern/Sanctum** — connected by bridges, archways, and dogleg turns.
2. **Multi-Thinking Design Pass (required before Round B):** Evaluate every room from 5 perspectives simultaneously:
   - *Player Sightline:* What landmark reads immediately on entering each room?
   - *Pacing & Flow:* Does every stage escalate in tension, elevation, and visual contrast?
   - *Architectural Logic:* Are perimeter walls enclosed (`>= 16` segments, `1.55–1.62×` scale, `17 yd` pitch) with clear gateway openings and zero gaps?
   - *Navmesh & Server Parity:* Does the server `.map` height grid match the client ADT `terrainHeight()` verbatim?
   - *Asset Safety:* Are 100% of `MTEX`, `MMDX`, and `MWMO` paths verified against real client MPQs before packing?
3. **Opt-Out:** To build a single-biome, scratch-only layout instead of Mix-and-Match, explicitly declare `mode: "scratch"` in the brief.
