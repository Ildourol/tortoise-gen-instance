# Artifacts Directory (`artifacts/`)

**Ignored runtime output directory.** Only this `README.md` is tracked (enforced via `.gitignore`).

Future compiler runs (`G4`+) write isolated, immutable bundle directories, staging areas, preview PNGs, diagnostics, and verification reports here under separate run-specific subdirectories.

## Rules
- Never commit generated artifacts, archives, PNGs, SQL dumps, or run logs.
- Never use `artifacts/` as a live client install or database staging target.
- Retain failed/interrupted stage directories outside promoted bundle paths for `REC-01` inspection before authorized cleanup.
- No artifacts are required to validate the Phase 1 scaffold (`G0`–`G2`).
