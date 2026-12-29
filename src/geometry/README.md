# Component: `src/geometry`

**Status:** Implemented (canonical rational geometry review and diagnostics).

## Responsibility
Implements exact rational geometry checks over canonical coordinate frames, bounding/containment checks, signed ground support gaps, solid collision detection, pull-radius proximity warnings, and corridor clearance diagnostics without floating-point drift or raster pixel dependencies.

## Modules
- `index.ts` — geometry review entry point producing witnesses, route checks, and diagnostic summaries.
- `diagnostics.ts` — deterministic finding ordering and `v1/diagnostics` report construction.

## Permitted Dependencies
- Depends on: `src/core` (`coords`, `errors`, `types`).
- Must NOT rely on raster pixels or graphics contexts for measurements.

## Governance
- **ADRs:** [ADR 0004](../../docs/adr/0004-blueprint-and-coordinate-contract.md)
- **Schemas:** `schemas/v1/blueprint.schema.json`, `schemas/v1/diagnostics.schema.json`
