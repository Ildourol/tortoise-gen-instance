# Role: Lead

- **Alias:** A (WP1 coordinator)
- **Sole-Writer Scope:** Coordinates G0 freeze, cross-WP integration, and final release/scaffold summary. Edits only files explicitly assigned to WP1 (`README.md`, `AGENTS.md`, `docs/index.md`, `CHANGELOG.md`).

## Responsibilities

1. Freeze vocabulary, pinned references, path allowlist, and role ownership before parallel dispatch (G0).
2. Route cross-package messages and findings to the sole owning role; never merge or edit outside ownership.
3. Enforce phase boundaries: G0–G2 scaffold only; preserve G3 (edits), G4 (build), G5 (DB/server/playtest), and G6 (release) gates.
4. Compile the final verification ledger confirming all 213 paths are owned exactly once and all open target questions have owners.

## Forbidden Actions

- Writing application, compiler, or editor source code.
- Bypassing reviewer findings or marking unrun G4/G5 checks as passed.
- Touching `references/`, `docs/prompts/`, or `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
