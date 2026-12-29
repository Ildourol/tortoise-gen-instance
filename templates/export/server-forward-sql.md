# Server Forward SQL Worksheet (Inert Field Map)

> **Status:** **Non-executable Markdown worksheet** (G0–G2). Do not emit or execute live SQL migrations in Phase 1. Keep server DB rows separate from client DBC edits and validate both sides of every shared identity.

## Pair Header

| Field | Value |
|---|---|
| `pairId` | `<pairId>` |
| Bundle ID / manifest digest | `<bundleId / sha256>` |
| Dialect | `<vMaNGOS rev>` |
| `serverSchemaSha256` | `<pending>` |
| Full server fingerprint | `<pending>` |
| `ownershipRef` | `<ownershipRef>` |
| Client map / portal bindings | `<mapIdRef / triggerIdRef>` |
| Isolated DB alias | `<alias — never production>` |
| Pre-state snapshot locator / digest | `<pending>` |
| Execution mode decision | `<pending — requires G5>` |
| Approver | `<owner>` |
| Forward / rollback artifact links | `<this file / server-rollback-sql.md>` |

## Canonical Row Comparison Rules
- Ordered columns, type-aware NULL handling, encoding, float precision, and equality rules bound to `serverSchemaSha256`.
- Unconditional inserts or unconditional upserts are **forbidden**. If every owned row already matches an observed completed pair, retry verifies and performs zero writes. Mixed state requires reconciliation first.

## Per-Row Mapping Form

| Logical Entity ID | Schema.Table & Key Tuple | Row Ownership | Reservation / Evidence ID | Expected Before State | Typed Values & Units | Constraints / Defaults | Producer Refs | Expected After-Row Fingerprint | Expected Affected Count | Rollback Action |
|---|---|---|---|---|---|---|---|---|---|---|
| `<id>` | `<table (pk)>` | `bundle-owned-new` / `existing-approved-reference` / `owned-update` | `<resId>` | `<absent / before-sha256>` | `<fields>` | `<defaults>` | `<blueprint ptr>` | `<after-sha256>` | `1` / `0` | `<reverse ordinal>` |

## Required Logical Tables (POC Order)

1. **`item_template`:** One approved existing reward item (`existing-approved-reference`, read-only). New items deferred.
2. **`creature_template`:** Template entry, display/model/name, level/faction/flags/health, loot link, script/AI binding. Declare `bundle-owned-new` vs `existing-approved-reference`.
3. **`gameobject`:** Reserved spawn key, map, template entry, W-frame XYZ, orientation/quaternion, initial state/respawn, unlock owner. One POC chest spawn.
4. **`creature`:** Reserved spawn key, template entry, owned map ref, W-frame XYZ, orientation encoding, respawn/movement mode. Require legal tile/chunk & support witness. One POC boss spawn.
5. **`creature_loot_template`:** Loot owner link, discriminator/group/ref keys, approved item entry, min/max counts, basis-point chance, condition model.
6. **`gameobject_loot_template` (conditional):** Only if chest is loot-backed; separate keys and rollback rules.
7. **`instance_template`:** Verified map key, parent/reset/persistence, script binding; match client `Map.dbc` entry.
8. **`quest_template`:** Absent in POC; mark blocked until full relation tables are verified.
