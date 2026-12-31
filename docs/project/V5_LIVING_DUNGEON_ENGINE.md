# V5 Living Dungeon Generation Engine

This document summarizes the **V5 Living Dungeon Generation Engine** upgrade for `hmd`, covering its core completeness pillars, content libraries, evaluation model, reference benchmark targets, release acceptance checklist, and client build snapshot reconciliation.

> [!NOTE]
> This summary is a design and governance overview. Any external deployment, client MPQ copy, extractor run, DB migration, or attached playtest remains gated by [v42-authorization-register.md](v42-authorization-register.md) (`AUTH-01`–`AUTH-08`).

## 1. Five Completeness Pillars

1. **Structural Integrity & Navigation** — Watertight geometry, verified portals, clean floor/ramp transitions, zero falling-through-world gaps, and extractor-ready collision for `maps/`, `vmaps/`, and `mmaps/`.
2. **Architectural & Spatial Quality** — Readable sightlines, purposeful wing pacing, intentional loops/shortcuts, landmark framing, and varied room proportions across the full footprint.
3. **Environmental Storytelling & Dressing** — Multi-layered props, lighting, and narrative clusters that explain who built the space, who occupies it now, and what happened there.
4. **Living Population & Encounter Pacing** — Believable patrol routes, idle behaviors, faction camps, trash pack spacing, and clear boss arena setups rather than static dummy spawns.
5. **Verification, Provenance & Rollback** — Deterministic generation, immutable bundles, paired forward/rollback SQL, honest compatibility tracking, and versioned lessons captured in [knowledge/README.md](../../knowledge/README.md).

## 2. Content Libraries

### 2.1 Fifteen Theme Packs

The V5 engine standardizes **15 theme packs**, each bundling tileset palettes, fog/lighting curves, ambient sound hooks, surface decals, and compatible prop kits:

1. Ancient Sandstone Ruin
2. Sunken Flooded Temple
3. Overgrown Jungle Sanctum
4. Dwarven Forged Vault
5. Undead Crypt & Ossuary
6. Arcane Library & Observatory
7. Bandit Hideout & Smuggler Cove
8. Volcanic Obsidian Fortress
9. Fungal Cavern & Deep Warren
10. Frostbound Citadel
11. Cursed Manor & Estate
12. Scarlet / Crusader Keep
13. Fel-Tainted Spire
14. Goblin / Gnome Engineering Bay
15. Natural Limestone Cave System

### 2.2 Thirty Room Archetypes

Layouts compose from **30 canonical room archetypes**:

| Category | Archetypes |
|---|---|
| **Entry & Transition (6)** | Grand Entrance Hall, Gatehouse, Guard Post, Descending Stairwell, Connecting Corridor, Flooded/Broken Bridge |
| **Core Exploration (8)** | Central Hub / Atrium, Pillared Nave, Split Junction, Balcony Overlook, Courtyard / Cloister, Cavern Chamber, Collapse / Bypass Tunnel, Shortcut Gate Room |
| **Lore & Utility (8)** | Ancient Library, Alchemy Lab, Forge / Foundry, Armory / Barracks, Mess Hall / Quarters, Treasury / Vault, Ritual Chamber, Prison / Holding Cells |
| **Climax & Specialty (8)** | Mini-Boss Arena, Main Boss Sanctum, Amphitheater, Sunken Cistern, Catacomb Alcoves, Observation Deck, Shrine / Altar Room, Exit / Return Portal Chamber |

### 2.3 Seven Decoration Layers

Dressing is applied in **7 ordered layers** to keep density predictable and prevent z-fighting or clutter from blocking navigation:

1. **Structural** — Pillars, arches, trims, buttresses, and framing beams.
2. **Architectural** — Doors, gates, railings, stairs, balconies, and wall reliefs.
3. **Functional** — Tables, racks, braziers, anvils, crates, bookshelves, and cages.
4. **Narrative** — Banners, corpses, broken weapons, ritual circles, spilled relics, and signage.
5. **Foliage / Organic** — Vines, moss, mushrooms, roots, rubble, and water-edge reeds.
6. **Lighting / FX** — Sconces, hanging lamps, fire bowls, dust/mist emitters, and glow accents.
7. **Micro-Clutter** — Coins, scrolls, shards, bones, pebbles, and small edge-aligned props.

### 2.4 Twelve Living Population Behaviors

Creatures and NPCs are authored using **12 reusable living population behaviors**:

1. **Static Gate Guard** — Anchored sentry framing doorways and choke points.
2. **Looping Patrol** — Timed waypoint circuit covering corridors or hubs.
3. **Linked Pack** — Coordinated trash group with defined pull radius and leash.
4. **Ambient Worker** — Non-combat/idle craft, mining, smithing, or sweeping loop.
5. **Ritualist Circle** — Channeled casting formation around a focal object or altar.
6. **Roaming Beast** — Short-radius organic wander within natural/cavern pockets.
7. **Perched Lookout** — Elevated or alcove watcher supporting sightline storytelling.
8. **Camp / Bivouac Group** — Clustered creatures around firepits, tents, or supply crates.
9. **Scavenger / Looter** — Moving between corpses, rubble, or treasure piles.
10. **Escort / Messenger** — Point-to-point traveler connecting two wings or camps.
11. **Rare / Hidden Encounter** — Optional off-path spawn rewarding exploration.
12. **Boss & Phase Staging** — Dedicated arena centerpiece with clear safe/reset geometry.

## 3. Evaluation Model: Technical Gate vs. Design Quality Evaluator

V5 strictly separates **mandatory technical correctness** from **subjective/scored design quality**:

- **Mandatory Technical Gate (Pass/Fail):** Blocks release on any failure. Checks watertight geometry, valid portals/WMO links, non-blocking collision, zero critical floating/sinking props, valid creature/gameobject IDs, navmesh/vmap readiness, paired SQL rollback integrity, and bundle digest immutability.
- **9-Weight Design Quality Evaluator (Scored, Separate):** Ranks valid builds across 9 weighted dimensions to guide iteration without overriding a failed technical gate:
  1. Spatial readability & sightlines
  2. Pacing & loop/shortcut flow
  3. Room archetype variety
  4. Theme pack cohesion
  5. Seven-layer decoration balance
  6. Environmental storytelling density
  7. Living population believability
  8. Encounter spacing & arena fairness
  9. Performance & asset budget headroom

## 4. Reference Benchmark Targets

A full multi-district reference dungeon serves as the benchmark target for the V5 Living Dungeon Generation Engine:

- **Full-footprint polish:** Rebuilt layout utilizing distinct theme recipes, varied room archetypes, and clear landmark sightlines from entrance to boss sanctum.
- **Complete 7-layer dressing:** Clean structural framing through micro-clutter with zero navigation-blocking props or floating placements.
- **Living population pass:** Full deployment of the 12 behavior patterns so the city feels inhabited rather than populated by static rows of mobs.
- **Paired verification:** Passes the mandatory technical gate cleanly and records an auditable 9-weight Design Quality Evaluator scorecard before any isolated test deploy (`AUTH-01`–`AUTH-05`).
- **Knowledge capture:** Lessons, asset pairings, and bug fixes recorded back into [knowledge/README.md](../../knowledge/README.md).

## 5. 14-Item Release Acceptance Checklist

Before a V5 dungeon bundle can be promoted past internal workspace verification toward release review (`G6`):

1. All 5 completeness pillars explicitly addressed in the bundle manifest.
2. Theme pack(s) declared and matched to verified asset references.
3. Room archetypes assigned and mapped cleanly to the layout graph.
4. All 7 decoration layers audited for placement, scale, and z-fighting.
5. Navigation corridors clear of blocking doodads and unintended ledges.
6. All 12 population behavior slots evaluated (used or intentionally N/A with rationale).
7. Boss and mini-boss arenas verified for sightlines, leash bounds, and reset safety.
8. Mandatory technical gate passed with zero unresolved critical errors.
9. 9-weight Design Quality Evaluator scorecard recorded separately from the technical gate.
10. Performance and doodad/chunk budget metrics captured and within client target limits.
11. Client build snapshot compatibility verified (see Section 6).
12. Paired forward and rollback SQL generated and bound to `pairId` / `serverSchemaSha256`.
13. Immutable bundle manifest digest computed and recorded without post-hoc mutation.
14. Lessons learned and failure/success notes logged in `knowledge/` and `docs/project/self-optimization-history.md`.

## 6. Build Snapshot Reconciliation (`tw11817979` vs Build `7272`)

> [!IMPORTANT]
> Keep client build snapshots explicitly separated in compatibility checks, asset manifests, and extractor logs.

- **`tw11817979`:** The isolated Turtle WoW test client snapshot referenced by the workspace authorization register (`C:\Users\Admin\Documents\wow clients\tw11817979\Data\`, `AUTH-01` / `AUTH-02`, currently `PENDING`).
- **Build `7272`:** A distinct client build snapshot identifier used in legacy/reference documentation or alternate Turtle WoW comparisons.
- **Reconciliation rule:** Never assume DBC column counts, MPQ patch layering, or WMO/ADT offsets observed on build `7272` match `tw11817979` verbatim. Record the exact client build identifier on every compatibility entry under `knowledge/compatibility-lessons/` and verify readback against the target snapshot before requesting `AUTH-01`–`AUTH-03`.
