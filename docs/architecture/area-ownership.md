# Area Ownership and Chunk-Level Edit Semantics

> **Phase status:** Design scaffold only (G0–G2). No runtime area editor or ADT rewriter exists in this phase.

An **area** is a named, bounded region belonging to a parent map. This document defines how `operation: "edit-area"` declares, validates, and enforces single-owner chunk attribution without resetting terrain, allocating a fresh map ID, or expanding the edit footprint implicitly.

## 1. Blueprint Declaration Shape

- `map.kind`: `world` or `instance`.
- `operation`: optional, defaults to `create-map`. When set to `edit-area`:
  - `base` is **required** with `{ mapIdRef, manifestSha256, profileId }`.
  - `base.mapIdRef` must match the existing parent map's allocation (for example, `field-map` → `60003` in the synthetic world/area examples).
  - `base.manifestSha256` must match the immutable baseline bundle manifest digest.
  - `base.profileId` must match the active `targetProfileId`.
- `areas[]`: each entry requires:
  - `id`: unique blueprint ID token (`^[a-z][a-z0-9-]{0,62}$`)
  - `areaIdRef`: scoped allocation reference in the `area` namespace (e.g., `field-zone` → `66001`)
  - `label`: bounded human-readable name
  - `parentAreaIdRef`: optional reference to an enclosing parent area (must be acyclic)
  - `regions[]`: nonempty array of `{ tileX, tileY, minChunkX, minChunkY, maxChunkX, maxChunkY }` with inclusive chunk bounds `0..15`.

## 2. Row-Major Chunk Expansion and Ownership Rules

Under the candidate legacy MCNK chunk order documented in [coordinates.md](coordinates.md):

$$\text{chunkIndex}(c_x, c_y) = 16 \cdot c_y + c_x \qquad (c_x \in [0, 15],\; c_y \in [0, 15])$$

- Expand each region row-major: outer loop `cy = minChunkY..maxChunkY`, inner loop `cx = minChunkX..maxChunkX`.
- **Ordered bounds:** Require `0 <= minChunkX <= maxChunkX <= 15` and `0 <= minChunkY <= maxChunkY <= 15`.
- **Occupied tiles only:** Every `(tileX, tileY)` referenced by a region must be an occupied tile in the baseline map.
- **Single owner per chunk:** Every `(tileX, tileY, chunkX, chunkY)` may be owned by at most one region/area entry.
- **Explicit override vs. baseline inheritance:**
  - An explicit `areas[]` region overrides the tile's default `areaIdRef` for the enumerated chunk indices only.
  - Every untouched chunk outside the explicit regions **inherits exact baseline bytes** from the referenced `base.manifestSha256` bundle.
  - Terrain declarations in an `edit-area` blueprint act strictly as **baseline assertions**, never as rewrite commands. If asserted terrain differs from the baseline snapshot, the edit fails.

## 3. Worked Arithmetic Example (`area.example.json`)

For the synthetic region on tile `(32, 31)` with inclusive chunk bounds `x = 2..3`, `y = 4..5`:

| `cy` | `cx` | Calculation `16 * cy + cx` | Linear Chunk Index |
|---|---|---|---|
| `4` | `2` | `16 * 4 + 2` | `66` |
| `4` | `3` | `16 * 4 + 3` | `67` |
| `5` | `2` | `16 * 5 + 2` | `82` |
| `5` | `3` | `16 * 5 + 3` | `83` |

- Expanded index set (row-major): **`[66, 67, 82, 83]`** (exactly 4 chunks).
- All remaining `256 - 4 = 252` chunks on tile `(32, 31)` and all `256` chunks on adjoining tile `(33, 31)` remain unowned by this edit and must preserve exact baseline bytes.

> **Verification status:** Formula and indices verified by hand and arithmetic script. Actual on-disk MCNK `IndexX`/`IndexY` and record order on `vanilla-5875` and `turtle-7272` remain **pending capture** (see [format-matrix.md](../compatibility/format-matrix.md), `ADT-01`).

## 4. Mandatory Refusal Conditions

| Failure Condition | Rule / Behavior |
|---|---|
| Overlapping regions | Two regions claim the same `(tileX, tileY, cx, cy)` → reject before planning. |
| Unknown area reference | `areaIdRef` or `parentAreaIdRef` unresolved in the active `id-allocation` → reject. |
| Parent cycle | Following `parentAreaIdRef` edges forms a cycle (including self-parenting) → reject. |
| Stale baseline | `base.manifestSha256` does not match the supplied baseline manifest → reject. |
| Unordered or out-of-range bounds | `minChunk > maxChunk` or outside `0..15` → reject. |
| Unoccupied tile | Region targets a tile absent from baseline WDT/terrain → reject. |
| Missing ownership / unowned seam change | Edit would modify a chunk header, seam, or neighbor tile outside declared regions → refuse emission. |
| Profile mismatch | `base.profileId != targetProfileId` → reject. |

## 5. Evidence Required Before Real Client/Server Area Emission

An area edit requires separate verification of each layer—never collapse them into one flag:

1. **Before/after chunk ledger:** Record every chunk index in the edited tile with action (`replace` vs. `preserve`), before digest, and after digest (only `66, 67, 82, 83` may change in the worked example).
2. **Approved `AreaTable` key and hierarchy:** Validated `areaIdRef`, `parentAreaIdRef`, and parent `mapIdRef` matching the target build's captured `AreaTable.dbc` layout (see [dbc-layouts.md](../compatibility/dbc-layouts.md)).
3. **Locale policy:** Explicit target locale slot handling and string-block offset preservation for `AreaTable` text.
4. **MCNK area field:** Profile-verified byte offset and width of the chunk's `areaid` field (`vanilla-5875` and `turtle-7272` both pending capture).
5. **Extractor area-flag mapping:** Separate proof that the server map extractor (`ad` equivalent) maps the client `AreaTable` ID to the expected server area flag/bit on the target core.

## 6. Cross-References

- Generation workflow: [generation.md](generation.md)
- Coordinate and chunk grid contract: [coordinates.md](coordinates.md)
- DBC layout evidence: [dbc-layouts.md](../compatibility/dbc-layouts.md)
- Server fingerprint and extractor inventory: [server-cores.md](../compatibility/server-cores.md)
- Allocation policy: [ADR 0009](../adr/0009-scoped-id-allocation.md)
