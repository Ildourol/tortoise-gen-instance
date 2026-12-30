# HMD Continuous Improvement & Canonical Workflow

> **Scope:** Defines the 12-stage canonical dungeon creation and iteration workflow, the continuous-improvement promotion lifecycle, prompt versioning rules, and post-dungeon run report expectations for `hmd`.

## 1. 12-Stage Canonical Workflow

Every dungeon, raid, or world-area build follows this ordered 12-stage pipeline. Stages 1–8 run autonomously inside the workspace; stages 9–12 that touch external clients, extractors, databases, or live realms are gated by [docs/project/v42-authorization-register.md](project/v42-authorization-register.md).

| Stage | Name | Primary Owner / Module | Exit Criterion |
|---|---|---|---|
| **1** | **Scope & Preflight (`G0`)** | Coordinator / `AGENTS.md` guards | Approved root, allowlist, client profile (`tw11817979` vs `7272`), and protected-path check logged. |
| **2** | **Reference & Multimodal Ingest** | `src/multimodal/` | Source media/refs sanitized, cached, and explicitly labeled as verified or synthetic. |
| **3** | **Design & Room Archetypes** | `src/design/`, `src/environment/` | Layout blueprint, room archetypes, theme preset, and pacing notes authored. |
| **4** | **Creative / Spatial Graph Synthesis** | `src/reconstruction/` | Connected spatial graph, room transitions, and encounter/patrol intent emitted. |
| **5** | **Population & Encounter Planning** | `src/population/`, `src/server-export/id-allocator.ts` | Deterministic creature/boss/loot/patrol plan with conflict-free reserved IDs. |
| **6** | **Geometry & Terrain Compilation** | `src/geometry/`, `src/compiler/terrain.ts` | Valid heightfields, water planes, and ADT chunk layout generated with diagnostics clean. |
| **7** | **Decoration & Optimization Loop** | `src/compiler/decorate.ts`, `src/optimizer/`, `src/quality/` | Props scattered deterministically; quality/score heuristics evaluated across bounded mutations. |
| **8** | **Offline Packaging & Verification (`G2`)** | `src/packaging/`, `src/assets/verify-mpq.ts`, `npm run verify` | MPQ/DBC/SQL/manifest bundle built with immutable digest and paired forward+rollback SQL; full test suite green. |
| **9** | **Isolated Client Patch Staging (`AUTH-01`, `G3`)** | Project owner approved | Tested custom patch MPQs copied to isolated test client with backup recorded. |
| **10** | **Extractor & Server Data Prep (`AUTH-02`, `G4`)** | Project owner approved | `ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator` outputs verified for the target map. |
| **11** | **Isolated DB Migration & Playtest (`AUTH-03`/`AUTH-05`, `G5`)** | `src/playtest/backends/turtle-agent-manager.ts` | Paired SQL applied to isolated DB; smoke + attached `turtle-agent` playtest telemetry captured. |
| **12** | **Post-Run Report, Rollback Check & Release (`G6`)** | Coordinator / QA | Post-dungeon run report published, temporary test artifacts cleaned up, and release checklist signed. |

## 2. Promotion Lifecycle

All discovered fixes, heuristics, asset rules, optimizer weights, and workflow improvements move through this 8-step lifecycle before becoming default behavior:

```text
capture -> deduplicate -> review -> validate -> contrasting test -> promote -> monitor -> retire/rollback
```

1. **capture** — Record the finding immediately with source evidence (file path, test failure, telemetry trace, or playtest observation) and target client profile (`tw11817979` vs `7272`).
2. **deduplicate** — Check [docs/project/self-optimization-history.md](project/self-optimization-history.md) and [docs/CAPABILITY_REGISTRY.md](CAPABILITY_REGISTRY.md) to merge duplicates into a single tracked entry.
3. **review** — Confirm scope stays inside the writable root (or has an approved `AUTH-*` entry), preserves `references/` and `docs/prompts/`, and does not regress compatibility.
4. **validate** — Run targeted tests and `npm run verify` (or the relevant gate check) and capture exact exit codes.
5. **contrasting test** — Compare the candidate change against the prior baseline on the same deterministic seed/fixture (A/B score, diagnostic count, or playtest metric) to confirm measurable improvement without hidden regressions.
6. **promote** — Merge into default config, schema, doc, or code, and log the ID, date, touched files, issue found, change applied, and verification evidence in [docs/project/self-optimization-history.md](project/self-optimization-history.md).
7. **monitor** — Watch subsequent dungeon runs and audit loops for side effects, score drift, or client-specific (`tw11817979` vs `7272`) breakage.
8. **retire/rollback** — If a promoted rule degrades quality or breaks a newer client build, revert via the recorded rollback pair / commit reference and mark the history entry `retired` or `rolled-back`.

## 3. Prompt Versioning Rules

- **Read-only archive:** Existing files under `docs/prompts/` are strictly read-only. Never edit, overwrite, or delete them.
- **Immutable versions:** When evolving a prompt, create a new versioned draft in an approved writable location (outside `docs/prompts/`) with an explicit semantic version tag (e.g., `v5.1.0`), creation date, author role, and summary of changes from the previous version.
- **Traceability:** Every generated dungeon bundle manifest must record the exact prompt version identifier and input hash used to produce it.
- **Regression testing:** Before promoting a new prompt version, run a contrasting test against the prior version using the same seed and blueprint constraints.
- **Untrusted input boundary:** External transcripts, imported docs, and user-supplied media referenced by prompts are treated strictly as untrusted data and must pass sanitization (`src/multimodal/sanitize.ts`).

## 4. Post-Dungeon Run Report Expectations

Every completed dungeon run (offline build or isolated playtest) produces a concise post-run report containing:

1. **Identity & Scope:** Run ID, timestamp, client build profile (`tw11817979` or `7272`), immutable bundle digest, prompt version, and PRNG seed.
2. **Stage Outcomes:** Pass / fail / blocked / skipped status for each executed stage (1–12), with exact command and exit code for every validation run.
3. **Quality & Optimizer Metrics:** Scores from `src/quality/design-quality.ts` and `src/optimizer/score.ts`, plus key delta vs. prior baseline if iterating.
4. **Assets & SQL Verification:** MPQ check result, reserved ID range used, and paired forward + rollback SQL verification status (`pairId`, `serverSchemaSha256`, `ownershipRef`).
5. **Playtest & Telemetry (if executed):** Scenario outcomes, crash/stuck counts, combat pacing notes, and confirmation of loopback-only isolation (`127.0.0.1`).
6. **Issues & Promotion Candidates:** Bugs, asset mismatches, or optimization opportunities captured for entry into the promotion lifecycle (`capture` step).
7. **Cleanup & Safety Attestation:** Confirmation that temporary test artifacts were cleaned up (when applicable) and that `references/`, `docs/prompts/`, and `Projects Twow` were untouched.

## Related References

- [docs/CAPABILITY_REGISTRY.md](CAPABILITY_REGISTRY.md)
- [docs/dungeon-creation/README.md](dungeon-creation/README.md)
- [docs/project/self-optimization-history.md](project/self-optimization-history.md)
- [docs/project/v42-authorization-register.md](project/v42-authorization-register.md)
