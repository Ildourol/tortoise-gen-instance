# Future Component: `src/server-export`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Generates paired forward SQL and idempotent rollback SQL worksheets/artifacts plus C++ boss/instance module deliverables scoped to a fingerprinted core/schema (`serverSchemaSha256`). Never connects to a database or applies SQL directly.

## Inputs / Outputs
- **Inputs:** Normalized blueprint, scoped ID allocations, target server schema fingerprint.
- **Outputs:** `server-forward-sql`, `server-rollback-sql` (linked by `pairId`), and `server-instance-module` artifacts.

## Permitted Dependencies
- Depends on: `src/geometry` (validated spawn positions and bounds).
- Must NOT include live DB drivers, credentials, or automatic apply logic.

## Governance
- **ADRs:** [ADR 0006](../../docs/adr/0006-server-dialects-and-rollback.md), [ADR 0009](../../docs/adr/0009-scoped-id-allocation.md)
- **Schemas:** `schemas/v1/id-allocation.schema.json`, `schemas/v1/bundle-manifest.schema.json`
- **Entry criteria:** Gate `G4` authorization and completed server fingerprint worksheet (`docs/compatibility/server-cores.md`).
