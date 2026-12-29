# Attached Playtest Overview (`turtle-agent`)

> **Phase status:** G0–G2 scaffold contracts only. No `turtle-agent` build, launcher, RPC client, or live test-server connection exists or is authorized in this phase.

## Purpose and Boundary

Project Headless Map Design treats [`turtle-agent`](../references/audits/turtle-agent.md) (pinned at `b52ca58c297e00ecfc3ca741b9412360f5195e7d`, **AGPL-3.0-or-later**) as a **future external subprocess** for verifying compiled instance bundles against an operator-owned or explicitly authorized **isolated test server**.

- **Zero coupling into the compiler core:** The future compiler emits a deterministic, offline `turtle-agent-plan` JSON artifact (`playtest/dungeons/<plan-name>.json`) inside the bundle without importing, linking, vendoring, or requiring the `turtle-agent` binary.
- **No copied upstream assets or code:** No Go source, C++ Detour source, addon mocks, spell data, or upstream dungeon plans are copied into this repository.
- **Immutable bundle separation:** Run IDs, timestamps, local slot aliases, bearer auth, outcomes, telemetry, and feedback live **outside** the canonical bundle directory so a failed or repeated playtest never mutates bundle bytes or digests.
- **Test-servers only:** Public and production realms are strictly out of scope. The pinned agent has no Warden emulation and performs no rendering.

## Protocol Builds (Kept Distinct)

Three separate version/build concepts must never be conflated:

| Concept | Value | Meaning |
|---|---|---|
| Stock baseline client | `1.12.1.5875` (`vanilla-5875`) | Comparison baseline for client formats and DBC layouts. |
| Acceptance target client | `1.18.1.7272` (`turtle-7272`) | Target client profile for map/DBC/MPQ acceptance. |
| `turtle-agent` login build | `7272` | Login/auth protocol build declared in `turtle-agent`'s `README.md`. |
| `turtle-agent` world build | `5875` | World protocol build declared in `turtle-agent`'s `README.md`. |

The target profile's `turtleAgent` capability carries both `loginBuild: 7272` and `worldBuild: 5875` separately alongside `agentRevision`, `planVersion: 1`, `transformId`, `status`, and `evidenceId`.

## Contract Suite (WP8)

| Contract | Schema | Synthetic Example |
|---|---|---|
| Generated dungeon plan | [`schemas/v1/turtle-agent-plan.schema.json`](../../schemas/v1/turtle-agent-plan.schema.json) | [`examples/playtest/minimal-flat.json`](../../examples/playtest/minimal-flat.json) |
| Redacted runner config | [`schemas/v1/attached-runner-config.schema.json`](../../schemas/v1/attached-runner-config.schema.json) | [`examples/playtest/attached-runner-config.example.json`](../../examples/playtest/attached-runner-config.example.json) |
| External run manifest | [`schemas/v1/playtest-run-manifest.schema.json`](../../schemas/v1/playtest-run-manifest.schema.json) | [`examples/playtest/playtest-run-manifest.example.json`](../../examples/playtest/playtest-run-manifest.example.json) |
| Sanitized telemetry | [`schemas/v1/playtest-telemetry.schema.json`](../../schemas/v1/playtest-telemetry.schema.json) | [`examples/playtest/playtest-telemetry.example.json`](../../examples/playtest/playtest-telemetry.example.json) |
| Diagnostic feedback | [`schemas/v1/playtest-feedback.schema.json`](../../schemas/v1/playtest-feedback.schema.json) | [`examples/playtest/playtest-feedback.example.json`](../../examples/playtest/playtest-feedback.example.json) |

## Evidence Progression

A plan seen upstream, validated against JSON Schema, checked against `mmaps` by `plan-check`, walked by the agent, and cleared by a party each proves a **different** evidence level:

1. **PT-01 (G2 structural / G4 offline check):** Schema validity, digest binding, and (at G4) upstream `plan-check` against matching `mmaps`.
2. **PT-02 (G5 scope & attachment):** Isolated test server approval, literal `127.0.0.1` authenticated RPC, lease and slot ownership.
3. **PT-03 (G5 portal crossing):** Normal outside-to-inside portal transition without GM transport.
4. **PT-04 (G5 route & hazards):** Walked route and inclusive `avoid` box coverage on matching `mmaps`.
5. **PT-05 (G5 combat & reward):** Boss defeat, chest unlock, and fresh inventory delta witness.
6. **PT-06 (G5 coverage & feedback):** Sequence-complete telemetry and attributable feedback pointer mapping.
7. **PT-07 (G5 cleanup):** Verified `turtle-agent teardown`, logout, PID exit, closed port, and released lease.

See [`plan-mapping.md`](plan-mapping.md), [`rpc-lifecycle.md`](rpc-lifecycle.md), [`telemetry-and-feedback.md`](telemetry-and-feedback.md), and [`playtest/observation-matrix.md`](../../playtest/observation-matrix.md).
