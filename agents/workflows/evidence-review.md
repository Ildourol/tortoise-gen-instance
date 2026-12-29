# Workflow: Evidence Review

> **Purpose:** Verify claims, provenance, schemas, and documentation without introducing unapproved changes or blurring evidence levels.

## Evidence Levels

| Level | Meaning |
|---|---|
| `documented` | Stated in upstream README, docs, or license text |
| `source-inspected` | Verified directly against pinned commit source lines (read-only) |
| `fixture-verified` | Validated against synthetic local fixtures with recorded command + exit code |
| `unknown` | Not yet evidenced; must remain open/blocked until captured |

## Review Procedure

1. **Identity check:** Confirm repo key, full 40-char commit SHA, and file path/symbol/line citation.
2. **Boundary check:** Confirm no UI/GL/DB/network coupling is hidden inside a claim marked `data-only` or `headless`.
3. **License check:** Keep reuse disposition (`reference-only`, `permission-required`, `copyleft-review`, `candidate-review`, `data-provenance-review`) independent of technical feasibility.
4. **Negative check:** Confirm every required refusal case tests the intended failure rule and fails closed.
5. **Findings delivery:** Return findings as structured messages routed to the sole owning role — never edit another role's files.
