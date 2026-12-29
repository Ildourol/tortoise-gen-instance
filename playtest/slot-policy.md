# Playtest Slot Isolation & Storage Policy

## Storage Boundary

| Class | Location | Tracked in Git? | Permitted Contents |
|---|---|---|---|
| **Immutable plan artifact** | Published bundle `playtest/dungeons/<plan-name>.json` | Only synthetic example (`examples/playtest/minimal-flat.json`) | Deterministic `turtle-agent-plan` JSON (`version: 1`) generated offline from the blueprint. No approvals, timestamps, or runtime state. |
| **Redacted runner declaration** | Project config matching [`attached-runner-config.schema.json`](../schemas/v1/attached-runner-config.schema.json) | Only disabled synthetic example (`enabled: false`) | Opaque aliases, `testEnvironment: "isolated-test"`, `rpc.host: "127.0.0.1"`, `secretRefs` names/aliases only. |
| **Sanitized run outputs** | External run directory outside the immutable bundle | Only synthetic examples | `playtest-run-manifest`, `playtest-telemetry`, `playtest-feedback`, and reviewed `playtest-result.md`. |
| **Private runtime / slot dir** | Operator-managed isolated host path (ignored) | **Never** | `settings.json` (mode `0600` or equivalent ACL), `rpc-<port>.token`, `slot.json`, lease files, staged plain plan copy, `mmaps_dir`, `traces_dir`, `state_dir`, addon fingerprints. |

## Isolation Rules

1. **One process, one character, one leased slot:** Each `turtle-agent` process runs against a unique slot directory, unique account/character, and unique loopback port (default `127.0.0.1:8765`).
2. **Literal loopback only:** Non-loopback bind addresses, hostnames, proxies, tunnels, and `rpc_auth: "off"` are forbidden.
3. **Token isolation:** Neither this project nor any future runner reads `rpc-<port>.token` directly. All calls invoke `turtle-agent rpc <slot-dir> <method> [json]`.
4. **No symlinks or fallback plans:** Only the exact plain JSON plan copied from the verified bundle may be placed in the slot's `dungeons_dir`. Never fall back to upstream bundled plans in `references/turtle-agent/dungeons/`.
5. **No cross-owner cleanup:** Never `pkill`, kill by process name, force-release a live lease, or attach to a slot owned by another operator. Use `turtle-agent teardown <slot-dir>` for owned slots only.
6. **Secret hygiene:** Real passwords, bearer tokens, account/character names, and live realm endpoints must never appear in schemas, examples, logs, CLI arguments, CI, manifests, telemetry, or feedback reports.
