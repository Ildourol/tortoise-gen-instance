# Bundle Review Form

> **Status:** Inert pre-release review template. G6 accepts only an identified bundle plus scoped evidence.

| Field | Value |
|---|---|
| Bundle ID | `<bundleId>` |
| Manifest SHA-256 | `<sha256>` |
| Blueprint / profile digests | `<sha256 / sha256>` |
| `planId` / plan hash | `<planId / sha256>` |
| Target profile | `wow-1.12.1-5875` / `turtle-1.18.1-7272` |
| Reviewer / Approver | `<reviewer / approver>` |

## Mandatory Row Sign-Off

| Artifact / Concern | Evidence Ref | Gate | Decision (`approve` / `refuse` / `omitted-with-scope-decision`) | Notes |
|---|---|---|---|---|
| ADT, WDT, WDL, requested DBCs | `POC-01/02` | G4/G5 | `pending` | `<...>` |
| MPQ & authorized client slot | `POC-05/07` | G3/G4/G5 | `pending` | `<...>` |
| PNG preview & geometry diagnostics | `POC-03/04` | G4 | `pending` | `<...>` |
| Forward SQL, rollback SQL, instance module | `POC-06/08/09` | G3/G4/G5 | `pending` | `<...>` |
| Terrain/maps, VMAPs, MMAPs (if required) | Extractor stages | G4/G5 | `pending` | `<...>` |
| `turtle-agent-plan` (if requested) | `PT-01..PT-07`, `POC-10` | G4/G5 | `pending` | `<...>` |
| Diagnostics, validation, playtest reports | Sanitized refs | G4/G5 | `pending` | `<...>` |
| Bundle manifest, rollback & provenance | `POC-05/09`, B/H review | G6 | `pending` | `<...>` |
