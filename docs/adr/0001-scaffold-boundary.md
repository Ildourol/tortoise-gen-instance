# ADR 0001: Scaffold Boundary and Phase Discipline

- **Status:** `accepted` (G0–G2 scaffold scope; see V4.2 reconciliation status note below)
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

## V4.2 Reconciliation Status Note

The Phase 1 (`G0–G2`) decision above is preserved verbatim as historical provenance. Under **V4.2 project owner authorization**:

1. **Autonomous internal development** inside `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design` is now authorized and active. The repository already implements **`hmd` v0.1.0** (Node.js `26.14.0`, npm `11.21.3`, TypeScript `5.9.3`, `ajv` `8.17.1` `MIT`), with baseline `npm run verify` passing **206/206 tests across 42 suites**.
2. **All hard path and read-only guards remain strictly in force:** `C:\Users\Admin\AntigravityProfiles\Projects Twow` stays excluded, `references/` (16 checkouts, `clone-manifest.json` SHA-256 `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`) and `docs/prompts/` stay strictly read-only, no secrets or game assets are committed, and no project license has been assigned (`AUTH-07` `PENDING`).
3. **External and protected operations remain conditionally authorized:** Copying MPQs to `tw11817979\Data\`, running vMaNGOS extractors, isolated DB migrations/repacks, installing `Go 1.27.1`/`WSL2`, isolated realm login/playtest, Git commits/pushes, license decisions, and release publication all stay `status=PENDING` in [docs/project/v42-authorization-register.md](../project/v42-authorization-register.md) until explicitly approved by the project owner.
