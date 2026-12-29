# OathForge Port Synthetic Checks (Future-Only)

> **Status:** All checks below are **design-only** (`pending`, G4/G5). No code exists to execute them in Phase 1.
> **Machine-readable catalog:** [porting.cases.json](../../fixtures/porting.cases.json).

## Upstream Evidence Note

- `scripts/check-terrain.mjs` (1,411 lines) uses Node 24 TypeScript type stripping and imports renderer-side sculpt/painter modules (`terrain-sculpt.ts`, `terrain-chunks.ts`, `terrain-paint.ts`, `terrain-shade.ts`, `terrain-water.ts`) alongside `src/main/world/*`.
- `scripts/check-storage.mjs` (479 lines) uses `node:sqlite` (`:memory:`) and `mysql2` to test `changeId`, `MapObjectRepository`, `buildSetCatalog`, and `ItemRepository`.
- Neither script proves 1.12.1, Turtle `7272`, or vMaNGOS compatibility. Do **not** copy or execute either script.

## Coverage Rules

- Every **P** (port/replace) row in [module-matrix.md](module-matrix.md) has **one positive witness** and **one refusal/negative case** in [porting.cases.json](../../fixtures/porting.cases.json).
- Each case records `module`, `profile`, `mutation`, `expectedUnchangedRanges`, `independentObserver`, `blocker`, and future check status.

## Required Highlight Cases

| Area | Negative Case ID | What Must Fail Closed |
|---|---|---|
| Chunk framing | `PORT-CHUNKS-NEG` | Truncated chunk size clipped by `Math.min` or unterminated string block |
| WDT / new map | `PORT-NEWMAP-NEG` | Default `MPHD = 0x6` flag leakage onto a 1.12.1/`7272` created map |
| Liquid | `PORT-WATER-NEG` | Top-level `MH2O` chunk substituted where per-MCNK `MCLQ` is required |
| M2 model | `PORT-M2-NEG` | Unsupported M2 version (`256`/`257`) passed to a 3.3.5a (`260–274`) parser |
| DBC layout | `PORT-DBC-NEG` | Shifted locale column from 3.3.5a 17-field `Loc` assumption applied to Vanilla/`7272` |
| Navigation | `PORT-MMAP-NEG` | Stale or mismatched Detour tile / header offset / polyref width |
| Server spawns | `PORT-SPAWN-NEG` | Duplicate spawn GUID or unverified row overwrite during export |

## Positive Witness Principles

- **No-op byte identity:** Unchanged input buffers must round-trip byte-for-byte before any edit test is accepted.
- **Asymmetric localization:** Place edits on non-symmetric tiles/chunks (e.g., tile `(32,31)`, chunk `(2,4)`) so swapped X/Y axes immediately fail.
- **Independent observer:** Never verify a writer solely with its paired reader from the same ancestry; use an independent parser or captured spec check.
