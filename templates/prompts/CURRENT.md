# Canonical Prompt Versions — Current

**Active Version:** `v5.0.0`  
**Status:** Active  
**Effective Date:** 2026-12-30  
**Scope:** Fresh-session AGY1 bootstrap, universal dungeon generation, and post-dungeon run reporting.

> **Read-only notice:** Legacy prompt drafts under `docs/prompts/` are strictly read-only and preserved verbatim. All active, evolving prompts live under `templates/prompts/`.

## Canonical Files

| Role | Path | Version |
|---|---|---|
| Version index (this file) | `templates/prompts/CURRENT.md` | `v5.0.0` |
| Fresh-session starter | `templates/prompts/INITIAL_CHAT_PROMPT.md` | `v5.0.0` |
| Universal dungeon generation | `templates/prompts/MASTER_DUNGEON_GENERATION_PROMPT.md` | `v5.0.0` |
| Post-dungeon run report | `templates/dungeon-run-report.md` | `v5.0.0` |

## Changelog Summary

- **`v5.0.0` (2026-12-30):** Initial V5 canonical prompt suite.
  - Added fresh-session AGY1 starter referencing `AGENTS.md`, `docs/CAPABILITY_REGISTRY.md`, `docs/dungeon-creation/README.md`, `docs/CONTINUOUS_IMPROVEMENT.md`, and `knowledge/README.md`.
  - Added universal dungeon-generation prompt covering text, video, image, blueprint, and hybrid inputs across all dungeon archetypes (caves, cities, temples, castles, prisons, mines, forests, ruins, ships, towers, hybrids) with sensible default inference and strict approval-gate preservation.
  - Added reusable post-dungeon run report template capturing intent, assumptions, capability selection, alternatives, validation, evidence, failures, lessons, promotions, and rollback.

## Rollback Instructions

If a prompt update causes regressions, ambiguity, or gate drift:

1. Identify the last known-good version in this file's changelog summary (or in the workspace history / backup).
2. Restore the affected file(s) under `templates/prompts/` and/or `templates/dungeon-run-report.md` from that version (do **not** modify `docs/prompts/`).
3. Update **Active Version** and add a rollback entry under **Changelog Summary** noting the date, reverted version, reason, and verification status.
4. Re-run `npm run verify` only if any script/test consumes these templates; otherwise confirm links and markdown structure are intact.
