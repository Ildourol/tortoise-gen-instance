# Component: `src/compiler`

**Status:** Implemented (offline headless compilation pipeline).

## Responsibility
Orchestrates blueprint loading, starter blueprint generation (`world`, `area`, `instance`), `build-plan` materialization, lowering, terrain generation, chunk ownership partitioning, prop scattering, instance graph analysis, deterministic caching, and dispatch across formats, geometry, preview, server-export, playtest, and packaging modules.

## Modules
- `index.ts` — `load`, `starter`, `plan`, `evaluate`, and `compile` pipeline entry points.
- `plan.ts` — deterministic `build-plan` synthesis and blocker reporting.
- `lower.ts` — blueprint-to-scene lowering.
- `terrain.ts` — flat and procedural tile terrain generation and ADT reconstruction.
- `partition.ts` — chunk ownership partitioning and merge helpers.
- `scatter.ts` — deterministic prop scattering.
- `instance.ts` — instance graph connectivity and flow checks.
- `cache.ts` — content-addressed atom caching (`computeOnce`, `lookup`, `putVerified`, `invalidate`).

## Permitted Dependencies
- Depends on: `src/core`, `src/assets`, `src/formats`, `src/geometry`, `src/preview`, `src/server-export`, `src/packaging`, `src/playtest`.
- Must NOT depend on: `src/cli`, GUI/GL, network providers, or live DB/server endpoints.

## Governance
- **ADRs:** [ADR 0004](../../docs/adr/0004-blueprint-and-coordinate-contract.md), [ADR 0007](../../docs/adr/0007-deterministic-bundles-and-validation.md)
- **Schemas:** `schemas/v1/blueprint.schema.json`, `schemas/v1/build-plan.schema.json`, `schemas/v1/diagnostics.schema.json`, `schemas/v1/validation-report.schema.json`
