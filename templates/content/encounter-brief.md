# Encounter Brief: <Encounter Name>

> **Status:** Inert content-design form.

| Field | Value |
|---|---|
| Instance map ref | `<mapIdRef>` |
| Encounter ID | `<encounterId>` |
| Level band | `[<low>, <high>]` |
| Boss template & spawn | `<creatureAssetId / spawnIdRef>` (existing vs owned-new) |
| Chest object & reward | `<gameobjectAssetId / spawnIdRef / itemEntry>` |
| Authority owner | `ScriptedAI` / `EventAI` / `InstanceData` (one authority per effect) |
| Reset / evade behavior | `<not-started / in-progress / failed / done>` |

## Ordered Route & Pull Groups
| Leg | Room / Floor | Waypoints (`via`) | Destination (`to`) | Pack IDs / Entries | Boss / After-Boss Step |
|---|---|---|---|---|---|
| `0` | `<roomId / floorId>` | `<points>` | `<point>` | `<packIds>` | `<none / boss / loot_object>` |

## Hazards / Avoidance Boxes
| Hazard ID | Room | Min (local) | Max (local) | Reason |
|---|---|---|---|---|
| `<id>` | `<roomId>` | `<x,y,z>` | `<x,y,z>` | `<reason>` |
