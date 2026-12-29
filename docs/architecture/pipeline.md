# Compiler Pipeline Specification

> **Phase status:** Design scaffold only (G0–G2). Stage contracts below specify the future headless compiler pipeline; none of these stages are implemented yet.

The pipeline executes strictly in ten ordered phases matching the `phase` enum in `diagnostics.schema.json`:
`input` → `structure` → `normalize` → `profile` → `assets` → `geometry` → `plan` → `emit` → `verify` → `publish`.

## 1. Stage Contract Matrix

| # | Phase | Inputs | Outputs | Side Effects | Dry-Run Behavior |
|---|---|---|---|---|---|
| 1 | `input` | Explicit CLI file paths (`--blueprint`, `--target`, `--catalog`, `--allocation`, optional `--base`) | Raw UTF-8 byte buffers + SHA-256 digests; strict JSON/YAML parse result (rejects duplicate keys, aliases, merge keys, custom tags, NaN/Inf) | Read-only file reads on declared inputs only | Same (read-only) |
| 2 | `structure` | Parsed JSON data models | Draft 2020-12 validation results against local v1 schemas | None | Same (read-only) |
| 3 | `normalize` | Structurally valid models | Canonicalized blueprint (sorted keyed sets, preserved ordered arrays like `route[]`), normalized ASCII-lowercase slash paths, RFC 6901 source-pointer map | None | Same (read-only) |
| 4 | `profile` | Normalized blueprint + `target-profile` + `id-allocation` (+ `base` for `edit-area`) | Profile binding checks, capability gate checks (e.g., water MCLQ, DBC layout, `turtleAgent`), scoped ID resolution graph, `edit-area` baseline assertion check | None | Same (read-only) |
| 5 | `assets` | Resolved references + `asset-catalog` + declared read-only archive snapshots (when available) | Effective winner table, WMO root/group and M2 dependency closure, duplicate/collision check, provenance records | Read-only archive/metadata inspection; zero network fallback | Same (read-only) |
| 6 | `geometry` | Transformed placements, anchor, tiles, area regions, catalog bounds/collision status, validation thresholds | Signed support gaps, broad-phase overlaps, corridor clearance widths, tile/chunk seam checks, out-of-bounds checks, playtest hazard/route checks | None | Same (read-only) |
| 7 | `plan` | Verified state from stages 1–6 | Deterministic `build-plan` (`schemaVersion: 1`) with acyclic `steps[]`, `changes[]` (`create`/`preserve`/`replace`), `blockers[]`, `ready`, and external `planSha256` | None (`plan` verb is read-only) | Same (read-only) |
| 8 | `emit` | Verified `build-plan` (`ready: true` and matching `--plan-sha256`) + immutable inputs | Isolated payload files inside an unpublished staging directory on the **same filesystem** as `--out` | Writes to isolated staging root only; **never** modifies `--out` or input trees | **Skipped.** Reports planned writes/sizes without creating directories, locks, leases, or files. |
| 9 | `verify` | Staged payloads + canonical blueprint + target profile | Byte counts, SHA-256 digests, unique normalized paths, requested role closure, forward/rollback SQL pairing, independent format readback checks, PNG pixel-digest check, `diagnostics` and `validation-report` | Read-only verification on staging root | **Skipped.** Reports preconditions & blocked/planned checks only. |
| 10 | `publish` | Fully verified staging root + final `bundle-manifest.json` | Atomically promoted bundle directory at `--out` with root `bundle-manifest.json` as the completion marker | Atomic rename/promote on same filesystem; refuses existing destination | **Skipped.** Never claims emitted artifacts. |

## 2. Failure Handling and Partial Output Isolation

- **Earliest-stage selection:** When multiple failures occur, the primary CLI error selects the earliest failed phase in the canonical order, then the stable finding order defined in [determinism.md](determinism.md).
- **No partial publication:** Stages 1–7 produce zero filesystem writes. Any failure in stages 8–9 leaves `--out` untouched (or absent) and keeps the staging directory outside discoverable bundle paths.
- **Interrupted stage handling (`REC-01`):** A staging directory without a verified promoted `bundle-manifest.json` is never treated as a complete bundle. On interruption, quarantine the staging directory and emit a sanitized failure report separately if requested.
- **No blind mutation retries:** Ambiguous filesystem or promotion outcomes stop immediately and require explicit state verification before retry.
- **Strict `--dry-run` semantics:** Supported only on `preview`, `compile`, and `export`. Dry run evaluates identical preconditions and planned writes without creating files, staging dirs, locks, leases, or reservations. Other commands (`doctor`, `schema`, `validate`, `plan`, `rollback`, `playtest`) are inherently read-only and reject `--dry-run`.

## 3. Diagnostic Escalation Boundaries

| Condition | Result |
|---|---|
| Structural error in `structure` | Fails immediately; emits no plan or bundle. |
| Semantic/profile error in `profile` (e.g., `TARGET_PROFILE_MISMATCH`, unverified DBC layout) | `plan` may still emit a well-formed document with `ready: false` and explicit `blockers[]` (exit `0` for `plan`). `compile` refuses with exit `6` (`capability_blocked`) or `2` (`validation_failed`). |
| Missing collision geometry (`missingCollision: "error"`) | Blocks `geometry` and sets `ready: false`; under `"report"`, emits a warning/blocked check while marking dependent clearance checks unresolved. |
| Existing destination at `--out` | Refused in `publish` (and preflight) with exit `6` (`destination_exists`). Never overwrites. |

## 4. Cross-References

- Generation modes & `build-plan`: [generation.md](generation.md)
- CLI command-to-stage mapping: [cli-contract.md](cli-contract.md)
- Bundle staging & manifest marker: [artifact-bundle.md](artifact-bundle.md)
- Determinism & finding sort order: [determinism.md](determinism.md)
- Recovery matrix (`REC-01`–`REC-06`): [validation-matrix.md](../qa/validation-matrix.md)
