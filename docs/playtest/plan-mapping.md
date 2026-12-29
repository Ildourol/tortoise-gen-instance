# Plan Mapping (`blueprint.playtest` -> `turtle-agent-plan`)

This document specifies how the future compiler deterministically projects a normalized blueprint (`schemaVersion: 1`) into the upstream-facing dungeon plan JSON (`version: 1`) validated by [`schemas/v1/turtle-agent-plan.schema.json`](../../schemas/v1/turtle-agent-plan.schema.json).

## Separation of Concerns

- The upstream plan file contains **only** the fields `turtle-agent`'s `internal/dungeon/plan.go` loader accepts for the generated dungeon subset.
- It **never** contains `schemaVersion`, `bundleId`, approvals, blueprint IDs, or JSON source pointers.
- Traceability between plan paths and blueprint paths lives in the bundle manifest's `playtest.bindings[]` table.

## Field-by-Field Mapping

| Plan JSON Field | Source & Rule | Upstream Reference (`b52ca58c…`) |
|---|---|---|
| `version` | Literal integer `1`. Reject any other value (`const`). | `internal/dungeon/plan.go` (`const Version = 1`) |
| `name` | Basename stem of `playtest/dungeons/<plan-name>.json`, matching `^[a-z0-9_-]{1,40}$`. | `docs/okf/plans/plan-format.md` |
| `kind` | Literal `"dungeon"` for the generated subset. | `internal/dungeon/plan.go` (`KindDungeon`) |
| `status` | Truthful initial marker starting with `"draft"` (synthetic fixture uses `"draft (synthetic fixture only)"`). | `internal/dungeon/plan.go` (`StatusDraft`, `DraftStatus`) |
| `map` | Reserved uint32 instance map ID from `map.mapIdRef`. | `Plan.Map` |
| `entrance` | World-frame landing `{x, y, z}` inside the instance map. | `Plan.Entrance` |
| `entrance_trigger` | Optional AreaTrigger teleport ID for exterior inbound entry (omitted for `mode: "in-instance"`). | `Plan.EntranceTrigger` |
| `portal` | Optional `{map, x, y, z}` center on the exterior map in its own world frame. | `Plan.Portal` |
| `level_band` | Ordered `[low, high]` integers with `1 <= low <= high <= 60`. | `Plan.LevelBand` |
| `hire_composition` | Optional 2–5 `class` or `class:role` tokens (1 tank, 1 healer). | `Plan.HireComposition` |
| `avoid[]` | `{name, min, max, why?}` in instance world coordinates. Transform all 8 local box corners, then take extrema. At most 32 boxes, strictly ordered `min < max`, each axis span ≤ 400 yards. Inclusive edge semantics. | `internal/dungeon/avoid.go` (`AvoidBox`, `maxAvoidBoxes = 32`, `maxAvoidSpan = 400`) |
| `legs[]` | Ordered `{name?, via?, to, pull_groups?, boss?, after_boss?}`. Order: `via` -> `to` -> `pull_groups` -> `boss` -> `after_boss`. Each leg must hold at least one action (`pull_groups`, `boss`, or `after_boss`). | `internal/dungeon/plan.go` (`Leg`) |
| `pull_groups[]` | `{entries, positions, radius?}` with positive creature template IDs, matching-length world points, pull target first, optional radius `1..60` yards. | `internal/dungeon/plan.go` (`PullGroup`) |
| `boss` | `{entry, position, first?}` using creature template ID and bound world spawn point. `first` emitted only when explicitly modeled. | `internal/dungeon/plan.go` (`Boss`) |
| `after_boss[]` | `{loot_object: {entry, spawn, near, stand?, expect_item?: {entry}}}`. Object template and DB spawn GUID must match server bindings. | `docs/okf/plans/plan-format.md` |

Default generated plans omit `entrance_tele` and `outside_tele` unless a future expanded contract explicitly evidences named `game_tele` rows.

## Worked Synthetic Example (`minimal-flat`)

Using the candidate `COORD-01` transform with anchor `W = (100, -200, 20)`, yaw `90°`, giving `W = (100 + x, -200 + y, 20 + z)` for the fixture's local points (file: [`examples/playtest/minimal-flat.json`](../../examples/playtest/minimal-flat.json), `1121` bytes, SHA-256 `636d33878bf2cdedc59151b3276b9c97691cfdf13ddcb18631f80b0d01108394`):

| Plan Pointer | Blueprint Pointer | Synthetic Value / Binding |
|---|---|---|
| `/entrance` | `/portals/0/destination` | Local `(4, 2, 5)` -> `W = (104, -198, 25)` on map `60001`. |
| `/portal` | `/portals/0` | Exterior map `60002`, `W = (500, -700, 12)`, trigger `65001`. |
| `/avoid/0` | `/playtest/hazards/0` | Local `(42, 15, 4)..(46, 19, 6)` -> `W = (142, -185, 24)..(146, -181, 26)`. |
| `/legs/0/via` | `/playtest/route/0/via` | Local `(6, 4, 5), (16, 6, 5)` -> `W = (106, -196, 25), (116, -194, 25)`. |
| `/legs/0/to` | `/playtest/route/0/to` | Local `(22, 8, 5)` -> `W = (122, -192, 25)`. |
| `/legs/0/boss` | `/encounters/0/boss` | Entry `61001`, spawn `71001` (binding/SQL only), `W = (130, -190, 25)`. |
| `/legs/0/after_boss/0/loot_object` | `/chests/0` | Entry `62001`, spawn `72001`, near `W = (136, -187, 25)`, stand `W = (134, -187, 25)`. |
| `/legs/0/after_boss/0/loot_object/expect_item` | `/lootTables/0/entries/0` | Item entry `64001`. |

### Float32 Precision Note

`turtle-agent`'s `Point` struct in `internal/dungeon/plan.go` decodes coordinates as `float32`. The future compiler must check post-decode `float32` precision so rounding cannot push a point across a tile edge, floor boundary, or inclusive `avoid` box edge.
