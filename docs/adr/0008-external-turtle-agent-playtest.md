# ADR 0008: External `turtle-agent` Playtest Subprocess Boundary

- **Status:** `proposed`
- **Owner:** Playtest Runner
- **Required Gate:** G1 (design & license boundary), G4 (offline `plan-check`), G5 (isolated live attach)
- **Supersedes:** None

## Context

For instance blueprints that request automated playtesting, the project benefits from walking the compiled route, fighting the boss, and verifying the chest reward using `turtle-agent` (`https://gitlab.com/tortoisebots/turtle-agent.git`, pinned `b52ca58c297e00ecfc3ca741b9412360f5195e7d`). However, the pinned revision is licensed `AGPL-3.0-or-later`, has no Warden emulation, runs one character per process, and uses different login/world protocol builds (`loginBuild: 7272`, `worldBuild: 5875`).

## Evidence

- `docs/references/audits/turtle-agent.md` and `docs/references/licensing-and-reuse.md`
- `docs/playtest/{overview,plan-mapping,rpc-lifecycle,telemetry-and-feedback}.md`
- `schemas/v1/{turtle-agent-plan,attached-runner-config,playtest-run-manifest,playtest-telemetry,playtest-feedback}.schema.json`

## Proposed Decision

1. **Strict external-process separation:** Treat `turtle-agent` as **`reference-only`** at G0–G2 with a proposed future **`subprocess`** integration under **`copyleft-review`**. Zero linking, Go/code import, copied plans, or binary redistribution inside the compiler repository.
2. **Offline plan artifact only in compiler:** The compiler core emits only the deterministic loose dungeon JSON (`playtest/dungeons/<plan-name>.json`, `version: 1`) plus manifest `bindings[]`. `validate`, `plan`, `preview`, and `compile` make **zero RPC calls** and require **no agent binary**.
3. **Out-of-bundle runtime state:** `attached-runner-config`, `playtest-run-manifest`, `playtest-telemetry`, `playtest-feedback`, operator approvals, and private `settings.json` (credentials, tokens) live strictly **outside** the immutable bundle.
4. **Loopback authenticated RPC & isolated test servers only:** Default `127.0.0.1:8765`, `auth: "required"`, `transport: "upstream-slot-cli"` (`turtle-agent rpc <slot-dir>`). Public/production realms are strictly forbidden. No token file reads, non-loopback listeners, proxies, or credential fields in project configs.
5. **Bounded evidence claims:** Keep `PT-01` (offline structural binding) distinct from `PT-02`–`PT-07` (G5 live checks). A playtest `done` state never replaces `POC-07` visual client smoke, `POC-08` server smoke, or `POC-09` rollback proof.

## Alternatives Considered

- *Embed `turtle-agent` Go library directly in the compiler:* Rejected — triggers AGPL linking obligations and couples compiler core to live network/RPC state.
- *Run live playtest automatically inside `hmd compile`:* Rejected — violates offline determinism and G5 operator authorization boundaries.

## Consequences

- Clean engineering and licensing separation; reproducible offline bundle even without the agent installed.
- Operator must manage private runtime credentials, slot leases, cgo navmesh verification, and teardown (`PT-REC-01–06`).

## Verification

- `invalid/playtest-plan-version.json`, `invalid/playtest-nonloopback.json`, `invalid/playtest-credential-field.json`, `PT-01` digest match, and future `POC-10` / `PT-02–07`.

## Reopening Trigger

Upstream `turtle-agent` commit/license/protocol-build change, navmesh ABI mismatch, or change in AGPL/copyleft distribution posture.
