# Proof-of-Concept Evidence Specification

> **Phase status:** G0–G2 scaffold only. No runtime POC execution has occurred. Every POC check (`POC-01`–`POC-10`) is currently **`pending`**.
> This document is the **evidence specification** paired with the gate checklist [future-poc.md](../checklists/future-poc.md) and the fillable record `templates/review/poc-evidence.md`.

## Acceptance Target

- **Acceptance target profile:** `turtle-7272` — isolated Turtle WoW `1.18.1` (build `7272`) client and its identified compatible server.
- **Comparison baseline only:** `vanilla-5875` — stock WoW `1.12.1` (build `5875`). A `5875` capture or pass **never** satisfies a missing `7272` requirement.
- **Synthetic fixture profile:** `fixture-turtle-7272` — used for G0–G2 structural validation only; **zero** verified writer or runtime capabilities.
- **Forbidden workspace:** `C:\Users\Admin\AntigravityProfiles\Projects Twow` must never be accessed at any gate.

## Required Common Evidence Binding

Every `POC-01`–`POC-10` evidence item must bind to:
1. Normalized blueprint digest (`blueprintSha256`)
2. Bundle ID (`bundleId`) and canonical manifest digest (`manifestSha256`)
3. Exact client `build` and `locale`, plus profile/archive/layout fingerprints
4. Selected release/commit and tool versions (including extractor revisions where applicable)
5. Server core & schema fingerprint (`serverSchemaSha256` and full server fingerprint where applicable)
6. Fixture/source evidence ID and `evidenceMode` (`synthetic` vs. `observed`)
7. Gate (`G3` edits, `G4` build/offline verification, `G5` isolated DB/server/client/playtest) and approver ID
8. Exact command or procedure, expectation, observation, status, sanitized evidence locator, and next owner

Evidence marked `synthetic` or taken from `vanilla-5875` cannot satisfy `turtle-7272` acceptance.

## Worked Synthetic Fixture Anchor (For Traceability Only)

The synthetic minimal-flat fixture (`fixture-vault-bundle`, `evidenceMode: synthetic`, `status: incomplete`) exercises these placeholder identities across the contract examples:

| Identity | Synthetic Value | Role in POC Evidence |
|---|---|---|
| `vault-map` | `map:60001` | Owned flat instance tile `(32,31)`, anchor `W=(100,-200,20)`, yaw `90°`, local ground `Z=5` |
| `fixture-exterior` | `map:60002` | Existing synthetic exterior world (read-only dependency) |
| `entry-trigger` | `trigger:65001` | Exterior `W=(500,-700,12)`, radius `3`, landing local `(4,2,5)` → `W=(104,-198,25)` |
| `vault-keeper` | template `61001`, spawn `71001` | Boss at local `(30,10,5)` → `W=(130,-190,25)` |
| `vault-chest` | template `62001`, spawn `72001` | Chest at local `(36,13,5)` → `W=(136,-187,25)`, stand local `(34,13,5)` |
| `vault-reward` | loot `63001`, item `64001` | Quantity `1`, `10000` bps (`100%`), inventory delta `0 -> 1` |
| `vault-route` & hazard | `playtest/dungeons/minimal-flat.json` | Hazard local `(42,15,4)..(46,19,6)` → `W=(142,-185,24)..(146,-181,26)`; `via` `(6,4,5)`, `(16,6,5)`, `to` `(22,8,5)` |

All values above are fictional synthetic identifiers and prove zero runtime compatibility.

## Per-Check Evidence Requirements (`POC-01` – `POC-10`)

| Check ID | Required Evidence Artifacts | Acceptance Criterion | Current Status |
|---|---|---|---|
| `POC-01` | Preflight report from [local-input-preflight.md](../runbooks/local-input-preflight.md), archive inventory & winner digests, WMO root/group metadata, texture/creature/spell/item lookup records, ID allocation ledger, server fingerprint worksheet | All required inputs authorized, fingerprinted, and matched to `turtle-7272`. Unset required capability blocks emission. | `pending` |
| `POC-02` | Independent readback logs for staged ADT, WDT, WDL, and required DBC(s); member digests; asymmetric tile witness; coordinate cross-check | Flat tile height, texture, occupancy, WDL heights/offsets, and DBC layout/IDs match across independent readers. Reversed tile, bad offset, out-of-tile object, or WDL mismatch fails. | `pending` |
| `POC-03` | Geometry diagnostics report, transformed WMO bounds, support-gap measurements, collision evidence, clearance cross-sections, isolated negative witnesses (overlap, floating, narrow corridor, missing collision) | Exactly one WMO placement, resolved groups, no M2 required, passing support and clearance, and all negative witnesses isolated from passing fixture. | `pending` |
| `POC-04` | Headless preview PNG (RGBA8, sRGB), manifest `preview` metadata block, decoded pixel probes (asymmetric layout + `COORD-05`), pixel digest + payload digest | Decodes cleanly with zero window/GL/viewport dependency; correct orientation, origin, scale/legend, tile bounds, WMO footprint, and portal/boss/chest markers. | `pending` |
| `POC-05` | Two separate-root reproducibility runs (canonical manifests + sorted artifact digests), independent MPQ member enumeration, approved disposable-client slot winner proof, `REC-01` interrupted-stage log | Byte-identical manifests/digests across both runs; exact member membership and decompressed digests; mounted winner verified; interrupted stage never discoverable. | `pending` |
| `POC-06` | Forward/rollback SQL worksheets (pair-linked), ownership/key graph, transaction/snapshot plan, C++ instance module registration/responsibility & clean G4 build log, server fingerprint, offline generation proof, extractor disposition | Zero DB contact required during generation; schema/ownership mismatches block export; client/DB map and portal IDs agree. | `pending` |
| `POC-07` | [future-client-smoke.md](../runbooks/future-client-smoke.md) result log, client archive winner log, loading-error log, portal arrival witness (map, pos, heading), clean-restart repeat witness | Isolated `turtle-7272` loads map, shows flat terrain & WMO, crosses exactly one portal to expected landing with zero unexpected load errors. | `pending` |
| `POC-08` | [future-server-smoke.md](../runbooks/future-server-smoke.md) result log, pre/post scoped row counts & fingerprints, boss combat/defeat/reset log, chest unlock & reward delta (`0 -> 1`), extraction/load proof | Exactly one boss spawn, clean combat/reset, chest unlock only after defeat, one controlled reward, no duplicates/orphans after replay/reset. | `pending` |
| `POC-09` | [future-rollback.md](../runbooks/future-rollback.md) log, snapshot verification, forward → rollback → idempotent rerun, `REC-02`/`REC-03`/`REC-04` evidence, module/extractor restore, MPQ removal & client baseline recheck | Exact baseline keys/checksums and unrelated boundary rows restored; patch removed by recorded digest; client baseline winners verified. | `pending` |
| `POC-10` | `playtest-run-manifest`, `playtest-telemetry`, `playtest-feedback`, `templates/review/playtest-result.md`, `PT-01`–`PT-07` records, one scope refusal (`PT-REC-01`), one recovery case (`PT-REC-*`), links to `POC-07`–`POC-09` | Same bundle/manifest digest bound end to end; portal crossing, route/hazard coverage, boss/chest/reward delta, feedback traceability, and verified cleanup all pass. | `pending` |

## Completion Rule

The POC succeeds **only** when `POC-01` through `POC-10` all carry `pass` status with `evidenceMode: observed` against the **same** `turtle-7272` profile and reproducible bundle digest (with documented scope decisions for any optional omissions). Scaffold checks (`SC-01`–`SC-05`) and synthetic examples never satisfy any POC row.
