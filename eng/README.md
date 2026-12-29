# Engineering Scaffolding (`eng/`)

This directory holds **design-only** build scaffolding metadata, tooling pins, and inactive CI workflow templates for Phase 1 (`G0`–`G2`). No runtime compiler, package manifest, lockfile, or executable build target exists here.

## Contents

| Path | Purpose |
|---|---|
| [toolchain.md](./toolchain.md) | Pinned stock scaffold validation tools (`G0`–`G2`) and deferred runtime toolchain candidates (`ADR 0002`). |
| [workspace.placeholder.json](./workspace.placeholder.json) | Inert manifest listing planned component README paths. |
| [solution.placeholder.json](./solution.placeholder.json) | Inert manifest listing named dependency edges, entry gates, and check IDs. |
| [validation/README.md](./validation/README.md) | Local mirror instructions, fixture-to-schema routing, and expected exit codes. |
| [validation/lint.workflow.template.yml](./validation/lint.workflow.template.yml) | Inactive workflow template for Markdown, link, syntax, and path-scope lint (`SC-01`, `SC-05`). |
| [validation/contracts.workflow.template.yml](./validation/contracts.workflow.template.yml) | Inactive workflow template for Draft 2020-12 schema and fixture validation (`SC-01`–`SC-04`). |

## Stage Targets and Intended Order

1. **G0 · Scope and path preflight** — Confirm workspace root, read-only `references/` pins, protected sibling exclusion (`Projects Twow`), and disjoint file ownership.
2. **G1 · Design and provenance** — Confirm pinned reference audits, license/reuse dispositions, coordinate/format contracts, and proposed ADRs (`0001`–`0009`).
3. **G2 · Scaffold acceptance** — Run stock-tool validation (`SC-01`–`SC-05`) on owned docs, schemas, examples, and inert manifests via [.github/workflows/scaffold-validation.yml](../.github/workflows/scaffold-validation.yml) or local equivalent.
4. **G3–G6 · Future gated phases** — Isolated edits (`G3`), runtime toolchain selection/build/offline verification (`G4`), isolated DB/server/playtest smoke (`G5`), and release review (`G6`). None are authorized by this scaffold.
