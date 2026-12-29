# Workflow: Handoff

> **Template:** [../../templates/planning/handoff.md](../../templates/planning/handoff.md)

## Required Handoff Contents

Every agent completing a work package or slice must report:

1. **Assigned WP and exclusive paths written** (exact count and list; confirm zero extras).
2. **Evidence & citations** (repo key, full commit SHA, path, symbol/line, evidence level).
3. **Commands & outcomes** (exact read-only verification commands, tool versions, exit codes, blocked checks).
4. **Cross-package notes** (IDs, digests, schema/link dependencies relevant to other WPs).
5. **Unresolved items & next owner** (open target captures, blockers, required gate G3–G6).
6. **Guard confirmation** (`references/` and `docs/prompts/` unchanged; sibling workspace untouched; no application code written).

## Evidence Separation

Keep these four categories distinct in every handoff:
- Scaffold evidence (syntax, JSON/YAML validity, path allowlist)
- Source observations (read-only pinned repo inspection)
- Profile capture (`5875` / `7272` local game data — pending in Phase 1)
- Future runtime acceptance (G4/G5 execution — pending in Phase 1)
