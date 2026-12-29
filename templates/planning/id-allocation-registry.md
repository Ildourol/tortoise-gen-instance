# ID Allocation Registry

> **Status:** Inert planning form. Use symbolic `<owned-range>` and synthetic placeholder values only in Phase 1. A numeric gap alone never proves an ID range is safe.

## Scope Header

| Field | Value |
|---|---|
| Target profile | `<wow-1.12.1-5875 / turtle-1.18.1-7272>` |
| Core / dialect | `<vMaNGOS rev>` |
| `serverSchemaSha256` | `<pending>` |
| Authority / Approver | `<owner>` |
| Evidence fingerprint | `<pending>` |

## Namespace Ledger

| Namespace | Table / Key | Integer Domain (signed/width) | State | Candidate Range (inclusive) | Reserved / Excluded IDs | Conflict Digest | DBC Link / Equality Edge | Rollback Owner |
|---|---|---|---|---|---|---|---|---|
| `map` | `Map.dbc` / `instance_template` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Exact match with server instance map ID | `<owner>` |
| `area` | `AreaTable.dbc` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Parent/map link | `<owner>` |
| `trigger` | `AreaTrigger.dbc` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Portal binding | `<owner>` |
| `creature_template` | `creature_template.entry` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Distinct from spawn GUID & display ID | `<owner>` |
| `creature_spawn` | `creature.guid` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | References `creature_template.entry` | `<owner>` |
| `gameobject_template` | `gameobject_template.entry` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Distinct from spawn GUID | `<owner>` |
| `gameobject_spawn` | `gameobject.guid` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | References `gameobject_template.entry` | `<owner>` |
| `creature_loot` | `creature_loot_template` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Links from `creature_template` | `<owner>` |
| `gameobject_loot` | `gameobject_loot_template` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Conditional chest reward route | `<owner>` |
| `item` | `item_template.entry` | `uint32` | `existing-approved` | `<read-only>` | `<pending>` | `<pending>` | Existing POC reward item only | `<owner>` |
| `quest` | `quest_template.entry` | `uint32` | `deferred` | `<owned-range>` | `<pending>` | `<pending>` | Absent in POC | `<owner>` |
| `instance_map` | `instance_template.map` | `uint32` | `synthetic` | `<owned-range>` | `<pending>` | `<pending>` | Equal to `map` namespace | `<owner>` |
