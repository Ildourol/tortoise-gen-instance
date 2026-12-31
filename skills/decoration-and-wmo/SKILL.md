---
name: decoration-and-wmo
description: Multi-theme decoration, doodad scatter, WMO placement, grounding/overlap/duplicate G2-G14 checks, and MPQ verification.
proficiency: high
modules:
  - src/world/decorate.ts
  - src/world/scatter.ts
  - src/check/map-check.ts
  - src/check/verify-mpq.ts
docs:
  - docs/dungeon-creation/03-walls-wmos-and-decor.md
---

# Decoration and WMO Skill

## Input
- Frozen room layout and archetype manifest from `layout-and-design`.
- Grounded `HeightfieldSpec` and liquid boundaries from `terrain-and-water`.
- Multi-theme prop/WMO asset lists and density budgets.

## Procedure
1. **Place Structural WMOs & Walls**: Anchor dungeon/exterior WMO shells cleanly onto the heightfield with matching doorway alignments and exterior/interior transitions.
2. **Apply Multi-Theme Decoration**: Use `src/world/decorate.ts` with layered multi-theme palettes (primary theme + accent/storytelling props). Pass `{ snapQuarterTurns: false }` when organic, non-grid rotation is required so rooms avoid sterile 90-degree alignment artifacts.
3. **Run Controlled Scatter**: Use `src/world/scatter.ts` to populate clutter, foliage, rubble, and lighting props with minimum spacing rules and doorway/combat-lane exclusion zones.
4. **Verify Grounding & Geometry (`G2-G14`)**: Run `src/check/map-check.ts` to detect floating/sunken props, bounding-box overlaps, duplicate placements, and `G2-G14` geometry violations.
5. **Verify MPQ Asset Integrity**: Run `src/check/verify-mpq.ts` to confirm every referenced M2, WMO, and texture path exists and resolves cleanly in the target MPQ set.

## Validation
- `src/check/map-check.ts` reports zero critical grounding, overlap, duplicate, or `G2-G14` errors.
- `src/check/verify-mpq.ts` reports zero missing asset references.
- Key combat lanes, boss pull routes, and doorway clearances remain unobstructed.

## Failure Handling
- **Floating or sunken prop**: Re-sample elevation from the shared `HeightfieldSpec` (or WMO floor collision height) and re-run `map-check.ts`.
- **Overlapping or duplicate doodads**: Tighten scatter spacing thresholds, deduplicate exact coordinate/asset pairs, and keep `{ snapQuarterTurns: false }` only where collision clearance permits.
- **Missing MPQ asset**: Replace the invalid path with a verified 1.12.1-compatible asset or register the missing asset explicitly before rebuilding the MPQ.
