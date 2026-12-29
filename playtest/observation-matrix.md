# Playtest Observation-to-Proof Matrix

All live checks (`PT-02`–`PT-07`) and recovery cases (`PT-REC-01`–`PT-REC-06`) are **future-only** (deferred to G4/G5). In G0–G2, only `PT-01` structural contract validation applies.

## Primary Playtest Checks (`PT-01`–`PT-07`)

| Check ID | Scope | Required Observation / Proof | Gate | Scaffold Status |
|---|---|---|---|---|
| `PT-01` | Plan, schema & digest binding | Valid `turtle-agent-plan` JSON (`version: 1`), matched `planSha256` in run manifest/telemetry/feedback, exact `loginBuild: 7272` / `worldBuild: 5875` fields. At G4: upstream `plan-check` passes against matching `mmaps`. | G2 (structural) / G4 (offline `plan-check`) | `pending` |
| `PT-02` | Test scope & attachment | Valid G5 approval, isolated test server alias, literal `127.0.0.1` loopback RPC with `rpc_auth: "on"`, cgo navmesh build, unique lease/slot/PID ownership. | G5 | `blocked` |
| `PT-03` | Portal crossing | Normal outside-to-inside portal transition without GM `.tele` or shortcuts; correlated `teleport_seq`, outer position, trigger ID, and instance landing. | G5 | `blocked` |
| `PT-04` | Live route & hazards | Walked route (`path_to` / `walk_path`) on matching `mmaps` with recorded arrivals, `partial`/`no_path`, and inclusive `avoid` box containment checks. | G5 | `blocked` |
| `PT-05` | Combat & chest/reward | Boss defeat/reset, chest unlock state transition (`ready` -> unlocked/lootable), and fresh character inventory count delta (`0 -> 1`). | G5 | `blocked` |
| `PT-06` | Feedback & coverage integrity | Sequence-complete `events` coverage (gaps/drops reported honestly), redacted telemetry, and feedback findings mapped to immutable plan/blueprint pointers. | G2 (schema/example) / G5 (live) | `pending` |
| `PT-07` | Cleanup & restoration | `turtle-agent teardown <slot-dir>` reports run terminal, hires/bindings cleared, logout complete, PID exited, port closed, and lease released. | G5 | `blocked` |

## Recovery & Refusal Cases (`PT-REC-01`–`PT-REC-06`, Description-Only)

| Check ID | Injected Condition | Primary Stop Boundary | Authorized Next Action & Reconciled State |
|---|---|---|---|
| `PT-REC-01` | Wrong target before connection | Preflight scope/endpoint check prior to TCP/login | Refuse connection immediately; zero mutating actions sent; approval/config mismatch logged. |
| `PT-REC-02` | Stale unrelated listener on port | `lease acquire` / attach port-occupancy check | Fail closed without killing or connecting to the listener; escalate to host owner for port reconciliation. |
| `PT-REC-03` | Plan digest changed before start | Pre-start staging verification | Refuse `dungeon_run`; remove unverified staged copy; re-stage only from matching immutable bundle digest. |
| `PT-REC-04` | Lost start acknowledgment | RPC `dungeon_run` timeout | Do **not** blindly retry; inspect `dungeon_status` and `events` to prove either zero runs started or exactly one owned run active. |
| `PT-REC-05` | Missing critical telemetry | Coverage check (`dropped: true` or seq gap) | Mark dependent PT assertions `inconclusive` / `blocked`; never infer a pass from `done` alone. |
| `PT-REC-06` | Incomplete teardown | `teardown` exit `14` or `15` | Retain lease and owner assignment; isolate slot; reconcile PID/port/session manually before any lease release. |
