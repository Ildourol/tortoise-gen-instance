# ADR 0001: Scaffold Boundary and Phase Discipline

- **Status:** `accepted` (G0–G2 scaffold scope)
- **Owner:** Coordinator (`lead`)
- **Required Gate:** G0 (scope & path preflight), G2 (scaffold acceptance)
- **Supersedes:** None

## Context

Project Headless Map Design will eventually provide a headless, script- and agent-driven map/instance compiler for WoW `1.12.1.5875` and Turtle WoW `1.18.1.7272`. Before selecting a runtime toolchain, modifying local game data, or writing compiler code, the project needs a validated, strictly scoped foundation of contracts, schemas, compatibility matrices, reference audits, runbooks, and inert templates.

## Evidence

- Root README and approval labels (`G3` edits, `G4` build, `G5` DB/server testing).
- `docs/prompts/implementation_prompt_v5.md` exclusive 213-path allowlist partitioned across WP1–WP8.
- Read-only reference root `references/` containing 16 independent Git checkouts pinned by `clone-manifest.json`.

## Decision

1. **No application, compiler, editor, or runtime source code** is written in G0–G2. Future `src/` and `tests/` directories contain READMEs only.
2. **Sole work root:** `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`. The sibling workspace `C:\Users\Admin\AntigravityProfiles\Projects Twow` is strictly off-limits under every gate.
3. **`references/` and `docs/prompts/` remain read-only.** No cloning, fetching, branching, building, or editing inside references.
4. **No live actions:** No DB connections, game launches, SQL applies, real ID reservations, client patch slot assignments, or redistributed game bytes.
5. **Scaffold validation tooling** (JSON/YAML parsing, Draft 2020-12 schema validation, Markdown/link checks) is strictly decoupled from future compiler runtime toolchain selection (ADR 0002).
6. **No project license** is declared in this phase.

## Alternatives Considered

- *Start writing prototype ADT/WDT writers immediately:* Rejected — client `7272` layouts, licensing dispositions, and server fingerprints are not yet verified.
- *Vendor upstream code into `references/` or `src/`:* Rejected — violates read-only provenance and licensing gates.

## Consequences

- Clean, auditable contract baseline ready for G2 acceptance.
- All runtime, compatibility, and deployment claims stay explicitly labeled `pending` / `proposed` / `future-only`.

## Verification

- Disjoint 213-path allowlist check (`SC-05`), `V1`–`V7` scaffold checks, and `references/` before/after integrity checks (`V3`).

## Reopening Trigger

Explicit project owner authorization advancing from G2 into G3 (isolated edits) or G4 (isolated builds).
