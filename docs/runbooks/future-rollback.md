# Runbook: Future Rollback & Recovery Playbook (`G3` / `G5`)

> **Phase status:** **Future-only operator procedure.** No rollback, SQL, teardown, or file restoration is executed during G0–G2.
> Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
> Keep the original `bundleId` and `manifestSha256` frozen throughout rollback unless rebuilding produces a new subject.

## Purpose

This playbook defines ordered, ownership-aware recovery across every state transition: attached playtest lease, server encounter state, paired DB rows, installed C++ module, extracted maps/VMAPs/MMAPs, and isolated client MPQ slot. It cross-references `REC-01`–`REC-06` and `PT-REC-01`–`PT-REC-06` in [validation-matrix.md](../qa/validation-matrix.md).

## Universal Recovery Rules

1. **Hold downstream operations** whenever state is uncertain, mixed, or partially acknowledged.
2. **Never blind-retry** a mutating SQL apply, rollback, bundle promotion, or RPC `dungeon_run` after a timeout or lost acknowledgment. Reconcile state first.
3. **Never touch unowned data:** Only remove or restore entities verified as pair-owned with matching fingerprints/after-images. Preserve unrelated boundary/sentinel rows.
4. **Separate state layers:** A passed `turtle-agent teardown` (`PT-07`) does **not** prove a DB rollback, and a DB rollback does **not** prove client patch removal.
5. **No destructive shortcuts:** Never use table-wide cleanup, disable integrity checks, kill processes by name, or force-release an active live lease.

## Mandatory Rollback Order (Outermost First)

Execute only the layers touched by the run, in this exact order:

| Order | Layer / Artifact Owner | Pre-State & Stop Boundary | Verified Inverse / Compensation | Idempotent Retry Condition | Approver / Proof |
|---|---|---|---|---|---|
| **1** | **Attached playtest & lease** (`Playtest Runner`, `PT-07`, `PT-REC-06`) | Active or unknown `dungeon_run` / leased slot | Stop only owned active run; execute upstream `turtle-agent teardown <slot-dir>`; verify run terminal, hires cleared, session logged out, process exited, port closed, lease released | Re-run only after verifying owned PID/lease state; if teardown fails, keep lease locked and mark `cleanup: blocked` | Environment Owner + `playtest-run-manifest` (`cleanup: verified`) |
| **2** | **Server encounter / instance state** (`Server/SQL/Script Specialist`) | Active test session or dirty instance state | Reset or gracefully stop the isolated server instance; confirm no active players/bots hold references to target map | Verify clean offline/idle state before DB mutation | Environment Owner |
| **3** | **Paired DB rows** (`Server/SQL/Script Specialist`, `REC-02`, `REC-03`) | Scoped forward-applied rows matching `pairId` & `serverSchemaSha256` | Run paired rollback SQL (`templates/export/server-rollback-sql.md`) in **reversed dependency order**. For owned inserts, delete only matching pair-owned after-image with zero unowned dependents. For authorized updates, restore captured before-image only while matching after-image exists. | Already-at-baseline row = no-op. Any drifted row, missing before-image, or unowned dependent **stops** rollback for reviewed scoped snapshot restore. | Approver + scoped key/checksum + sentinel check |
| **4** | **Instance C++ module & extracted trees** (`Server/SQL/Script Specialist`) | Activated module binary + `maps`/`vmaps`/`mmaps` trees | Restore retained previous module binary and previous extracted trees by recorded SHA-256 digests; verify clean restart load | Verify baseline digests match pre-apply inventory | Environment Owner + load log |
| **5** | **Client MPQ overlay** (`Format/Client Specialist`, `REC-04`) | Staged `patch-X.mpq` in approved disposable slot | Remove **only** the test archive whose path, digest, and ownership were recorded; restore prior ordered archive inventory; recheck mounted winners and launch baseline | Confirm absent test file + baseline winner digests match pre-smoke record | Format/Client Specialist + clean launch check |

## Recovery Matrix Cross-Reference

### Infrastructure & Data Recovery (`REC-01` – `REC-06`)

| Check ID | Fault | Hold / Stop Boundary | Reconciled State Required to Pass |
|---|---|---|---|
| `REC-01` | Interrupted bundle stage / lost promotion ack | `BUNDLE_STAGE_INCOMPLETE`; stage never discoverable | Quarantine stage; fresh build or full reverify of subject/digests/roles/pairs before promotion; lost ack verifies existing final manifest first |
| `REC-02` | Partial SQL apply / ambiguous commit | `SERVER_APPLY_INCOMPLETE`; hold activation | Atomic rollback matches baseline; OR checkpointed rows classified (baseline / exact after-image / divergent) and reconciled via paired rollback or scoped snapshot restore |
| `REC-03` | Partial rollback / lost rollback ack | `SERVER_ROLLBACK_INCOMPLETE`; hold activation | Restored rows verify as no-ops; remaining owned rows reverse in order; drifted/dependent rows trigger reviewed restore; rerun proves zero changes |
| `REC-04` | Mismatched MPQ slot | `TARGET_ARCHIVE_SLOT_MISMATCH`; stop acceptance & extraction | Only recorded test archive removed; prior ordered inventory & winning digests restored; retry only in approved slot |
| `REC-05` | Corrupt DBC row count | `TARGET_DBC_ROW_COUNT_INVALID`; refuse before decode | Fault copy quarantined; unchanged good copy passes while corrupt copy remains rejected; zero derived output |
| `REC-06` | Out-of-bounds spawn coordinate | `GEOMETRY_SPAWN_OUT_OF_BOUNDS`; block SQL & publish | Corrected copy strictly inside intended occupied tile/floor with new subject digest passes; original still fails; zero DB changes during validation |

### Attached Playtest Recovery (`PT-REC-01` – `PT-REC-06`)

| Check ID | Fault | Primary Stop Boundary | Reconciled State Required to Pass |
|---|---|---|---|
| `PT-REC-01` | Wrong target before connect | Preflight refusal before socket/process | Zero connections, zero mutations, no active lease |
| `PT-REC-02` | Stale unrelated listener | Fail closed on port conflict | No kill-by-name; external owner resolves or assigns approved alternate loopback port |
| `PT-REC-03` | Plan digest changed before start | Stage/attach rejects SHA-256 mismatch | Refuse `dungeon_run`; discard staged copy; reverify manifest & plan |
| `PT-REC-04` | Lost start acknowledgment | Hold retry; reconcile `dungeon_status` & events | Prove exactly one owned active run (or none) before acting |
| `PT-REC-05` | Missing critical telemetry | Mark dependent assertions `inconclusive`/`blocked` | Never infer pass from `done`/exit `0`; preserve gap evidence |
| `PT-REC-06` | Incomplete teardown | Retain lease; `cleanup: blocked` | Manual owner reconciliation until exit, port close, and lease release verified |

## Required Rollback Evidence Record

Record every rollback/recovery test using [evidence-format.md](../qa/evidence-format.md) and `templates/review/smoke-result.md` (or `templates/review/playtest-result.md`):
- Run-subject ID, `bundleId`, `manifestSha256`, `pairId` (when applicable)
- Planned action vs. observed action
- Pre-state digest and post-state/reconciled digest (plus unrelated sentinel rows)
- Original failure code and observed stop boundary
- Recovery owner, authorized next action, and approver sign-off
- All raw captures, SQL dumps, and credentials remain strictly outside shared evidence.
