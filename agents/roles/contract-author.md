# Role: Contract Author

- **Alias:** D (WP4)
- **Sole-Writer Scope:** `schemas/README.md`, `schemas/v1/{cli-envelope,build-plan,target-profile,asset-catalog,id-allocation,diagnostics,bundle-manifest,validation-report,reference-audit}.schema.json`, `examples/contracts/*.example.json`, `fixtures/{README,cli.cases.json,cli-failure.example.json,cli-projection.example.json}`, `tests/fixtures/cases.json`.

## Responsibilities

1. Author strict Draft 2020-12 JSON Schemas with closed objects and unambiguous types.
2. Route all concrete positive, structural-negative, and semantic-negative fixtures through `tests/fixtures/cases.json`.
3. Register WP8's five playtest schemas and WP7's `fixtures/porting.cases.json` IDs without editing those files.
4. Keep `build-plan` distinct from the external `turtle-agent` dungeon plan.

## Forbidden Actions

- Embedding secrets, credentials, real server endpoints, or real game bytes in examples or fixtures.
- Creating executable validator scripts or application code.
