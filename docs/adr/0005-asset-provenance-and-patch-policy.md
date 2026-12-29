# ADR 0005: Asset Provenance, Path Policy, and MPQ Patch Ownership

- **Status:** `proposed`
- **Owner:** License/Provenance Auditor
- **Required Gate:** G1 (provenance), G3 (isolated patch slot), G5 (client mount smoke)
- **Supersedes:** None

## Context

The compiler reuses existing user-supplied local game assets (WMO buildings, M2 props, textures, creature/gameobject/spell lookups) and packages client outputs into a new `patch-X.mpq`. Without strict path normalization, archive-precedence evidence, and provenance separation, case collisions, path traversal, ambient overrides, or accidental redistribution of game bytes can occur.

## Evidence

- `docs/architecture/asset-resolution.md`
- `docs/compatibility/format-matrix.md` (`MPQ-01`, `MPQ-02`, `WMO-01`, `M2-01/02`, `BLP-01`)
- `docs/references/licensing-and-reuse.md`
- `schemas/v1/asset-catalog.schema.json`

## Proposed Decision

1. **Symbolic IDs only:** Blueprints reference assets by symbolic ID resolved via an immutable `asset-catalog` (`schemaVersion: 1`) covering six kinds (`wmo`, `m2`, `texture`, `creature`, `gameobject`, `spell`). Zero network fallback.
2. **Source aliases, no host paths:** Every entry references a declared `sourceAlias`; raw host filesystem paths, credentials, and game bytes never enter catalogs, fixtures, or manifests.
3. **Strict path normalization & safety:** Preserve original archive spelling for provenance; compare ASCII-lowercased forward-slash paths. Reject empty/dot/parent segments, leading separators, drive/device/UNC prefixes, colon/ADS, control chars, trailing spaces/dots, and Windows-reserved segments.
4. **Effective archive precedence (`MPQ-01`):** Select a single effective winner only under a profile-verified archive precedence order. Losing candidates are provenance only, never fallback. Ambiguous precedence fails with `TARGET_ARCHIVE_PRECEDENCE_UNKNOWN`.
5. **No real patch slot assigned yet:** Future `patch-X.mpq` slot selection requires explicit G3 authorization and disposable-client verification (`REC-04`).
6. **Pass-through provenance:** Referencing an installed asset never authorizes redistribution.

## Alternatives Considered

- *Allow host paths directly in blueprints:* Rejected — non-portable and leaks local environment details into bundles.
- *Guess MPQ load order from tool conventions alone:* Rejected — `Salmiak`, `Noggit`, and `warcraft-rs` policies must be verified against the real target client.

## Consequences

- Deterministic duplicate/collision detection (`ASSET_PATH_COLLISION`) and traversal rejection (`ASSET_ARCHIVE_PATH_UNSAFE`).
- Real asset packaging and slot assignment remain gated on G3/G5 evidence.

## Verification

- `invalid/unsafe-archive-path.json`, `semantic/case-collision.json`, future `SPEC-MPQ-ORDER`, `SPEC-MPQ-PAYLOAD`, and `REC-04`.

## Reopening Trigger

New local archive precedence findings, custom Turtle patch naming rules, legitimate filenames blocked by the scaffold grammar, or any redistribution proposal.
