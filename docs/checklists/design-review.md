# Checklist: Design Review (`G1` / `G2`)

> **Phase status:** Design & provenance review for **G1 · Design and provenance**.
> Verifies dependency direction, data boundaries, coordinate/format honesty, licensing separation, and inert templates. No runtime approval is granted here.

## Observable Assertions

| # | Area | Design Assertion | Evidence / Contract | Owner | Status |
|---|---|---|---|---|---|
| 1 | Headless core boundary | Compiler core has zero dependency on GUI, viewport, OpenGL/GPU, browser, Electron, live DB, game client, or `turtle-agent` libraries | `docs/architecture/overview.md`, `docs/references/headless-writers.md` | Architect (`WP3`) | `pending` |
| 2 | Profile separation | `vanilla-5875` (comparison baseline), `turtle-7272` (acceptance target), and `fixture-turtle-7272` (synthetic, zero verified writes) are strictly separated; all profile captures start `pending` | `docs/compatibility/client-matrix.md`, `format-matrix.md` | Format/Client Specialist | `pending` |
| 3 | Specimen & reader independence | Every `SPEC-*` row defines two pending records (`-5875` and `-7272`) and pairs genuinely independent readers or bounded structural checks | `docs/compatibility/format-matrix.md`, `dbc-layouts.md` | Format/Client Specialist | `pending` |
| 4 | Coordinate & edge math | `COORD-01`–`COORD-06` hand-recomputed; rational tile/chunk grid (`T=1600/3`, `C=100/3`), closed north/west & open south/east bounds, signed support gap, and pixel-center projection documented as candidate bindings pending profile proof | `docs/architecture/coordinates.md` | Architect (`WP3`) | `pending` |
| 5 | Area ownership & generation modes | `create-map` (world/instance) and `edit-area` (baseline assertion, no implicit footprint expansion) defined; chunk indices `66,67,82,83` verified for `(32,31)` `x=2..3, y=4..5` | `docs/architecture/generation.md`, `area-ownership.md` | Architect (`WP3`) | `pending` |
| 6 | CLI wire protocol | `hmd` command table, global-before-command rule, stdout/stderr single JSON contract, exit codes `0`–`6`, `--dry-run`, `--fields` / `--fields-strict`, and zero apply/deploy/RPC verbs in compiler | `docs/architecture/cli-contract.md`, `fixtures/cli.cases.json` | Architect (`WP3`) & `WP4` | `pending` |
| 7 | Artifact bundle & determinism | Canonical layout (`client/loose`, `client/patch`, `preview`, `server/sql`, `server/module`, `reports`, `playtest/dungeons`), staging/completion marker rules, timestamps excluded from canonical payload | `docs/architecture/artifact-bundle.md`, `determinism.md` | Architect (`WP3`) | `pending` |
| 8 | Server dialect & rollback | VMaNGOS-oriented worksheet keeps core/schema unknown until observed; `serverSchemaSha256` & full server fingerprint separate; forward/rollback SQL & C++ module forms are inert Markdown; ownership-aware idempotency & no-op rules defined | `docs/compatibility/server-cores.md`, `templates/export/*` | Server/SQL/Script Specialist | `pending` |
| 9 | ID allocation registry | Scoped physical uniqueness domains, serialized reservation authority, lifecycle (`proposed → reserved → committed → rolled-back → retired`), synthetic IDs marked fixture-only | `docs/adr/0009-scoped-id-allocation.md`, `templates/planning/id-allocation-registry.md` | Server/SQL/Script Specialist | `pending` |
| 10 | OathForge port boundaries | All 16 `world/` and 4 `server-data/` files + adjacent modules classified `D`/`P`/`X`; every `P` row has positive + refusal witnesses in `fixtures/porting.cases.json` | `ports/oathforge-1.12/*`, `docs/references/audits/OathForge.md` | `WP7` Lead & Format Specialist | `pending` |
| 11 | Attached playtest boundary | `turtle-agent` kept as external subprocess under `copyleft-review`; `loginBuild: 7272` and `worldBuild: 5875` tracked separately from client profiles; loopback-only authenticated RPC; redacted config/telemetry/feedback | `docs/playtest/*`, `docs/adr/0008-external-turtle-agent-playtest.md` | Playtest Runner (`WP8`) | `pending` |
| 12 | ADRs & reuse register | ADRs `0001`–`0009` indexed; runtime toolchain (`0002`) left proposed; licensing dispositions independent of technical feasibility; no project license assigned prematurely | `docs/adr/README.md`, `docs/references/licensing-and-reuse.md` | License/Provenance Auditor | `pending` |
| 13 | Risk register & open questions | Every unresolved item carries owner role, confidence, gate, evidence needed, and dependent deliverables; risks cover path escape, protected workspace, copyleft, drift, stale mmaps, leaked leases, and false playtest passes | `docs/project/risk-register.md`, `open-questions.md` | Coordinator (`WP1`) | `pending` |

## Sign-Off Record

- **Review date:** `<pending>`
- **Coordinator / Architect:** `<pending>`
- **License / Provenance Auditor:** `<pending>`
- **QA Reviewer:** `<pending>`
- **Unresolved blockers routed to `open-questions.md`:** `<pending>`
