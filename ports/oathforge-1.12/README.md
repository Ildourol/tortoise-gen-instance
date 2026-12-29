# OathForge → 1.12.1 / Turtle WoW `1.18.1` (`7272`) Port Specification

> **Status:** Design-only prose specification (G0–G2). No source code is ported, copied, or executed in this phase.
> **Upstream audit:** [OathForge.md](../../docs/references/audits/OathForge.md) (pinned at `435dd8942ed856c0bbea674b44bf5d78f81db719`, MIT license).

## Purpose

This directory specifies how capabilities inspected in OathForge `0.5.6` (a TrinityCore / AzerothCore 3.3.5a desktop editor) map onto a headless, deterministic compiler targeting:
- **Baseline:** Stock WoW `1.12.1` (`5875`)
- **Acceptance target:** Turtle WoW `1.18.1` (`7272`)
- **Server dialect:** vMaNGOS (with core-specific verification gates)

## Disposition Legend

| Code | Meaning |
|---|---|
| **D** | Direct reuse candidate for the stated pure primitive after future approval, license notice check, and synthetic verification. Does **not** authorize copying now. |
| **P** | Port or replace required to remove 3.3.5a assumptions, enforce strict validation, or match target format/dialect rules. |
| **X** | Exclude from this project (UI, Electron, live DB mutations, bundler worker pools, SmartAI editor). |

## Proposed Extraction Order (Future G3/G4 Only)

1. **Framing & strict validation primitives** (`chunks.ts`, `adt-write-error.ts`, `adt-rebuild.ts`): reject truncation, overflow, unterminated string blocks, and invalid offset relocations before any write path exists.
2. **WDT & flat ADT creation** (`wdt.ts`, `new-map.ts`): derive `MPHD` flags per profile (never leak `0x6`), verify empty `MCLQ` encoding and `MCNK` flag `0x8000`, and separate global-WMO maps from terrain maps.
3. **Terrain & texture edits** (`adt.ts`, `adt-write.ts`, `adt-textures.ts`): isolate fixed-size height/normal patches from rebuilds; enforce seam checks, `packAlpha` arithmetic bounds, and unsupported-compression refusal.
4. **Object placement & legacy liquid** (`adt-objects.ts`, replace `adt-water.ts`): verify `MODF` extents, `MDDF` scale, `MCRF` reindexing, and design a per-MCNK `MCLQ` writer per `WATER-01`.
5. **WDL far terrain** (`new-map.ts` WDL functions): reconcile `MAOF`, signed 545-sample `MARE`, and `MAHO` masks without silent clipping.
6. **Client asset probes & DBC rebuild** (`client/*`, `dbc/*`): implement profile-specific MD20 `256`/`257` layouts, WMO group checks, and column-by-column Vanilla / `7272` DBC schemas.
7. **Offline server-data inspection** (`server-data/*`): replace settings discovery with manifest-driven read-only providers validated against vMaNGOS `maps`, `vmaps`, and `mmaps`.

## Files in This Directory

- [module-matrix.md](module-matrix.md) — Row-per-file and per-operation inventory for all 16 `src/main/world/` files, all 4 `src/main/server-data/` files, and adjacent `client/`, `dbc/`, `database/`, and `src/renderer/` modules.
- [format-deltas.md](format-deltas.md) — Register-level deltas from 3.3.5a to 1.12.1/`7272` and independent witnesses.
- [server-adapters.md](server-adapters.md) — Dialect mapping (TrinityCore/AzerothCore → vMaNGOS) and extractor contracts.
- [synthetic-checks.md](synthetic-checks.md) — Original future-only positive and negative check designs aligned with [porting.cases.json](../../fixtures/porting.cases.json).
