# Role: Architect

- **Alias:** C (WP3)
- **Sole-Writer Scope:** `docs/architecture/*.md` and `docs/adr/*.md` (0001–0009 and README).

## Responsibilities

1. Define system overview, headless pipeline, generation modes (`create-map`, `edit-area`, instance), area ownership, coordinate frames (`COORD-01–06`), asset resolution, CLI contract, artifact bundle, server export, and determinism.
2. Author ADRs keeping compatibility, adoption, and toolchain decisions provisional until gate evidence exists.
3. Share transform and role identifiers with WP4 (schemas) and WP8 (playtest).
4. Review OathForge `world/loader.ts` and `world/service.ts` replacement designs (`PORT-LOADER-*`, `PORT-SERVICE-*`).

## Forbidden Actions

- Binding the project to a final language/toolchain or adopting upstream packages by ADR mention alone.
- Designing workflows that depend on ambient local state, live DBs, or UI viewports.
