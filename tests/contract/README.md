# Contract Tests (Placeholder)

> **Phase status:** G0–G2 README placeholder only. No executable test suite exists in this directory.

## Tier Scope

Verifies structural and (later) semantic contracts between blueprints, companion manifests, CLI envelopes, build plans, and attached playtest schemas.

- **Runnable now (G2, stock tools only):**
  - `SC-01`: All 15 Draft 2020-12 schemas compile cleanly with local `-r` references (`ajv compile --spec=draft2020 --strict=true`).
  - `SC-02`: Positive examples pass routed schemas; `minimal-flat.yaml` equals `minimal-flat.json` and `blueprints/instance.example.json`.
  - `SC-03`: All 8 structural negatives (5 core + 3 playtest) fail their exact intended `keyword` and `instancePath`.
  - `SC-04`: All 5 semantic fixtures pass structural validation (exit `0`).
  - `PT-01` (scaffold tier): `examples/playtest/minimal-flat.json` matches manifest byte count & SHA-256.
- **Deferred to G4 (future semantic/parser validators):**
  - Enforcing duplicate-ID, dangling-ref, profile-mismatch, case-collision, missing-rollback-pair, duplicate-key, unsupported-YAML, and CLI exit `0`–`6` rules (`fixtures/cli.cases.json`, `fixtures/generation.cases.json`).

## References

- [validation-matrix.md](../../docs/qa/validation-matrix.md)
- [fixture-policy.md](../../docs/qa/fixture-policy.md)
- [scaffold-validation.md](../../docs/runbooks/scaffold-validation.md)
- `tests/fixtures/cases.json`
