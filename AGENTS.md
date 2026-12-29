# AGENTS.md — Operational Guards, Gates, and Routing

> **Mandatory preflight:** Every agent, coordinator, and reviewer working in this repository MUST read and obey the path guards, phase boundary, and gate stops below before inspecting or writing any file.

## 1. Hard Path Guards and Protected Boundaries

- **Sole writable root:** `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`
- **Isolated local test environment exceptions (backups/rollback tracking required):** Beyond the workspace root, agents may operate on the following isolated local targets only (with backups and rollback tracking recorded before overwriting any existing client, server, or DB state):
  1. Copy tested custom patch MPQs into the isolated test client folder: `C:\Users\Admin\Documents\wow clients\tw11817979\Data\`
  2. Run compiled vMaNGOS single-map extractors (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`) against `C:\Users\Admin\Documents\wow clients\tw11817979\` into the isolated test server data directory explicitly provided by the project owner.
  3. Apply paired forward SQL migrations (keeping the matching rollback SQL and a backup) to the isolated local test server database only.
  4. Update the isolated local test server repack data directories (`dbc/`, `maps/`, `vmaps/`, `mmaps/`) when the project owner explicitly provides its path.
- **Protected sibling workspace (EXCLUDED unless explicitly authorized):** **Do not touch `C:\Users\Admin\AntigravityProfiles\Projects Twow`** — do not read its files, probe its services, follow symlinks/junctions into it, or point any tool/task at it — unless the project owner explicitly says otherwise.
- **Read-only reference tree:** `references/` (all 16 Git checkouts, their Git metadata, and `references/clone-manifest.json`) is strictly read-only. Never clone, fetch, reset, checkout, install dependencies, configure, build, launch, or commit inside `references/`. Use `git --no-optional-locks` for read-only inspection.
- **Read-only prompt drafts:** `docs/prompts/` is strictly read-only. Preserve existing prompt files verbatim.
- **Redirect guard:** Resolve workspace-relative write paths and their existing parent chains before writing. Stop immediately if any symlink, junction, or redirection crosses the root boundary.

## 2. Autonomous Development & Isolated Local Test Scope

- **Autonomous `hmd` development:** Agents may freely edit, build, test, and run the `hmd` application, its tooling/scripts, schemas, docs, and generated outputs inside this workspace.
- **Permitted isolated local test operations (backups/rollback tracking required before overwriting):**
  1. Copy tested custom patch MPQs into `C:\Users\Admin\Documents\wow clients\tw11817979\Data\`.
  2. Run compiled vMaNGOS extractors (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`) for single maps against `C:\Users\Admin\Documents\wow clients\tw11817979\` into the isolated test server data directory.
  3. Apply paired forward SQL migrations (keeping the matching rollback SQL and a backup) to the isolated local test server database only.
  4. Update isolated local test server repack files (`dbc/`, `maps/`, `vmaps/`, `mmaps/`) when the project owner explicitly provides its path.
  5. **Post-repack test cleanup:** Once all required files are copied into the isolated local test server repack and verified non-empty, delete the test files/artifacts (confirming scope with the project owner before deleting anything under the repository's `tests/` suite versus temporary test artifacts such as `artifacts/*-test/`).
- **Safety guards (always enforced):**
  - Never touch public or production realms.
  - Keep `references/` and `docs/prompts/` strictly read-only.
  - Create backups and record rollback tracking before overwriting any client, server, or DB state.
  - Keep `C:\Users\Admin\AntigravityProfiles\Projects Twow` excluded unless the project owner explicitly says otherwise.
  - Do not commit extracted game assets or real credentials/tokens to this repository.
- **No vendoring or unapproved licensing:** Do not assign a project license, vendor upstream source/definitions/binaries, or bind the project to a runtime toolchain. Keep compatibility, adoption, and release decisions provisional until their gate evidence exists.

## 3. Project Gates (G0–G6)

This stage can complete at **G2**. Gates **G3–G6** are future records requiring explicit owner approval with bounded scope.

| Gate | Authority and required evidence | Stop condition |
|---|---|---|
| **G0 · Scope and path preflight** | Coordinator captures approved root, write allowlist, resolved paths and parent chain, baseline of workspace files and 16 reference identities (`references/clone-manifest.json` SHA-256), owner roles, and no-source/no-live scope. | Refuse paths outside root, protected sibling access, `references/` writes, or unresolved redirects. |
| **G1 · Design and provenance** | Coordinator and affected specialists confirm pinned source evidence per claim, ADR states, schema ownership, synthetic data policy, and reuse dispositions. Auditor reviews reference/adapter separation. | Block unsupported claims, incompatible grants, undefined interfaces, or conflicting writers. Record explicit unknowns. |
| **G2 · Scaffold acceptance** | Build/CI Steward and QA reviewer verify tool versions, owned links/documents, schemas, fixtures, CI outcomes, scoped changes, and handoffs. Coordinator accepts the scaffold. | Missing, misrouted, or failed required file/check. Optional blocked or future-only checks must carry concrete status and owner. |
| **G3 · Future isolated edits** | Project owner authorizes exact client/server edit locations, artifacts, scope, reserved IDs, reviewed rollback pairs, and change window in an approved isolated environment. | Past-scope edits, missing ownership/restore evidence, fingerprint drift, or unresolved ID conflicts. |
| **G4 · Future build, standalone tools, and offline verification** | Project owner authorizes exact isolated build/readback inputs, licenses, tool/binary digests, code revision, and outputs (including standalone agent provenance/platform if used). | Fingerprint, license, artifact integrity, or capability mismatch. Authorizes no server connection. |
| **G5 · Future isolated DB, server, and attached playtest** | Environment owner authorizes target test realm/core/DB, accounts, run modes, tests, mutations, allowed endpoints, and rollback checkpoints. Client smoke, server smoke, and attached playtest each carry separate scope and recovery ownership. | Public/shared production realm, uncertain ownership, mismatch, expired evidence, unauthorized endpoint, unknown attachment, or unverified route. |
| **G6 · Future release review** | Project owner and reviewers sign artifact/evidence checklist for the exact bundle digest and tier, approval IDs, QA, rollback, and provenance. | Any required missing, failed, blocked, or mismatched evidence blocks the release claim. |

## 4. Exclusive Package Ownership Routing (WP1–WP8 · 213 Paths)

Eight disjoint work packages own the complete 213-path Phase 1 inventory (letters A–H are aliases for WP1–WP8). Writers may touch **only** their assigned exclusive leaf paths. No nested delegation, no extra coordination/transcript/temp files, and no cross-package edits. Return fixes to the sole owner; reviewers report findings via messages only.

| Package | Alias | Role owner | Count | Owned path areas |
|---|---|---|---:|---|
| **WP1** | A | Coordinator (`lead.md`) / Governance (`governance.md`) | 11 | `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`, `docs/index.md`, `docs/project/{scope,milestones,glossary,open-questions,risk-register}.md` |
| **WP2** | B | Reference Auditor (`reference-auditor.md`) / Format-Client & License Auditors | 18 | `docs/references/{README,capability-matrix,headless-writers,licensing-and-reuse}.md`, `docs/references/audits/{salmiak,salmiak-celguar,noggit-cinder,MangosSuperUI,vale,stonegiant,warcraft-rs,Warcraft.NET,DBCD,WoWDBDefs,wow_dbc,warcraft_cli,wow-alchemy,WoW-Map-Asset-Parser}.md` |
| **WP3** | C | Architect (`architect.md`) / Format-Client & Server Specialists | 24 | `docs/architecture/{generation,area-ownership,overview,pipeline,coordinates,asset-resolution,cli-contract,artifact-bundle,server-export,determinism}.md`, `docs/compatibility/{client-matrix,format-matrix,dbc-layouts,server-cores}.md`, `docs/adr/{README,0001..0009-*.md}` |
| **WP4** | D | Blueprint/Schema Architect (`blueprint-schema-architect.md`) / Contract Author | 47 | `schemas/{README.md,v1/*.schema.json}` (10 owned), `examples/{README.md,blueprints/*,contracts/*}`, `blueprints/*`, `fixtures/{README.md,generation.cases.json,cli.cases.json,cli-failure.example.json,cli-projection.example.json}`, `tests/fixtures/{README.md,invalid/*,semantic/*,cases.json}` |
| **WP5** | E | Build/CI Steward (`build-steward.md`) | 32 | `.editorconfig`, `.gitattributes`, `.gitignore`, `.github/workflows/scaffold-validation.yml`, `scripts/*`, `eng/*`, `src/**/README.md`, `artifacts/README.md`, `local-data/README.md` |
| **WP6** | F | QA Reviewer (`qa-reviewer.md`) | 18 | `docs/runbooks/{scaffold-validation,local-input-preflight,future-client-smoke,future-server-smoke,future-rollback}.md`, `docs/checklists/*`, `docs/qa/*`, `tests/{README,contract/README,compatibility/README,golden/README,smoke/README}.md` |
| **WP7** | G | Workflow Author (`workflow-author.md`) / Server-SQL Specialist | 42 | `docs/references/audits/OathForge.md`, `agents/{README.md,roles/* (12),workflows/* (3)}`, `templates/{README.md,planning/*,content/*,export/*,review/* (except playtest-result.md)}`, `fixtures/porting.cases.json`, `ports/oathforge-1.12/*` |
| **WP8** | H | Playtest Runner (`playtest-runner.md`) | 21 | `docs/playtest/*`, `docs/references/audits/turtle-agent.md`, `docs/runbooks/future-attached-playtest.md`, `agents/roles/playtest-runner.md`, `schemas/v1/{turtle-agent-plan,attached-runner-config,playtest-run-manifest,playtest-telemetry,playtest-feedback}.schema.json`, `examples/playtest/*`, `templates/review/playtest-result.md`, `playtest/*` |

Total: **11 + 18 + 24 + 47 + 32 + 18 + 42 + 21 = 213** unique paths.

### Cross-Package Coordination Order

- **WP2** collects WP7 (`OathForge`) and WP8 (`turtle-agent`) audit links into synthesis docs.
- **WP3** sends transform and role identifiers to WP4 and WP8.
- **WP8** freezes `examples/playtest/minimal-flat.json` bytes and sends SHA-256 and byte count to WP4.
- **WP7** sends port case IDs (`fixtures/porting.cases.json`) to WP4.
- **WP4** sends final cases to WP5 and WP6.
- **WP1** integrates navigation links and third-party notices.
- **WP6** records final integrated validation results only after all inputs settle.

## 5. Retry, Rollback, and Safety Rules

- **No blind retries on mutation:** On ambiguous or partial outcomes in future gates, hold downstream stages and reconcile observed state before retrying.
- **Immutable bundles:** A published bundle's manifest digest never changes. Corrections require a new blueprint, plan, bundle digest, and fresh run.
- **Paired rollback:** Every forward SQL change requires a matching reverse-ordered rollback pair bound by `pairId`, `serverSchemaSha256`, and `ownershipRef`. See [docs/runbooks/future-rollback.md](docs/runbooks/future-rollback.md).
- **External playtest isolation:** `turtle-agent` (`AGPL-3.0-or-later`) runs only as a future separately installed external subprocess via literal `127.0.0.1` loopback and its own slot CLI authentication. Never store real credentials or tokens in project files.
- **Recovery ownership:** Track `REC-01`–`REC-06` and `PT-REC-01`–`PT-REC-06` in [docs/qa/validation-matrix.md](docs/qa/validation-matrix.md). A passed teardown does not prove DB rollback.

## 6. Tooling, Validation, and Reporting Expectations

- Use stock validation commands `V1–V7` from [docs/runbooks/scaffold-validation.md](docs/runbooks/scaffold-validation.md) and [eng/validation/README.md](eng/validation/README.md).
- Report blocked tools honestly with exact command, exit code, and reason; never claim an unrun check passed.
- Do not initialize Git in the workspace root or in any reference checkout.
- Keep handoffs concise and structured per [CONTRIBUTING.md](CONTRIBUTING.md) and `templates/planning/handoff.md`.
- Every handoff MUST report: exact assigned paths written, citations/full commit IDs for observed claims, commands executed with exit codes, cross-package impacts, unresolved items, and confirmation that `references/`, `docs/prompts/`, and `Projects Twow` were untouched.

## 7. Quick Links

- Navigation hub: [docs/index.md](docs/index.md)
- Contributing & handoff: [CONTRIBUTING.md](CONTRIBUTING.md)
- Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Scope & POC: [docs/project/scope.md](docs/project/scope.md)
- Milestones & gates: [docs/project/milestones.md](docs/project/milestones.md)
- Risk register: [docs/project/risk-register.md](docs/project/risk-register.md)
- Open questions: [docs/project/open-questions.md](docs/project/open-questions.md)
