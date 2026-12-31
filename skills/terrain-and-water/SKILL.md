---
name: terrain-and-water
description: Shared HeightfieldSpec terrain sculpting, water placement, nearest-lattice (v+8)/17 MCAL alpha blending, and no-edge-duplication MCSH shadow maps.
proficiency: high
modules:
  - src/world/terrain.ts
  - src/world/terrain-tools.ts
  - src/world/water-tools.ts
docs:
  - docs/dungeon-creation/02-terrain-and-water.md
---

# Terrain and Water Skill

## Input
- Frozen room/zone bounding boxes and elevation targets from `layout-and-design`.
- Shared `HeightfieldSpec` defining tile bounds, base height, slope clamps, and basin masks.
- Biome texture layer palette and water/liquid level requirements.

## Procedure
1. **Build Shared `HeightfieldSpec`**: Define a single authoritative heightfield contract shared between terrain sculpting, water placement, and downstream prop grounding.
2. **Sculpt Terrain**: Use `src/world/terrain.ts` and `src/world/terrain-tools.ts` to shape plateaus, ramps, canyon walls, and smoothed transitions with walkable slope gradients.
3. **Place Water & Liquids**: Use `src/world/water-tools.ts` to carve basins below the target water plane and assign liquid types (water, ocean, magma, slime) matching the biome.
4. **Bake `MCAL` Alpha Maps**: Use nearest-lattice mapping with `(v + 8) / 17` to prevent half-texel seam drift across ADT chunk boundaries.
5. **Bake `MCSH` Shadow Maps**: Generate `MCSH` without duplicating boundary edge samples across adjacent chunks so shadows remain seamless and artifact-free.

## Validation
- Zero ADT chunk seam cracks, height discontinuities, or unintended steep cliffs blocking walkable paths.
- Water planes sit cleanly inside carved basins without floating sheets or clipping through dry room floors.
- `MCAL` alpha transitions align cleanly across chunk borders using `(v + 8) / 17` lattice indexing.
- `MCSH` shadow maps pass boundary continuity checks with no duplicated edge texels.

## Failure Handling
- **Chunk seam tear or step**: Re-synchronize boundary heights against the shared `HeightfieldSpec` and re-export affected tiles.
- **Splotchy or shifted texture seams**: Audit `MCAL` sampling to confirm `(v + 8) / 17` rounding and clamp bounds.
- **Shadow striping at chunk borders**: Regenerate `MCSH` ensuring edge samples are not duplicated across neighboring chunks.
- **Dry floor flooding**: Lower the liquid plane or raise the affected room pad in `HeightfieldSpec` and re-run grounding checks.
