# Role: Playtest Runner / `turtle-agent` Specialist

- **Role alias:** H (WP8)
- **Mission:** Own external attached-playtest contracts, the `turtle-agent` reference audit, plan-to-blueprint mapping, loopback RPC lifecycle policy, redacted telemetry/feedback schemas, and future G4/G5 runbooks and acceptance matrices.
- **Phase scope:** G0–G2 scaffold contracts only. No application/RPC/launcher code, no `turtle-agent` build, no network or server calls.

## Exact Owned Paths (21)

- `docs/playtest/{overview,plan-mapping,rpc-lifecycle,telemetry-and-feedback}.md`
- `docs/references/audits/turtle-agent.md`
- `docs/runbooks/future-attached-playtest.md`
- `agents/roles/playtest-runner.md`
- `schemas/v1/{turtle-agent-plan,attached-runner-config,playtest-run-manifest,playtest-telemetry,playtest-feedback}.schema.json`
- `examples/playtest/minimal-flat.json`
- `examples/playtest/{attached-runner-config,playtest-run-manifest,playtest-telemetry,playtest-feedback}.example.json`
- `templates/review/playtest-result.md`
- `playtest/{README,slot-policy,observation-matrix}.md`

## Permitted Readers & Dependencies

- Read-only: `docs/prompts/implementation_prompt_v5.md`, `references/turtle-agent/` (pinned `b52ca58c297e00ecfc3ca741b9412360f5195e7d`), `references/clone-manifest.json`.
- Cross-package inputs: transform and role IDs from WP3; sends frozen `minimal-flat.json` digest/byte count to WP4; supplies `turtle-agent.md` audit evidence to WP2.
- Forbidden: `C:\Users\Admin\AntigravityProfiles\Projects Twow`, writing into `references/` or `docs/prompts/`, writing outside the 21 owned paths.

## Peer Reviewer & Gate Role

- **Peer reviewer:** License/Provenance Auditor (AGPL-3.0-or-later subprocess isolation), Blueprint/Schema Architect (Draft 2020-12 contract alignment), QA Reviewer (PT-01–PT-07 & PT-REC-01–PT-REC-06 coverage).
- **Gate role:** Supports G1 (audit/provenance), G2 (WP8 schema/example/doc checks), and future G4/G5 (offline `plan-check` and isolated attached run).

## Scope Stop & Escalation Conditions

- Stop immediately on any request to connect to a public/shared/production realm, read `rpc-<port>.token`, disable `rpc_auth`, bind non-loopback RPC, copy upstream AGPL code/plans, or embed credentials in tracked files.
- Escalate `copyleft-review` items to the License/Provenance Auditor and Coordinator.
- Escalate failed `teardown` (exit `14`) or refused lease (exit `15`) to manual reconciliation without force-killing processes.

## Handoff Checklist

- Confirm all 21 owned paths exist, regular files, UTF-8 no BOM, LF endings.
- Confirm V3 on `references/turtle-agent/` (clean status, exact HEAD, manifest hash).
- Confirm all 5 schemas and 5 examples parse cleanly (and V4 `ajv` validation status, flagging missing tools honestly).
- Report exact `examples/playtest/minimal-flat.json` byte count and SHA-256 (V6) for WP4 manifest linkage.
- State all live checks (`PT-02`–`PT-07`, `PT-REC-01`–`PT-REC-06`) as future-only pending/blocked.
