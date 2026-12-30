# Component: `src/playtest`

**Status:** Implemented offline planning, verification, telemetry analysis, RPC framing, and backend abstractions. Live `turtle-agent` attachment remains fail-closed under Gate `G5` (`AUTH-05`) via [`operator/slot.ts`](../../operator/slot.ts).

## Core Modules (`src/playtest/`)

| File | Responsibility |
|---|---|
| `index.ts` | Public exports (`emit`, `analyze`, `verifyTelemetryBytes`), bundle playtest verification (`check`), and dry-run review (`rehearse`). |
| `plan-emitter.ts` | Emits canonical `turtle-agent` dungeon plans (`playtest/dungeons/<plan-name>.json`) with W-frame coordinates, hire-composition validation, avoid-box checks, and sorted blueprint bindings. |
| `feedback-analyzer.ts` | Verifies telemetry digests/subject alignment and maps observed playtest failures to findings and RFC 6902 blueprint patch proposals. |
| `rpc-client.ts` | Loopback-only (`127.0.0.1`) JSON-RPC 2.0 request framing, allowlist checks, response validation (`parseResponse`), and `parseResultOrEnvelope` compatibility for unwrapped `turtle-agent rpc` output. |

## Backend Abstractions (`src/playtest/backends/`)

| File | Responsibility |
|---|---|
| `index.ts` | Re-exports backend modules. |
| `backend-registry.ts` | Registers and resolves playtest backend adapters. |
| `turtle-agent-manager.ts` | Manages external `turtle-agent` backend configuration and capability checks. |
| `lifecycle.ts` | Models playtest backend lifecycle states and transitions. |
| `scenarios.ts` | Defines offline playtest scenario descriptors. |
| `mock-runner.ts` | Deterministic offline mock runner for testing without a live realm or subprocess. |
| `telemetry-report.ts` | Summarizes and formats playtest telemetry reports. |

## Boundaries & Governance
- **Process isolation:** `turtle-agent` (`AGPL-3.0-or-later`) is strictly an external subprocess invoked only through `operator/slot.ts` on approved Windows 11 or Linux isolated-test environments. `src/playtest/` must NOT import, link, vendor, or launch `turtle-agent` directly.
- **ADRs:** [ADR 0008](../../docs/adr/0008-external-turtle-agent-playtest.md)
- **Schemas:** `schemas/v1/turtle-agent-plan.schema.json`, `schemas/v1/playtest-run-manifest.schema.json`, `schemas/v1/playtest-telemetry.schema.json`, `schemas/v1/playtest-feedback.schema.json`
- **Authorization:** [docs/project/v42-authorization-register.md](../../docs/project/v42-authorization-register.md) (`AUTH-05`)
