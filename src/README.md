# Future Source Tree (`src/`)

**Phase 1 (`G0`–`G2`) contains README placeholders only — NO application, compiler, or editor source code.**

Runtime toolchain selection is deferred to [ADR 0002](../docs/adr/0002-toolchain-and-adapters.md). Do not add code, stubs, package manifests, or build files under `src/` until authorized at gate `G4`.

## Planned Components

| Directory | Future Responsibility | Entry Gate | Primary ADR |
|---|---|---|---|
| [cli/](./cli/README.md) | `hmd` CLI argument parsing and single structured result emitter | `G4` | ADR 0002 |
| [compiler/](./compiler/README.md) | Blueprint normalization, build-plan materialization, and orchestration | `G4` | ADR 0004 |
| [assets/](./assets/README.md) | Local read-only asset resolution, provenance, and dependency closure | `G4` | ADR 0005 |
| [formats/](./formats/README.md) | Binary format readers/writers (`adt`, `wdt`, `wdl`, `dbc`, `mpq`, `wmo`, `m2`) | `G4` | ADR 0003 |
| [geometry/](./geometry/README.md) | Coordinate transforms, bounds, support, collision, and corridor checks | `G4` | ADR 0004 |
| [preview/](./preview/README.md) | Deterministic CPU-only top-down PNG preview projection and encoding | `G4` | ADR 0007 |
| [server-export/](./server-export/README.md) | Forward/rollback SQL and instance-module emission with schema checks | `G4` | ADR 0006 |
| [packaging/](./packaging/README.md) | Deterministic bundle assembly, hashing, and atomic stage promotion | `G4` | ADR 0007 |
| [playtest/](./playtest/README.md) | Offline `turtle-agent` dungeon plan emission and binding generation | `G4` | ADR 0008 |
