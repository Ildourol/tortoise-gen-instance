# V4.2 Client Profiles Reconciliation

This document reconciles the four client/profile references currently appearing across project specifications, synthetic fixtures, and operational guards in [../../AGENTS.md](../../AGENTS.md). **Evidence from one client profile never substitutes for another.**

## 1. Profile Matrix

| Profile / Path | Role | Build / Version Status | Evidence Level | Authorized Operations | Notes |
|---|---|---|---|---|---|
| **`vanilla-5875`** | Stock compatibility baseline | WoW `1.12.1.5875` | `documented` (local binary captures `pending`) | None in workspace without local snapshot | Baseline reference for legacy `ADT`, `WDT`, `WDL`, `MCLQ`, `M2`, `WMO`, `BLP`, and `WDBC` comparisons. |
| **`turtle-7272`** | Primary acceptance target (spec) | Turtle WoW `1.18.1.7272` | `documented` (local binary captures `pending`) | None until `G3–G5` approved | Target client profile documented across Phase 1 ADRs, compatibility matrices, and schemas. |
| **`fixture-turtle-7272`** | Synthetic contract default | Synthetic placeholder profile (non-binary) | `fixture-verified` (schema/contract tests only) | Synthetic contract & unit tests inside workspace (`npm run verify`) | Exists solely to test `hmd` schema/contract consistency. **Grants zero verified game-format, write, or runtime capabilities.** |
| **`tw11817979`** (`C:\Users\Admin\Documents\wow clients\tw11817979\`) | Local isolated test client path named in `AGENTS.md` | **Observed read-only (`2026-12-30`):** `WoW.exe` reports `FileVersion=1, 12, 1, 5875` (`ProductVersion=Version 1.12`); `turtle-wow.exe` (32,981,736 bytes) reports `FileVersion=0.0.0`, `FileDescription=TurtleWoW`. Occupied patch slots: `patch.MPQ`, `patch-2.MPQ`–`patch-9.mpq`, and `patch-a.mpq` (147,923 bytes, SHA-256 `c7ac4c30e1ba9bd35a2335fabbf5bef4f07bf46921b0ca1cdf6a371386830aa6`, matching workspace artifact `ember-hollow-decorated`). | `read-only-inspected` (WDBC/format capture comparison still pending) | **Conditional**: `AUTH-01` (MPQ copy into unused slot e.g. `patch-b.mpq`/`patch-z.mpq`), `AUTH-02` (vMaNGOS extractor input) | Do not overwrite `patch-2..9` or existing `patch-a.mpq` without explicit backup & rollback verification. |

## 2. Explicit Reconciliation Gap (`OQ-17`)

> **Open Question (`OQ-17`):** Does the isolated local client at `C:\Users\Admin\Documents\wow clients\tw11817979\` require a **distinct `turtle-7979` client profile** separate from `turtle-7272`?

- **Why this matters:** Between Turtle WoW `1.18.1.7272` and a later client build (such as `1.18.1.7979` implied by the folder name `tw11817979`), `WDBC` column layouts, record widths, `M2`/`WMO`/`ADT`/`WDT`/`WDL` expectations, or MPQ patch precedence could differ (`RSK-04`, `RSK-05`).
- **Current safe posture:**
  - Do **not** silently alias `tw11817979` to `turtle-7272` for runtime writes or acceptance claims.
  - Keep `fixture-turtle-7272` strictly labeled as synthetic default for workspace tests.
  - Keep `AUTH-01` and `AUTH-02` **`PENDING`** in [v42-authorization-register.md](v42-authorization-register.md).
- **Evidence needed to close `OQ-17`:**
  1. Owner-authorized read-only inspection of `tw11817979` client version metadata (`Wow.exe` / build info / patch manifest).
  2. Read-only `SPEC-*` comparison of core `WDBC` headers (`Map`, `AreaTable`, `AreaTrigger`, `LiquidType`, `WMOAreaTable`, `CreatureDisplayInfo`, `CreatureModelData`, `Spell`) and terrain/model formats against `turtle-7272` expectations.
  3. Explicit decision to either (a) verify binary/layout compatibility with `turtle-7272` and record the evidence, or (b) introduce a new distinct `turtle-7979` profile across `docs/compatibility/client-matrix.md`, `schemas/`, and `hmd`.

## 3. Guardrails Across Profiles

- Never copy MPQs into `C:\Users\Admin\Documents\wow clients\tw11817979\Data\` without an approved `AUTH-01` entry and pre-copy backup.
- Never run extractors against `tw11817979` without an approved `AUTH-02` entry and owner-provided output directory.
- Never commit extracted game files, DBCs, MPQs, or private client metadata into this repository.
- Never touch `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
