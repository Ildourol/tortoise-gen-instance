# Compatibility Tests (Placeholder)

> **Phase status:** **Future-only G4 placeholder.** All profile captures and compatibility checks are currently **`pending`**.
> No game binaries, MPQ archives, DBC files, or extracted specimens may be placed in this directory.

## Tier Scope

Future independent readback and format compatibility verification separated strictly by profile:
- `vanilla-5875` (stock WoW `1.12.1.5875`) — comparison baseline only
- `turtle-7272` (Turtle WoW `1.18.1.7272`) — acceptance target

Planned coverage (requires G3/G4 approval and user-supplied local storage outside the repo):
- `SPEC-*` dual capture pairs from `docs/compatibility/format-matrix.md` (`ADT-01/02`, `WATER-01`, `WDT-01`, `WDL-01`, `WMO-01`, `M2-01/02`, `BLP-01`, `DBC-01`, `MPQ-01/02`)
- Per-format preservation allowlists & no-op round-trip byte identity
- Independent reader pairing (no shared parser/generated table counted as independent)
- OathForge 1.12 port positive & refusal witnesses (`fixtures/porting.cases.json`)
- Negative integrity refusal: `REC-05` (`TARGET_DBC_ROW_COUNT_INVALID`)

## References

- [local-input-preflight.md](../../docs/runbooks/local-input-preflight.md)
- [fixture-policy.md](../../docs/qa/fixture-policy.md)
- [evidence-format.md](../../docs/qa/evidence-format.md)
- [validation-matrix.md](../../docs/qa/validation-matrix.md)
