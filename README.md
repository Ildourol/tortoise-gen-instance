# tortoise-gen-instance (`hmd` — Headless Map Design)

A **headless (no-window, script-driven) WoW 1.12.1 / Turtle WoW 1.18.1 map and dungeon instance compiler**.

> **Status:** Working offline `hmd` CLI (`v0.1.0`, Node.js `26.14.0`, TypeScript `5.9.3`). All offline design, synthesis, format verification, bundle publication, rollback checking, and playtest dry-run/validation flows run locally. Built example dungeons are distributed separately under [GitHub Releases](https://github.com/Ildourol/tortoise-gen-instance/releases).

---

## The Idea

Designing a custom WoW dungeon or zone normally requires heavy GUI map editors (Noggit, Salmiak, etc.), manual MPQ packing, error-prone DBC hex edits, and hand-written server SQL.

**`tortoise-gen-instance`** replaces that manual workflow with a deterministic, blueprint-driven compiler:

```text
JSON / YAML Blueprint (rooms, corridors, props, mobs, boss, chest, theme)
        │
        ▼
  hmd CLI (TypeScript, headless, deterministic)
        │
        ├── 1. Client Patch (patch-X.mpq)
        │      • ADT / WDT / WDL terrain + M2/WMO doodad placements
        │      • Merged Map.dbc & AreaTable.dbc rows (collision-checked)
        │      • Minimap BLP + md5translate.trs
        │
        ├── 2. Sanity Checks & Optimization
        │      • Bounding-box collisions, floating/unsupported props
        │      • Corridor widths, seam checks, deterministic seed replay
        │
        ├── 3. Visual Preview
        │      • CPU-only top-down PNG map preview before launching the game
        │
        ├── 4. Server Deliverables
        │      • Paired forward + rollback SQL (map_template, creatures, loot, teleports)
        │      • C++ instance/boss module scaffold
        │      • Server extraction instructions for maps / vmaps / mmaps
        │
        └── 5. Playtest Plan Artifact
               • Deterministic turtle-agent dungeon plan for external automated QA
```

The compiler targets:
- **Compatibility baseline:** Vanilla WoW `1.12.1.5875` (`vanilla-5875`)
- **Acceptance target:** Turtle WoW `1.18.1` (`turtle-7272` / build `7979`)

---

## Running the `hmd` CLI

Requires Node.js (`engines.node: "26.14.0"` in [package.json](package.json)) and npm dependencies:

```sh
npm install
npm run check   # tsc --noEmit
npm test        # node --test tests/*.test.ts
npm run build   # tsc
npm run verify  # check + test + build + CLI smoke test
```

### Example Workflow

```sh
# Help, version, and environment diagnostics
node src/cli/main.ts --help
node src/cli/main.ts --version
node src/cli/main.ts doctor

# End-to-end offline dungeon generation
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

---

## Repository Structure

| Path | Contents |
|---|---|
| `src/` | TypeScript `hmd` CLI, blueprint/compiler pipeline, binary format readers/writers (`ADT`, `WDT`, `WDL`, `DBC`, `MPQ`, `BLP`, `WMO`, `M2`), preview renderer, rollback checker |
| `schemas/` | Draft 2020-12 JSON schemas for blueprints, plans, manifests, SQL pairs, and playtest configs |
| `examples/` & `blueprints/` | Example blueprints, contracts, and playtest specs |
| `fixtures/` & `tests/` | Contract, format, compatibility, golden, and smoke tests |
| `docs/` | Architecture, ADRs, compatibility matrices, reference audits, runbooks, checklists, and QA specs |
| `agents/` & `templates/` | Role definitions, workflows, and handoff/planning templates |
| `ports/` | Evaluation notes for external porting references |
| `scripts/` & `eng/` | Validation scripts and toolchain pins |

Start at [docs/index.md](docs/index.md) for the full documentation map.

Key governance files:
- [AGENTS.md](AGENTS.md) — path guards, G0–G6 gate table, WP1–WP8 ownership routing, and rollback rules
- [CONTRIBUTING.md](CONTRIBUTING.md) — contribution and handoff conventions
- [CHANGELOG.md](CHANGELOG.md) — change log
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — provenance index for all 16 read-only reference repositories (not vendored or committed)

---

## Safety & License

- **No upstream reference repos committed:** `references/` (16 independent Git repositories) are strictly read-only inspection inputs and are not included in this repository.
- **No secrets or credentials:** real tokens, `.env` files, and live server credentials are excluded.
- **Always back up before modifying any client, server, or database**, and keep paired rollback SQL + checksum manifests.
- **License status:** No project license is currently assigned. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [docs/references/licensing-and-reuse.md](docs/references/licensing-and-reuse.md) for external reference provenance.
