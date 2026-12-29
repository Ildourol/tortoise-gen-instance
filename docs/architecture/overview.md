# Architecture Overview

> **Phase status:** Design scaffold only (G0–G2). No application, compiler, editor, or runtime source code exists in this repository.

Project Headless Map Design defines a headless, deterministic, script- and agent-driven compiler that transforms a small declarative blueprint into verified client artifacts, server exports, diagnostics, a review PNG, and an optional external playtest dungeon plan.

## 1. System Boundary and Dependency Direction

```text
                        ┌───────────────────────────────────────┐
                        │     Explicit Immutable Inputs         │
                        │  blueprint (JSON/YAML)                │
                        │  target-profile (5875 / 7272 / fixt.) │
                        │  asset-catalog (metadata, locators)   │
                        │  id-allocation (scoped namespaces)    │
                        │  local-data/ (read-only client arch.) │
                        │  base manifest (edit-area only)       │
                        └───────────────────┬───────────────────┘
                                            │
                                            ▼
┌───────────────────────────────────────────────────────────────────────────────────┐
│                                 CLI Boundary (`hmd`)                              │
│  strict global/command parser ──► sole JSON envelope emitter (stdout/stderr)      │
│  no stdin prompts, no network, no ambient discovery, no install/apply/deploy      │
└───────────────────────────────────────────┬───────────────────────────────────────┘
                                            │
                                            ▼
┌───────────────────────────────────────────────────────────────────────────────────┐
│                                   Compiler Core                                   │
│  (independent of GUI, renderer/GL, game client, live DB, server core, & agent)    │
│                                                                                   │
│  ┌──────────────┐   ┌──────────────────┐   ┌────────────────┐   ┌──────────────┐  │
│  │ Normalize &  │──►│ Asset Metadata & │──►│ Geometry &     │──►│ Build Plan   │  │
│  │ Validate     │   │ Dependency Graph │   │ Coordinate     │   │ (`build-plan`│  │
│  │ (v1 schemas) │   │ (read-only prov.)│   │ Analysis       │   │  + SHA-256)  │  │
│  └──────────────┘   └──────────────────┘   └────────────────┘   └──────┬───────┘  │
└────────────────────────────────────────────────────────────────────────┼──────────┘
                                                                         │
                                                                         ▼
┌───────────────────────────────────────────────────────────────────────────────────┐
│                           Output Adapters (Isolated Stage)                        │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌─────────────────┐  │
│  │ Client     │ │ Preview    │ │ Server     │ │ Reports &  │ │ Playtest Plan   │  │
│  │ Formats    │ │ PNG (CPU   │ │ Export     │ │ Validation │ │ (`turtle-agent- │  │
│  │ ADT/WDT/   │ │ rasterizer,│ │ SQL pair + │ │ diagnostics│ │  plan` v1 JSON) │  │
│  │ WDL/DBC/   │ │ no GL/UI)  │ │ C++ module │ │ + manifest │ │                 │  │
│  │ MPQ        │ │            │ │ worksheet  │ │            │ │                 │  │
│  └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └────────┬────────┘  │
└────────┼──────────────┼──────────────┼──────────────┼─────────────────┼───────────┘
         └──────────────┴──────────────┴──────────────┴─────────────────┘
                                       │
                                       ▼
                        ┌───────────────────────────────────────┐
                        │    Staged Immutable Output Bundle     │
                        │  client/{loose,patch}/   preview/     │
                        │  server/{sql,module}/    reports/     │
                        │  playtest/dungeons/      manifest     │
                        └───────────────────┬───────────────────┘
                                            │ (read-only handoff after publish)
                    ┌───────────────────────┴───────────────────────┐
                    ▼                                               ▼
    ┌───────────────────────────────┐             ┌─────────────────────────────────┐
    │ Future Approved Operator (G5) │             │ External `turtle-agent` (G5)    │
    │ isolated client install /     │             │ separate subprocess, own lease, │
    │ DB apply / rollback / smoke   │             │ loopback authenticated JSON-RPC │
    └───────────────────────────────┘             └─────────────────────────────────┘
```

## 2. Strict Independence Guarantees

The **compiler core** must never depend on:

1. **GUI, viewport, or windowing frameworks** (no Electron, Qt, WinForms, browser, or editor session state).
2. **GPU or graphics contexts** (no OpenGL, Vulkan, Direct3D, or WebGPU; the review PNG uses deterministic CPU projection and rasterization).
3. **Live game client or running server** (all client files are read-only explicit snapshots; no game launch, packet connection, or memory inspection).
4. **Live database** (SQL forward/rollback deliverables are emitted offline from fingerprinted schemas and allocation ledgers; no MySQL/SQLite network connection from the compiler).
5. **External `turtle-agent` runtime** (the compiler emits the deterministic `turtle-agent-plan` JSON offline even when no agent binary is installed; RPC orchestration belongs strictly outside the core to a separately authorized G5 operator).

## 3. Core Data Categories

| Category | Role | Mutability | Contains Host Paths / Secrets? |
|---|---|---|---|
| **Blueprint model** | User/agent design intent (`create-map` world/instance or `edit-area`). | Input snapshot (immutable per run) | No |
| **Asset metadata** | `asset-catalog` entries linking symbolic IDs to logical archive paths or numeric DBC lookups, provenance, bounds, and collision status. | Input snapshot (immutable per run) | No (uses `sourceAlias`) |
| **Target capabilities** | `target-profile` declaring build, locale, format verification state, DBC layout IDs, archive precedence status, and server dialect/schema status. | Input snapshot (immutable per run) | No |
| **ID allocation ledger** | `id-allocation` scoping symbolic IDs to numeric IDs across core/table/type namespaces with ownership and provenance. | Input snapshot (immutable per run) | No |
| **Staged output bundle** | Content-addressed directory tree with verified artifacts, diagnostics, validation report, rollback pairs, and root `bundle-manifest.json`. | Write-once via atomic staging promotion | No |
| **External run artifacts** | `playtest-run-manifest`, `playtest-telemetry`, `playtest-feedback`, operator approvals, and private `settings.json`. | Outside the canonical bundle | Redacted aliases only (secrets remain private) |

## 4. Separation of Concerns Across Architecture Docs

- Generation modes & `build-plan`: [generation.md](generation.md)
- Chunk-level area edit ownership: [area-ownership.md](area-ownership.md)
- Pipeline stages & side effects: [pipeline.md](pipeline.md)
- Coordinate frames, transforms, and geometry: [coordinates.md](coordinates.md)
- Asset path normalization & dependency closure: [asset-resolution.md](asset-resolution.md)
- CLI transport, envelope, and exit codes: [cli-contract.md](cli-contract.md)
- Bundle layout, staging, and preview PNG: [artifact-bundle.md](artifact-bundle.md)
- Server SQL, rollback, module, and extractors: [server-export.md](server-export.md)
- Canonicalization and repeatability: [determinism.md](determinism.md)
- Relevant ADRs: [0001](../adr/0001-scaffold-boundary.md), [0002](../adr/0002-toolchain-and-adapters.md), [0004](../adr/0004-blueprint-and-coordinate-contract.md), [0008](../adr/0008-external-turtle-agent-playtest.md)
