# Smoke & Recovery Tests (Placeholder)

> **Phase status:** **Future-only G5 placeholder.** Zero live DB, server, client, extractor, or `turtle-agent` tests exist or may run during G0–G2.
> Never target `C:\Users\Admin\AntigravityProfiles\Projects Twow` or any public/production realm.

## Tier Scope

Covers isolated, operator-approved runtime acceptance and recovery checks bound to one exact reproducible `bundleId` and `manifestSha256`:
- **Client smoke (`POC-07`, `REC-04`):** [future-client-smoke.md](../../docs/runbooks/future-client-smoke.md) — approved disposable `turtle-7272` slot, mounted winner verification, flat terrain + WMO load, single portal arrival, clean restart.
- **Server smoke & extraction (`POC-08`):** [future-server-smoke.md](../../docs/runbooks/future-server-smoke.md) — fingerprinted core/schema, staged `ad`/`vmap`/`mmap` extraction & load proof, boss spawn/combat/defeat/reset, chest unlock, controlled reward (`0 -> 1`).
- **Rollback & recovery (`POC-09`, `REC-01`–`03`):** [future-rollback.md](../../docs/runbooks/future-rollback.md) — snapshot usability, forward → rollback → idempotent rerun, interrupted apply/rollback recovery, module/extractor restore, MPQ removal & baseline recheck.
- **Attached playtest (`POC-10`, `PT-02`–`07`, `PT-REC-01`–`06`):** `docs/runbooks/future-attached-playtest.md` — isolated realm allowlist, literal loopback authenticated RPC, real portal crossing, route/hazards, combat/chest/reward delta, feedback integrity, and verified `teardown` cleanup.

## Evidence Policy

Record all future smoke outcomes using `templates/review/smoke-result.md` or `templates/review/playtest-result.md` with redaction enforced per [evidence-format.md](../../docs/qa/evidence-format.md). Every item remains `pending` until explicitly authorized at G5.
