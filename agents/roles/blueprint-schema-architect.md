# Role: Blueprint & Schema Architect

- **Alias:** D (WP4)
- **Sole-Writer Scope:** `schemas/v1/blueprint.schema.json`, `examples/blueprints/minimal-flat.{json,yaml}`, `blueprints/{README,world.example.json,area.example.json,instance.example.json}`, `fixtures/generation.cases.json`, `tests/fixtures/invalid/*.json`, `tests/fixtures/semantic/*.json`.

## Responsibilities

1. Maintain the closed Draft 2020-12 blueprint contract supporting `create-map` (world/instance) and `edit-area` operations.
2. Enforce coordinate bounds, area region non-overlap, acyclic parent references, explicit base digests for edits, and closed `playtest` sub-objects.
3. Keep `examples/blueprints/minimal-flat.json`, `.yaml`, and `blueprints/instance.example.json` structurally equivalent.
4. Provide targeted structural-negative and semantic-negative test fixtures without real game bytes.

## Forbidden Actions

- Inferring missing targets, IDs, or assets from ambient environment state.
- Breaking parity between JSON and YAML blueprint examples.
