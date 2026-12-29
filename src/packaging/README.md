# Future Component: `src/packaging`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Assembles immutable compiler output bundles, computes canonical SHA-256 digests and sorted artifact inventories, links SQL `pairId` records and playtest plan bindings, and stages/promotes bundles atomically so incomplete stages are never discoverable as complete.

## Inputs / Outputs
- **Inputs:** Produced loose client files, archive payload, preview PNG, SQL pair, instance module, reports, and optional `turtle-agent-plan`.
- **Outputs:** Verified bundle directory and `bundle-manifest` JSON (`schemas/v1/bundle-manifest.schema.json`).

## Permitted Dependencies
- Depends on: `src/formats/{adt,wdt,wdl,dbc,mpq}`.
- Must NOT write directly into game client installs or live server directories.

## Governance
- **ADRs:** [ADR 0007](../../docs/adr/0007-deterministic-bundles-and-validation.md)
- **Checks:** `POC-05`, `REC-01`
- **Entry criteria:** Gate `G4` authorization.
