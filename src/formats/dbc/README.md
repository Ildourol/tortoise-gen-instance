# Future Format Module: `src/formats/dbc`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Data-only `WDBC` reading, bounds/header arithmetic verification, untouched-row preservation, and approved record appending for profile-verified layouts (`Map`, `AreaTable`, `AreaTrigger`, and read-only lookups). Never clones later-expansion column layouts.

## Governance
- **ADRs:** [ADR 0003](../../../docs/adr/0003-client-profiles-and-formats.md)
- **Format matrix row:** `DBC-01`
- **Checks:** `REC-05` (corrupt row-count refusal)
- **Entry criteria:** Gate `G4` and verified `docs/compatibility/dbc-layouts.md` fingerprints.
