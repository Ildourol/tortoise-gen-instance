# Asset Resolution, Normalization, and Provenance

> **Phase status:** Design scaffold only (G0–G2). No local client archives are inspected, extracted, or redistributed in this phase.

Blueprints reference existing game assets strictly by **symbolic ID** (`^[a-z][a-z0-9-]{0,62}$`), resolved through the immutable `asset-catalog` snapshot (`schemaVersion: 1`). The compiler never performs network fallbacks, ambient filesystem scans, or automatic substitution from missing archives.

## 1. Six Asset Kinds and Locator Rules

| `kind` | Locator Type | Required Details & Provenance Notes |
|---|---|---|
| `wmo` | `archive-path` (root WMO) | `groupStatus: resolved\|partial\|unverified` and `groups[]` (each with `index`, typed archive locator, `sourceAlias`, `resolutionStatus`, optional `contentSha256` and local bounds). Record observed version if known, texture dependencies, and optional `collisionEvidenceId`. Static read grants no write or collision claim unless verified. |
| `m2` | `archive-path` | `versionStatus: observed\|unverified` and `viewStorage: embedded\|external\|unverified`. Record observed integer `version` (`256`/`257` expected for Vanilla; external SKIN only when evidenced). Keep static bounds, animation, and write support strictly separate. |
| `texture` | `archive-path` | `imageStatus: resolved\|unverified`; optional `format` (BLP variant), `width`, `height`, `mipCount`, `alphaMode`, and codec evidence. Standalone PNG preview uses deterministic synthetic terrain colors and requires no unsupported BLP decode. |
| `creature` | `numeric-lookup` (`CreatureDisplayInfo`) | Optional `modelDataId`, `modelAssetId` (resolving to M2), and typed server template reference (dialect, entry, evidence). A display ID cannot stand in for the server template entry or spawn GUID. |
| `gameobject` | `numeric-lookup` (`GameObjectDisplayInfo`) | Optional `modelAssetId` (WMO/M2), display-link evidence, and typed server template reference. Never infer display ID from a gameobject template entry or spawn key. |
| `spell` | `numeric-lookup` (`Spell`) | Require row-key and table-layout provenance when resolved. Client row lookup is separate from approved server cast behavior. |

## 2. Logical Archive Paths vs. Artifact-Relative Paths

- **Archive path normalization:** Accept slash (`/`) or backslash (`\`) in submitted logical archive paths, **preserve original spelling** for provenance, and compare using **ASCII-lowercased forward-slash paths**.
- **Artifact-relative path policy:** Output bundle paths must use portable lowercase forward-slash form with bounded segments only.
- **Forbidden segments and characters (rejected before resolution):**
  - Empty segments, `.` (dot), or `..` (parent traversal)
  - Leading separators (`/` or `\`)
  - Drive prefixes (`C:`), device paths (`\\.\`), or UNC prefixes (`\\server\share`)
  - Colon / NTFS alternate data streams (`:`)
  - NUL or control characters
  - Terminal spaces or dots on any segment
  - Windows-reserved device segments (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`)
- Legitimate local asset filenames falling outside this scaffold grammar are reported as a design gap at intake rather than silently accepted.

## 3. Collision, Ambiguity, and Effective Source Selection

- **Source aliases:** Every entry's `sourceAlias` must resolve to a declared entry in `asset-catalog.sources[]` (`client-archive`, `client-table`, `server-fingerprint`, or `synthetic`). Host filesystem paths never appear in catalogs or manifests.
- **Duplicate normalized keys:** Within a single `sourceAlias`, two entries whose normalized ASCII-lowercased slash paths collide trigger `ASSET_PATH_COLLISION` (`semantic/case-collision.json`).
- **Effective winner precedence:** Multiple archives may supply the same normalized path. Only an **observed, profile-verified archive precedence order** (`MPQ-01`) selects the single effective winner; losing candidates are recorded as provenance only, never as runtime fallbacks. When archive precedence cannot be proven, fail with `TARGET_ARCHIVE_PRECEDENCE_UNKNOWN`.
- **Dependency closure:** Every dependency edge carries `role`, `required`, and either `assetId` or a typed `locator` + `sourceAlias`. Required dangling edges (e.g., missing WMO group or referenced texture) block resolution. Detect cyclic dependencies.
- **Geometry status vs. resolution status:** Keep `resolutionStatus` (`resolved|missing|ambiguous|unverified`) independent from `geometryStatus` (`collision-verified|bounds-only|unavailable|not-applicable`). A resolved asset with `bounds-only` may render a dashed outline in preview but cannot satisfy a solid collision or corridor check.

## 4. Provenance Separation

- No game bytes, artwork, audio, or copyrighted extracts enter review fixtures or this scaffold repository.
- Referencing an installed local asset never grants permission to redistribute it.
- Network fetching or online DB/definition fallback is strictly forbidden.

## 5. Cross-References

- Archive precedence and specimens (`MPQ-01`, `WMO-01`, `M2-01/02`, `BLP-01`): [format-matrix.md](../compatibility/format-matrix.md)
- DBC lookup tables: [dbc-layouts.md](../compatibility/dbc-layouts.md)
- Patch ownership and provenance ADR: [ADR 0005](../adr/0005-asset-provenance-and-patch-policy.md)
