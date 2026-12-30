# Versioned Self-Improvement Knowledge Base

This directory houses the versioned knowledge base for the **V5 Living Dungeon Generation Engine** inside `hmd`. It captures reusable design patterns, validated asset pairings, theme recipes, population behaviors, post-mortems, and measurable optimization history so every generated dungeon, raid, or world area builds on verified evidence rather than ad-hoc guesswork.

## Layout

| Subdirectory | Purpose | Typical Contents |
|---|---|---|
| `architecture-patterns/` | Spatial topologies, wing layouts, loops, verticality, sightlines, and choke-point designs. | Wing-graph templates, shortcut loops, hub-and-spoke layouts, elevation step rules. |
| `room-archetypes/` | Definitions and composition notes for the 30 canonical room archetypes (entrance, sanctum, library, barracks, crypt, vault, bridge, boss arena, etc.). | Footprint bounds, ceiling clearance, portal counts, lighting presets, focal props. |
| `asset-combinations/` | Verified WMO, M2, doodad, and texture pairings that fit together cleanly without clipping or UV seams. | Kit compatibility notes, scale tolerances, z-fighting notes, fallback substitutions. |
| `theme-recipes/` | Recipe cards for the 15 theme packs (tilesets, fog/lighting, ambient audio, prop density, material palettes). | Color/fog parameters, surface textures, signature props, faction motifs. |
| `decoration-patterns/` | Reusable rules for the 7 decoration layers (structural, architectural, functional, narrative, foliage/organic, lighting/FX, micro-clutter). | Layer density caps, anchor rules, collision clearance, storytelling clusters. |
| `encounter-patterns/` | Trash pack pacing, boss arena mechanics, pull spacing, patrol overlap checks, and line-of-sight setups. | Pack compositions, pull-range buffers, safe reset zones, boss phase geometry. |
| `population-patterns/` | Rules for the 12 living population behaviors (guards, patrols, ambient workers, sentries, ritualists, scavengers, beasts, scripted vignettes, etc.). | Waypoint spacing, idle emote pairings, faction hostility, respawn cadence. |
| `successful-designs/` | Snapshots and post-mortems of generated areas that passed both the mandatory technical gate and the V5 design quality evaluator. | Blueprint references, evaluator scores, playtest observations, key strengths. |
| `failed-designs/` | Root-cause analyses of rejected or broken designs to prevent regressions. | Failure signatures, clipped/floating asset bugs, navmesh breaks, mitigation links. |
| `performance-lessons/` | Draw-call budgets, doodad counts, chunk density limits, ADT/WMO memory lessons, and load-time findings. | Before/after metrics, LOD/culling notes, budget thresholds per client profile. |
| `compatibility-lessons/` | Cross-client, cross-core, and DBC/MPQ compatibility notes (including `1.12.1` / Turtle WoW differences such as `tw11817979` vs build `7272`). | Build-specific field offsets, extractor quirks, asset availability matrix. |
| `improvement-history/` | Chronological record of knowledge base revisions and cross-links to `docs/project/self-optimization-history.md`. | Versioned changelog entries, promotion rationale, superseded pattern links. |

## Authoring & Maintenance Rules

1. **Evidence first:** Every entry promoted into `successful-designs/`, `asset-combinations/`, or `compatibility-lessons/` must cite the exact blueprint, test, or build artifact that verified it. Never fabricate visual, audio, or playtest evidence.
2. **Keep failures visible:** Do not delete entries from `failed-designs/`; mark them superseded with a link to the replacement pattern.
3. **Separate technical gates from quality scores:** Technical validity (collision, portals, navmesh, DBC/SQL integrity) is always a mandatory pass/fail gate. Aesthetic and pacing guidance belongs in design quality notes.
4. **Stay inside workspace boundaries:** Do not store extracted game assets, credentials, or tokens in this directory.
5. **Cross-reference:** Log concrete `hmd` code or doc improvements in [self-optimization-history.md](../docs/project/self-optimization-history.md) and link the corresponding entry from `improvement-history/`.
6. **Modular dungeon docs:** Pair knowledge base updates with the mandatory creation suite in [docs/dungeon-creation/README.md](../docs/dungeon-creation/README.md).
