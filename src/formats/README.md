# Future Component: `src/formats`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Houses data-only binary format readers and writers for WoW `1.12.1.5875` and Turtle WoW `1.18.1.7272` profiles. Every writer/reader must enforce explicit profile capability checks, bounds checking, and byte-preservation rules for untouched chunks.

## Submodules
- [adt/](./adt/README.md) — Terrain tile read/create/edit and legacy `MCLQ` policy
- [wdt/](./wdt/README.md) — Map occupancy flags (`MPHD`, `MAIN`)
- [wdl/](./wdl/README.md) — Low-detail height maps (`MAOF`, `MARE`)
- [dbc/](./dbc/README.md) — `WDBC` table read/preserve/append
- [mpq/](./mpq/README.md) — Archive read/precedence and overlay archive emission
- [wmo/](./wmo/README.md) — Read-only WMO root/group parsing and collision/bounds extraction
- [m2/](./m2/README.md) — Read-only legacy M2 (`v256`/`v257`) bounds and dependency extraction

## Permitted Dependencies
- Must remain graphics-free, UI-free, and network-free.
- Independent readback verification required per `docs/compatibility/format-matrix.md`.

## Governance
- **ADRs:** [ADR 0003](../../docs/adr/0003-client-profiles-and-formats.md)
- **Entry criteria:** Gate `G4` authorization and local specimen capture evidence (`SPEC-*`).
