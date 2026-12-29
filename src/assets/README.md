# Component: `src/assets`

**Status:** Implemented (synthetic catalog + read-only archive asset resolution).

## Responsibility
Resolves symbolic asset IDs (`WMO`, `M2`, textures, creatures, spells, items) against local read-only client archives and catalog metadata. Tracks effective archive winner precedence, case-normalized collision checks, and dependency closure.

## Modules
- `index.ts` — archive precedence indexing, asset resolution, and dependency closure over `mpq`, `wmo`, `m2`, `blp`, and `dbc` readers.
- `synthetic.ts` — deterministic synthetic asset catalog builder used for offline compilation and testing without local game files.

## Permitted Dependencies
- Depends on: `src/core`, `src/formats` (`mpq`, `wmo`, `m2`, `blp`, `dbc`).
- Must NOT modify input archives, redistribute game assets, or fetch assets from networks.

## Governance
- **ADRs:** [ADR 0005](../../docs/adr/0005-asset-provenance-and-patch-policy.md)
- **Schemas:** `schemas/v1/asset-catalog.schema.json`, `schemas/v1/target-profile.schema.json`
- **Boundary:** Real local game archive reads require future `G4` preflighted inputs (`docs/runbooks/local-input-preflight.md`).
