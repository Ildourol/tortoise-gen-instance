# Future Format Module: `src/formats/mpq`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Headless `MPQ` archive reading, effective precedence inventory tracking, and deterministic overlay `patch-X.mpq` emission with independent member enumeration and decompressed digest verification. Input archives remain strictly read-only.

## Governance
- **ADRs:** [ADR 0005](../../../docs/adr/0005-asset-provenance-and-patch-policy.md), [ADR 0003](../../../docs/adr/0003-client-profiles-and-formats.md)
- **Format matrix rows:** `MPQ-01`, `MPQ-02`
- **Checks:** `POC-05`, `REC-04`
- **Entry criteria:** Gate `G4` and verified `SPEC-MPQ-ORDER` / `SPEC-MPQ-PAYLOAD` observations.
