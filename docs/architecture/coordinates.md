# Coordinates, Transforms, Geometry, and Preview Projection

> **Phase status:** Design scaffold only (G0–G2). The blueprint-local and preview frames are **proposed project contracts** (see [ADR 0004](../adr/0004-blueprint-and-coordinate-contract.md)). The numerical client bindings below (`P = (-Wy, Wx, Wz)`, `T = 1600/3`, `O = 32*T`, `C = T/16`) are **candidate legacy hypotheses** for inspection and synthetic fixtures. Real client axis mapping, tile origins, quantization, and numeric tolerances remain **pending capture** for both `vanilla-5875` and `turtle-7272`.

## 1. Frame Definitions and Adapters

Separate signed-axis/permutation, unit scale, bias, and orientation adapters are required for:
1. Client binary files (ADT, WDT, WDL, WMO, M2)
2. Server map/collision/navmesh extractors (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`)
3. Server database coordinates (`creature`, `gameobject`, `areatrigger`)

Every adapter must declare both its forward transform, its inverse transform, and its bounds. Each adapter must be verified against an **off-diagonal tile**, **nonzero chunk**, **asymmetric geometry**, and a **quarter-turn placement or spawn**; repeated or square positions cannot distinguish a transpose from a reflection.

| Frame | Definition and Contract |
|---|---|
| **Blueprint-local `L = (x, y, z)`** | Game yards, right-handed, `+Z` up. Positions and terrain/liquid heights are relative to `map.anchor`. Local yaw (`yawDeg`) is degrees counterclockwise from `+X` toward `+Y`, normalized to `[0, 360)`. Use exact signed axis values for cardinal quarter turns. |
| **WoW world `W = (Wx, Wy, Wz)`** | Client/server coordinates observed through a named adapter. Field order, sign, orientation, and encoded precision are distinct from `L`. `map.anchor.{x, y, z}` is expressed in the selected world binding; `yawDeg` is the anchor's rotation in the canonical horizontal frame. |
| **Canonical map and preview `P = (E, N, Z)`** | `+E` right (east), `+N` up (north), `+Z` up, all in yards. Candidate legacy binding: `P = (-Wy, Wx, Wz)` with inverse `W = (N, -E, Z)`. Composition: `P = P(anchor) + Rz(anchorYaw) * L` where `Rz(θ)(x, y) = (x*cosθ - y*sinθ, x*sinθ + y*cosθ)`. Heading in `P` is `anchorYaw + localYaw` (mod 360). Derive native heading by transforming a direction vector and applying the target's proven zero axis, sign, unit, and wrap (e.g., candidate world yaw in radians measured from `+Wx` toward `+Wy` gives east `3π/2` and north `0` — verify before emitting). |
| **ADT grid `D = (Dx, Dy)`** | Candidate legacy tile size `T = 1600/3` yd (`533.3333...`) and bias `O = 32*T = 51200/3` yd (`17066.6667...`). Increasing grid offsets (east, south): `D = (O + E, O - N)`. In the candidate binding: `D = (O - Wy, O - Wx)`. Contained iff `Dx ∈ [0, 64*T)` and `Dy ∈ [0, 64*T)`. Tile indices: `ix = floor(Dx / T)`, `iy = floor(Dy / T)` (`tileX`, `tileY` in `0..63`). Candidate filename suffix `_<ix>_<iy>.adt`; WDT `MAIN` / WDL `MAOF` candidate row-major index `64*iy + ix`. Never infer server filenames or SQL axes from ADT suffix order. |
| **MCNK chunk grid** | `C = T/16 = 100/3` yd (`33.3333...`). Tile-local offsets: `d = (Dx - ix*T, Dy - iy*T)`. Chunk indices: `cx = floor(dx / C)`, `cy = floor(dy / C)` (`0..15`). Candidate row-major index: `16*cy + cx`. Chunk vertices on a shared edge may appear in both records while the mathematical point belongs to exactly one chunk. Tile seams obey the same closed north/west, open south/east ownership rule. |
| **WMO / M2 local** | Root/group bounds carry named local axes, units, origin, and evidence type. Transform order: evidenced model-to-placement basis (root/group transform or pivot) → approved scale (`1` fixed for WMO; `(0, 16]` for M2) → local placement rotation & translation → map anchor. Transform all **8 AABB corners** and recompute extrema. Never mix world-space bounds with local bounds or treat render bounds as measured collision. |
| **PNG pixel space `(u, v)`** | Origin top-left, `+u` right, `+v` down. Content rectangle starts at top-left world `(Emin, Nmax)` with positive `r` yards/pixel. Continuous coordinates: `u* = (E - Emin)/r`, `v* = (Nmax - N)/r`. Pixel indices: `u = floor(u*)`, `v = floor(v*)` valid within `[0, width) × [0, height)`. Pixel center: `(Emin + (u + 0.5)*r, Nmax - (v + 0.5)*r)`. Right and bottom edges are exclusive. Legend strip outside content has no world mapping. |

## 2. Interval, Precision, and Rounding Rules

- **Half-open intervals:** Closed on north/west, open on south/east in increasing `D = (Dx, Dy)` offset space. Range-check before casting to integers.
- **Exact rational / decimal arithmetic:** Use rational design constants (`1600/3`, `51200/3`, `100/3`) in worked checks and avoid naive binary floating-point equality on boundaries (note: in IEEE-754 binary64, `2*0.4 + 2*0.2 = 1.2000000000000002`, which would falsely fail `1.20 >= requiredWidth` unless handled with exact/decimal arithmetic or an explicit boundary policy).
- **Unsnapped containment:** Always perform tile/chunk containment on unsnapped, unrounded coordinates. Keep tolerance separate from range acceptance. Normalize `-0.0` to `0`.
- **Distinct precision concerns:** Keep canonical coordinates, encoded float32/float16 precision, display rounding, height quantization, and support tolerances strictly separate. If target-file precision makes a required edge assignment unprovable, emit a diagnostic and block the affected write.
- **WDL quantization:** Signed-height scale, limits, ties, and saturation policy must be verified per profile before emitting WDL.

## 3. Worked Coordinate Examples (`COORD-01`–`COORD-06`)

All six examples below have been hand-recomputed and cross-checked with arithmetic evaluation.

| ID | Setup / Inputs | Recomputed Result | Frame / Boundary Probed & Future Probe |
|---|---|---|---|
| **`COORD-01`** Anchor & heading | Anchor `W = (100, -200, 20)`, `anchorYaw = 90°`, local `L = (30, 10, 5)`, `localYaw = 0°` | `P(anchor) = (-(-200), 100, 20) = (200, 100, 20)`. `Rz(90°)(30, 10) = (-10, 30)`. **`P = (190, 130, 25)`**, **`W = (130, -190, 25)`**. Total heading = `90°` (north in `P`). `Dx = 51200/3 + 190 = 51770/3`, `Dy = 51200/3 - 130 = 50810/3`. Tile: `ix = floor(51770/1600) = 32`, `iy = floor(50810/1600) = 31` → **`(32, 31)`**. Tile offsets: `d = (190, 1210/3)` (`1210/3 ≈ 403.3333`). Chunk: `cx = floor(190 / (100/3)) = floor(5.7) = 5`, `cy = floor(1210/100) = 12` → **`(5, 12)`**. | Fixes signed axis mapping, anchor composition, and quarter-turn heading. Future probe: `SPEC-WDT-TERRAIN` and `SPEC-ADT-PLACED`. |
| **`COORD-02`** Internal edges | `D = (T - 0.001, 75)`, `(T, 75)`, `(75, C)`, `(75, C - 0.001)` | `(T - 0.001, 75)` → tile `(0, 0)`, chunk `(15, 2)`. `(T, 75)` → tile **`(1, 0)`**, chunk **`(0, 2)`**. `(75, C)` → tile `(0, 0)`, chunk **`(2, 1)`**. `(75, C - 0.001)` → tile `(0, 0)`, chunk **`(2, 0)`**. Linear WDT index: `(1, 0) → 64*0 + 1 = 1`, `(0, 1) → 64*1 + 0 = 64`. | Closed north/west, open south/east seam ownership; distinguishes transpose `(1,0)` vs `(0,1)`. Future probe: `SPEC-ADT-DRY`, `SPEC-WDT-TERRAIN`. |
| **`COORD-03`** Map outer edges | `D = (0, 0)`, `(64*T - 0.001, 64*T - 0.001)`, `(64*T, 0)`, `(-0.001, 0)` | `(0, 0)` → in range, tile `(0, 0)`, chunk `(0, 0)`. `(64*T - 0.001, 64*T - 0.001)` → in range, tile `(63, 63)`, chunk `(15, 15)`. `Dx = 64*T` or `Dy = 64*T` → **out of range**. `Dx = -0.001` → `floor(-0.001 / T) = -1` (**out of range**; truncation would wrongly admit `0`). | Global `[0, 64*T)` boundary and `floor` vs. truncation. Future probe: `REC-06` (`GEOMETRY_SPAWN_OUT_OF_BOUNDS`). |
| **`COORD-04`** WMO AABB & elevation | Identity model basis, scale `1`, total yaw `90°`, placement `P = (190, 130, 25)`, local AABB `[0, 8] × [-2, 3] × [-1, 4]` | `Rz(90°)(x, y) = (-y, x)`. Eight corners map to `E = 190 - y ∈ [187, 192]`, `N = 130 + x ∈ [130, 138]`, `Z = 25 + z ∈ [24, 29]`. Transformed AABB: **`[187, 192] × [130, 138] × [24, 29]`**. Contact `Z = 24` over walkable surface `Z = 23.8` → signed gap **`+0.2` yd** (fails synthetic tolerance `0.125` yd). | Asymmetric 8-corner AABB rotation + signed contact gap (proves root origin/AABB alone cannot prove contact). Future probe: `SPEC-WMO-SIMPLE`, `POC-03`. |
| **`COORD-05`** Pixel projection & edges | `E ∈ [180, 212)`, `N ∈ (112, 144]`, `r = 2` yd/px, `16 × 16` content | `(190, 130)`: `u* = 5, v* = 7` → **`(5, 7)`**, center `(191, 129)`. `(191, 139)`: `u* = 5.5, v* = 2.5` → **`(5, 2)`**, center `(191, 139)`. `(180, 144)`: `u* = 0, v* = 0` → **`(0, 0)`** (inside). `(212, 130)`: `u* = 16` (**outside**). `(190, 112)`: `v* = 16` (**outside**). Increasing `N` moves up (`v` decreases). | Top-left origin, exclusive right/bottom edges, `+N` upward. Future probe: `POC-04` preview pixel probes. |
| **`COORD-06`** Signed support & corridor width | Illustrative actor radius `0.4` yd, wall margin `0.2` yd/side | `requiredWidth = 2*0.4 + 2*0.2 = 1.20` yd (rational/exact). `1.20` yd **passes** (inclusive equality when error bounds prove it); `1.19` yd **fails**. Support gap reported as `contactZ - surfaceZ` (positive = floating gap, negative = penetration). | Separates floating vs. penetration and validates exact boundary comparison. Future probe: `GEOMETRY_CLEARANCE`, `POC-03`. |

> **Note on the worked synthetic instance fixture:** The minimal-flat instance fixture in the prompt uses the simplified synthetic world projection `W = (100 + x, -200 + y, 20 + z)` (i.e., `anchorYaw = 0°` in `W` space for the fixture's local-to-world coordinates, giving boss local `(30, 10, 5)` → `W = (130, -190, 25)`), matching `COORD-01`'s resulting `W = (130, -190, 25)` and tile `(32, 31)`. Always bind each fixture explicitly to its named `transformId` rather than assuming a global constant.

## 4. Geometry Diagnostics, Clearance, and Missing Collision

- **Support checks:** Use deterministic canonical contact points or nominated footprint samples against the walkable surface on the intended floor. Report `gap = contactZ - surfaceZ` (signed).
- **Broad-phase vs. solid collision:** Overlapping AABBs are distinct from verified solid intersections. Never declare clearance across different floors.
- **Overlap exemptions:** Only scoped pairs declared in `validation.overlapExemptions[]` (two distinct object IDs, reason, evidence reference) may waive an overlap finding. Exemptions **cannot** waive support or clearance checks.
- **AiPlayerbot corridor clearance formula:**
  $$\text{requiredWidth} = \max(\text{blueprint.minimumClearanceYards},\; 2 \cdot r_{\text{actor}} + 2 \cdot m_{\text{wall}},\; w_{\text{formation}} + 2 \cdot m_{\text{wall}})$$
  (include `w_formation` only when formation traversal is required and evidenced). Sample perpendicular to the local path tangent across door thresholds, corners, intersections, ramps, and endpoints. Check vertical headroom separately. If measured uncertainty crosses `requiredWidth`, report `inconclusive`.
- **Missing collision geometry:** Controlled by `validation.missingCollision` (`"error"` or `"report"`). An AABB-only building, unknown door/mesh state, or unverified navmesh leaves the required clearance/collision check **blocked** rather than silently passing.

## 5. Cross-References

- Bundle preview PNG compositing: [artifact-bundle.md](artifact-bundle.md)
- Area chunk indexing: [area-ownership.md](area-ownership.md)
- Format specimens (`SPEC-*`): [format-matrix.md](../compatibility/format-matrix.md)
- Decision record: [ADR 0004](../adr/0004-blueprint-and-coordinate-contract.md)
