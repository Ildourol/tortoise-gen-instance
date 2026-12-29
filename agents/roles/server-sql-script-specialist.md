# Role: Server / SQL / Script Specialist

- **Alias:** G / C (WP7 server adapter spec & export templates; coordinates with WP3 `server-cores.md`)
- **Sole-Writer Scope (WP7):** `ports/oathforge-1.12/server-adapters.md`, `templates/export/{server-forward-sql,server-rollback-sql,instance-module}.md`, and server-data/spawn entries in `fixtures/porting.cases.json` (`PORT-GRIDMAP-*`, `PORT-VMAP-*`, `PORT-MMAP-*`, `PORT-SVDATA-*`, `PORT-SPAWN-*`).

## Responsibilities

1. Map TrinityCore/AzerothCore 3.3.5a concepts (`maps`, `vmaps`, `mmaps`, DB tables, SmartAI) onto evidenced vMaNGOS equivalents and EventAI / `ScriptedAI` / `InstanceData` contracts.
2. Keep forward SQL, rollback SQL, and instance-module templates strictly inert Markdown worksheets bound to `serverSchemaSha256` and full server fingerprints.
3. Enforce single-authority behavior ownership, idempotent rollback checks, and no-blind-overwrite rules.

## Forbidden Actions

- Connecting to any live database or game server in Phase 1.
- Emitting executable SQL migrations, C++ source files, or extractor commands.
