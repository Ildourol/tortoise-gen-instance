# Checklist: Scaffold Acceptance (`G2`)

> **Phase status:** Required for **G2 · Scaffold acceptance**. No application, compiler, editor, SQL migration, C++ module, extractor, or agent runtime work is authorized at this gate.
> A pass at G2 **never** satisfies any G3–G6 runtime, client, server, or release criterion.

## Ownership & Gate Authority

- **Verifier:** Build/CI Steward (`WP5`) & QA Reviewer (`WP6`)
- **Approver:** Coordinator (`WP1` / `lead.md`)
- **Scope:** Full 213-path allowlist across `WP1`–`WP8` (read-only `references/` and `docs/prompts/`, `Projects Twow` never accessed)

## Observable Assertions

| # | Check / Area | Observable Assertion | Evidence Record | Owner | Status |
|---|---|---|---|---|---|
| 1 | `SC-05` · Path & scope boundary | Exact 213 allowlisted paths exist with disjoint WP1–WP8 ownership; zero extra/temp/source/binary/secret files; `src/` and `tests/` contain READMEs/fixtures only | File inventory + `V1` | Coordinator (`WP1`) | `pending` (awaiting integration) |
| 2 | `SC-05` · Protected workspace & read-only refs | `Projects Twow` never accessed; all 16 `references/` repos match pinned HEAD/origin/clean status (`V3`); `references/clone-manifest.json` SHA-256 unchanged (`490C8D7D5F821F14F436F82F7C623551EC77C4EE731D8E6B2388CE34F602DC02`); `docs/prompts/` untouched | `V3` before/after log | Coordinator (`WP1`) & QA Reviewer (`WP6`) | `pending` (awaiting integration) |
| 3 | `SC-05` · Governance & navigation | `README.md` preserves intent and `G3`–`G5` labels; `AGENTS.md` puts path guards & gates first; `THIRD_PARTY_NOTICES.md` links all 16 notices; `docs/index.md` navigates cleanly | Manual review + `V1` link check | Coordinator (`WP1`) | `pending` |
| 4 | `SC-01` · Strict parse & schema graph | All JSON/YAML/workflow files parse cleanly (`V2`); all 15 Draft 2020-12 schemas (10 `WP4` + 5 `WP8`) compile with `--spec=draft2020 --strict=true` and local `-r` refs (`V4`) | `V2`/`V4` log or CI run | Build/CI Steward (`WP5`) | `pending` (local tools missing: `ajv`, `jq`, `yq`, `pwsh`) |
| 5 | `SC-02` · Positive routing & YAML/JSON parity | `minimal-flat.yaml` equals `minimal-flat.json` and `instance.example.json` (`V5`); all examples pass routed schemas with exit `0` | `V4`/`V5` log | Blueprint/Schema Architect (`WP4`) & Playtest Runner (`WP8`) | `pending` |
| 6 | `SC-03` · Structural negative routing | All 5 core + 3 playtest negatives fail their exact intended schema keyword & `instancePath` (no validator crash counted as pass) | `V4` JSON error log | Blueprint/Schema Architect (`WP4`) & Playtest Runner (`WP8`) | `pending` |
| 7 | `SC-04` · Semantic fixtures & registry | All 5 semantic fixtures pass structural validation (exit `0`) with future semantic codes recorded in `tests/fixtures/cases.json` and [validation-matrix.md](../qa/validation-matrix.md) | `V4` + registry review | Blueprint/Schema Architect (`WP4`) & QA Reviewer (`WP6`) | `pending` |
| 8 | `PT-01` (scaffold tier) · Playtest plan bytes | `examples/playtest/minimal-flat.json` matches manifest `playtest.planPath`, byte count, and SHA-256 (`V6`); `attached-runner-config.example.json` has `enabled: false`, `evidenceMode: "synthetic"`, and loopback host | `V6` + schema check | Playtest Runner (`WP8`) | `pending` |
| 9 | Reference audits & licensing | All 16 pinned audits present (`WP2` 14 + `WP7` OathForge + `WP8` turtle-agent), full 40-char SHAs, synthesis files (`capability-matrix`, `headless-writers`, `licensing-and-reuse`), `turtle-agent` marked `reference-only` / `copyleft-review` subprocess candidate | Audit review | Reference Auditor & License/Provenance Auditor | `pending` |
| 10 | Inert CI & placeholders | `eng/{workspace,solution}.placeholder.json` have `status:"design-only",toolchain:null`; `.github/workflows/scaffold-validation.yml` uses pinned stock tools, read-only perms, zero app build/deploy/game calls | Workflow review + `V2` | Build/CI Steward (`WP5`) | `pending` |
| 11 | Future-only status honesty | Zero future-runtime, client, server, extraction, `POC-01`–`POC-10`, `REC-01`–`REC-06`, `PT-02`–`PT-07`, or `PT-REC-01`–`PT-REC-06` checks marked run or passed | Review of [validation-matrix.md](../qa/validation-matrix.md) | QA Reviewer (`WP6`) | `pending` (WP6 docs enforce this; confirm across sibling packages) |
| 12 | Whitespace & encoding | UTF-8 no BOM, LF newlines with final newline; `V7` (`git diff --check`) if root is a Git repo, else explicit file inspection | `V7` / manual check | Build/CI Steward (`WP5`) | `pending` |

## Sign-Off Record (Fill at G2 Integration)

- **Integration date:** `<pending>`
- **Coordinator sign-off:** `<pending>`
- **Build/CI Steward sign-off:** `<pending>`
- **QA Reviewer sign-off:** `<pending>`
- **Blocked items carried forward:** `<record missing local tools or deferred CI checks>`
