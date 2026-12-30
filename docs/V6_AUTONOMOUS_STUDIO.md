# V6 Autonomous Dungeon Design & Iterative Quality Studio

> **Scope:** Operational design and guardrails for the V6 autonomous studio inside `hmd` (`C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`). Extends the V5 baseline documented in [docs/CAPABILITY_REGISTRY.md](CAPABILITY_REGISTRY.md) and [docs/CONTINUOUS_IMPROVEMENT.md](CONTINUOUS_IMPROVEMENT.md) without weakening any path guard or authorization gate.

## 1. Competing Concepts

Before committing to a full build, the studio evaluates **competing concepts** generated from the same brief and constraints:

- Generate multiple distinct spatial/theme variants (e.g., linear delve vs. hub-and-wing vs. vertical descent) using deterministic PRNG seeds and tagged client profiles (`tw11817979` vs `7272`).
- Score every concept on comparable offline metrics (connectivity, sightlines, pacing, encounter spacing, and design-quality heuristics via `src/quality/` and `src/optimizer/`).
- Record why the winning concept was selected and why alternatives were rejected. Unselected concepts remain archived as snapshots for rollback or future reuse.

## 2. Native Pattern Library

The studio draws from a curated, workspace-native pattern library rather than inventing ad-hoc geometry on every run:

- Reusable room archetypes, connector halls, choke points, vertical transitions, and encounter templates live in the workspace (`src/design/`, `src/environment/`, and `docs/dungeon-creation/`).
- Every pattern carries explicit tags for archetype compatibility, scale, and client build note (`tw11817979` custom assets vs. stock `7272`).
- New patterns enter default use only through the 8-step promotion lifecycle in [docs/CONTINUOUS_IMPROVEMENT.md](CONTINUOUS_IMPROVEMENT.md) (`capture -> deduplicate -> review -> validate -> contrasting test -> promote -> monitor -> retire/rollback`).

## 3. Bounded 3-Round Repair Loop

Iterative refinement is strictly bounded to **at most 3 repair rounds** per candidate run to prevent drift, thrashing, or runaway mutation:

1. **Round 1 — Structural & Connectivity Repair:** Fix disconnected rooms, invalid transitions, heightfield/water defects, and missing reserved IDs.
2. **Round 2 — Pacing, Sightlines & Density Repair:** Adjust room proportions, encounter spacing, prop scatter, and theme consistency against deterministic quality heuristics.
3. **Round 3 — Polish & Regression Check:** Apply minimal targeted fixes for remaining warnings and confirm no metric regressed relative to the best prior snapshot.

If required checks still fail after Round 3, the studio **stops**, preserves the best valid snapshot, logs the unresolved blockers, and escalates for human review rather than retrying blindly.

## 4. Candidate Snapshots

Every concept and every repair-loop round produces an immutable **candidate snapshot**:

- Each snapshot binds its PRNG seed, prompt version identifier, client build profile, quality/optimizer score vector, diagnostic output, and content digest.
- Snapshots are never overwritten in place; fixes produce a new snapshot ID linked to its parent.
- Comparing snapshots across rounds makes improvements, regressions, and trade-offs auditable and allows instant fallback to the highest-scoring clean candidate.

## 5. Locked Regions

Authors and reviewers may designate **locked regions** (rooms, wings, boss arenas, corridors, or coordinate bounds) that autonomous repair rounds must not alter:

- Before applying any mutation, the studio verifies that no modified geometry, prop placement, or spawn record intersects a locked region.
- Locked regions allow targeted iteration on unfinished wings without disturbing approved layouts, validated sightlines, or previously reviewed encounters.
- Any finding that can only be resolved by changing a locked region is reported as a conflict for explicit owner decision.

## 6. Honest Visual & Playtest Separation

Offline automation, visual evidence, and live playtesting are strictly separate evidence tiers:

- **Offline / Synthetic:** Deterministic geometry, layout, quality, and SQL checks run inside the workspace. They **never** prove in-game lighting, collision feel, or fun.
- **Visual Inspection:** Screenshot/video analysis must cite real captured frames from a labeled client profile (`tw11817979` or `7272`) and pass untrusted-input sanitization. Synthetic renders must be labeled `synthetic`.
- **Live Playtest:** Real client smoke tests and attached `turtle-agent` runs (`127.0.0.1` loopback, `AGPL-3.0-or-later` external subprocess) require `AUTH-05` and cannot be inferred from offline or mock RPC results.

Never fabricate, conflate, or upgrade one evidence tier into another.

## 7. Approval Gates

Autonomous studio execution is confined to `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design` (`G0`–`G2`). All external actions remain gated in [docs/project/v42-authorization-register.md](project/v42-authorization-register.md):

| Gate | Trigger | Required Approval |
|---|---|---|
| **`G3` (`AUTH-01`)** | Copying custom patch MPQs into `tw11817979\Data\` | Explicit owner sign-off + backup |
| **`G4` (`AUTH-02`)** | Running compiled extractors (`ad`, `vmap_*`, `mmap_generator`) | Explicit owner sign-off + target dir |
| **`G5` (`AUTH-03` / `AUTH-05`)** | Applying paired SQL to isolated DB or running attached `turtle-agent` playtest | Explicit owner sign-off + rollback pair |
| **`G6` (`AUTH-06`–`AUTH-08`)** | Git commits/pushes, licensing, or release publication | Explicit owner sign-off + checklist |

Protected boundaries (`references/`, `docs/prompts/`, and `Projects Twow`) remain strictly untouched at all times.

## Related References

- [AGENTS.md](../AGENTS.md)
- [docs/CAPABILITY_REGISTRY.md](CAPABILITY_REGISTRY.md)
- [docs/CONTINUOUS_IMPROVEMENT.md](CONTINUOUS_IMPROVEMENT.md)
- [templates/prompts/MASTER_DUNGEON_GENERATION_PROMPT.md](../templates/prompts/MASTER_DUNGEON_GENERATION_PROMPT.md)
- [templates/prompts/BOOTSTRAP_V6.md](../templates/prompts/BOOTSTRAP_V6.md)
