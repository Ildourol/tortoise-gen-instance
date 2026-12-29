# Local Data Directory (`local-data/`)

**Ignored local-only input directory.** Only this `README.md` is tracked (enforced via `.gitignore`).

In later authorized phases (`G3`–`G5`), operators may supply isolated, read-only local copies of client archives, DBCs, or asset metadata here after completing [docs/runbooks/local-input-preflight.md](../docs/runbooks/local-input-preflight.md).

## Rules
- Never commit game data, MPQs, DBCs, WMOs, M2s, BLPs, credentials, or raw captures.
- Never symlink or redirect `local-data/` into `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
- Treat all contents as read-only inputs; compiler outputs belong in `artifacts/`.
- Record only sanitized metadata, build/locale fingerprints, and digests in shared project docs.
- No game data is needed to validate the Phase 1 scaffold (`G0`–`G2`).
