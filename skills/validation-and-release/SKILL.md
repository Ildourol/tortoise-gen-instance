---
name: validation-and-release
description: Final validation and release auditing via compat-112.ts, auditWorldPackContent (C1-C16), auditWorldPackGeometry (G2-G14), doc-usage-verifier.ts, and iterative-repair.ts.
proficiency: expert
modules:
  - src/check/compat-112.ts
  - src/check/map-check.ts
  - src/workflow/doc-usage-verifier.ts
  - src/workflow/iterative-repair.ts
docs:
  - docs/dungeon-creation/05-validation-playtest-and-release.md
---

# Validation and Release Skill

## Input
- Assembled world pack, generated MPQs, paired forward/rollback SQL, and build manifest.
- Stage doc-usage logs from all participating agents.
- Target client/server profile and authorization status (`AUTH-01`–`AUTH-08`).

## Procedure
1. **1.12.1 Compatibility Check**: Run `src/check/compat-112.ts` to verify client format limits, asset versions, and DBC/ADT compatibility.
2. **Content Audit (`C1-C16`)**: Run `auditWorldPackContent` to validate all content rules `C1-C16` (IDs, creature templates, loot, patrols, events, SQL pairing).
3. **Geometry Audit (`G2-G14`)**: Run `auditWorldPackGeometry` (via `src/check/map-check.ts`) to validate all geometry rules `G2-G14` (grounding, overlaps, duplicates, chunk seams, clearances).
4. **Doc-Usage Verification**: Run `src/workflow/doc-usage-verifier.ts` to confirm required `docs/dungeon-creation/` guidelines were applied across every stage.
5. **Iterative Repair Loop**: For any detected defect, invoke `src/workflow/iterative-repair.ts` (or route back to the sole owning specialist), apply the targeted fix, and re-run the failing suite plus `npm run verify`.
6. **Release Gate Check**: Confirm immutable bundle digest, rollback pair readiness, and explicit owner authorization before any external copy, extractor run, DB apply, playtest, commit, or release publication.

## Validation
- `compat-112.ts` passes with zero blocking incompatibilities.
- `auditWorldPackContent` passes `C1-C16`.
- `auditWorldPackGeometry` passes `G2-G14`.
- `doc-usage-verifier.ts` passes with zero missing required doc evidence.
- `npm run verify` exits `0` with all tests green.

## Failure Handling
- **Any C1-C16, G2-G14, or `compat-112` failure**: Block release sign-off immediately, log exact rule IDs and failing records, run `iterative-repair.ts`, and re-validate from the affected stage forward.
- **Unverified external step (`AUTH-01`–`AUTH-08` pending)**: Record the step honestly as `PENDING` / `BLOCKED` and do not claim playtest or release completion.
- **Post-repack test cleanup**: After verified copy into an owner-approved isolated repack, confirm scope with the owner before deleting temporary test artifacts.
