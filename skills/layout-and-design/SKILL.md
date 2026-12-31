---
name: layout-and-design
description: Non-linear dungeon and area layout design using concept-studio.ts, native-patterns.ts, and room-archetypes.ts following 01-design-and-layout.md.
proficiency: high
modules:
  - src/design/concept-studio.ts
  - src/design/native-patterns.ts
  - src/design/room-archetypes.ts
docs:
  - docs/dungeon-creation/01-design-and-layout.md
---

# Layout and Design Skill

## Input
- High-level theme, lore hook, player count/role expectations, and target pacing.
- Desired boss count, optional wings, shortcuts, and verticality requirements.
- Reference patterns from `docs/dungeon-creation/01-design-and-layout.md`.

## Procedure
1. **Concept Generation**: Use `src/design/concept-studio.ts` to establish the visual identity, sightlines, landmark anchors, and thematic progression across wings.
2. **Non-Linear Graph Construction**: Build a connected room graph with at least one loop, return shortcut, or optional wing—avoid pure single-file linear corridors unless explicitly requested.
3. **Apply Native Patterns**: Pull proven spatial rhythms, chokepoints, pull-room buffers, and boss-arena sightlines from `src/design/native-patterns.ts`.
4. **Assign Room Archetypes**: Map each node in the graph to a concrete archetype from `src/design/room-archetypes.ts` (entry foyer, trash hall, junction hub, puzzle/event chamber, boss arena, secret alcove).
5. **Freeze Coordinates & Clearances**: Record bounding boxes, doorway widths, ceiling heights, and floor elevations so downstream terrain, WMO, and population stages share one canonical coordinate contract.

## Validation
- Every room is reachable from the entrance with valid doorway widths and vertical clearance.
- Graph connectivity confirms no orphaned rooms, soft-locked return paths, or overlapping bounding boxes.
- Each boss arena has sufficient pull/kite space and a clear landmark sightline from the preceding approach.

## Failure Handling
- **Disconnected wing or dead-end trap**: Add a connector corridor or one-way drop/portal return shortcut before freezing the layout.
- **Scale mismatch with WMO footprints**: Adjust archetype dimensions or split oversized chambers to match available native WMO geometry.
- **Overly linear layout**: Introduce an optional side boss wing or loop-back gate connecting late trash to the entrance hub.
