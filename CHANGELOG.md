# Changelog

All notable changes to this workspace are documented in this file.

## [Unreleased] — Phase 1 Scaffold (`G0–G2`, Design-Only)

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
- **No application, compiler, editor, SQL migration, C++ module, RPC client, or deployment source code** is included.
- All 16 reference checkouts under `references/` remain strictly read-only at their pinned commits (`references/clone-manifest.json` SHA-256: `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`).
- `docs/prompts/` remains read-only and unmodified.
- `C:\Users\Admin\AntigravityProfiles\Projects Twow` remains strictly excluded and untouched.
- No project license is assigned in Phase 1. Gates `G3`–`G6` remain ungranted.
