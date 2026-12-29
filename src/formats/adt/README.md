# Future Format Module: `src/formats/adt`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Data-only parsing, flat tile creation, and byte-preserving editing for legacy `ADT` terrain tiles (`MVER`, `MHDR`, `MCIN`, `MCNK`, `MDDF`, `MODF`, `MCRF`, optional `MCSH`/`MCCV`). Legacy `MCLQ` water stays read/preserve-only until separately verified; never substitute `MH2O`.

## Governance
- **ADRs:** [ADR 0003](../../../docs/adr/0003-client-profiles-and-formats.md)
- **Format matrix rows:** `ADT-01`, `ADT-02`, `WATER-01`
- **Entry criteria:** Gate `G4` and verified `SPEC-ADT-DRY`, `SPEC-ADT-PLACED`, and `SPEC-MCLQ-*` observations.
