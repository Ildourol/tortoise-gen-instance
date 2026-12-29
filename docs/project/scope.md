# Project Scope

## 1. Mission Statement

Project Headless Map Design defines and (in later gated phases) implements a **headless, script-driven map and instance compiler** targeting stock **WoW `1.12.1.5875` (`vanilla-5875`)** as the compatibility baseline and **Turtle WoW `1.18.1.7272` (`turtle-7272`)** as the acceptance target.

Evidence for the two client profiles is always recorded separately. The synthetic fixture profile `fixture-turtle-7272` exists only to test contract consistency in Phase 1 and grants zero verified write or runtime capabilities.

## 2. Phase 1 Boundary (Current Scope: `G0–G2`)

Phase 1 delivers **supporting documentation and declarative contracts only**:

- Governance, navigation, third-party provenance, ADRs, architecture/compatibility/playtest specifications, read-only audits of 16 pinned references, Draft 2020-12 schemas, synthetic examples/fixtures, fillable Markdown templates, portable agent role definitions, runbooks, checklists, and inert CI/build scaffolding.
- **Explicitly excluded from Phase 1:** application/compiler/editor code (including empty stubs), SQL migrations, C++ modules, RPC clients, launcher/runner scripts, runtime package manifests or lockfiles, vendored upstream code, real ID reservations, real client `patch-X.mpq` slot selection, game asset extraction/commits, DB/server connections, game launches, `turtle-agent` execution, and access to `C:\Users\Admin\AntigravityProfiles\Projects Twow`.

## 3. Supported Output Classes (Future Compiler)

From a versioned JSON/YAML blueprint and user-supplied immutable local snapshots, the eventual compiler emits or describes five output classes:

| # | Output class | Planned artifact roles | Notes |
|---|---|---|---|
| 1 | **Client patch deliverables** | `client-adt`, `client-wdt`, `client-wdl`, `client-dbc`, `client-mpq` | Loose files under `client/loose/` and new overlay `patch-X.mpq` under `client/patch/` for later reviewed installation. No in-place mutation of base client archives. |
| 2 | **Geometry diagnostics** | `diagnostics`, `validation-report` | Bounds, overlaps/collisions, floating/unsupported objects, narrow corridors, seam ownership, and explicit blocked statuses when collision geometry is unavailable. |
| 3 | **Deterministic top-down preview** | `preview-png` | Headless RGBA8 PNG (no window, viewport, or GL required) under `preview/` with fixed projection, legend, tile bounds, footprints, markers, and diagnostic overlays. |
| 4 | **Server-side deliverables** | `server-forward-sql`, `server-rollback-sql`, `server-instance-module` | Spawns, loot, approved item/quest bindings, C++ boss/instance module contract, and exact reverse-ordered rollback SQL under `server/sql/` and `server/module/`. Server extraction (`maps`/`vmaps`/`mmaps`) is a profile-dependent follow-up requirement. |
| 5 | **Attached playtest plan** | `turtle-agent-plan` | Deterministic `version: 1` dungeon JSON under `playtest/dungeons/<plan-name>.json` for instances requesting attached playtesting. Executed later by a separately installed external `turtle-agent` subprocess on an approved isolated test server. |

### Supported Generation Modes

1. **Create world (`map.kind: world`, `operation: create-map`):** flat/bounded world terrain (e.g. `blueprints/world.example.json`); boss, chest, module, and playtest plan are optional.
2. **Edit area (`operation: edit-area`):** bounded chunk-level area assignment on an existing baseline map (`blueprints/area.example.json`) preserving untouched baseline bytes verbatim.
3. **Create instance (`map.kind: instance`, `operation: create-map`):** full dungeon/instance workflow including exterior portal, encounter, chest reward, SQL pair, module contract, and optional playtest plan (`blueprints/instance.example.json`).

## 4. Smallest Proof of Concept (Future `G3–G5` Target)

The smallest end-to-end POC proves the pipeline before scaling up to full custom instances:

- **One flat tile** (dry; water/MCLQ explicitly excluded from dry POC)
- **One existing WMO building** (read-only pass-through root and resolved groups; no M2 required for POC)
- **One exterior inbound portal** (mapped to an approved synthetic/test trigger and landing point)
- **One boss encounter** (single boss spawn, combat/defeat/reset lifecycle)
- **One chest reward** (unlocked after encounter defeat, deterministic single reward item)
- **One deterministic top-down preview PNG**
- **One paired forward + idempotent rollback SQL package** (plus instance module contract)
- **One emitted `turtle-agent` dungeon plan** (`playtest/dungeons/minimal-flat.json`, `version: 1`)

See [milestones.md](milestones.md) and [../qa/poc-evidence.md](../qa/poc-evidence.md) for the exact `POC-01`–`POC-10` and `PT-01`–`PT-07` exit criteria.

## 5. Non-Goals and Deferred Capabilities

- **No GUI map editor** or interactive viewport inside the compiler core.
- **No legacy MCLQ water writing** in the dry POC (blocked until `WATER-01` fixtures and separate water acceptance exist).
- **No M2 writing or animation editing** (existing M2s are static read/pass-through candidates only).
- **No new custom item/quest creation** in the POC (deferred logical concepts; POC uses one approved existing reward item).
- **No network asset downloads, ambient state inference, live DB apply, or direct game deployment** inside the compiler CLI.
- **No `turtle-agent` bundling, library linking, or raid/observe playtest modes** in the POC.
- **No production or public realm testing.**
