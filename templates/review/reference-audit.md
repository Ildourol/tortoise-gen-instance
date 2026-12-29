# Reference Audit Template

> **Status:** Inert audit form. Cite source as repo key, full 40-char commit SHA, repository-relative path, symbol/line range, and evidence level.

## 1. Checkout Identity
| Field | Value |
|---|---|
| Repo key | `<repo>` |
| Origin URL | `<url>` |
| Expected / Pinned HEAD | `<40-char SHA>` |
| Observed HEAD / Working tree | `<40-char SHA / clean or dirty>` |
| `clone-manifest.json` SHA-256 | `<sha256>` |
| Evidence level | `documented` / `source-inspected` / `fixture-verified` / `unknown` |

## 2. Bounded Evidence Scope
<List exact files, directories, and line ranges inspected, plus what was excluded.>

## 3. Component Provenance & License Disposition
| Component / Path | Grant Evidence | SPDX Expression | Reuse Disposition | Notes / Reopening Trigger |
|---|---|---|---|---|
| `<component>` | `<LICENSE / README>` | `<SPDX or NOASSERTION>` | `reference-only` / `permission-required` / `copyleft-review` / `candidate-review` / `data-provenance-review` | `<notes>` |

## 4. Project, Entry Points & Headless Classification
<Classify each entry point as `data-only`, `headless-io`, `no-window-with-graphics`, `ui-or-session-bound`, or `unestablished`.>

## 5. Input Preparation & Dependency Closure
<List runtime/native/bundler/DB dependencies separately from pure primitives.>

## 6. Operation-by-Profile Coverage
| Operation | Upstream Target | Stock 1.12.1 (`5875`) | Turtle `1.18.1` (`7272`) |
|---|---|---|---|
| `<op>` | `<status>` | `<status>` | `<status>` |

## 7. Preservation, Failure Modes & Next Verification
<Document lossy/clipping/substitution hazards and the smallest future verification step.>
