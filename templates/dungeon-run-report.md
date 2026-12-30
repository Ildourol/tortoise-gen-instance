# Dungeon Run Report

> Copy this template for each dungeon, raid, or world-area generation/rebuild run. Keep every claim evidence-backed and mark unrun or blocked checks honestly.

## 1. Run Metadata

- **Run ID:** `<e.g., run-YYYYMMDD-slug>`
- **Date:** `<YYYY-MM-DD>`
- **Prompt Version:** `v5.0.0`
- **Archetype:** `<cave | city | temple | castle | prison | mine | forest | ruins | ship | tower | hybrid>`
- **Input Mode:** `<text | video | image | blueprint | hybrid>`
- **Gate / Auth Status:** `<e.g., G0–G2 complete; G3–G6 / AUTH-01..08 PENDING>`
- **Output / Bundle Digest (if any):** `<sha256 or N/A>`

## 2. Intent

- **Goal:** `<concise summary of what was requested>`
- **Target Scope:** `<scale, level/tier, wing count, deliverables>`
- **Out of Scope:** `<explicit exclusions>`

## 3. Assumptions & Inferred Defaults

| Item | Inferred Value / Default | Reason | Source (`user | inferred | synthetic`) |
|---|---|---|---|
| Scale / tier | | | |
| Layout / pacing | | | |
| Assets / theme | | | |
| Encounter / loot | | | |

## 4. Selected Capabilities

| Capability / Tool | Status | Role in Run | Evidence / Reference |
|---|---|---|---|
| | | | |

## 5. Alternatives Considered

| Option | Why Not Selected | Trade-off |
|---|---|---|
| | | |

## 6. Validation Results

| Check / Command | Exit Code | Result (`PASS | FAIL | BLOCKED | SKIPPED`) | Notes |
|---|---|---|---|
| `npm run verify` | | | |
| Schema / blueprint checks | | | |
| Path / guard check (`references/`, `docs/prompts/`, `Projects Twow` untouched) | | | |

## 7. Visual & Gameplay Evidence

- **Visual / multimodal evidence:** `<paths, frame timestamps, or NONE (offline-only / unverified)>`
- **In-game / `turtle-agent` playtest evidence:** `<run manifest/telemetry or PENDING (AUTH-05)>`
- **Known unverified claims:** `<list explicitly>`

## 8. Failures, Issues & Gaps

| ID | Severity | Description | Root Cause | Status / Workaround |
|---|---|---|---|---|
| | | | | |

## 9. Reusable Lessons

- **What worked well:** `<concise bullet points>`
- **What to avoid:** `<concise bullet points>`
- **Prompt / doc improvements noticed:** `<concise bullet points>`

## 10. Promotion Decisions

| Candidate Artifact / Rule | Target Location (`knowledge/` \| `docs/dungeon-creation/` \| `self-optimization-history.md`) | Decision (`PROMOTE | DEFER | REJECT`) | Reason |
|---|---|---|---|
| | | | |

## 11. Rollback Plan & Status

- **Paired SQL rollback (`pairId` / `serverSchemaSha256` / `ownershipRef`):** `<N/A or reference>`
- **Workspace / artifact rollback:** `<exact steps to revert or remove generated files>`
- **External state modified:** `<NONE (autonomous internal run) | list authorized AUTH-XX actions + backups>`
- **Recovery owner:** `<role/name>`
