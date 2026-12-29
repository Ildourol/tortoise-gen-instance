# Checklist: Future Proof-of-Concept Acceptance (`G3` / `G4` / `G5`)

> **Phase status:** **Future-only gate checklist.** All items are currently **`pending`**.
> Do **not** check off any row during G0–G2. Evidence requirements are specified in [poc-evidence.md](../qa/poc-evidence.md); fillable records live in `templates/review/poc-evidence.md`.

## Acceptance Target & Bundle Binding

- **Target profile:** `turtle-7272` (isolated Turtle WoW `1.18.1`, build `7272` + identified compatible server)
- **Comparison only:** `vanilla-5875` (`1.12.1`, build `5875` — never satisfies a missing `7272` item)
- **Bundle ID:** `<pending>`
- **Manifest SHA-256:** `<pending>`
- **Blueprint SHA-256:** `<pending>`
- **Server Schema SHA-256:** `<pending>`
- **Approvals recorded:** `G3` `<pending>` · `G4` `<pending>` · `G5` `<pending>`

## POC Gate Checklist (`POC-01` – `POC-10`)

| Check ID | Gate | Observable Assertion | Required Evidence | Owner | Status |
|---|---|---|---|---|---|
| `POC-01` | G3/G4 | Authorized isolated assets, archive winners, WMO root/groups, lookup tables, synthetic-to-owned IDs, and server/extractor fingerprint all match `turtle-7272` | Preflight report ([local-input-preflight.md](../runbooks/local-input-preflight.md)) | Format/Client & Server Specialists | `pending` |
| `POC-02` | G4 | Single owned flat tile; independent readback of ADT, WDT occupancy, WDL heights/offsets, and DBC layout/IDs agrees | Independent readback logs + member digests | Format/Client Specialist | `pending` |
| `POC-03` | G4 | Exactly one WMO placement (no M2 required), transformed bounds, ground support, verified collision, passing clearance, plus isolated negative witnesses | Geometry diagnostics report + negative witnesses | Format/Client Specialist & QA Reviewer | `pending` |
| `POC-04` | G4 | Headless RGBA8 sRGB PNG decodes with no window/GL; orientation, origin, scale/legend, tile bounds, WMO footprint, and portal/boss/chest markers match `COORD-05` | PNG pixel + payload digests, probe log | Build/CI Steward & QA Reviewer | `pending` |
| `POC-05` | G4/G5 | Two separate-root builds produce identical manifest/digests; independent MPQ enumeration; approved slot winner observed in disposable client; interrupted stage test (`REC-01`) | Repro digest comparison + MPQ log + `REC-01` | Build/CI Steward & Format/Client Specialist | `pending` |
| `POC-06` | G3/G4 | Paired forward/rollback SQL, ownership/key graph, instance module responsibility/registration & G4 build, schema fingerprint, offline generation proof, extractor disposition | Export worksheets + G4 build log | Server/SQL/Script Specialist | `pending` |
| `POC-07` | G5 | Isolated `turtle-7272` loads map, displays flat terrain & WMO, crosses exactly one portal to expected map/pos/heading, zero unexpected load errors, passes clean restart | [future-client-smoke.md](../runbooks/future-client-smoke.md) result | Format/Client Specialist & Environment Owner | `pending` |
| `POC-08` | G5 | Isolated core/DB shows exactly one boss spawn, combat/defeat/reset, chest unlock only after defeat, one controlled reward (`0 -> 1`), zero duplicates/orphans, extractor load proof | [future-server-smoke.md](../runbooks/future-server-smoke.md) result | Server/SQL/Script Specialist & Environment Owner | `pending` |
| `POC-09` | G5 | Snapshot usable; forward → rollback → idempotent rerun; `REC-02`/`REC-03`/`REC-04` recovery logs; module/extractor restore; MPQ removed by digest; baseline winners rechecked | [future-rollback.md](../runbooks/future-rollback.md) log | Server/SQL/Script Specialist & QA Reviewer | `pending` |
| `POC-10` | G5 | Attached playtest bound to same bundle passes `PT-01`–`PT-07` (real portal, route/hazards, boss/chest/reward delta, feedback traceability, verified cleanup), one scope refusal (`PT-REC-01`), one recovery case, plus `POC-07`–`POC-09` | `playtest-run-manifest`, telemetry, feedback, `playtest-result.md` | Playtest Runner & Environment Owner | `pending` |

## Additional Cross-Checks

- [ ] `REC-05` (corrupt DBC row count) verified as controlled refusal (`pending`).
- [ ] `REC-06` (out-of-bounds spawn coordinate) verified as controlled refusal (`pending`).
- [ ] No private credentials, raw game bytes, or unredacted captures appear in shared evidence (`pending`).
- [ ] `Projects Twow` was never accessed at any gate (`pending`).

## Sign-Off Record

- **POC Verdict:** `pending`
- **Project Owner (`G3`/`G4`):** `<pending>`
- **Environment Owner (`G5`):** `<pending>`
- **QA Reviewer:** `<pending>`
