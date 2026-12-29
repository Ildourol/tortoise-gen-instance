# Server Core Compatibility and Fingerprint Worksheet

> **Phase status:** Design scaffold only (G0–G2). **Zero server binaries, databases, or extractors have been inspected or connected to.** All Turtle core, schema, dialect, script-hook, and extractor facts remain **`unknown`** until authorized read-only evidence collection (G3–G5).

## 1. Reference Orientation (Distinct From Target Evidence)

- **VMaNGOS-oriented research:** Used as discovery leads for table names (`creature_template`, `creature`, `gameobject`, `creature_loot_template`, `item_template`, `quest_template`, `instance_template`), script hooks (`ScriptedAI`, `InstanceData`), and extractor names (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`).
- **CMaNGOS / MangosSuperUI / OathForge references:** Treated as **separate dialects**. Never infer Turtle's server schema from client build `7272`, and never substitute CMaNGOS, TrinityCore, AzerothCore, or SuperUI SQL schemas for an observed target fingerprint.

## 2. Normative Server Fingerprint & Allocation Worksheet

Complete **one worksheet per isolated `(core, DB, profile)` combination**. Mark every section independently with `unknown | source-inspected | observed | mismatch | not-required`, an `evidenceId`, `owner`, and verification date (stored **outside** reproducible bundle payloads). This table is mirrored as a fillable form in `templates/export/bundle-review.md` and linked from `templates/export/server-forward-sql.md`, `templates/export/server-rollback-sql.md`, `templates/export/instance-module.md`, and `docs/runbooks/future-server-smoke.md`.

| Worksheet Section | Required Fillable Fields & Evidence | Current Status |
|---|---|---|
| **1. Identity and runtime** | Worksheet ID, `targetProfileId`, client build/locale, effective archive fingerprint; core lineage, full commit/revision, branch/release, local patch-set digest, binary paths & SHA-256, build config/compiler/dependency versions, enabled script & navigation options, isolated environment alias, proof deployed binary matches reviewed source | `unknown` |
| **2. Database and schema revision** | DB engine, major/minor, SQL dialect, isolated world DB alias, schema/distribution revision, version marker names/values, migration lineage/baseline digest; exact table & column names (or absent status), types, keys/uniques, defaults/nullability, engines, collation, implicit behaviors, triggers, references; transaction isolation, lock/maintenance window, actual engine rollback behavior | `unknown` |
| **3. Extractor binary inventory** | Slot rows for **`ad`**, **`vmap_extractor`**, **`vmap_assembler`**, **`mmap_generator`**. Per row: exact discovered executable name/case, SHA-256, source revision/build, options contract & banner, expected input archive order, output magic/versions, dependency chain, supported map selection, axis/file naming, and proof server binary consumes output | `unknown` |
| **4. Script entry points** | Script system/loader, registry & build linkage, base types, exact factory/registration symbols, method signatures & return/error rules; `ScriptedAI` & `InstanceData` (or equivalents) lifecycle hooks, binding columns/keys, persistence/state policy; single authority for boss, chest, and instance side effects | `unknown` |
| **5. AiPlayerbot integration** | Presence, revision, core compatibility, compiled/runtime activation, pathfinding backend, feature flags, movement/body assumptions, bot/player roles, leash/routing rules, dynamic obstacle handling, maps/VMAP/MMAP dependency, route/collision evidence (manual traversal never proves bot behavior) | `unknown` |
| **6. Allocation ledger** | Per namespace: scope/core/DB/profile, table/key, integer domain (signedness/width), reserved/excluded IDs, owner-approved disjoint start/end candidates, conflict digest, relevant DBC refs, next monotonic reservation authority. Keep `proposed`, `synthetic`, `reserved`, and `existing-approved` strictly distinct | `unknown` (synthetic fixtures only) |
| **7. Fingerprint and refusal** | Versioned canonical UTF-8 schema descriptor fingerprint → **`serverSchemaSha256`** (for SQL pair binding) plus separately versioned full server fingerprint (core/runtime/extractors/scripts/navigation/profile). Exclude credentials, hostnames, raw SQL dumps, and run-varying observations. Any mismatch blocks release/use — **never silently reselect a dialect** | `unknown` |

## 3. AiPlayerbot Corridor & Navmesh Assumptions

- Corridor clearance formula (see [coordinates.md](../architecture/coordinates.md)):
  `requiredWidth = max(blueprint.minimumClearanceYards, 2*actorRadius + 2*wallMargin, formationWidth + 2*wallMargin)`
- Actor radius, margins, movement parameters, and navmesh erosion must come from the verified target profile (or explicitly labeled synthetic policy).
- For the pinned `turtle-agent` reference, navmesh notes describe **mmap version 6, Detour version 7, 64-bit polyrefs** — verify against the exact target core's `mmap_generator` output before use.

## 4. Mandatory Refusal Conditions

- Missing or mismatched `serverSchemaSha256` on a SQL forward/rollback pair → refuse apply (`SERVER_SCHEMA_MISMATCH`).
- Unresolved extractor binary/version or missing maps/VMAP/MMAP dependency → block navigation & bot checks.
- Missing script hook equivalent for `InstanceData` / `ScriptedAI` → block dependent encounter/chest behavior.
- Unresolved ID reservation or overlapping inclusive interval → block forward SQL export.
- Any attempt to target a public or shared production realm → immediate stop (G5 allows isolated test servers only).

## 5. Cross-References

- Offline server export & rollback pairing: [server-export.md](../architecture/server-export.md)
- Server dialect ADR: [ADR 0006](../adr/0006-server-dialects-and-rollback.md)
- Scoped ID allocation ADR: [ADR 0009](../adr/0009-scoped-id-allocation.md)
- External `turtle-agent` playtest ADR: [ADR 0008](../adr/0008-external-turtle-agent-playtest.md)
