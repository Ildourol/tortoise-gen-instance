# Workflow: Parallel Scaffold Execution

> **Applies to:** WP1–WP8 (G0–G2 supporting workspace).

## Stages

1. **G0 Freeze (Lead):** Freeze vocabulary, paths, pinned reference list, and exclusive 213-path allowlist before dispatch.
2. **Disjoint Dispatch:** Assign one exclusive file list per worker. No worker writes outside its list; no nested delegation.
3. **Cross-Package Signals (Message-Only):**
   - WP2 collects WP7 (`OathForge.md`) and WP8 (`turtle-agent.md`) audit evidence.
   - WP3 shares transform and role identifiers with WP4 and WP8.
   - WP8 freezes `examples/playtest/minimal-flat.json` bytes and shares digest + length with WP4.
   - WP7 shares port case IDs (`fixtures/porting.cases.json`) with WP4.
   - WP4 shares final fixture cases with WP5 and WP6.
4. **Local Verification:** Each worker runs its assigned checks (V1–V7 where applicable) and records exact commands and exit codes.
5. **Lease Closure & Integration:** A worker closes its lease upon handoff. Only the sole owner edits a file; reviewers send findings in messages. WP1 integrates navigation and notices; WP6 records final acceptance statuses.

## Hard Stops

- Any attempt to write outside the project root or into `references/` or `docs/prompts/`.
- Any access to `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
- Any application source code, live DB/server call, or unapproved game data extraction.
