# ADR 0003: Client Profiles, Format Policy, and Byte Preservation

- **Status:** `proposed`
- **Owner:** Format/Client Specialist
- **Required Gate:** G1 (design), G4 (readback/round-trip), G5 (isolated client smoke)
- **Supersedes:** None

## Context

Stock WoW `1.12.1.5875` and Turtle WoW `1.18.1.7272` share legacy roots but cannot be assumed byte-identical. Many upstream tools default to WotLK `3.3.5a` formats (`MH2O` water, `MPHD` flag `0x6`, external `.skin` files for M2, 66-column `Map.dbc` with 16-string Loc). Substituting modern defaults into legacy profiles silently corrupts client files.

## Evidence

- `docs/compatibility/client-matrix.md`
- `docs/compatibility/format-matrix.md` (`ADT-01/02`, `WATER-01`, `WDT-01`, `WDL-01`, `WMO-01`, `M2-01/02`, `BLP-01`, `DBC-01`, `MPQ-01/02`)
- `docs/compatibility/dbc-layouts.md`

## Proposed Decision

1. **Separate profiles:** Maintain `vanilla-5875` (comparison baseline) and `turtle-7272` (acceptance target) as strictly independent profiles. A `5875` capture **never** satisfies a missing `7272` capture.
2. **Synthetic fixture isolation:** `fixture-turtle-7272` carries **zero verified write capabilities** and cannot authorize emission or deployment.
3. **Two-record specimen register:** Every `SPEC-*` row requires separate `-5875` and `-7272` capture records using independent readers. Reader disagreement marks the capability `inconclusive` and blocks dependent writes.
4. **No modern format substitution:** Explicitly prohibit WotLK `MH2O`, default `MPHD 0x6`, external-only M2 assumptions, and cloned modern DBC rows for legacy targets.
5. **Explicit byte-preservation tiers:** No-op/pass-through requires whole-member byte identity. Edits allow only profile-evidenced delta ranges; untouched chunks, unknown bytes, and opaque tails must be preserved verbatim.
6. **Dry POC scope:** Keep `WATER-01` (MCLQ writing) **blocked** until dedicated wet specimens and independent acceptance exist.

## Alternatives Considered

- *Single unified "Vanilla/1.12+" profile:* Rejected — hides Turtle-specific custom DBC rows, assets, and archive rules.
- *Reuse 3.3.5a writers with version flags flipped:* Rejected — fails on `MH2O`/`MCLQ`, `M2 v256/257`, `MPHD`, and DBC locale layouts.

## Consequences

- Every real-client write stays blocked behind explicit pending capture records until G3–G5.
- Safer incremental rollout: dry flat terrain + pass-through WMO first; water and M2 writes later.

## Verification

- Completion of both `-5875` and `-7272` specimen records with independent reader pairs (`POC-01`, `POC-02`).

## Reopening Trigger

Any observed format delta between `5875` and `7272`, client patch update, or reader disagreement during capture.
