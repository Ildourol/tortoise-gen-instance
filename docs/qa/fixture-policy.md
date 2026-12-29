# Fixture Policy

> **Phase status:** G0–G2 scaffold only. No game bytes, extracted assets, binaries, artwork, audio, credentials, or real player/server captures may enter this repository or scaffold.
> Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`. Keep `references/` and `docs/prompts/` read-only.

## Purpose

This document defines the strict boundary between **declarative scaffold fixtures** (authorized now at G0–G2) and **local gated game/runtime fixtures** (requiring G3–G5 approval and remaining outside tracked repository content).

## Fixture Classes

| Class | Location | Allowed Contents | Purpose | Gate / Approval | Redistribution |
|---|---|---|---|---|---|
| **Schema examples (synthetic)** | `examples/blueprints/`, `examples/contracts/`, `examples/playtest/`, `blueprints/` | Original fictional JSON/YAML metadata, synthetic IDs (`fixture-turtle-7272`, map `60001`/`60002`, trigger `65001`, creature `61001`, spawn `71001`, object `62001`, spawn `72001`, loot `63001`, item `64001`), placeholder digests labeled synthetic | Structural validation (`SC-02`), YAML/JSON parity, contract review | G0–G2 | Project-owned synthetic text only; zero game bytes |
| **Structural negative fixtures** | `tests/fixtures/invalid/` | Minimal single-defect mutations of valid synthetic examples (5 core + 3 playtest) | Verify validators reject invalid data with expected `keyword` & `instancePath` (`SC-03`) | G0–G2 | Project-owned synthetic text only |
| **Semantic fixtures** | `tests/fixtures/semantic/` | Structurally valid JSON containing exactly one intentional semantic defect (5 fixtures) | Structural pass check (`SC-04`) now; semantic validator test later (G4) | G0–G2 (structural); G4 (semantic) | Project-owned synthetic text only |
| **Case catalogs** | `tests/fixtures/cases.json`, `fixtures/{generation,cli,porting}.cases.json` | Declarative metadata routing subjects, schemas, expected codes, pointers, owners, and future-only prose descriptions | Traceability and future test planning | G0–G2 | Project-owned declarative text only |
| **Gated local client/server fixtures** | Authorized isolated storage outside repo (`local-data/` docs only; raw bytes ignored) | User-supplied local `vanilla-5875` and `turtle-7272` archives, specimens (`SPEC-*`), DBCs, extracted maps/VMAPs/MMAPs, DB snapshots | Format verification, independent readback, `POC-01`–`POC-10`, `REC-01`–`REC-06` | G3 (edit/slot), G4 (readback/build), G5 (runtime) | **Never committed or redistributed.** Only sanitized metadata, digests, and bounded excerpts enter shared evidence. |
| **Private playtest runtime config/traces** | Operator-managed private slot outside repo (`playtest/` docs only) | Upstream `settings.json`, bearer token file, account credentials, raw RPC stderr, raw event dumps | Approved isolated `turtle-agent` runs (`PT-02`–`PT-07`) | G5 | **Never committed or shared.** Only redacted typed telemetry/feedback linked by opaque aliases may be shared. |

## Mandatory Metadata for Every Fixture

Every checked-in fixture registered in `tests/fixtures/cases.json` must record:
1. `caseId` (unique stable token)
2. `subjectPath` (workspace-relative portable lowercase slash path)
3. `schemaId` (local registered Draft 2020-12 schema identifier)
4. Valid base and companion paths (where applicable)
5. Single mutation or setup description
6. `tier` (`structural`, `semantic`, `parser`, or `future-runtime`)
7. Expected schema keyword and/or stable uppercase diagnostic code
8. Canonical RFC 6901 `instancePath`
9. `severity` (`error` for all 10 core + 3 playtest negatives)
10. Acceptance evidence status (`pending` until run)

Every **future local gated fixture** recorded during [local-input-preflight.md](../runbooks/local-input-preflight.md) must additionally carry:
- **Source identity:** Repo/archive alias, logical path, size, SHA-256 digest (no host secrets or raw user paths).
- **Profile binding:** Exact client profile (`vanilla-5875` or `turtle-7272`), build, locale, or server dialect/schema fingerprint. A `5875` fixture never substitutes for a missing `7272` fixture.
- **Expected behavior:** Operation tested, independent reader pair, and pass/falsification criterion.
- **Redistribution & provenance status:** Confirm whether raw bytes are local-only (default for all Blizzard/Turtle WoW assets).
- **Safe evidence location:** Sanitized excerpt/report path separate from raw captures.

## Rules & Prohibitions

1. **Zero game content in Git/scaffold:** Do not fetch, extract, render, pack, encode, or commit ADT/WDT/WDL/DBC/MPQ/WMO/M2/BLP bytes, screenshots, audio, fonts, or upstream test binaries.
2. **Zero secrets or credentials:** Synthetic configs (`attached-runner-config.example.json`) must set `enabled: false`, `evidenceMode: "synthetic"`, and use opaque aliases only. Never store passwords, tokens, or real realm endpoints in fixtures.
3. **Zero fabricated results:** Placeholder byte counts and digests in `examples/contracts/bundle-manifest.example.json` must be explicitly labeled synthetic. Never invent an observed client capture, DBC row count, or runtime pass.
4. **No cross-contamination of reference repos:** Do not copy upstream `turtle-agent` dungeon plans, `OathForge` test scripts, or reference fixtures into this project. All fixtures are original synthetic descriptions.
5. **Single-defect discipline:** Negative fixtures isolate exactly one defect so validator assertions stay unambiguous. Do not stack unrelated errors in one negative file.
6. **JSON/YAML strict subset:** Blueprint fixtures stay within the strict subset (no duplicate keys, custom tags, aliases, merge keys, NaN, or Infinity). `examples/blueprints/minimal-flat.yaml` must parse to the exact same JSON data model as `examples/blueprints/minimal-flat.json`.
7. **Archive/bundle path safety:** Logical archive paths and bundle artifact paths must reject parent traversal (`..`), leading separators, drive/device/UNC prefixes, ADS colons, control chars, terminal spaces/dots, and Windows-reserved segments.
8. **Synthetic ID isolation:** Synthetic IDs (`60001`–`72001`, etc.) never reserve real IDs in any client or server database.

## Future Local Specimen Selection Policy

When G3/G4 authorizes local specimen capture, follow [local-input-preflight.md](../runbooks/local-input-preflight.md) and `docs/compatibility/format-matrix.md`:
- Label each capture `common-path` (same effective logical path in both profiles) or `profile-specific` (target-added/changed companion).
- Use independent readers or a bounded structural check (two wrappers around the same reader or generated table do **not** satisfy independence).
- Record `observed-present`, `observed-absent` (with search bounds), or `inconclusive` independently of check pass/fail status.
