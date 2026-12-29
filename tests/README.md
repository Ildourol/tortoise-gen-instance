# Tests Directory Overview

> **Phase status:** G0–G2 scaffold only. **No application tests, test runners, or executable scripts exist here.**
> All subdirectories below contain README placeholders (plus declarative JSON fixtures under `tests/fixtures/` owned by `WP4`).

## Verification Tiers

| Directory | Tier | Gate | Purpose | Fixture / Evidence Policy |
|---|---|---|---|---|
| `tests/fixtures/` | Declarative data | G2 | 5 core + 3 playtest structural negatives, 5 semantic fixtures, and `cases.json` routing registry (`WP4`) | [fixture-policy.md](../docs/qa/fixture-policy.md) — zero game bytes, synthetic only |
| [contract/](contract/README.md) | Contract & schema | G2 (stock tools) / G4 (future semantic) | Draft 2020-12 schema compilation (`SC-01`), positive routing & YAML/JSON parity (`SC-02`), structural negatives (`SC-03`), semantic fixtures (`SC-04`), CLI/plan contracts | [validation-matrix.md](../docs/qa/validation-matrix.md) |
| [compatibility/](compatibility/README.md) | Format & profile | G4 (future) | Independent readback of `SPEC-*` specimens across `vanilla-5875` and `turtle-7272`, OathForge port witnesses (`fixtures/porting.cases.json`), preservation allowlists | [local-input-preflight.md](../docs/runbooks/local-input-preflight.md) |
| [golden/](golden/README.md) | Determinism & golden | G4 (future) | Byte-identical bundle manifests, artifact digests, RGBA8 preview PNG pixel/payload digests, coordinate checks (`COORD-01`–`06`), and canonical `turtle-agent-plan` JSON | [poc-evidence.md](../docs/qa/poc-evidence.md) |
| [smoke/](smoke/README.md) | Isolated runtime smoke | G5 (future) | Client smoke (`POC-07`), server smoke (`POC-08`), rollback/recovery (`POC-09`, `REC-01`–`06`), and attached playtest (`PT-02`–`07`, `PT-REC-01`–`06`, `POC-10`) | [future-client-smoke.md](../docs/runbooks/future-client-smoke.md), [future-server-smoke.md](../docs/runbooks/future-server-smoke.md), [future-rollback.md](../docs/runbooks/future-rollback.md) |

## Running Current Scaffold Checks

Use stock tools only as documented in [scaffold-validation.md](../docs/runbooks/scaffold-validation.md). Do not add compiled test projects, test scripts, or game data to this tree during G0–G2.
