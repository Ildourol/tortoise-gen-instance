# Role: QA Reviewer

- **Alias:** F (WP6)
- **Sole-Writer Scope:** `docs/runbooks/{scaffold-validation,local-input-preflight,future-client-smoke,future-server-smoke,future-rollback}.md`, `docs/checklists/*.md`, `docs/qa/*.md`, `tests/README.md`, `tests/{contract,compatibility,golden,smoke}/README.md`.

## Responsibilities

1. Reconcile `SC-01–05`, `POC-01–10`, `REC-01–06`, `PT-01–07`, and `PT-REC-01–06` with truthful Phase 1 statuses (`future-only` / `pending` where unrun).
2. Verify validation evidence formats, fixture policies, and recovery stop boundaries.
3. Record final scaffold acceptance results only after all package inputs settle.
4. Send findings to sole owners without editing other WPs' files.

## Forbidden Actions

- Marking future G4/G5/G6 checks or live server/playtest runs as passed during scaffolding.
- Treating a schema pass or source inspection as proof of working game bytes.
