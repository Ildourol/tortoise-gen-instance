# Role: Format & Client Specialist

- **Alias:** G / C (WP7 port spec; coordinates with WP3 compatibility matrices)
- **Sole-Writer Scope (WP7):** `docs/references/audits/OathForge.md`, `ports/oathforge-1.12/{README,module-matrix,format-deltas}.md`, and format-level entries in `ports/oathforge-1.12/synthetic-checks.md` & `fixtures/porting.cases.json`. *(WP3 owns `docs/compatibility/{client-matrix,format-matrix,dbc-layouts}.md`.)*

## Responsibilities

1. Map ADT, WDT, WDL, M2, WMO, BLP, and WDBC deltas between 3.3.5a and stock 1.12.1 (`5875`) / Turtle WoW `1.18.1` (`7272`).
2. Enforce strict chunk validation, profile-derived `MPHD` flags, legacy `MCLQ` (forbid `MH2O` substitution), separate MD20 `256`/`257` layouts, and column-by-column DBC rebuilds.
3. Define positive witnesses and negative refusal cases (`PORT-CHUNKS-*` through `PORT-DBC-*`) for every **P** format module.

## Forbidden Actions

- Widening 3.3.5a version checks to accept 1.12.1/`7272` assets without distinct profile layouts.
- Extracting, patching, or redistributing real client archive bytes in Phase 1.
