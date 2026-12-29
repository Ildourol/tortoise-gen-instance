# Schemas

Versioned JSON Schema Draft 2020-12 contracts for Project Headless Map Design (`schemaVersion: 1` for project documents, `schema_version: "1"` for CLI transport, and `version: 1` for the upstream-facing `turtle-agent-plan` subset).

## Namespace and local registration

All schema documents use the non-network-dependent URI namespace:

`https://headless-map-design.local/schemas/v1/<name>.schema.json`

Register schemas locally when invoking a validator (for example, `ajv compile --spec=draft2020 --strict=true` or Python `jsonschema` with a local `referencing.Registry`). No network fetching is permitted.

## Owned schemas (WP4 — 10 schemas)

| File | Schema ID | Top-level version field | Purpose |
| --- | --- | --- | --- |
| [cli-envelope.schema.json](v1/cli-envelope.schema.json) | `https://headless-map-design.local/schemas/v1/cli-envelope.schema.json` | `schema_version: "1"` | Single-emitter `hmd` CLI success, projected success, and error envelope |
| [build-plan.schema.json](v1/build-plan.schema.json) | `https://headless-map-design.local/schemas/v1/build-plan.schema.json` | `schemaVersion: 1` | Deterministic offline compilation/edit build plan and blockers |
| [blueprint.schema.json](v1/blueprint.schema.json) | `https://headless-map-design.local/schemas/v1/blueprint.schema.json` | `schemaVersion: 1` | Declarative world, area-edit, or instance blueprint contract |
| [target-profile.schema.json](v1/target-profile.schema.json) | `https://headless-map-design.local/schemas/v1/target-profile.schema.json` | `schemaVersion: 1` | Target client/server profile, capabilities, DBC layouts, and unknowns |
| [asset-catalog.schema.json](v1/asset-catalog.schema.json) | `https://headless-map-design.local/schemas/v1/asset-catalog.schema.json` | `schemaVersion: 1` | Symbolic asset locators, provenance, geometry status, and dependencies |
| [id-allocation.schema.json](v1/id-allocation.schema.json) | `https://headless-map-design.local/schemas/v1/id-allocation.schema.json` | `schemaVersion: 1` | Scoped synthetic/proposed/reserved/existing ID allocation ledger |
| [diagnostics.schema.json](v1/diagnostics.schema.json) | `https://headless-map-design.local/schemas/v1/diagnostics.schema.json` | `schemaVersion: 1` | Structured findings, RFC 6901 pointers, typed measurements, and remediation |
| [bundle-manifest.schema.json](v1/bundle-manifest.schema.json) | `https://headless-map-design.local/schemas/v1/bundle-manifest.schema.json` | `schemaVersion: 1` | Published artifact bundle manifest, preview summary, SQL pairs, and playtest bindings |
| [validation-report.schema.json](v1/validation-report.schema.json) | `https://headless-map-design.local/schemas/v1/validation-report.schema.json` | `schemaVersion: 1` | Tiered check outcomes (`pass`, `fail`, `skipped`, `blocked`) and diagnostic links |
| [reference-audit.schema.json](v1/reference-audit.schema.json) | `https://headless-map-design.local/schemas/v1/reference-audit.schema.json` | `schemaVersion: 1` | Pinned repository provenance, license components, claims, and reuse disposition |

## Incoming registered schemas (WP8 — 5 schemas)

The following five schemas are owned and written by **WP8 (H)** and are NOT created by WP4. They are registered here for unified Draft 2020-12 routing and negative fixture coverage:

| Expected path | Schema ID | Top-level version field | Routed WP4 negative fixtures |
| --- | --- | --- | --- |
| `schemas/v1/turtle-agent-plan.schema.json` | `urn:project-headless-map-design:schema:v1:turtle-agent-plan` | `version: 1` | `tests/fixtures/invalid/playtest-plan-version.json` |
| `schemas/v1/attached-runner-config.schema.json` | `urn:project-headless-map-design:schema:v1:attached-runner-config` | `schemaVersion: 1` | `tests/fixtures/invalid/playtest-nonloopback.json`, `tests/fixtures/invalid/playtest-credential-field.json` |
| `schemas/v1/playtest-run-manifest.schema.json` | `urn:project-headless-map-design:schema:v1:playtest-run-manifest` | `schemaVersion: 1` | — |
| `schemas/v1/playtest-telemetry.schema.json` | `urn:project-headless-map-design:schema:v1:playtest-telemetry` | `schemaVersion: 1` | — |
| `schemas/v1/playtest-feedback.schema.json` | `urn:project-headless-map-design:schema:v1:playtest-feedback` | `schemaVersion: 1` | — |

> **Note:** WP4 schemas use the `https://headless-map-design.local/schemas/v1/<name>.schema.json` namespace and WP8 schemas use `urn:project-headless-map-design:schema:v1:<name>`. Both are non-network-dependent local Draft 2020-12 IDs.

## Structural vs. semantic enforcement

JSON Schema validates parsed document shape, closed objects, literal tags, numeric bounds, and portable path patterns. The following constraints require a strict parser or semantic validator in a later phase:

- Rejecting duplicate JSON/YAML keys, YAML aliases, merge keys, custom tags, and nonfinite numbers (`NaN`, `Infinity`).
- Cross-document reference resolution (`targetProfileId`, `assetId`, `mapIdRef`, `areaIdRef`, `triggerIdRef`, `spawnIdRef`, `objectIdRef`, `lootIdRef`, `itemIdRef`).
- Uniqueness across IDs, ordered tile pairs, normalized slash/case archive paths, and area chunk ownership.
- Min/max bound ordering, coordinate frame transforms, collision clearance, support gaps, and encoded precision checks.
- Cryptographic SHA-256 verification against actual payload bytes, acyclic `build-plan` steps, and rollback pair completeness.
