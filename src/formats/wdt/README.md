# Future Format Module: `src/formats/wdt`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Data-only reading, creation, and occupancy-flag patching for `WDT` files (`MVER`, `MPHD`, `MAIN`). Preserves unrelated flags and reserved bytes; verifies asymmetric off-diagonal tile indexing against `ADT` filenames and `WDL` `MAOF`.

## Governance
- **ADRs:** [ADR 0003](../../../docs/adr/0003-client-profiles-and-formats.md)
- **Format matrix row:** `WDT-01`
- **Entry criteria:** Gate `G4` and verified `SPEC-WDT-TERRAIN` / `SPEC-WDT-GLOBAL` observations.
