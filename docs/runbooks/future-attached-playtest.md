# Future Runbook: Attached Playtest (`turtle-agent`)

> **GATE LOCK:** **FUTURE-ONLY (G4 offline / G5 live).** Do **not** execute any step of this runbook in the G0–G2 scaffold phase. No binary is built, no slot is created, and no server is contacted now.

## Scope & Safety Guards

- **Isolated test servers only.** Public and production realms are strictly prohibited. `turtle-agent` has no Warden emulation.
- **Protected sibling exclusion:** Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
- **Read-only references:** Never build, modify, or run directly inside `references/turtle-agent/`.
- **Literal loopback only:** `127.0.0.1:<port>` with `rpc_auth: "on"`. Never read `rpc-<port>.token` directly; use `turtle-agent rpc <slot-dir> <method> [json]`.
- **Zero credentials in repo:** Keep `realmd`, `accounts`, passwords, and tokens only in operator-managed private `settings.json` (mode `0600` or equivalent restrictive ACL).

## Preconditions (Before Any G5 Attachment)

1. Published, immutable bundle with `bundle-manifest` complete and verified `playtest/dungeons/<plan-name>.json` SHA-256.
2. Separate G4 approval with pinned `turtle-agent` binary SHA-256 (cgo navmesh build), commit `b52ca58c297e00ecfc3ca741b9412360f5195e7d`, and passing offline `plan-check` against matching `mmaps`.
3. Explicit G5 approval record naming: isolated server alias, allowlisted login/world `host:port`, test account/party scope, mode (`leader` first; `commander` separately approved), budgets, recovery owner, and expiry.
4. Matching `coreRevisionSha256`, `serverSchemaSha256`, and `navigationSha256` fingerprints.

## Operator Procedure (Purpose-Level, Inert)

1. **Preflight & lease:** Verify G5 approval, expiry, and `mmaps` digest. Acquire a unique slot/port via `turtle-agent lease acquire`. Fail closed on any existing listener on the target port (`PT-REC-02`) or wrong target (`PT-REC-01`).
2. **Stage plan:** Copy the single verified plain JSON plan file from the bundle into the isolated slot's `dungeons_dir` (reject symlinks). Re-verify byte count and SHA-256 against the manifest (`PT-REC-03`).
3. **Attach & readiness:** Start or attach to the dedicated slot, record opaque process/lease refs, verify loopback RPC responds via `turtle-agent rpc <slot-dir> status`, and wait within budget for in-world state on the expected map.
4. **Offline/slot check & portal walk:** Run `plan_check`, `path_to`, and `walk_path` on approved segments. Witness normal outside-to-inside portal crossing (correlating `teleport_seq`, outer position, trigger, inner landing) with no GM transport (`PT-03`).
5. **Execute route:** Call `dungeon_run` with `name`, unique `run_id`, `mode: "leader"`, `gm: false`, `teleport: false`, `recover_wipe: false`. Only pass `allow_draft: true` for an explicitly authorized attempt after passing G4 `plan-check`. Never use synthetic fixtures.
6. **Observe & bound:** Page `dungeon_status` and `events` (`since`, `next`, `oldest`, `dropped`, `more`). On a lost start acknowledgment, reconcile run/session state before any retry (`PT-REC-04`). On dropped critical telemetry, mark dependent assertions blocked/inconclusive (`PT-REC-05`).
7. **Sanitize & record:** Write redacted [`playtest-run-manifest`](../../schemas/v1/playtest-run-manifest.schema.json), [`playtest-telemetry`](../../schemas/v1/playtest-telemetry.schema.json), and [`playtest-feedback`](../../schemas/v1/playtest-feedback.schema.json) **outside** the immutable bundle. Complete [`templates/review/playtest-result.md`](../../templates/review/playtest-result.md).
8. **Teardown & release:** Stop only the owned active run, then execute `turtle-agent teardown <slot-dir>`. Verify run terminal, hires/bindings cleared, logout complete, PID exited, port closed, and lease released (`PT-07`). On exit `14` or `15`, retain the lease and escalate for manual reconciliation (`PT-REC-06`). Never `pkill` or force-release a live lease.

## Handoff to Rollback

A verified `turtle-agent teardown` cleans up **only** the agent session and slot lease. Server DB rows, instance module, maps/VMAPs/MMAPs, and client patch overlay remain owned by `docs/runbooks/future-rollback.md`.
