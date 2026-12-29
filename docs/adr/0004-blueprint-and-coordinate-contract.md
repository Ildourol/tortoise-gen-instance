# ADR 0004: Blueprint Model, Generation Modes, and Coordinate Contract

- **Status:** `proposed`
- **Owner:** Blueprint/Schema Architect
- **Required Gate:** G1 (design), G4 (geometry & round-trip checks)
- **Supersedes:** None

## Context

The compiler must accept deterministic, human- and agent-authored blueprints in JSON or a restricted YAML subset, support three distinct generation modes (world creation, bounded area edit, and instance creation), and prevent silent axis swaps, reflections, floating objects, or seam corruption across client files, extractors, database rows, and preview images.

## Evidence

- `docs/architecture/generation.md`, `docs/architecture/area-ownership.md`, `docs/architecture/coordinates.md`
- Hand- and script-verified arithmetic for `COORD-01`–`COORD-06` and area indices `[66, 67, 82, 83]`.
- `schemas/v1/{blueprint,build-plan}.schema.json` and `blueprints/{world,area,instance}.example.json`.

## Proposed Decision

1. **Canonical blueprint-local frame `L`:** Yards, right-handed, `+Z` up, `yawDeg ∈ [0, 360)` CCW from `+X` toward `+Y`, relative to `map.anchor`.
2. **Canonical map/preview frame `P = (E, N, Z)`:** `+E` right, `+N` up, `+Z` up. Keep client/extractor/DB world adapters strictly separated and verify each with an off-diagonal tile, nonzero chunk, asymmetric geometry, and quarter-turn witness.
3. **Half-open grid ownership & exact arithmetic:** Use closed north/west, open south/east intervals in increasing `D = (Dx, Dy)` offset space with rational design constants (`T = 1600/3`, `O = 51200/3`, `C = 100/3`) and `floor` (never truncation). Normalize `-0.0` to `0`.
4. **Three explicit generation modes:** `create-map` (world or instance) and `edit-area` (requires `base: { mapIdRef, manifestSha256, profileId }`, single-owner row-major chunk regions, untouched chunks inherit exact baseline bytes).
5. **Two-step offline planning:** Materialize a deterministic `build-plan` (`schemaVersion: 1`) with acyclic steps, explicit `create`/`preserve`/`replace` changes, blockers, and external `planSha256` before any future `compile`.
6. **Strict JSON/YAML input subset:** Reject duplicate keys, NaN/Inf, custom YAML tags, aliases, and merge keys; retain original RFC 6901 pointers.

## Alternatives Considered

- *Store raw WoW world coordinates directly in blueprints:* Rejected — couples authoring to unverified client/server axis conventions and breaks portability.
- *Implicit tile-wide overwrites for area edits:* Rejected — destroys untouched baseline chunks and violates minimal-change ownership.

## Consequences

- `COORD-01`–`COORD-06` give deterministic, testable math across geometry, preview PNG, and grid indexing.
- Real client binding activation (`P = (-Wy, Wx, Wz)`) remains gated on `SPEC-WDT-TERRAIN` and `SPEC-ADT-PLACED`.

## Verification

- Draft 2020-12 schema validation (`SC-01`–`SC-04`), JSON/YAML equality (`V5`), and future geometry checks (`POC-02`, `POC-03`, `POC-04`, `REC-06`).

## Reopening Trigger

Observed client/server/extractor axis, heading zero/sign, quantization, or tile-origin discrepancy against the candidate legacy binding.
