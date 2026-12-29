# Blueprint Examples

Three standalone declarative blueprints sharing the synthetic `fixture-turtle-7272` profile, [`asset-catalog.example.json`](../examples/contracts/asset-catalog.example.json), and [`id-allocation.example.json`](../examples/contracts/id-allocation.example.json).

| File | Mode | Map ID ref | Scope |
| --- | --- | --- | --- |
| [world.example.json](world.example.json) | `create-map` (`kind: "world"`) | `field-map` (`60003`) | Two adjoining flat tiles `(32,31)` and `(33,31)` at equal local height `5`. Optional encounter/chest/portal/playtest arrays are empty. |
| [area.example.json](area.example.json) | `edit-area` (`kind: "world"`) | `field-map` (`60003`) | Assigns `field-zone` (`66001`) to bounded chunk region `(32,31)` `x=2..3`, `y=4..5` (row-major chunk indices `66, 67, 82, 83`). |
| [instance.example.json](instance.example.json) | `create-map` (`kind: "instance"`) | `vault-map` (`60001`) | Structurally identical to [`examples/blueprints/minimal-flat.json`](../examples/blueprints/minimal-flat.json) with exterior entry portal, WMO, boss, chest, loot, and playtest route. |

All three validate against [`schemas/v1/blueprint.schema.json`](../schemas/v1/blueprint.schema.json). No blueprint triggers compilation, file generation, or database writes in this scaffold phase.
