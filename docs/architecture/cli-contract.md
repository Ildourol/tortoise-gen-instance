# Future CLI Wire Protocol (`hmd`)

> **Phase status:** Design contract only (G0–G2). The `hmd` CLI executable does **not** exist in this phase. All commands below are **unavailable** until an authorized build phase (G4+).

The future CLI is an agent-first, non-interactive interface inspired by `warcraft_cli` (independently specified). Every internal adapter returns a typed result to a **single process emitter**. There are no stdin prompts, streaming outputs, implicit network calls, telemetry uploads, direct install verbs, database apply verbs, or deploy commands.

## 1. Invocation Syntax and Global Flags

```text
hmd [global flags] <command> [command flags]
```

**Global flags are accepted strictly BEFORE `<command>`.** Placing a global flag after the command fails with `invalid_argument` (exit `2`) and identifies the misplaced flag in `error.details.globalFlag`.

| Global Flag | Default | Behavior |
|---|---|---|
| `--profile agent\|human` | `agent` | Selects output presentation mode (reserved separately from `--target`). |
| `--target PROFILE_ID` | *(none)* | Target profile ID (e.g., `fixture-turtle-7272`, `vanilla-5875`, `turtle-7272`). |
| `--pretty` | off | Changes JSON whitespace only; overrides compact whitespace preset. |
| `--compact` | off | Shortens display prose only to `280` chars including ellipsis. Never alters IDs, digests, paths, units, exact payloads, or diagnostic codes. |
| `--compact-max-chars N` | `280` | Bounds `--compact` prose truncation (`40..10000`). |
| `--fields SEL[,SEL...]` | *(none)* | Repeated or comma-separated dot paths under `data`. Traverses objects only; selects whole arrays. Projects **before** truncating. Always retains all top-level envelope keys. |
| `--fields-strict` | off | Requires non-empty `--fields`; exits `2` on any unresolved selector. For writing commands, resolves strict selectors against the guaranteed response shape **before** any side effect. |

## 2. Command Table

| Command | Required Arguments & Result `kind` | Permitted Future Effects & Dry-Run |
|---|---|---|
| `doctor` | *(none)* → `capabilities` | Read installed local metadata only. Reports absent dependencies honestly. Rejects `--dry-run`. |
| `schema` | `--name NAME` → `schema` | Returns one bounded local schema document with ID and digest. Rejects `--dry-run`. |
| `validate` | `--blueprint FILE --target FILE --catalog FILE --allocation FILE --tier structural\|semantic\|preflight` → `validation` | Read-only validation to selected tier. Structural pass conveys no emission authority. Rejects `--dry-run`. |
| `plan` | Input set (+ `--base FILE` for `edit-area`) → `build_plan` | Read-only; returns `{ ready, blockers, plan, planSha256 }`. Well-formed plan with `ready: false` exits `0`. Invalid intent fails. Rejects `--dry-run`. |
| `preview` | Input set (+ `--base FILE` for edits), `--out DIR` → `preview` | Writes isolated review PNG and measurements only; labels unresolved geometry. Supports `--dry-run`. |
| `compile` | Input set (+ `--base FILE` for edits), `--plan-sha256 HEX --out DIR` → `bundle` | Requires `ready: true` plan and unchanged subject; atomic stage and publish. No partial success. Supports `--dry-run`. |
| `export` | `--bundle DIR --manifest-sha256 HEX --out DIR` → `export` | Copies an already reviewed bundle intact to a fresh dir; verifies all bytes. Never rewrites bindings or target. Supports `--dry-run`. |
| `rollback` | `--bundle DIR --manifest-sha256 HEX --pair ID` → `rollback_review` | Read-only precondition, inverse ledger, and checkpoint report. Execution belongs to a separately authorized G5 operator. Rejects `--dry-run`. |
| `playtest` | `--bundle DIR --manifest-sha256 HEX --runner FILE` → `playtest_review` | Offline eligibility and PT blockers only. Cannot start a process or make RPC calls. Rejects `--dry-run`. |

> **Isolation guarantee:** `validate`, `plan`, `preview`, and `compile` make **zero RPC calls** and require **no `turtle-agent` executable**. Attached live playtesting belongs exclusively to a separately authorized G5 operator controller.

### Inert Example Invocations

- `hmd --fields data.ready,data.blockers --fields-strict plan --blueprint blueprints/world.example.json --target examples/contracts/target-profile.example.json --catalog examples/contracts/asset-catalog.example.json --allocation examples/contracts/id-allocation.example.json` → inspectable synthetic plan, exit `0`, `data.ready: false`.
- `hmd --pretty schema --name blueprint` → returns local `blueprint` schema, exit `0`.
- `hmd plan --pretty` → fails with `invalid_argument`, exit `2`, identifying misplaced `--pretty`.

## 3. Envelope Contract (`cli-envelope.schema.json`)

Every JSON response contains **exactly** these top-level keys (plus `error` **only** on failure):

```text
ok, provider, command, kind, schema_version, query, provenance, data [, error]
```

- `provider`: constant `"hmd"`
- `schema_version`: string constant `"1"` (distinct from project document `schemaVersion: 1` and upstream plan `version: 1`)
- `command`: full subcommand path (or `""` when absent)
- `query`: allowlisted object of normalized input aliases, IDs, tier, and digests (or `null` before parsing). Never echoes secrets, raw host paths, settings, stack traces, or private parameters.
- `provenance`: subject digests where known, evidence mode, tool version, `fields_missing`, `compacted_paths`, and projection status.
- **On success:** `ok: true`, one UTF-8 JSON object + final LF on **stdout**, empty **stderr**, exit `0`.
- **On failure:** `ok: false`, `kind: "error"`, `data: {}`, `error: { code, message, details? }` (where `details` may include `checkId`, `diagnosticCode`, `instancePath`, `missingFields`, `globalFlag`, `retryable`), one compact whole object on **stderr**, empty **stdout**. Never project failures. Preserve uppercase domain codes (e.g., `BLUEPRINT_TILE_RANGE`) separately from lowercase transport error codes (e.g., `validation_failed`).
- **Plain text exception:** Explicit `--help` emits plain text, exit `0`.

## 4. Exit Codes

| Exit | Transport Error Codes | Meaning |
|---|---|---|
| `0` | *(none)* | Success (including inspectable `plan` with `ready: false`, and explicit `--help`). |
| `1` | `internal_error`, `io_failed`, `verification_failed`, `publish_failed` | Internal failure, I/O error, verification mismatch, or failed atomic publish. |
| `2` | `invalid_argument`, `invalid_blueprint`, `missing_fields`, `validation_failed` | Misplaced/unexpected flag, malformed input, missing required field, strict projection miss, or validation failure. |
| `3` | `auth_failed`, `scope_refused` | Authorization or scope boundary refusal. |
| `4` | `not_found` | Absent named input file or resource. |
| `5` | `timeout`, `upstream_error` | External dependency timeout or error (reserved for the separate operator controller when applicable). |
| `6` | `capability_blocked`, `fingerprint_mismatch`, `ownership_conflict`, `destination_exists` | Local extension: blocked profile capability, digest/fingerprint mismatch, ID/chunk ownership conflict, or existing `--out` collision. |

- **Primary error selection:** Earliest failed pipeline stage, then stable finding order.
- **No blind retries:** Do not retry mutating commands on ambiguous outcomes.

## 5. Cross-References

- Pipeline stage mapping: [pipeline.md](pipeline.md)
- CLI case catalog: `fixtures/cli.cases.json`, `fixtures/cli-projection.example.json`, `fixtures/cli-failure.example.json`
- Attached playtest lifecycle: [rpc-lifecycle.md](../playtest/rpc-lifecycle.md)
- Reference inspiration: `warcraft_cli` audit (read-only reference)
