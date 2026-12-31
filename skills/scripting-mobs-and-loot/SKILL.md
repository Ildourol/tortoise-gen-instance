---
name: scripting-mobs-and-loot
description: Living population, gameplay IR, boss mechanics, dynamic events, SQL forward export (movement_type=2, scale/mingold/maxgold), and ID ceiling checks.
proficiency: high
modules:
  - src/gameplay/living-population.ts
  - src/gameplay/gameplay-ir.ts
  - src/gameplay/boss-mechanics.ts
  - src/gameplay/dynamic-events.ts
  - src/export/sql-forward.ts
  - src/export/diff-and-id.ts
docs:
  - docs/dungeon-creation/04-creatures-bosses-and-loot.md
---

# Scripting, Mobs, and Loot Skill

## Input
- Frozen room layout, patrol corridors, and boss arena definitions.
- Creature/boss theme, level bracket, difficulty target, and loot budget.
- Reserved ID ranges from `src/export/diff-and-id.ts`.

## Procedure
1. **Allocate Safe IDs**: Run `src/export/diff-and-id.ts` first to reserve disjoint creature, gameobject, loot, and script IDs while verifying ID ceilings are never exceeded.
2. **Build Living Population**: Use `src/gameplay/living-population.ts` to place balanced trash packs, ambient patrols, and role-appropriate pack compositions that fit room pull budgets.
3. **Author Gameplay IR**: Encode encounter triggers, phase transitions, add waves, and loot tables cleanly in `src/gameplay/gameplay-ir.ts`.
4. **Script Boss Mechanics & Dynamic Events**: Implement telegraphed boss abilities and phase logic with `src/gameplay/boss-mechanics.ts` and room/wing dynamic events with `src/gameplay/dynamic-events.ts`.
5. **Generate Paired Forward SQL**: Use `src/export/sql-forward.ts` to emit paired forward and rollback SQL, explicitly ensuring:
   - `movement_type=2` for waypoint-patrolling creatures.
   - Accurate `scale`, `mingold`, and `maxgold` values on creature templates.
   - Matching `pairId`, `serverSchemaSha256`, and rollback ordering.

## Validation
- `src/export/diff-and-id.ts` confirms zero ID collisions and all IDs remain strictly below format/core ceilings.
- Every waypoint patrol exports with `movement_type=2` and valid waypoint sequences.
- Every creature template defines sane `scale`, `mingold`, and `maxgold` values (with `mingold <= maxgold`).
- Forward and rollback SQL pairs are complete, balanced, and syntactically valid.

## Failure Handling
- **ID collision or ceiling overflow**: Re-run `diff-and-id.ts` to allocate a fresh contiguous block within safe ceilings and regenerate SQL pairs.
- **Static patrols or broken waypoints**: Verify `movement_type=2` is set and waypoint coordinates stay clear of WMO walls.
- **Missing rollback SQL**: Block DB application (`AUTH-03`) until the matching reverse-ordered rollback pair is generated and verified.
