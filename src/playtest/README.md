# Future Component: `src/playtest`

**Status:** Placeholder README only (`G0`–`G2`). No source code.

## Responsibility
Emits deterministic offline `turtle-agent` dungeon plans (`playtest/dungeons/<plan-name>.json`) and companion blueprint-to-plan pointer bindings. Remains completely independent of the external `turtle-agent` binary, libraries, and RPC runtime (`AGPL-3.0-or-later` process boundary).

## Inputs / Outputs
- **Inputs:** Normalized blueprint (`playtest` block), verified target transform, scoped ID allocations.
- **Outputs:** `turtle-agent-plan` JSON (`version: 1`) conforming to `schemas/v1/turtle-agent-plan.schema.json` and manifest binding table.

## Permitted Dependencies
- Depends on: `src/geometry`.
- Must NOT import, link, vendor, or launch `turtle-agent`, read bearer tokens, or contact game servers.

## Governance
- **ADRs:** [ADR 0008](../../docs/adr/0008-external-turtle-agent-playtest.md)
- **Schemas:** `schemas/v1/turtle-agent-plan.schema.json`, `schemas/v1/playtest-run-manifest.schema.json`, `schemas/v1/playtest-telemetry.schema.json`, `schemas/v1/playtest-feedback.schema.json`
- **Entry criteria:** Gate `G4` authorization (live attach requires separate `G5` approval).
