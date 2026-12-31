---
name: dungeon-orchestration
description: Lead orchestrator role for multi-agent fan-out, disjoint write ownership, 12-stage universal dungeon workflow, and multi-stage doc verification via src/workflow/doc-usage-verifier.ts.
proficiency: expert
modules:
  - src/workflow/doc-usage-verifier.ts
  - src/workflow/iterative-repair.ts
docs:
  - docs/dungeon-creation/README.md
  - AGENTS.md
---

# Dungeon Orchestration Skill

## Input
- Dungeon, raid, or world-area goal, scope, and biome/theme brief.
- Target map ID, client profile (e.g., 1.12.1), and isolated test constraints.
- Available subagents/workers and active wave ownership table.
- Current checkpoint status from `docs/project/v42-checkpoint-ledger.md`.

## Procedure
1. **Preflight & Guards**: Confirm sole writable root (`C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`), read-only protection for `references/` and `docs/prompts/`, and exclusion of `Projects Twow`.
2. **Assign Disjoint Write Ownership**: Partition the work into non-overlapping leaf paths across specialists (`layout-and-design`, `terrain-and-water`, `decoration-and-wmo`, `scripting-mobs-and-loot`, `validation-and-release`). Never assign the same file to two concurrent writers.
3. **Execute the 12-Stage Universal Workflow**:
   1. Brief & scope freeze
   2. Concept & non-linear layout graph
   3. Archetype & native-pattern selection
   4. Shared `HeightfieldSpec` terrain sculpting
   5. Liquid/water volume placement & `MCAL`/`MCSH` baking
   6. Structural WMO shell & wall/corridor assembly
   7. Multi-theme decoration & doodad scatter
   8. Living population & trash pack placement
   9. Boss mechanics IR & dynamic event scripting
   10. Paired forward/rollback SQL generation with ID ceiling checks
   11. Geometry (`G2-G14`), content (`C1-C16`), and `compat-112` verification
   12. Doc-usage verification, iterative repair, and handoff/release gate
4. **Multi-Agent Fan-Out**: Dispatch independent stages in parallel (e.g., documentation audits, disjoint module edits). Block dependent stages until upstream contracts (heightfield, room coordinates, ID ranges) are frozen.
5. **Multi-Stage Doc Verification**: Run `src/workflow/doc-usage-verifier.ts` at key stage transitions to confirm every agent read and applied the authoritative `docs/dungeon-creation/` rules.
6. **Self-Optimization Logging**: If any bug, gap, or improved rule is discovered inside `hmd`, apply the fix within scope and record it in `docs/project/self-optimization-history.md`.

## Validation
- Every worker reports exact files written, commands executed with exit codes, and confirmation that protected paths were untouched.
- `src/workflow/doc-usage-verifier.ts` passes with zero missing required doc citations.
- No overlapping file edits or unresolved cross-package interface mismatches exist.
- `npm run verify` passes after integration.

## Failure Handling
- **Ownership conflict / concurrent edit**: Stop both workers immediately, reconcile the file state, reassign a single sole owner, and re-run verification.
- **Stage gate failure**: Do not advance downstream stages. Route findings back to the sole owner or trigger `src/workflow/iterative-repair.ts`.
- **Missing external authorization (`AUTH-01`–`AUTH-08`)**: Stop before touching external client/server/DB paths, report the pending gate ID, and await owner approval.
