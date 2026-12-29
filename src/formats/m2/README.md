# Future Format Module: `src/formats/m2`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Read-only legacy `M2` (`v256` and `v257` dispatched separately) static bounds and texture/dependency extraction. Never widen modern version checks without distinct legacy layout handling. No M2 writing or animation editing in the POC scope.

## Governance
- **ADRs:** [ADR 0003](../../../docs/adr/0003-client-profiles-and-formats.md)
- **Format matrix rows:** `M2-01`, `M2-02`
- **Entry criteria:** Gate `G4` and verified `SPEC-M2-V256` / `SPEC-M2-V257` observations.
