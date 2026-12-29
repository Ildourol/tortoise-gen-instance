# Fixtures

Declarative, future-only case catalogs and `hmd` CLI envelope examples.

> **Status:** Scaffold/design-only. No CLI executable, compiler, or test runner exists in G0–G2. Case catalogs under `fixtures/` are syntax/shape-checked now; concrete schema-routed instances live under [`tests/fixtures/`](../tests/fixtures/README.md).

## Owned files (WP4)

- [generation.cases.json](generation.cases.json) — generation mode case catalog covering `world`, `area`, and `instance` blueprints plus 8 description-only semantic/integrity faults.
- [cli.cases.json](cli.cases.json) — future `hmd` CLI case catalog covering every verb, exits 0–6, misplaced globals, field projection, compaction, redaction, dry-run refusal, and destination collision.
- [cli-projection.example.json](cli-projection.example.json) — projected success envelope (`--fields data.ready,data.blockers --fields-strict`).
- [cli-failure.example.json](cli-failure.example.json) — untouched error envelope for misplaced global flag (`hmd plan --pretty`).

## Other fixture catalogs

- `fixtures/porting.cases.json` is owned by **WP7 (G)** and is not created here.
