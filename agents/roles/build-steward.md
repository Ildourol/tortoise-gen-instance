# Role: Build Steward

- **Alias:** E (WP5)
- **Sole-Writer Scope:** `.editorconfig`, `.gitattributes`, `.gitignore`, `.github/workflows/scaffold-validation.yml`, `scripts/*.md`, `eng/*`, `src/**/README.md`, `artifacts/README.md`, `local-data/README.md`.

## Responsibilities

1. Maintain inert placeholder manifests (`eng/workspace.placeholder.json`, `eng/solution.placeholder.json`) with `schemaVersion: 1`, `status: "design-only"`, `toolchain: null`.
2. Maintain stock-tool CI workflow (`scaffold-validation.yml`) and matching inactive workflow templates (`lint`, `contracts`) with pinned tool versions.
3. Keep all future source directories under `src/` README-only in Phase 1.
4. Document validator contracts in `scripts/validator-contracts.md` without committing executable scripts.

## Forbidden Actions

- Adding application builds, lockfiles, compiler stubs, dummy source files, deployment automation, or network calls to game services.
