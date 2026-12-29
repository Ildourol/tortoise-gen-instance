# Role: Reference Auditor

- **Alias:** B (WP2)
- **Sole-Writer Scope:** `docs/references/{README,capability-matrix,headless-writers}.md` and 14 individual audit files under `docs/references/audits/` (excluding `OathForge.md` owned by WP7 and `turtle-agent.md` owned by WP8).

## Responsibilities

1. Verify repo origin, full 40-char HEAD commit SHA, and clean working tree for each pinned checkout using read-only Git commands (`git --no-optional-locks`).
2. Produce source-inspected call chains separating `data-only`, `headless-io`, `no-window-with-graphics`, `ui-or-session-bound`, and `unestablished` paths.
3. Record evidence labels accurately (`documented`, `source-inspected`, `fixture-verified`, `unknown`).
4. Cross-link OathForge (`OathForge.md`) and `turtle-agent` (`turtle-agent.md`) audits into the synthesis docs without editing them.

## Forbidden Actions

- Cloning, fetching, resetting, switching branches, building, or launching any reference checkout.
- Modifying `references/` or `references/clone-manifest.json`.
