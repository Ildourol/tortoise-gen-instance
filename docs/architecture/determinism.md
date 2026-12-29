# Determinism, Canonicalization, and Repeatability Contract

> **Phase status:** Design scaffold only (G0–G2). Byte-for-byte repeatability of emitted artifacts is a future G4 verification requirement (`POC-05`).

Given identical immutable inputs, target profile, local archive snapshots, and pinned tool versions, two independent compiler runs in separate temporary directories must produce byte-identical canonical payloads and `bundle-manifest.json` digests.

## 1. Canonical Input & Encoding Rules

- **Encoding:** UTF-8 without BOM, LF (`\n`) line endings, single trailing LF on text/JSON/YAML files.
- **Strict JSON / YAML subset:** Reject duplicate object keys, NaN/Infinity, implicit string-to-number coercion, YAML custom tags, anchors/aliases, and merge keys.
- **Normalized filenames:** Output bundle paths use portable ASCII-lowercase forward-slash form with bounded segments; logical archive paths preserve original spelling for provenance while comparing normalized ASCII-lowercase slash form.
- **Timestamps & run metadata:** **Excluded** from canonical payloads, `bundle-manifest.json`, `build-plan`, preview PNG chunks, and `turtle-agent-plan`. Wall-clock timestamps, execution hosts, and approval dates live exclusively in external reports (`playtest-run-manifest`, review records, gate logs).
- **No host paths or secrets:** Catalogs, plans, diagnostics, manifests, and CLI `query` objects use opaque `sourceAlias` identifiers only.

## 2. Stable Ordering & Tie-Break Rules

| Collection | Canonical Sort Key |
|---|---|
| Unordered blueprint sets (placements, portals, encounters, chests, loot tables) | Ascending `id` (ASCII lexicographic) |
| Tiles | `(tileY, tileX)` ascending |
| Ordered sequences (`playtest.route[]`, `legs[]`, `via[]`, `loot_object.first[]`, `hire_composition[]`) | **Preserved** in declared semantic order |
| `bundle-manifest.artifacts[]` | Ascending canonical `path` |
| `bundle-manifest.playtest.bindings[]` | Ascending `planPointer` |
| `diagnostics.findings[]` | `(phase enum order, code, instancePath, objectId, tileY, tileX, canonical finding content)` — missing keys sort consistently before present ones; fold byte-identical duplicates only |
| `asset-catalog.sources[]` / `entries[]` | Ascending `id` |
| PNG draw ties within the same layer | Ascending object `id` |

## 3. Numeric Limits, Rounding, and Digests

- **Engineering coordinate bounds:** `[-1000000, 1000000]` yards (distinct from profile-specific `[0, 64*T)` tile containment).
- **Negative zero:** Normalize `-0.0` to `0` prior to serialization and hashing.
- **Boundary arithmetic:** Use exact rational/decimal arithmetic for tile/chunk/width thresholds (`T = 1600/3`, `O = 51200/3`, `C = 100/3`) so binary64 artifacts cannot flip edge ownership.
- **Rates & percentages:** Use bounded integer basis points (`chanceBps` in `1..10000`).
- **Float encoding:** Document profile-specific post-encode precision checks (e.g., float32 points in `turtle-agent-plan` and ADT vertices). If precision destroys required edge ownership, refuse emission.
- **Digests:** SHA-256 encoded as exactly 64 lowercase hexadecimal characters. The manifest never includes itself in its own digest list.

## 4. Same-Input Repeatability Comparison

1. Run compile twice in separate clean temporary roots using identical pinned inputs and tool versions.
2. Compare sorted `artifacts[]` member list, byte counts, and SHA-256 digests.
3. Compare `bundle-manifest.json` bytes directly.
4. For `preview-png`, verify both **decoded RGBA8 pixel digest** and **compressed PNG payload digest**.
5. For `client-mpq`, verify decompressed member digests independently of container layout; archives from different verified packers require an explicit compatibility record and new digest.
6. Failed or incomplete runs must never masquerade as complete bundles; compare against clean builds only after quarantining interrupted staging directories (`REC-01`).

## 5. Cross-References

- Bundle manifest & staging: [artifact-bundle.md](artifact-bundle.md)
- Coordinate precision & rounding: [coordinates.md](coordinates.md)
- Decision record: [ADR 0007](../adr/0007-deterministic-bundles-and-validation.md)
