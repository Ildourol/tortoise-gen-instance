# Documentation Index — Project Headless Map Design

Central navigation entry point for the **Phase 1 (`G0–G2`) supporting scaffold**. All documents below are organized by work area (WP1–WP8, 213 paths total). **No application, compiler, editor, SQL migration, C++ module, or runtime runner code exists in this phase.**

> Start with [README.md](../README.md) and [AGENTS.md](../AGENTS.md) for path guards, phase boundaries, and gate stops (`G0–G6`).

---

## 1. Governance & Project Planning (WP1)

- [README.md](../README.md) — project goal, status, input/output boundary, and validation entry point.
- [AGENTS.md](../AGENTS.md) — hard path guards, G0–G6 gate table, WP1–WP8 ownership routing (213 paths), retry/rollback rules.
- [CONTRIBUTING.md](../CONTRIBUTING.md) — ownership leases, evidence citation format, change review, checks, and handoff rules.
- [CHANGELOG.md](../CHANGELOG.md) — Phase 1 unreleased scaffold log.
- [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) — inspection-only provenance for all 16 pinned read-only reference repositories.
- [project/scope.md](project/scope.md) — supported output classes (1–5), non-goals, and smallest POC.
- [project/milestones.md](project/milestones.md) — staged milestones and verifiable exit evidence.
- [project/glossary.md](project/glossary.md) — canonical terminology definitions.
- [project/open-questions.md](project/open-questions.md) — unresolved decisions with owner role, confidence, gate, and evidence needed.
- [project/risk-register.md](project/risk-register.md) — project risk register with mitigations, recovery owners, and gate links.

## 2. Reference Audits & Synthesis (WP2 + WP7/WP8 Audits)

- [references/README.md](references/README.md) — read-only reference tree overview and audit structure.
- [references/capability-matrix.md](references/capability-matrix.md) — repo/component × profile × operation matrix.
- [references/headless-writers.md](references/headless-writers.md) — headless writer separation audit (`data-only`, `headless-io`, `no-window-with-graphics`, `ui-or-session-bound`).
- [references/licensing-and-reuse.md](references/licensing-and-reuse.md) — component reuse register and license dispositions.
- Individual audits (16 pinned checkouts):
  - Map editors & UI: [salmiak](references/audits/salmiak.md), [salmiak-celguar](references/audits/salmiak-celguar.md), [noggit-cinder](references/audits/noggit-cinder.md), [MangosSuperUI](references/audits/MangosSuperUI.md), [vale](references/audits/vale.md), [stonegiant](references/audits/stonegiant.md)
  - Format/DBC libraries: [warcraft-rs](references/audits/warcraft-rs.md), [Warcraft.NET](references/audits/Warcraft.NET.md), [DBCD](references/audits/DBCD.md), [WoWDBDefs](references/audits/WoWDBDefs.md), [wow_dbc](references/audits/wow_dbc.md)
  - CLI, asset parser & ports: [warcraft_cli](references/audits/warcraft_cli.md), [wow-alchemy](references/audits/wow-alchemy.md), [WoW-Map-Asset-Parser](references/audits/WoW-Map-Asset-Parser.md), [OathForge (WP7)](references/audits/OathForge.md), [turtle-agent (WP8)](references/audits/turtle-agent.md)

## 3. Architecture, Compatibility & ADRs (WP3)

### Architecture
- [architecture/overview.md](architecture/overview.md) — system boundaries and dependency direction.
- [architecture/generation.md](architecture/generation.md) — agent-first generation modes (`create-map`, `edit-area`, instance).
- [architecture/area-ownership.md](architecture/area-ownership.md) — bounded region and chunk ownership rules.
- [architecture/pipeline.md](architecture/pipeline.md) — stage-by-stage pipeline, dry run, and failure isolation.
- [architecture/coordinates.md](architecture/coordinates.md) — `L`/`W`/`P` frames, ADT/MCNK grids, PNG projection, and worked `COORD-01`–`COORD-06` cases.
- [architecture/asset-resolution.md](architecture/asset-resolution.md) — symbolic IDs, archive normalization, precedence, and provenance.
- [architecture/cli-contract.md](architecture/cli-contract.md) — future `hmd` CLI protocol, envelope, exits `0–6`, and projections.
- [architecture/artifact-bundle.md](architecture/artifact-bundle.md) — bundle layout, manifest rules, staging/promotion, and preview PNG compositing.
- [architecture/server-export.md](architecture/server-export.md) — logical server entity mapping, paired SQL/rollback, extraction, and ID allocation.
- [architecture/determinism.md](architecture/determinism.md) — canonical ordering, numeric normalization, digests, and repeatability.

### Compatibility
- [compatibility/client-matrix.md](compatibility/client-matrix.md) — `vanilla-5875` vs `turtle-7272` vs synthetic `fixture-turtle-7272`.
- [compatibility/format-matrix.md](compatibility/format-matrix.md) — `ADT-01/02`, `WATER-01`, `WDT-01`, `WDL-01`, `WMO-01`, `M2-01/02`, `BLP-01`, `DBC-01`, `MPQ-01/02`, and `SPEC-*` capture plan.
- [compatibility/dbc-layouts.md](compatibility/dbc-layouts.md) — table-level WDBC layout evidence and unknowns.
- [compatibility/server-cores.md](compatibility/server-cores.md) — VMaNGOS-oriented target research, server fingerprint worksheet, and AiPlayerbot assumptions.

### Architecture Decision Records (ADRs)
- [adr/README.md](adr/README.md) — ADR index and lifecycle status.
- [adr/0001-scaffold-boundary.md](adr/0001-scaffold-boundary.md)
- [adr/0002-toolchain-and-adapters.md](adr/0002-toolchain-and-adapters.md)
- [adr/0003-client-profiles-and-formats.md](adr/0003-client-profiles-and-formats.md)
- [adr/0004-blueprint-and-coordinate-contract.md](adr/0004-blueprint-and-coordinate-contract.md)
- [adr/0005-asset-provenance-and-patch-policy.md](adr/0005-asset-provenance-and-patch-policy.md)
- [adr/0006-server-dialects-and-rollback.md](adr/0006-server-dialects-and-rollback.md)
- [adr/0007-deterministic-bundles-and-validation.md](adr/0007-deterministic-bundles-and-validation.md)
- [adr/0008-external-turtle-agent-playtest.md](adr/0008-external-turtle-agent-playtest.md)
- [adr/0009-scoped-id-allocation.md](adr/0009-scoped-id-allocation.md)

## 4. Attached External Playtest (WP8)

- [playtest/overview.md](playtest/overview.md) — external `turtle-agent` architecture and ownership boundary.
- [playtest/plan-mapping.md](playtest/plan-mapping.md) — blueprint-to-`turtle-agent-plan` (`version: 1`) field mapping.
- [playtest/rpc-lifecycle.md](playtest/rpc-lifecycle.md) — preflight, attach, walk, fight, monitor, and teardown lifecycle.
- [playtest/telemetry-and-feedback.md](playtest/telemetry-and-feedback.md) — telemetry contract, redaction, and the 5 feedback diagnostic codes.
- [../playtest/README.md](../playtest/README.md) — plan vs private runtime storage.
- [../playtest/slot-policy.md](../playtest/slot-policy.md) — isolated slot and loopback policy.
- [../playtest/observation-matrix.md](../playtest/observation-matrix.md) — `PT-01`–`PT-07` and `PT-REC-01`–`PT-REC-06` observation-to-proof matrix.

## 5. Runbooks, Checklists & QA (WP6 + WP8)

### Runbooks
- [runbooks/scaffold-validation.md](runbooks/scaffold-validation.md) — runnable now (`V1–V7`).
- [runbooks/local-input-preflight.md](runbooks/local-input-preflight.md) — future operator input capture.
- [runbooks/future-client-smoke.md](runbooks/future-client-smoke.md) — future isolated client smoke (`G3–G5`).
- [runbooks/future-server-smoke.md](runbooks/future-server-smoke.md) — future isolated server smoke & extraction (`G3–G5`).
- [runbooks/future-rollback.md](runbooks/future-rollback.md) — future paired rollback and recovery playbook.
- [runbooks/future-attached-playtest.md](runbooks/future-attached-playtest.md) — future external `turtle-agent` runbook (`G5`, WP8).

### Checklists
- [checklists/scaffold-acceptance.md](checklists/scaffold-acceptance.md) — **G2** acceptance checklist.
- [checklists/design-review.md](checklists/design-review.md) — **G1** design review checklist.
- [checklists/future-poc.md](checklists/future-poc.md) — future POC gate checklist (`POC-01`–`POC-10`).
- [checklists/future-release.md](checklists/future-release.md) — future **G6** release review checklist.

### QA Specifications
- [qa/validation-matrix.md](qa/validation-matrix.md) — `SC-01`–`SC-05`, `POC-01`–`POC-10`, `REC-01`–`REC-06`, `PT-01`–`PT-07`, `PT-REC-01`–`PT-REC-06`.
- [qa/fixture-policy.md](qa/fixture-policy.md) — schema examples vs synthetic negatives vs future gated captures.
- [qa/evidence-format.md](qa/evidence-format.md) — required fields for recording check evidence.
- [qa/poc-evidence.md](qa/poc-evidence.md) — POC acceptance evidence specification.

## 6. Contracts, Blueprints, Fixtures & Ports (WP4, WP7, WP8)

- **Schemas (15 Draft 2020-12):** [../schemas/README.md](../schemas/README.md) — 10 core (`blueprint`, `target-profile`, `asset-catalog`, `id-allocation`, `diagnostics`, `bundle-manifest`, `validation-report`, `reference-audit`, `cli-envelope`, `build-plan`) + 5 playtest (`turtle-agent-plan`, `attached-runner-config`, `playtest-run-manifest`, `playtest-telemetry`, `playtest-feedback`).
- **Examples:** [../examples/README.md](../examples/README.md) — `minimal-flat.{json,yaml}`, contract examples, and `examples/playtest/*`.
- **Standalone Blueprint Examples:** [../blueprints/README.md](../blueprints/README.md) — `world`, `area`, and `instance`.
- **Case Catalogs & Negative Fixtures:** [../fixtures/README.md](../fixtures/README.md) (`generation`, `cli`, `porting`) and [../tests/fixtures/README.md](../tests/fixtures/README.md) (`invalid/*`, `semantic/*`, `cases.json`).
- **OathForge 1.12 Port Analysis (WP7):** [../ports/oathforge-1.12/README.md](../ports/oathforge-1.12/README.md) (`module-matrix`, `format-deltas`, `server-adapters`, `synthetic-checks`).

## 7. Agents, Templates & Build Scaffolding (WP5, WP6, WP7)

- **Portable Agent Roles & Workflows (WP7/WP8):** [../agents/README.md](../agents/README.md) — 13 roles (`agents/roles/*.md`) and 3 workflows (`parallel-scaffold`, `evidence-review`, `handoff`).
- **Fillable Templates (WP7/WP8):** [../templates/README.md](../templates/README.md) — `planning/`, `content/`, `export/`, `review/` (including `playtest-result.md` from WP8).
- **Build & CI Scaffold (WP5):** [../eng/README.md](../eng/README.md), [../eng/toolchain.md](../eng/toolchain.md), [../eng/validation/README.md](../eng/validation/README.md), [../scripts/README.md](../scripts/README.md), [../scripts/validator-contracts.md](../scripts/validator-contracts.md), and `.github/workflows/scaffold-validation.yml`.
- **Future Source, Test & Runtime Placeholders (WP5/WP6):** [../src/README.md](../src/README.md), [../tests/README.md](../tests/README.md), [../artifacts/README.md](../artifacts/README.md), [../local-data/README.md](../local-data/README.md).
- **Prompt History (Read-Only):** `docs/prompts/`.
