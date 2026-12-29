# ADR 0007: Deterministic Bundles, Preview PNG, and Validation Tiers

- **Status:** `proposed`
- **Owner:** Build/CI Steward / QA Reviewer
- **Required Gate:** G2 (scaffold acceptance), G4 (repeatability & readback verification)
- **Supersedes:** None

## Context

Both humans and agents must trust that identical blueprint inputs produce identical, inspectable, tamper-evident output bundles—and that partial/interrupted runs never appear complete. Structural schema validation must also stay strictly separated from semantic checks and future runtime acceptance.

## Evidence

- `docs/architecture/{artifact-bundle,determinism,cli-contract}.md`
- `schemas/v1/{bundle-manifest,diagnostics,validation-report,cli-envelope}.schema.json`
- `docs/qa/validation-matrix.md` (`SC-01–05`, `POC-01–10`, `REC-01–06`)

## Proposed Decision

1. **Canonical bundle layout & completion marker:** Organize outputs under `client/{loose,patch}/`, `preview/`, `server/{sql,module}/`, `reports/`, and `playtest/dungeons/`. Stage on the same filesystem, verify all digests/roles/pairs, write `bundle-manifest.json` **last** (never self-hashed), and atomically promote to `--out`. Refuse existing destinations (`destination_exists`, exit `6`).
2. **Strict determinism:** UTF-8 no BOM, LF newlines, sorted keyed collections, preserved semantic sequence order, exact boundary arithmetic, normalized `-0.0`, 64-char lowercase SHA-256 digests, and zero timestamps/host paths/secrets in canonical payloads.
3. **Headless RGBA8 sRGB preview PNG:** Deterministic CPU rendering with fixed 7-layer stack, constant palette, legend strip outside content rect, and separate decoded pixel digest vs. payload digest.
4. **Sole CLI JSON envelope emitter:** `hmd` emits one UTF-8 JSON object (`schema_version: "1"`) on stdout (success) or stderr (failure) with exit codes `0–6` and strict pre-command global flags.
5. **Separated validation tiers:** Keep `structural` (Draft 2020-12), `semantic`, `preflight`, and `future-runtime` checks distinct. A scaffold/structural pass never authorizes emission or claims runtime success.

## Alternatives Considered

- *Overwrite existing output directory in place:* Rejected — leaves corrupted mixed bundles on mid-write failure.
- *Embed build timestamps or machine paths inside `bundle-manifest.json`:* Rejected — breaks byte-for-byte repeatability across independent runs.

## Consequences

- Clean reproducibility contract (`POC-05`) and clear failure isolation (`REC-01`).
- Slight extra rigor required in serializer sorting, PNG chunk control, and external metadata separation.

## Verification

- Scaffold CI (`SC-01`–`SC-05`), `invalid/unsafe-bundle-path.json`, future `POC-04`, `POC-05`, and `REC-01`.

## Reopening Trigger

Changes to pinned validator/CI versions, non-deterministic PNG/MPQ encoder behavior, or revised bundle role vocabulary.
