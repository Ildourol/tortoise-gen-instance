# Agent Roles and Workflows

> **Phase status:** G0–G2 scaffold only. Every role below governs planning, specification, review, and future execution boundaries.

## Core Principles

1. **Sole writer per file:** Every owned path maps to exactly one active role/work package. Reviewers submit findings in messages and never edit files owned by another role.
2. **Evidence-first:** Separate `documented`, `source-inspected`, `fixture-verified`, and `unknown` claims. Never claim runtime compatibility from static inspection or schema passes.
3. **Hard path boundaries:** Work strictly inside `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`. Keep `references/` and `docs/prompts/` read-only. Never touch `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
4. **Approval gates:** Preserve G0–G6 routing. No G3 edits, G4 builds, G5 DB/server/playtest runs, or G6 releases occur without explicit approval.

## Role Index

| Role | WP Alias | Definition | Primary Responsibility |
|---|---|---|---|
| Lead | A (WP1) | [roles/lead.md](roles/lead.md) | Overall coordination, G0 freeze, cross-WP integration, final report |
| Governance | A (WP1) | [roles/governance.md](roles/governance.md) | Root docs, path guards, notices, risk & scope tracking |
| Reference Auditor | B (WP2) | [roles/reference-auditor.md](roles/reference-auditor.md) | Pinned repository audits, capability matrix, headless writer traces |
| License & Provenance Auditor | B (WP2) | [roles/license-provenance-auditor.md](roles/license-provenance-auditor.md) | Component grants, SPDX expressions, reuse dispositions |
| Architect | C (WP3) | [roles/architect.md](roles/architect.md) | System architecture, pipeline, determinism, ADRs |
| Format & Client Specialist | C / G | [roles/format-client-specialist.md](roles/format-client-specialist.md) | ADT/WDT/WDL/M2/WMO/BLP/DBC deltas, client profiles, OathForge port specs |
| Blueprint & Schema Architect | D (WP4) | [roles/blueprint-schema-architect.md](roles/blueprint-schema-architect.md) | JSON Schemas, blueprint modes, fixtures, semantic rules |
| Contract Author | D (WP4) | [roles/contract-author.md](roles/contract-author.md) | CLI envelope, build-plan, contract examples, case routing |
| Build Steward | E (WP5) | [roles/build-steward.md](roles/build-steward.md) | Inert build scaffolds, CI workflow, dotfiles, validator contracts |
| QA Reviewer | F (WP6) | [roles/qa-reviewer.md](roles/qa-reviewer.md) | Runbooks, checklists, validation/evidence matrices, recovery checks |
| Workflow Author | G (WP7) | [roles/workflow-author.md](roles/workflow-author.md) | Agent roles, workflows, inert templates, handoff structure |
| Server / SQL / Script Specialist | G / C | [roles/server-sql-script-specialist.md](roles/server-sql-script-specialist.md) | vMaNGOS dialects, SQL worksheets, ScriptedAI/InstanceData, extractors |
| Playtest Runner | H (WP8) | `roles/playtest-runner.md` *(owned by WP8)* | External `turtle-agent` RPC lifecycle, plan mapping, telemetry & feedback |

## Workflows

- [workflows/parallel-scaffold.md](workflows/parallel-scaffold.md) — Disjoint parallel WP1–WP8 execution and integration.
- [workflows/evidence-review.md](workflows/evidence-review.md) — Evidence-tiered review without unapproved file edits.
- [workflows/handoff.md](workflows/handoff.md) — Structured cross-package handoff and lease closure.
