# Fidelity Report Template

> Companion review artifact required for every V4.2 multimodal reconstruction or hybrid blueprint (ADR 0010). Prevents **fidelity overclaiming (`RSK-19`)** and **evidence fabrication (`RSK-18`)**.

## Report Header

- **Report ID:** `<unique-id>`
- **Target Bundle / Blueprint:** `<path or immutable bundle SHA-256>`
- **Reference Manifest ID:** `<ref-manifest-id>`
- **Declared Reconstruction Mode:** `strict-evidence | guided-reconstruction | creative-synthetic`
- **Target Client Profile:** `vanilla-5875 | turtle-7272 | fixture-turtle-7272 | unverified-tw11817979`
- **Reviewer Role:** `qa-reviewer` / `reconstruction-specialist`
- **Date (UTC):** `YYYY-MM-DDTHH:MM:SSZ`

## Overall Fidelity Grade

- **Overall Classification:** `verified-capture | partial-guided | synthetic-placeholder | blocked-insufficient-evidence`
- **Can Claim Exact Reproduction?** `NO` (only `YES` if 100% of required elements are `observed-verified` with zero synthetic fallbacks and verified client captures)

## Element-by-Element Provenance Matrix

| Element / Area / Node | Category (`terrain`, `wmo`, `portal`, `boss`, `patrol`, `chest`, `sql`, `dbc`) | Mode Used | Backing `REF-*` ID(s) | Confidence | Gaps / Deviations | Honest Label |
|---|---|---|---|---|---|---|
| `<element-id>` | `<category>` | `strict-evidence \| guided-reconstruction \| creative-synthetic` | `<REF-001 or NONE>` | `high \| medium \| low \| unknown` | `<exact unknowns or assumptions>` | `verified \| inferred \| synthetic \| blocked` |

## Encounter & Patrol Graph Verification

- **All graph nodes bound to scoped IDs (ADR 0009)?** `yes | no | pending`
- **Reachability / cycle / orphaned-unlock diagnostics clean?** `yes | no | not-run`
- **Unverified mechanics explicitly flagged?** `<list>`

## Explicit Limitations & Host Blockers

- **Missing local client captures (`SPEC-*`, `OQ-02`, `OQ-17`):** `<list>`
- **Missing host tools (`go`, `cargo`, `rustc`, `dotnet`, `ffmpeg`, `ffprobe`, `cl`, `gcc`, `WSL2`):** `<list>`
- **Unverified runtime playtest (`AUTH-05`):** `<status>`

## Review Decision

- **Verdict:** `ACCEPT | ACCEPT-WITH-DISCLOSURES | REJECT (OVERCLAIMED / UNGROUNDED)`
- **Required Owner Actions:** `<list>`
