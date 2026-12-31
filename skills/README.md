# `hmd` Dungeon Creation & Orchestration Skills

This directory contains focused, actionable, high-proficiency skill definitions that agents **MUST** load when orchestrating or building dungeons, raids, or outdoor world areas in `hmd`.

## Skill Matrix

| Skill | Role | Proficiency | Primary Inputs | Primary Outputs | `hmd` Modules | Authoritative Docs |
|---|---|---|---|---|---|---|
| [`dungeon-orchestration`](dungeon-orchestration/SKILL.md) | Lead Orchestrator | Expert / Coordinator | Project goal, target map/biome spec, wave plan | Disjoint work assignments, 12-stage execution plan, verified doc-usage audit | `src/workflow/doc-usage-verifier.ts`, `src/workflow/iterative-repair.ts` | `docs/dungeon-creation/README.md`, `AGENTS.md` |
| [`layout-and-design`](layout-and-design/SKILL.md) | Layout & Design Architect | High | Theme brief, wing/boss count, traversal goals | Non-linear room graph, wing topology, room archetype manifest | `src/design/concept-studio.ts`, `src/design/native-patterns.ts`, `src/design/room-archetypes.ts` | `docs/dungeon-creation/01-design-and-layout.md` |
| [`terrain-and-water`](terrain-and-water/SKILL.md) | Terrain & Water Engineer | High | `HeightfieldSpec`, basin/river/coast masks, texture layers | ADT terrain heightfield, nearest-lattice `MCAL`, deduplicated `MCSH`, liquid volumes | `src/world/terrain.ts`, `src/world/terrain-tools.ts`, `src/world/water-tools.ts` | `docs/dungeon-creation/02-terrain-and-water.md` |
| [`decoration-and-wmo`](decoration-and-wmo/SKILL.md) | Decoration & WMO Artist | High | Room manifest, theme palette, ground heightfield | Grounded doodads/WMOs, scatter sets, MPQ asset verification report | `src/world/decorate.ts`, `src/world/scatter.ts`, `src/check/map-check.ts`, `src/check/verify-mpq.ts` | `docs/dungeon-creation/03-walls-wmos-and-decor.md` |
| [`scripting-mobs-and-loot`](scripting-mobs-and-loot/SKILL.md) | Encounter & Scripting Designer | High | Boss list, trash pack budget, ID allocation range | Living population data, boss mechanics IR, dynamic events, forward/rollback SQL | `src/gameplay/living-population.ts`, `src/gameplay/gameplay-ir.ts`, `src/gameplay/boss-mechanics.ts`, `src/gameplay/dynamic-events.ts`, `src/export/sql-forward.ts`, `src/export/diff-and-id.ts` | `docs/dungeon-creation/04-creatures-bosses-and-loot.md` |
| [`validation-and-release`](validation-and-release/SKILL.md) | QA & Release Steward | Expert | Built world pack, MPQs, SQL pairs, doc-usage logs | `compat-112` report, C1-C16 & G2-G14 audit results, iterative repair patch or release sign-off | `src/check/compat-112.ts`, `src/check/map-check.ts`, `src/workflow/doc-usage-verifier.ts`, `src/workflow/iterative-repair.ts` | `docs/dungeon-creation/05-validation-playtest-and-release.md` |

## Loading Rules

1. Every agent assigned a dungeon-creation task **MUST** load the skill matching its assigned role before editing any code or world data.
2. The lead orchestrator **MUST** load `dungeon-orchestration` first and enforce disjoint file ownership across all worker agents.
3. No stage may be marked complete without running its corresponding validation checks and passing `src/workflow/doc-usage-verifier.ts` where required.
4. Respect all workspace path guards and authorization boundaries defined in [`AGENTS.md`](../AGENTS.md).
