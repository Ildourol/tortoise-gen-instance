# Project Milestones and Exit Evidence

Each milestone binds to explicit gates (`G0–G6` in [../../AGENTS.md](../../AGENTS.md)) and verifiable exit evidence. External, host-level, DB, client, Git, licensing, and release actions remain gated behind [v42-authorization-register.md](v42-authorization-register.md).

## Milestone Overview

| Milestone | Gate(s) | Status | Core exit evidence |
|---|---|---|---|
| **M1 · Supporting Scaffold** | `G0–G2` | **Completed (Phase 1 Historical Baseline)** | 213-path disjoint workspace complete; 16 pinned read-only reference audits + synthesis; 15 Draft 2020-12 schemas compiling cleanly; positive/negative fixtures verified (`SC-01`–`SC-05`); `references/` and `docs/prompts/` unchanged. |
| **M2 · V4.2 Autonomous Core, Multimodal Contracts & Preflight** | `G1`, `G3` | **Active (Internal Dev Complete for v0.1.0; External Preflight Pending)** | `hmd` v0.1.0 implemented in `src/`/`tests/` (Node `26.14.0`, TS `5.9.3`, `ajv` `8.17.1` `MIT`); baseline `npm run verify` **206/206 tests across 42 suites**. Wave 2-A governance/authorization/ledger/client-profile docs complete. External items remain `PENDING`: `tw11817979` profile reconciliation (`OQ-17`), `local-input-preflight.md` dual captures, server fingerprint worksheet, ID reservations, and host toolchain gaps (`go`/`cargo`/`rustc`/`dotnet`/`ffmpeg`/`ffprobe`/`cl`/`gcc`/`WSL2`). |
| **M3 · Headless Prototype & Format Verification** | `G4` | Future / Pending (`AUTH-02`, `AUTH-04`) | Standalone compiler/writers emit dry POC bundle twice byte-identically (`POC-05`); independent readback passes across `ADT`/`WDT`/`WDL`/`DBC`/`MPQ` (`POC-02`); geometry/collision/corridor checks and preview PNG pass (`POC-03`, `POC-04`); offline `plan-check` and navmesh ABI check pass on authorized build host; `REC-01`, `REC-05`, `REC-06` verified in isolation. |
| **M4 · Approved In-Game, DB & Playtest Acceptance** | `G5` | Future / Pending (`AUTH-01`, `AUTH-03`, `AUTH-05`) | On isolated Turtle client and compatible server: client smoke passes (`POC-07`, `REC-04`); server smoke & extraction pass (`POC-06`, `POC-08`, `REC-02`); paired rollback & full restoration pass (`POC-09`, `REC-03`); attached external `turtle-agent` playtest passes `PT-01`–`PT-07` plus refusal and recovery checks (`POC-10`, `PT-REC-01`–`PT-REC-06`). |
| **M5 · Release Review & Scale-Up Readiness** | `G6` | Future / Pending (`AUTH-07`, `AUTH-08`) | Exact bundle digest signed off in `docs/checklists/future-release.md`; licensing/provenance/notice obligations resolved in `docs/references/licensing-and-reuse.md`; open risks accepted or closed in `risk-register.md`; profile-specific limitations documented. |

## Milestone 1 Exit Summary (`G0–G2`, Historical)

- **G0 (Scope & path preflight):** Root path resolved; `Projects Twow` excluded; baseline SHA-256 of `references/clone-manifest.json` captured (`490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`); all 16 reference HEADs verified clean; exclusive WP1–WP8 allowlists assigned (archived in `AGENTS.md`).
- **G1 (Design & provenance):** 16 repo audits + headless writer synthesis + capability matrix + reuse register complete; ADRs `0001–0009` drafted; `vanilla-5875` vs `turtle-7272` kept distinct; `OathForge` and `turtle-agent` boundaries enforced.
- **G2 (Scaffold acceptance):** `docs/checklists/scaffold-acceptance.md` complete; schemas, positive examples, targeted negatives, and JSON/YAML equality contracts established.

## Milestone 2–5 Dependency Chain

```text
M1 (G0–G2 Scaffold — Historical Baseline)
  └─> M2 (V4.2 Internal hmd v0.1.0 + Governance/Ledger + Pending G3 Preflight/Captures/IDs)
        └─> M3 (G4 Headless Format Readback + Deterministic Bundle + Offline Playtest Check)
              └─> M4 (G5 Isolated Client Smoke + Server Smoke + Rollback + Attached Playtest)
                    └─> M5 (G6 Release Sign-Off + License/Publication Approvals)
```

## Non-Advancement Rule

A passing check in an earlier milestone **never** satisfies a later milestone or gate:
- Passing `hmd` unit tests (`npm run verify`, 206/206) proves internal contract/logic behavior — not valid WoW runtime bytes, server acceptance, or native `turtle-agent` compilation.
- A `G4` offline readback or `plan-check` pass authorizes no server connection or DB mutation.
- A `vanilla-5875` capture never substitutes for a missing `turtle-7272` (or potential `turtle-7979`) capture.
- A passed `turtle-agent` teardown does not prove a DB rollback.
