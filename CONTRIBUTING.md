# Contributing

This repository is in **Phase 1 (G0–G2 supporting scaffold only)**. Contributions must preserve the no-application-code boundary, exclusive package ownership, and read-only guardrails defined in [AGENTS.md](AGENTS.md).

## 1. Ownership and File Leases

- Work strictly within your assigned package allowlist (WP1–WP8) listed in [AGENTS.md](AGENTS.md).
- Never edit another package's files directly. Send review findings, corrections, or interface change requests to the sole owner.
- Before changing a shared enum, ID token, field name, or fixture shape, obtain confirmation from every downstream consumer package.
- Never transfer an open writer lease to another agent until the original writer explicitly closes it.
- Do not create scratch scripts, transcripts, temporary reports, or build artifacts inside the repository.

## 2. Phase 1 Content Rules

- **Allowed:** Markdown docs, JSON Schema (Draft 2020-12), synthetic declarative JSON/YAML examples and fixtures, inert JSON placeholders, and stock-tool YAML CI workflows/templates.
- **Forbidden:** Application/compiler/editor code (including empty stubs), SQL migrations, C++ modules, RPC clients, launcher/runner scripts, runtime package manifests or lockfiles, vendored upstream code, or any real game assets/artwork/audio/credentials.
- **Protected paths:** Never modify `references/` or `docs/prompts/`. Never read or touch `C:\Users\Admin\AntigravityProfiles\Projects Twow`.
- **Formatting:** Follow `.editorconfig` and `.gitattributes` (UTF-8 without BOM, LF line endings, trailing newline).

## 3. Evidence Citation Format

Every technical or legal claim about an external repository must include:

1. **Repo key** (matching `references/clone-manifest.json`, e.g. `salmiak`, `turtle-agent`).
2. **Full 40-character commit SHA** (not just a short prefix).
3. **Repository-relative file path** (forward slashes).
4. **Symbol name or line range** where applicable.
5. **Evidence level:** `documented`, `source-inspected`, `fixture-verified` (team-observed only), or `unknown`.

Keep source observations distinct from local client captures (`vanilla-5875` vs `turtle-7272`, using `pending`, `observed-present`, `observed-absent`, or `inconclusive`).

## 4. Change Review

Reviewers operate read-only against the exact owned paths of a package and check:

- Phase boundary compliance (no executable source, no live actions, no credentials, no real game bytes).
- Path accuracy, exact casing, local link validity, and Markdown fence closure.
- Terminology consistency with [docs/project/glossary.md](docs/project/glossary.md).
- Provisional status of runtime decisions (ADRs 0002–0009, compatibility claims, licensing reuse statuses).
- Disjoint ownership and clean separation between synthetic examples and observed acceptance evidence.

Return findings as structured messages citing file path, section, issue, severity, and requested owner action.

## 5. Required Validation Checks

Run the applicable stock checks (`V1–V7`) defined in [docs/runbooks/scaffold-validation.md](docs/runbooks/scaffold-validation.md) and [eng/validation/README.md](eng/validation/README.md):

- **V1:** verify every owned leaf path (case-sensitive, regular non-empty file, local links, fences).
- **V2:** parse owned JSON/YAML data and CI workflow files (`jq`, `yq`).
- **V3:** verify all 16 `references/` repos are clean at pinned HEADs and `references/clone-manifest.json` SHA-256 is unchanged.
- **V4:** compile Draft 2020-12 schemas and validate positive/negative fixtures (`ajv-cli`).
- **V5:** verify JSON/YAML structural equality for canonical blueprints.
- **V6:** verify SHA-256 and byte length of `examples/playtest/minimal-flat.json`.
- **V7:** run `git diff --check` when the workspace root is a Git repository (otherwise run explicit whitespace/EOF checks).

Record exact commands, tool versions, exit codes, and any blocked tools honestly.

## 6. Handoff Format

Every completed work package handoff (see `templates/planning/handoff.md` and `agents/workflows/handoff.md`) must include:

1. Assignment ID, predecessor IDs, writer, and reviewer.
2. Scope gate (`G0–G2` only) and confirmation of path guards (`references/`, `docs/prompts/`, `Projects Twow` untouched).
3. Exact owned paths written or updated (no extra files).
4. Citations and full commit IDs for any observed reference claims.
5. Commands actually run, tool versions, exit codes, and blocked checks.
6. Evidence level and confidence (separating scaffold evidence, source observations, profile captures, and future runtime acceptance).
7. Cross-package impacts (changed IDs, digests, pointers, or enums).
8. Unresolved items, blockers, and next owner with acceptance criterion.
