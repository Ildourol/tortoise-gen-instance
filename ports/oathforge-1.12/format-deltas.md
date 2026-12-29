# OathForge → 1.12.1 / `7272` Format Deltas

> **Status:** Design-only register-level deltas (G0–G2). Values from OathForge are `source-inspected`; target values require independent capture verification in G4/G5.

## 1. ADT Chunks, Offsets, and Framing

| Item | OathForge 3.3.5a | Stock 1.12.1 (`5875`) / Turtle `7272` Requirement | Independent Witness |
|---|---|---|---|
| Chunk reading (`chunks.ts`) | `readChunks` clips `size` with `Math.min(size, to - o - 8)` | Must reject any chunk whose declared `size` overflows container bounds | Truncated synthetic chunk buffer must fail closed |
| String blocks (`chunks.ts`) | `stringBlock` emits unterminated tail bytes | Require explicit NUL termination on `MTEX`, `MMDX`, `MWMO` | Unterminated block must be rejected |
| Top-level `MHDR` offsets | `TOP_CHUNKS` includes `MH2O` at offset `40` | Do **not** emit `MH2O`; verify `MHDR`-relative vs `MCIN` file-relative vs `MCNK` subchunk-relative bases | Independent offset audit of all 256 `MCIN` entries and `MHDR` fields |
| `MCNK` header (`0x00` flags) | `DO_NOT_FIX_ALPHA = 0x8000` set on created chunks | Recheck `0x8000` semantics in `5875` and `7272`; feature-gate `MCSH` (`0x1`) and `MCCV` (`0x40`) | Client capture check & no-op byte identity |
| `MCNK` holes (`0x3c`) | Guards `HIGH_RES_HOLES` (`0x10000`, 3.3.5) | Only low-res 4×4 uint16 bitmask applies in 1.12.1; verify `HIGH_RES_HOLES` is absent/rejected | Hole-mask readback on asymmetric chunk |

## 2. Liquid (`MH2O` → `MCLQ`)

- **OathForge:** Writes top-level `MH2O` (`writeWater` in `adt-water.ts`) with 256×12B headers, 24B layer descriptors, optional attributes, exists bitmaps, and vertex data.
- **Target (`WATER-01`):** 1.12.1 / `7272` use per-MCNK `MCLQ` subchunks. Top-level `MH2O` must **never** be relabeled or substituted.
- **Empty `MCLQ` note:** `new-map.ts:102,113` writes an empty `MCLQ` (0-byte payload) with header size field `0x64` = `8` (including chunk header). Verify whether omitted `MCLQ` (`0x60 = 0`, `0x64 = 0`) or empty `MCLQ` is required on `5875` and `7272`.
- **Wet layers:** Reconstruct only representable per-MCNK `MCLQ` intent (kind flags, min/max height, vertex depth/UV channels, tile masks, flow tail). Reject any lossy multi-layer conversion.

## 3. WDT (`MPHD` and `MAIN`)

| Field | OathForge 3.3.5a | Target Policy |
|---|---|---|
| `MPHD` default flags (`new-map.ts`) | `0x6` (`WDT_VERTEX_COLORS 0x2 \| WDT_BIG_ALPHA 0x4`) | **Forbidden default.** Re-derive per profile; leave unverified flags `0` on creation |
| `MPHD` global WMO (`0x1`) | `buildWmoWdt` sets `0x1` with `MWMO` + `MODF` | Separate global-WMO maps from terrain maps; never mix |
| `withWdtFlags` | Returns `null` if flags already set **or** `MPHD` missing | Distinguish missing `MPHD` (error) from no-op (unchanged) |
| `MAIN` grid | `64 × 64 × 8` bytes, index `y * 64 + x` | Verify axis order against asymmetric tile witness `(32,31)` vs `(33,31)` |

## 4. WDL (`MAOF`, `MARE`, `MAHO`)

- OathForge writes 545 signed `int16` heights per tile (`17×17` outer + `16×16` inner averages) clamped to `[-32768, 32767]`, followed by `MAHO` (16 × `uint16` hole masks, 32 bytes).
- Target policy: reconcile `MAOF` table occupancy with WDT `MAIN`; reject silent `MARE` height clipping; do not emit automatic `MAHO` masks without explicit evidence.

## 5. Textures (`MCLY` / `MCAL`)

- `packAlpha` arithmetic (`4096` 8-bit samples → `2048` 4-bit bytes, first nibble low, `Math.round(v / 17)`) is a **D** candidate only for established 4-bit packed chunks.
- `compressAlpha` (run-length `0x80 | run` fill vs literal copy) and 8-bit `big` alpha require profile capture verification before enabling. Refuse unsupported conversions.

## 6. M2 and WMO

- **M2 (`client/m2.ts`):** OathForge accepts `260–274` with external `.skin` files for `>= 264`. It excludes MD20 versions `256` (1.12.1) and `257`. Never widen the version check — implement distinct profile layouts (`M2-01`/`M2-02`) covering embedded views, flipbook pair, geoset stride, bounds, and dependency probes.
- **WMO (`client/wmo.ts`):** Verify root `MOHD`, group `_000.wmo` files, material flags, and collision bounds independently against `5875`/`7272` captures.

## 7. DBC (`WDBC`) Column Deltas

OathForge `dbc/definitions.ts` expands every `Loc` field to **16 string columns + 1 flags column = 17 physical columns** (3.3.5a layout).

| Table | OathForge 3.3.5a (observed) | Stock 1.12.1 / Hypothesis | Action |
|---|---|---|---|
| `Map.dbc` | 18 logical fields, 3 `Loc` → **66** physical columns (incl. expansion) | **42** physical columns (generated Vanilla layout incl. battleground, min/max level, unknowns) | Rebuild column-by-column; never clone a 3.3.5a row |
| `AreaTable.dbc` | 3.3.5a `Loc` + zone/area flags | Different locale count, zone/area bit & liquid array | Capture `5875` and `7272` layouts separately |
| `AreaTrigger.dbc` | 3.3.5a 10 fields | 10 fields including box yaw — verify semantics even when column counts match | Capture and compare field types/meanings |
| `LiquidType.dbc` | Richer 3.3.5a material/texture fields | 4-field Vanilla hypothesis | Capture actual `5875` and `7272` column count and values |
