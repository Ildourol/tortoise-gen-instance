# Attached Runner RPC Lifecycle

> **Phase status:** Design contract only. No subprocess launcher, RPC client, or network call is implemented or authorized in G0–G2.

## Transport & Security Baseline

Verified against `references/turtle-agent` (`docs/okf/getting-started/drive-rpc.md`, `docs/okf/getting-started/settings-reference.md`, `docs/okf/agent/rpc-reference.md`) at commit `b52ca58c297e00ecfc3ca741b9412360f5195e7d`:

- **Endpoint:** Literal IPv4 loopback only (`127.0.0.1:<port>`, default `8765`). Hostnames, non-loopback addresses, proxies, and tunnels are refused.
- **Method:** `POST http://127.0.0.1:<port>/rpc` with `Content-Type: application/json`, JSON-RPC 2.0 single object (batches rejected). Body cap: 64 KiB.
- **Browser / off-host guard:** Requests with `Origin`, `Sec-Fetch-Site`, or non-loopback `Host` receive `403 local process requests only`.
- **Authentication:** `rpc_auth: "on"` (required). Neither this project nor any future runner reads `rpc-<port>.token` directly; all calls go through the upstream CLI helper `turtle-agent rpc <slot-dir> <method> [json]`, which validates `slot.json` and sends `Authorization: Bearer <token>`.
- **Error codes (JSON-RPC 2.0):** `-32700` parse, `-32600` invalid request, `-32601` method not found, `-32602` invalid params (unknown fields rejected), `-32000` internal, `-32001` not in world, `-32002` disconnected, `-32003` game refusal, `-32004` timeout. CLI exits `0` (success), `15` (unreachable), `16` (JSON-RPC error).

## Lifecycle Phases

| Phase | Required Behavior | Stop / Refusal Boundary |
|---|---|---|
| 1. Preflight & acquire | Verify G5 approval for exact realm alias, allowlisted login/world host:port, account/party scope, bundle/profile/core digests, and expiry. Verify cgo navmesh build (`CGO_ENABLED=1`; no-cgo cannot satisfy navmesh evidence). Acquire unique lease/port/slot via `turtle-agent lease acquire`. | Fail closed on busy port, non-loopback RPC, expired approval, missing `mmaps`, or fingerprint drift. |
| 2. Offline check (G4) | Run upstream `plan-check` against the explicit plan dir, `mmaps` dir, and single plan name. Verify mmap version/Detour ABI compatibility separately. | Missing/mismatched `mmaps` or failed checks keep PT-01/PT-04 blocked. |
| 3. Stage & attach | Copy the single verified plain JSON file from the published bundle into the isolated slot's `dungeons_dir` (no symlinks, no fallback to bundled upstream plans). Verify staged byte count and SHA-256 match the manifest. Launch or attach to dedicated slot; verify PID identity, start time, and lease. | Never run against a symlinked plan or an unowned active slot. |
| 4. Transport & readiness | Call `turtle-agent rpc <slot-dir> status` with bounded deadline until character is in-world on the expected map. Re-verify scope before any mutating call. | Refuse an active run of unknown ownership. |
| 5. Check & walk | Call `plan_check`, then `path_to` and `walk_path` on approved segments. Capture `arrived` / `partial` / `no_path`. Witness real portal crossing (correlate `teleport_seq`, outer position, trigger, inner landing) without GM transport. | Do not use GM `.tele` or `area_trigger` shortcuts to claim portal acceptance. |
| 6. Fight route | Start one `dungeon_run` with `name` and unique `run_id` in `leader` mode first (`gm: false`, `no_shortcuts: true`, `teleport: false`, `recover_wipe: false`). `commander` mode requires separate TortoiseBots/TBM approval. `observe` and raid mode are outside the POC. `allow_draft: true` is permitted only after passing G4 offline check and an explicitly approved attempt against the exact digest. | Synthetic fixtures are always ineligible. Commander-only params (`prepare`, `enter`, `preflight`) are rejected in `leader` mode. |
| 7. Monitor & reconcile | Poll `dungeon_status` and bounded `events` pages (`since`, `next`, `oldest`, `dropped`, `more`). Track independent RPC, nav, combat, and total run deadlines. Capture `z_unknown`, `falling`, and sequence gaps honestly. | On mutating-call timeout, reconcile observed state before any retry. Dropped critical sequences block dependent assertions. |
| 8. Stop, cleanup & release | Stop only the owned active run, then run `turtle-agent teardown <slot-dir>`. Verify run terminal, binding/hires cleared, logged out, PID exited, port closed, and lease released. | Exit `14` (failed step) or `15` (lease refused) retains the lease and owner for manual reconciliation. Never `pkill` or force-release a live lease. |

## Outcome Mapping

Map upstream `dungeon_status.state` to project-level `playtest-run-manifest.outcome`:

| Upstream State | Project Outcome | Notes |
|---|---|---|
| `running` | `running` | Still executing. |
| `done` | `passed` **only if** all required PT assertions & verified cleanup pass; otherwise `failed` / `inconclusive` | `done` alone does not prove unlock, reward delta, or cleanup. |
| `refused` | `blocked` | Precondition failed before actions were sent; check `report.error`. |
| `failed` | `failed` | Run failed during execution. |
| `stopped` | `cancelled` | Operator-initiated cancellation. |

## Credentials Separation

- Project [`attached-runner-config.schema.json`](../../schemas/v1/attached-runner-config.schema.json) holds **only** opaque `secretRefs` (`name` + `providerAlias`).
- Upstream private `settings.json` (`realmd`, `realm`, `world_addr`, `accounts`, `rpc`, `rpc_auth: "on"`, `rpc_token`, `mmaps_dir`, `dungeons_dir`, `traces_dir`, `state_dir`) lives in operator-managed private storage with mode `0600` (or equivalent restrictive host ACL). Never commit real values.
