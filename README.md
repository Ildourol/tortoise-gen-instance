# Project Headless Map Design

Stage 1 workspace for building a **headless (no-window, script-driven) WoW 1.12.1 / Turtle WoW `1.18.1` (build `7272`) map and instance compiler**.

> **Current Status:** Offline headless `hmd` CLI application implemented (`v0.1.0`, Node.js `26.14.0`, TypeScript `5.9.3`). All offline design, synthesis, format verification, bundle publication, rollback review, and playtest dry-run/validation flows run locally with synthetic profiles. Live client edits, real DB/server mutations, and attached `playtest attach` runs remain gated on future **G3–G5** operator approval against an isolated test server.

## Goal

Turn a simple JSON/YAML dungeon or map blueprint (reusing existing in-game `1.18.1` / `7272` assets: `WMO` buildings, `M2` props, creatures, spells, and textures) into:

1. **Client patch files** (`ADT` / `WDT` / `WDL` + selected `DBC` rows -> new `patch-X.mpq` for later review and installation).
2. **Automated geometry/layout sanity checks** (bounding-box collisions, unsupported/floating props, narrow corridor widths, and seam checks).
3. **Deterministic top-down preview images** (`.png`) for visual review before launching the game.
4. **Server-side deliverables** (SQL spawns, loot, items, quests, C++ boss/instance module, and matching rollback SQL). Server map extraction and navigation data (`maps`/`vmaps`/`mmaps`) are profile-dependent follow-up requirements.
5. **Attached playtest plan artifact** (a deterministic `turtle-agent` dungeon plan emitted as a compiler bundle artifact for an instance requesting attached playtesting, executed later by a separately installed external agent on an approved isolated test server).

Use stock WoW `1.12.1.5875` (`vanilla-5875`) as a compatibility baseline and Turtle WoW `1.18.1.7272` (`turtle-7272`) as the acceptance target. Record evidence separately for both profiles. The checked-in synthetic profile `fixture-turtle-7272` authorizes no runtime writes.

## Running the `hmd` CLI

Requires Node.js (`engines.node: "26.14.0"` in [package.json](package.json)) and installed npm dependencies (`npm run check`, `npm test`, `npm run build`, `npm run verify`).

```sh
# Help, version, and environment checks
node src/cli/main.ts --help
node src/cli/main.ts --version
node src/cli/main.ts doctor
node src/cli/main.ts doctor --help

# Output formatting and dialect flags
node src/cli/main.ts --pretty doctor
node src/cli/main.ts --compact --dialect scaffold doctor
node src/cli/main.ts --fields id,sha256 schema receipt

# End-to-end offline workflow
node src/cli/main.ts init <pack-dir>
node src/cli/main.ts new instance <slug> --seed 0
node src/cli/main.ts validate <blueprint> --tier preflight   # or --tier full
node src/cli/main.ts plan <blueprint>
node src/cli/main.ts optimize <blueprint> --out <review-dir> --iterations 20 --evaluations 256
node src/cli/main.ts compile <blueprint> --plan-sha256 <sha> --out <bundle-dir>
node src/cli/main.ts preview <blueprint> --out <view-dir>
node src/cli/main.ts inspect mpq <file.mpq>
node src/cli/main.ts rollback check <bundle-dir> --receipt <receipt.json>
node src/cli/main.ts playtest validate <bundle-dir> --receipt <receipt.json>
node src/cli/main.ts playtest dry-run <bundle-dir> --receipt <receipt.json>
node src/cli/main.ts export <bundle-dir> --receipt <receipt.json> --out <export-dir>
```

### What Works Today vs. G3–G5 Boundaries

- **Implemented offline:** `doctor`, `schema`, `init`, `new world|area|instance`, `plan`, `validate` (`preflight` / `full`), `optimize` (including `--dry-run`), `compile` (atomic bundle publication with `--plan-sha256` verification), `preview` (deterministic CPU-only PNG), `pack-mpq`, `inspect adt|wdt|wdl|dbc|mpq|blp|wmo|m2`, `rollback check`, `playtest plan|validate|dry-run|analyze`, and `export`.
- **Gated / unavailable in offline CLI:** `playtest attach` refuses without explicit G5 `--approval <ref>` (`exit 3`) and reports unavailable in offline mode (`exit 6`). No live DB connection, game client launch, real ID reservation, or `patch-X.mpq` installation occurs.

## Documentation Entry Point

Start at [docs/index.md](docs/index.md) for the complete navigable map of contracts, ADRs, audits, compatibility matrices, playtest specs, runbooks, checklists, and QA specifications.

Key governance and project files:

- [AGENTS.md](AGENTS.md) — path guards, phase boundaries, G0–G6 gate table, WP1–WP8 exclusive ownership routing, retry/rollback rules, and reporting rules.
- [CONTRIBUTING.md](CONTRIBUTING.md) — ownership, citation format, change review, checks, and handoff protocol.
- [CHANGELOG.md](CHANGELOG.md) — release/scaffold change log.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — inspection-only provenance index for all 16 pinned read-only reference repositories.
- [docs/project/scope.md](docs/project/scope.md) — output classes, Phase 1 boundary, and smallest POC.
- [docs/project/milestones.md](docs/project/milestones.md) — staged milestones and verifiable exit evidence.
- [docs/project/glossary.md](docs/project/glossary.md) — canonical project terminology.
- [docs/project/open-questions.md](docs/project/open-questions.md) — unresolved decisions with owners and gates.
- [docs/project/risk-register.md](docs/project/risk-register.md) — tracked risks, mitigations, owners, and gate links.

## Input and Output Boundary

- **Authorized inputs (future compiler):** explicit, immutable local snapshots (versioned blueprint JSON/YAML, target profile, asset catalog, ID allocation ledger, and user-supplied local game data under authorized isolated locations). Never infer ambient state, connect to live databases, or fetch game content from the network.
- **No game assets in repo:** do not commit game bytes, artwork, audio, credentials, real patch slots, or reserved IDs. Only original synthetic fixture descriptions and placeholder manifests live in this scaffold.
- **Protected sibling workspace:** `C:\Users\Admin\AntigravityProfiles\Projects Twow` is strictly off-limits in all current work.
- **Read-only reference tree:** `references/` (16 independent Git repositories + `clone-manifest.json`) and `docs/prompts/` are strictly read-only.

## Reference Tools Audited (Read-Only)

All 16 pinned reference repositories are indexed with exact commits, origins, and license statuses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and audited under [docs/references/README.md](docs/references/README.md):

- **Primary map-editor candidates:** `ViggoL/salmiak` and fork `celguar/salmiak` — C# WoW 1.12 map editor with `.wmproj` project files, MPQ merging, DBC edits, and server export.
- **Format/water reference:** `pkuzic/noggit-cinder` — Vanilla 1.12.1 / Turtle WoW fork of Noggit Red (MCLQ water, v256/v257 M2).
- **Additional format, CLI, and tooling references:** `adonikaner/vale`, `gitlab.com/stonegiant/stonegiant`, `warcraft-rs`, `Warcraft.NET`, `DBCD`, `WoWDBDefs`, `wow_dbc`, `OathForge` (MIT, port evaluation only), `warcraft_cli`, `wow-alchemy`, and `WoW-Map-Asset-Parser`.
- **External playtest subprocess candidate:** `tortoisebots/turtle-agent` (`AGPL-3.0-or-later`, isolated external subprocess boundary only).
- **Reference only (do not mix cores):** `Yafrovon/MangosSuperUI`.

No upstream code, definitions, fixtures, binaries, or game data are vendored or adopted in Phase 1.

## Staged Plan and Milestones

See [docs/project/milestones.md](docs/project/milestones.md) for exact exit criteria:

1. **Stage 1 / Scaffold (`G0–G2`, current):** audit references read-only under `references/`, establish governance, ADRs, architecture/compatibility/playtest docs, Draft 2020-12 schemas, synthetic fixtures, templates, runbooks, and scaffold validation CI.
2. **Design & Minimal Prototype (`G3–G4`, future):** finalize toolchain selection (ADR 0002), approve isolated edit/build scopes, build the headless prototype and tiny POC (flat ground + 1 existing WMO building + 1 portal + 1 boss + 1 chest + top-down preview PNG + rollback SQL + emitted `turtle-agent` plan).
3. **Format & Readback Verification (`G4`, future):** execute fixture-based readback across `vanilla-5875` and `turtle-7272` specimens (`SPEC-*`) and recovery checks (`REC-01`–`REC-06`).
4. **Approved In-Game / DB / Playtest Acceptance (`G5–G6`, future):** verify on an isolated Turtle WoW `1.18.1` (build `7272`) client and compatible server (`POC-01`–`POC-10`, `PT-01`–`PT-07`) before scaling up to full instances.

## Validation and Checks

Run TypeScript typecheck, Node tests, and build checks via [package.json](package.json):

- `npm run check` (`tsc -p tsconfig.json --noEmit`)
- `npm test` (`node --test tests/*.test.ts`)
- `npm run build` (`tsc -p tsconfig.json`)
- `npm run verify` (typecheck + tests + build + CLI smoke check)

For scaffold and pinned-reference governance checks (`V1–V7`), follow [docs/runbooks/scaffold-validation.md](docs/runbooks/scaffold-validation.md) and [eng/validation/README.md](eng/validation/README.md). Detailed CI pins live in `.github/workflows/scaffold-validation.yml` and [eng/toolchain.md](eng/toolchain.md).

## Safety Note

Keep target Turtle WoW workspace (`C:\Users\Admin\AntigravityProfiles\Projects Twow`) untouched until explicitly approved (`G3` edits, `G4` build, `G5` DB/server test). The offline `hmd` CLI grants none of `G3`, `G4`, `G5`, or `G6`.

## License Status

**No project license is assigned.** See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [docs/references/licensing-and-reuse.md](docs/references/licensing-and-reuse.md) for inspection-only provenance of external references.
