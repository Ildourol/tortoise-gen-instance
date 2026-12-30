# Changelog

All notable changes to this workspace are documented in this file.

## [Unreleased] — V4.2 Autonomous Development, Multimodal & Governance Alignment

### Added
- **Wave 2-A Governance, Ledger, Templates, Workflows, and Roles:**
  - Conditional authorization register at [docs/project/v42-authorization-register.md](docs/project/v42-authorization-register.md) (`AUTH-01`–`AUTH-08`, all `PENDING`).
  - Persistent work ledger at [docs/project/v42-checkpoint-ledger.md](docs/project/v42-checkpoint-ledger.md) tracking Wave 1 baseline, Wave 2 active packages, `tools/external/turtle-agent` working clone (`b52ca58c297e00ecfc3ca741b9412360f5195e7d`), and Windows host toolchain gaps.
  - Client profile reconciliation at [docs/project/v42-client-profiles.md](docs/project/v42-client-profiles.md) covering `vanilla-5875`, `turtle-7272`, `fixture-turtle-7272`, and the `tw11817979` path (`OQ-17`).
  - New ADR [docs/adr/0010-v42-multimodal-and-managed-backends.md](docs/adr/0010-v42-multimodal-and-managed-backends.md) covering multimodal pipeline, reconstruction modes, encounter/patrol graphs, and optional managed `turtle-agent` subprocess isolation.
  - Fillable templates: `templates/planning/authorization-register.md`, `templates/content/reference-manifest.md`, `templates/review/fidelity-report.md`.
  - Workflows and roles: `agents/workflows/multimodal-reconstruction.md`, `agents/workflows/isolated-test-deploy.md`, `agents/roles/multimodal-analyst.md`, `agents/roles/reconstruction-specialist.md`.
- **Risk & Open Question Updates:** Added `RSK-18`–`RSK-21` (multimodal evidence fabrication, fidelity overclaiming, Windows `turtle-agent` blocker, prompt injection in media/transcripts) and `OQ-17`–`OQ-19`.

### Changed
- Updated `AGENTS.md`, `CONTRIBUTING.md`, `THIRD_PARTY_NOTICES.md`, `docs/adr/README.md`, `docs/adr/0001-scaffold-boundary.md`, `docs/adr/0002-toolchain-and-adapters.md`, `docs/project/scope.md`, and `docs/project/milestones.md` to reflect V4.2 autonomous internal development and the implemented `hmd` v0.1.0 baseline while preserving Phase 1 history verbatim.
- Archived the Phase 1 WP1–WP8 213-path table in `AGENTS.md` and added the active V4.2 module ownership routing table.

## [0.1.0] — Implemented `hmd` Baseline (Wave 1 Verified)

### Added
- Implemented `hmd` v0.1.0 under `src/` and `tests/` using Node.js `26.14.0`, npm `11.21.3`, TypeScript `5.9.3`, and `ajv` `8.17.1` (`MIT`).
- Baseline `npm run verify` passed **206/206 tests across 42 suites**.
- Created separate project-local working clone of `turtle-agent` at `tools/external/turtle-agent` (detached HEAD `b52ca58c297e00ecfc3ca741b9412360f5195e7d`, origin `https://gitlab.com/tortoisebots/turtle-agent.git`; `references/turtle-agent` untouched).

### Known Host Blockers
- Windows host lacks `go`, `cargo`, `rustc`, `dotnet`, `ffmpeg`, `ffprobe`, `cl`, `gcc`, and `WSL2`.
- Upstream `turtle-agent` contains unguarded Unix syscalls (`syscall.Kill`, `syscall.Flock`, `Setsid`, `Setpgid`) and Linux-only slot stubs (`slot_other.go`).

## [Phase 1 Scaffold] — `G0–G2` Design-Only Baseline (Historical)

### Added
- Governance and navigation suite (**WP1**): extended `README.md`, added `AGENTS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`, `docs/index.md`, and `docs/project/{scope,milestones,glossary,open-questions,risk-register}.md`.
- Planned 213-path disjoint supporting scaffold (**WP1–WP8**) covering:
  - Read-only audits of all 16 pinned reference repositories, headless writer synthesis, capability matrix, and component licensing register (**WP2**, with `OathForge` in **WP7** and `turtle-agent` in **WP8**).
  - Architecture specs (generation, area ownership, pipeline, coordinates, asset resolution, CLI wire protocol, artifact bundle, server export, determinism), client/format/DBC/server compatibility matrices, and ADRs `0001–0009` (**WP3**).
  - 15 Draft 2020-12 JSON Schemas (10 core in **WP4**, 5 playtest in **WP8**), synthetic blueprints (`world`, `area`, `instance`), canonical `minimal-flat` JSON/YAML pair, contract examples, CLI/generation/porting case catalogs, and 13 targeted structural/semantic negative fixtures.
  - Inert build/CI scaffolding (`.editorconfig`, `.gitattributes`, `.gitignore`, `.github/workflows/scaffold-validation.yml`, `eng/`, `scripts/`, README-only `src/` tree, `artifacts/`, `local-data/`) (**WP5**).
  - QA validation matrix (`SC-01`–`SC-05`, `POC-01`–`POC-10`, `REC-01`–`REC-06`, `PT-01`–`PT-07`, `PT-REC-01`–`PT-REC-06`), fixture policy, evidence format, runbooks, checklists, and `tests/` tier READMEs (**WP6**).
  - Portable agent role definitions (`agents/roles/`), workflows, fillable Markdown templates (planning, content, export, review), `fixtures/porting.cases.json`, and `ports/oathforge-1.12/` (**WP7**).
  - External `turtle-agent` attached-playtest contracts, RPC lifecycle docs, runbook, synthetic examples, and slot/observation docs (**WP8**).

### Governance & Safety Status
- All 16 reference checkouts under `references/` remain strictly read-only at their pinned commits (`references/clone-manifest.json` SHA-256: `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`).
- `docs/prompts/` remains read-only and unmodified.
- `C:\Users\Admin\AntigravityProfiles\Projects Twow` remains strictly excluded and untouched.
- No project license is assigned yet (`AUTH-07` `PENDING`). External/isolated operations (`AUTH-01`–`AUTH-08`) remain `PENDING` owner authorization.
