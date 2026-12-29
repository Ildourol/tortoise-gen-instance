# Map Brief: <Map Name>

> **Status:** Inert content-design form (no game bytes, IDs, or server targets).

| Field | Value |
|---|---|
| Map kind | `world` / `instance` |
| Operation | `create-map` / `edit-area` |
| Target profile | `wow-1.12.1-5875` / `turtle-1.18.1-7272` |
| Base snapshot (for `edit-area` only) | `mapIdRef: <id>`, `manifestSha256: <sha256>`, `profileId: <id>` |
| Tiles | `<e.g., (32,31), (33,31)>` |
| Area regions (optional) | `<tile, minChunkX..maxChunkX, minChunkY..maxChunkY, areaIdRef, parentAreaIdRef>` |
| Minimum corridor clearance (yards) | `<value>` |
| Playtest requested? | `yes` / `no` (requires `blueprint.playtest` block if `yes`) |

## Design Intent
<Flat ground, buildings, portals, props, terrain height, and texture intent.>

## Geometry & Navigation Notes
- Asymmetric landmark for axis verification: `<tile / chunk / object>`
- Expected walkable floor(s): `<floorId>`
- Known blockers or missing asset dependencies: `<none / pending>`
