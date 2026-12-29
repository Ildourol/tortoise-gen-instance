# Project Milestones and Exit Evidence

Each milestone binds to explicit gates (`G0–G6` in [../../AGENTS.md](../../AGENTS.md)) and verifiable exit evidence. **Only Milestone 1 (`G0–G2`) is authorized in Phase 1.**

## Milestone Overview

| Milestone | Gate(s) | Status | Core exit evidence |
|---|---|---|---|
| **M1 · Supporting Scaffold** | `G0–G2` | **Active (Phase 1)** | 213-path disjoint workspace complete; 16 pinned read-only reference audits + synthesis; 15 Draft 2020-12 schemas compiling cleanly; positive/negative fixtures verified (`SC-01`–`SC-05`); `V1–V7` recorded; `references/` and `docs/prompts/` unchanged; G2 checklist signed. |
| **M2 · Toolchain & Input Preflight** | `G1`, `G3` | Future / Pending | ADR 0002 accepted (runtime toolchain chosen and licensed); approved isolated environment designated; `local-input-preflight.md` executed for `vanilla-5875` and `turtle-7272`; `SPEC-*` captures recorded; server fingerprint worksheet completed; real ID ranges reserved via registry authority. |
| **M3 · Headless Prototype & Format Verification** | `G4` | Future / Pending | Standalone compiler builds in isolated `G4` scope; emits dry POC bundle twice byte-identically (`POC-05`); independent readback passes across `ADT`/`WDT`/`WDL`/`DBC`/`MPQ` (`POC-02`); geometry/collision/corridor checks and preview PNG pass (`POC-03`, `POC-04`); offline `plan-check` and navmesh ABI check pass where available; `REC-01`, `REC-05`, `REC-06` verified in isolation. |
| **M4 · Approved In-Game, DB & Playtest Acceptance** | `G5` | Future / Pending | On isolated Turtle `1.18.1.7272` client and compatible server: client smoke passes (`POC-07`, `REC-04`); server smoke & extraction pass (`POC-06`, `POC-08`, `REC-02`); paired rollback & full restoration pass (`POC-09`, `REC-03`); attached external `turtle-agent` playtest passes `PT-01`–`PT-07` plus refusal and recovery checks (`POC-10`, `PT-REC-01`–`PT-REC-06`). |
| **M5 · Release Review & Scale-Up Readiness** | `G6` | Future / Pending | Exact bundle digest signed off in `docs/checklists/future-release.md`; licensing/provenance/notice obligations resolved in `docs/references/licensing-and-reuse.md`; open risks accepted or closed in `risk-register.md`; profile-specific limitations documented. |

## Milestone 1 Exit Criteria (`G0–G2`, Current)

- **G0 (Scope & path preflight):** Root path resolved; `Projects Twow` excluded; baseline SHA-256 of `references/clone-manifest.json` captured (`490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`); all 16 reference HEADs verified clean; exclusive WP1–WP8 allowlists assigned.
- **G1 (Design & provenance):** 16 repo audits + headless writer synthesis + capability matrix + reuse register complete; ADRs `0001–0009` drafted (with `0002–0009` marked proposed); `vanilla-5875` vs `turtle-7272` kept distinct; `OathForge` and `turtle-agent` boundaries enforced.
- **G2 (Scaffold acceptance):** `docs/checklists/scaffold-acceptance.md` complete; `V1–V7` results recorded honestly (distinguishing passed vs blocked/manual checks); all 15 schemas, positive examples, 8+5 targeted negatives, JSON/YAML equality (`minimal-flat`), and `examples/playtest/minimal-flat.json` digest verified.

## Milestone 2–5 Dependency Chain

```text
M1 (G0–G2 Scaffold)
  └─> M2 (G1/G3 ADR 0002 + Preflight Captures + Server Fingerprint + ID Reservations)
        └─> M3 (G4 Headless Prototype + Format Readback + Deterministic Bundle + Offline Playtest Check)
              └─> M4 (G5 Isolated Client Smoke + Server Smoke + Rollback + Attached Playtest)
                    └─> M5 (G6 Release Sign-Off for Exact Bundle Digest)
```

## Non-Advancement Rule

A passing check in an earlier milestone **never** satisfies a later milestone or gate:
- A `G2` scaffold/schema pass proves contract syntax and structure only — not a working compiler, valid WoW bytes, or runtime compatibility.
- A `G4` offline readback or `plan-check` pass authorizes no server connection or DB mutation.
- A `vanilla-5875` capture never substitutes for a missing `turtle-7272` capture.
- A passed `turtle-agent` teardown does not prove a DB rollback.
