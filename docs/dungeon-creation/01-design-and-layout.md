# 01 · Design & Layout

## Official *Lost City of the Tol'vir* Map Topology (Source: Uploaded Map + Wowpedia)

The official map is **not** a straight hallway — it is a **walled sandstone river-island city** surrounded by water canals, with **5 distinct districts** connected by stone bridges:

1. **NW — *The Warlord's Garrison* (Entrance + Boss 1: General Husam):**
   - Instance portal at the far north edge, stepping down into an enclosed walled courtyard.
   - **General Husam** holds the southern plaza of the garrison flanked by two statues/pillars.
   - Exits **south** (toward *Terrace of the Augurs* / *Sanctum*) and **east** across a stone bridge into *The Trapper's Enclave*.
2. **East — *The Trapper's Enclave* (Central Connector Courtyard):**
   - Elongated sandstone plaza along the eastern river bank with side alleys and a central bridge crossing **east** to the Oasis island.
   - Connects **north** to *The Warlord's Garrison*, **west** to the *Sanctum* approaches, and **south-west** across a short bridge to *Terrace of the Augurs*.
3. **SE — *Oasis of the Fallen Prophet* (Separate Island + Boss 2: Lockmaw & Augh):**
   - Reached via a **long stone bridge** heading east/south-east across the river canal onto a lush green marshy island.
   - Winding dirt road through palm/fern banks leading to the purple-trimmed sanctuary where **Lockmaw & Augh** guard the island.
4. **SW — *Terrace of the Augurs* (Bazaar + Boss 3: High Prophet Barim):**
   - Wide market terrace filled with carts, tents, crates, and barrels.
   - **High Prophet Barim** waits on a raised golden **west dais** flanked by curved stairs and statues.
5. **Center — *Sanctum of the South Wind* (Triangular Elevated Platform + Final Boss: Siamat):**
   - Iconic **elevated triangular stone platform** hovering right at the **heart of the city** between the Garrison, Enclave, and Terrace.
   - Players climb up from the surrounding bridges once the other bosses are cleared to face **Siamat, Lord of the South Wind**.

## General Layout Rules for Any New Dungeon / Raid / World Area

- **Avoid straight-line corridors:** Use hub-and-spoke islands, loops, or split wings connected by clear landmarks (bridges, archways, obelisks).
- **Use elevation for boss hierarchy:** Entrance slightly elevated → courtyards at mid-level → water/oasis basins below → final boss on the highest commanding platform (`+5` to `+8 yd` above main plaza).
- **Sightlines:** Frame every boss arena with twin pillars, statues, or a recessed archway so players read the room composition immediately on entry.
- **Scale targets:**
  - *5-Player Dungeon:* 1 ADT tile (`533.33 × 533.33 yd`), `3–5` bosses, `30–50` spawns.
  - *Raid:* 2–4 adjacent tiles, `6–10` bosses, `80–150+` spawns.
  - *Outdoor World Area:* 4–16+ tiles, continuous terrain ridges, settlements on `rect-plateau` pads, distinct `AreaTable.dbc` subzones.


## Multi-Stage Non-Linear Mini-Dungeon Checklist (`OPT-019`)

Validated on `blueprints/sunken-bastion-hollowfang.json` (`Stage 1: Exterior Courtyard` -> `Stage 2: Interior Hall + Side Alcove` -> `Stage 3: Subterranean Cave` with shortcut loop):

- **Distinct elevations per stage:** Give each stage its own `floor` ID and Z height (e.g. `stage-1-exterior: 12.5`, `stage-2-interior: 14.0`, `stage-3-cave: 6.5`), and set `floor` on every portal, placement, encounter, **and chest** so collision-support checks (`SUPPORT_UNRESOLVED`) resolve cleanly.
- **Avoid straight lines:** Route stages with doglegs/90° turns, include an optional side alcove chest room, and add a locked shortcut gate back to Stage 1.
- **Patrol & pull spacing:** Keep patrol routes and connecting edges at least `6–9 yd` clear of unrelated encounter spawns to prevent `PULL_OVERLAP` errors in `hmd validate --tier full`.
- **Blueprint schema (`urn:hmd:blueprint:2`):** Do not add custom top-level properties (e.g., `creative`); keep procedural/creative budgets, scatter, patrols, rooms, and edges inside `generation`.


## Instance Map Icons & Non-Linear Structure Audit (`OPT-021`)

Reference: `https://wowpedia.fandom.com/wiki/Instance_maps` (Classic, TBC, WotLK, Cataclysm instance map layouts) and `https://mobalytics.gg/wow-forever/guides/dungeon-raid-map` (WoW Forever dungeon/raid route & boss guides: Hall of Thanes 13–18, Ruins of Lordaeron 15–20, Excavation Site 24–29, City of Dalaran 28–33, The Drowned City 35–40, Krol'dok 40–45, Alcaz Prison 48–53, Blackmaw Hold 55–60, Shaper's Terrace 58–60, Barrow Deeps 10p, Hyjal Summit 20p).

### Standard Map Icon Legend (Required on Dungeon Audits)
| Icon / Marker | Meaning in `hmd` Blueprint | Example (`sunken-bastion-hollowfang`) |
|---|---|---|
| **Entrance Portal (Green/Blue Swirl)** | `portals[role="entrance"]` | `hollowfang-entry` (`60, -40, 12.5`) |
| **Boss Skull** | `encounters[isBoss=true]` | `warden-kestrel`, `archivist-vorak`, `hollowfang-broodmother` |
| **Door / Locked Gate** | `placements[kind="door"]` | `courtyard-bastion-gate`, `inner-vault-door`, `cavern-iron-grate`, `hollowfang-shortcut-gate` |
| **Treasure / Chest** | `chests[]` | `alcove-reliquary-chest`, `broodmother-hoard-chest` |
| **Transition / Stairs** | `portals[role="transition"]` | `hollowfang-to-interior`, `hollowfang-to-cave` |
| **Exit / Shortcut Loop** | `portals[role="exit"]` + `e-*-shortcut` | `hollowfang-exit` (`74, -96, 12.5`) |

### Non-Linear Structural Audit Metrics
- **Sinuosity Ratio (`totalPath / straightLineEntryToExit`):** Must be **`>= 1.6`** (reject straight-line dungeons `< 1.3`).
- **Sunken Bastion of Hollowfang Audit:** `206.2 yd` total path / `57.7 yd` straight-line = **`3.57` sinuosity** (PASS), with 3 stages, 4 rooms, optional side alcove branch (`e-interior-alcove`), and return shortcut loop (`e-cavern-shortcut`).


### In-Game Minimap & World Map Icon Requirements (`OPT-023`)
Every dungeon bundle must include **both** minimap and world/instance map visuals & icon pins:
- **Minimap (`Textures\Minimap\`):** Emit tile BLPs and update the **full** `md5translate.trs` index (never truncate existing entries). Ensure `client-minimap-index` and `client-blp` artifact roles are present.
- **World / Instance Map (`Interface\WorldMap\<Directory>\`):** Register `WorldMapArea.dbc` / `WorldMapOverlay.dbc` bounds for every stage/floor, and render boss skulls, entrance portal swirl, locked gates, chests, stage transitions, and shortcut exit pins matching the blueprint coordinates.
