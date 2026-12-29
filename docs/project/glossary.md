# Glossary

Canonical terminology used across Project Headless Map Design. Keep terms consistent across schemas, ADRs, audits, runbooks, and templates.

## Core & Governance Terms

- **Approved isolated environment:** A disposable, operator-owned or explicitly authorized test client, database, server core, and filesystem location approved at `G3`–`G5`. Excludes public/production realms and `Projects Twow`.
- **Artifact role:** One of the 12 canonical output role tokens in `blueprint` and `bundle-manifest`: `client-adt`, `client-wdt`, `client-wdl`, `client-dbc`, `client-mpq`, `preview-png`, `server-forward-sql`, `server-rollback-sql`, `server-instance-module`, `diagnostics`, `validation-report`, `turtle-agent-plan`.
- **Archive path (logical):** A slash/backslash-normalized virtual path inside an MPQ archive (e.g. `world\wmo\...`). Original spelling is preserved for provenance; comparisons use ASCII-lowercased forward slashes. Rejects traversal, drives, UNC, ADS, control chars, terminal spaces/dots, and Windows-reserved segments.
- **Blueprint:** The versioned JSON or restricted-subset YAML input document describing map intent, target profile, tiles, placements, portals, encounters, chests, loot tables, validation policy, and optional playtest route.
- **Blueprint-local frame (`L`):** Right-handed coordinates `(x, y, z)` in game yards relative to `map.anchor`, with `+Z` up and yaw in degrees counterclockwise from `+X` toward `+Y` normalized to `[0, 360)`.
- **Build plan (`build-plan`):** The deterministic offline change graph generated from a blueprint before compilation (`schemaVersion: 1`). Tracks `steps`, `changes`, `blockers`, and `ready`. Distinct from `turtle-agent-plan`.
- **Bundle:** An immutable, content-addressed output directory containing staged payloads, `reports/`, and a root `bundle-manifest` JSON. The validated final manifest at the published root is the completion marker.

## Client, Format & Data Terms

- **Canonical map/preview frame (`P`):** Right-handed `(E, N, Z)` yards (`+E` right, `+N` up, `+Z` up). Candidate legacy binding to WoW world is `P = (-Wy, Wx, Wz)` with inverse `W = (N, -E, Z)`; must be profile-verified before live emission.
- **Chunk (`MCNK`):** One `16 × 16` subdivision of an ADT tile. Candidate legacy size `C = T/16 = 100/3` yards; internal row-major index `16 * cy + cx` (0–255).
- **Clean-room reference:** Observing repository behavior, formats, or architecture solely as design evidence without copying code, snippets, definitions, or binaries. Required for `NOASSERTION` / missing-license or restricted copyleft repos unless written permission or formal adoption is granted.
- **DBC profile / layout:** Exact table identity, header magic, record count, record width, string-block size, field order/types, locale slot count/flags, and encoding captured for a specific client build and locale (e.g. `vanilla-5875` vs `turtle-7272`).
- **Evidence level:** Classification for technical claims: `documented`, `source-inspected`, `fixture-verified` (team-observed only), or `unknown`.
- **Evidence mode:** Tag on contracts and reports separating `synthetic` (fixture/placeholder data, zero runtime authority) from `observed` (verified local capture or authorized run evidence).
- **Profile capture state:** Per-specimen observation state for `vanilla-5875` or `turtle-7272`: `pending`, `observed-present`, `observed-absent` (with search bounds), or `inconclusive`.
- **Synthetic ID:** A fictional, non-reserved numeric or symbolic identifier used only in Phase 1 fixtures (e.g. `map:60001`, `trigger:65001`, `creature:61001`, `spawn:71001`, `item:64001`). Never reserves a real DB or DBC ID.
- **Target profile:** Named configuration identifying a client family, version, build, locale, capability states, DBC layout IDs, archive precedence, and server dialect/schema status. Keys: `vanilla-5875` (baseline), `turtle-7272` (acceptance target), `fixture-turtle-7272` (synthetic only).
- **Tile (`ADT`):** One cell of the `64 × 64` world map grid. Candidate legacy size `T = 1600/3` yards, bias `O = 32 * T = 51200/3`. Candidate filename suffix `_<tileX>_<tileY>.adt` and WDT `MAIN` index `64 * tileY + tileX`.
- **WoW world frame (`W`):** Native client/server world coordinate tuple `(Wx, Wy, Wz)` accessed only through a named, profile-verified adapter.

## Server, Rollback & Allocation Terms

- **Allocation registry:** Authority governing conflict-free numeric ID assignment across physical uniqueness domains, with states `proposed → reserved → committed → rolled-back → retired` plus read-only `existing-approved` and `synthetic`.
- **Forward / rollback pair (`pairId`):** Matched `server-forward-sql` and `server-rollback-sql` artifacts bound to the same `pairId`, `dialectId`, `serverSchemaSha256`, and `ownershipRef`, with exact reverse-ordered recovery actions.
- **Ownership reference (`ownershipRef`):** Scoped authority token tying SQL rows (`bundle-owned-new`, `existing-approved-reference`, or authorized `owned-update`) to a specific bundle pair so rollback never touches unrelated rows.
- **Server dialect:** Exact database engine, version, SQL flavor, core lineage (e.g. VMaNGOS-oriented vs CMaNGOS vs SuperUI), table/column schema, defaults, and script hook contract identified by `serverSchemaSha256`.

## External Playtest Terms

- **`attached-runner-config`:** Redacted project-side configuration referencing opaque aliases for the external `turtle-agent` binary, slot, navigation dir, and secrets. Uses literal `127.0.0.1` loopback and `enabled: false` for `synthetic` mode.
- **`turtle-agent-plan`:** Upstream-facing dungeon plan JSON (`version: 1`, no `schemaVersion` or `bundleId`) emitted to `playtest/dungeons/<plan-name>.json`. Validated offline and linked back to the blueprint through `bundle-manifest.playtest.bindings[]`.
- **Login build vs world build:** Distinct protocol build fields on `turtleAgent` capability (`loginBuild: 7272`, `worldBuild: 5875` for the pinned agent), separate from client acceptance build `7272` and baseline `5875`.
