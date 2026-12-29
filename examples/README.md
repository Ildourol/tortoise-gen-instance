# Examples

Synthetic, non-authoritative example documents conforming to the Draft 2020-12 v1 contracts in [`schemas/v1/`](../schemas/README.md).

No example contains game bytes, real credentials, host filesystem paths, or verified target write authority. All digests and byte counts marked as placeholders are synthetic structural values.

## Owned examples (WP4)

### Blueprints

- [blueprints/minimal-flat.json](blueprints/minimal-flat.json) — canonical synthetic instance blueprint (JSON).
- [blueprints/minimal-flat.yaml](blueprints/minimal-flat.yaml) — YAML encoding of the exact same data model as `minimal-flat.json`.

### Contracts

- [contracts/cli-envelope.example.json](contracts/cli-envelope.example.json) — full `hmd` success envelope (`kind: "build_plan"`).
- [contracts/build-plan.example.json](contracts/build-plan.example.json) — offline `build-plan` example with `ready: false` and an unverified-profile blocker.
- [contracts/target-profile.example.json](contracts/target-profile.example.json) — `fixture-turtle-7272` profile with zero verified write capabilities and `turtleAgent` metadata (`loginBuild: 7272`, `worldBuild: 5875`).
- [contracts/asset-catalog.example.json](contracts/asset-catalog.example.json) — reusable synthetic catalog demonstrating all six asset kinds (`wmo`, `m2`, `creature`, `gameobject`, `spell`, `texture`).
- [contracts/id-allocation.example.json](contracts/id-allocation.example.json) — synthetic allocation ledger covering the minimal-flat instance (`60001`), exterior map (`60002`), world (`60003`), area (`66001`), trigger (`65001`), boss, chest, loot, and item IDs.
- [contracts/diagnostics.example.json](contracts/diagnostics.example.json) — synthetic diagnostics report showing a corridor width error (`1.19 < 1.20` yards) and a missing-collision blocker.
- [contracts/bundle-manifest.example.json](contracts/bundle-manifest.example.json) — `incomplete`, `synthetic` bundle manifest demonstrating all 12 artifact roles, preview summary, rollback pair, and attached playtest bindings.
- [contracts/validation-report.example.json](contracts/validation-report.example.json) — synthetic tiered validation report linking checks to diagnostic codes.
- [contracts/reference-audit.example.json](contracts/reference-audit.example.json) — small JSON audit example for `turtle-agent` at pinned commit `b52ca58c297e00ecfc3ca741b9412360f5195e7d`.

## Incoming examples (WP8)

Playtest examples under `examples/playtest/` (`minimal-flat.json`, `attached-runner-config.example.json`, `playtest-run-manifest.example.json`, `playtest-telemetry.example.json`, `playtest-feedback.example.json`) are owned by **WP8 (H)** and are not created here.
