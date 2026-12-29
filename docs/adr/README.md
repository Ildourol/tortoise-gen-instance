# Architecture Decision Records (ADRs)

> **Phase status:** Design scaffold only (G0–G2). ADR 0001 records the accepted scaffold boundary. ADRs 0002–0009 remain **`proposed`** until the named owner, evidence capture, and approval gate settle them.

No package, upstream library, or runtime toolchain is adopted merely by appearing in an ADR. Licensing dispositions are tracked independently in `docs/references/licensing-and-reuse.md`.

## Index

| ID | Title | Status | Owner | Required Gate | Evidence | Dependent Contracts | Reopening Trigger | Supersedes |
|---|---|---|---|---|---|---|---|---|
| [0001](0001-scaffold-boundary.md) | Scaffold Boundary and Phase Discipline | `accepted` (G0–G2) | Coordinator (`lead`) | G0 / G2 | `implementation_prompt_v5.md`, scaffold allowlist | `AGENTS.md`, `eng/`, `src/`, `tests/` | Transition to G3/G4 implementation phase | — |
| [0002](0002-toolchain-and-adapters.md) | Runtime Toolchain and Headless Writer Adapters | `proposed` | Architect / Build Steward | G1 / G4 | `docs/references/headless-writers.md`, `capability-matrix.md` | `eng/toolchain.md`, `src/formats/*` | Upstream commit change, license grant change, or WDL/MCLQ gap | — |
| [0003](0003-client-profiles-and-formats.md) | Client Profiles, Format Policy, and Preservation | `proposed` | Format/Client Specialist | G1 / G4 / G5 | `docs/compatibility/{client-matrix,format-matrix,dbc-layouts}.md` | `target-profile`, `format-matrix` | Observed `5875`/`7272` capture delta or reader disagreement | — |
| [0004](0004-blueprint-and-coordinate-contract.md) | Blueprint Model, Generation Modes, and Coordinate Contract | `proposed` | Blueprint/Schema Architect | G1 / G4 | `docs/architecture/{generation,area-ownership,coordinates}.md`, `COORD-01–06` | `blueprint`, `build-plan`, `preview-png` | Observed client axis/heading/precision mismatch | — |
| [0005](0005-asset-provenance-and-patch-policy.md) | Asset Provenance, Path Policy, and MPQ Patch Ownership | `proposed` | License/Provenance Auditor | G1 / G3 / G5 | `docs/architecture/asset-resolution.md`, `MPQ-01/02` | `asset-catalog`, `bundle-manifest` | Archive precedence discovery or redistribution request | — |
| [0006](0006-server-dialects-and-rollback.md) | Server Dialects, Offline SQL, Module, and Rollback | `proposed` | Server/SQL/Script Specialist | G1 / G3 / G5 | `docs/architecture/server-export.md`, `docs/compatibility/server-cores.md` | `server-forward-sql`, `server-rollback-sql`, `instance-module` | Observed core/schema/hook fingerprint drift | — |
| [0007](0007-deterministic-bundles-and-validation.md) | Deterministic Bundles, Preview, and Validation Tiers | `proposed` | Build/CI Steward / QA | G2 / G4 | `docs/architecture/{artifact-bundle,determinism,cli-contract}.md` | `bundle-manifest`, `diagnostics`, `validation-report`, `cli-envelope` | Tool pin change or non-deterministic encoder behavior | — |
| [0008](0008-external-turtle-agent-playtest.md) | External `turtle-agent` Playtest Subprocess Boundary | `proposed` | Playtest Runner | G1 / G4 / G5 | `docs/playtest/*`, `turtle-agent` audit | `turtle-agent-plan`, `attached-runner-config`, `playtest-*` | Upstream agent commit, protocol build, or AGPL review change | — |
| [0009](0009-scoped-id-allocation.md) | Scoped ID Allocation Registry and Serialization Authority | `proposed` | Server/SQL/Script Specialist | G1 / G3 | `docs/architecture/server-export.md`, `id-allocation-registry.md` | `id-allocation`, `server-forward-sql`, `turtle-agent-plan` | New shared key domain, range collision, or concurrent allocator | — |
