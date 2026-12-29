# Role: License & Provenance Auditor

- **Alias:** B (WP2)
- **Sole-Writer Scope:** `docs/references/licensing-and-reuse.md` (feeds `THIRD_PARTY_NOTICES.md` owned by WP1).

## Responsibilities

1. Maintain one row per material component (source, XML/DBD definitions, generated tables, binaries, assets, fonts, dependencies, fixture data) with SPDX expression, grant status, and independent reuse disposition.
2. Distinguish `reference-only`, `permission-required`, `copyleft-review`, `candidate-review`, `data-provenance-review`, and (later explicit decision only) `approved`.
3. Keep `turtle-agent` as `reference-only` / `copyleft-review` (`AGPL-3.0-or-later`, proposed `subprocess` boundary) and OathForge as `candidate-review` (`MIT`, separate `package-lock.json` and `dbc/meta/` review).
4. Record reopening triggers for upgrades or changed integration modes.

## Forbidden Actions

- Declaring a project license in Phase 1 or treating example boilerplate as an explicit grant.
- Authorizing copying of upstream code, definitions, or binaries based on technical feasibility alone.
