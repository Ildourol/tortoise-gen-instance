# Project Headless Map Design — agy2 scaffolding assignment

## Mission and authorized work

You are the agy2 implementation team. Prepare the supporting workspace for a headless, script-driven map and instance compiler for WoW 1.12.1 and Turtle WoW 1.18.1, build `7272`. Preserve the existing README's intent. Use stock WoW 1.12.1 as a compatibility baseline and Turtle `7272` as the acceptance target. Record evidence separately for the two profiles.

The eventual compiler takes a small JSON or YAML blueprint, resolves existing WMO buildings, M2 props, creatures, spells and textures from user-supplied local game data, and describes or emits:

1. Client-side ADT, WDT and WDL files and selected DBC changes packaged in a new `patch-X.mpq` for later review and installation.
2. Geometry diagnostics for bounds, collisions, unsupported or floating objects, and narrow corridors.
3. A deterministic top-down PNG preview for review before any game launch.
4. Server-side spawn, loot, item and quest deliverables, a C++ boss/instance module, and a matching rollback SQL package. Server map extraction and navigation data are profile-dependent follow-up requirements.

Your deliverable is the scaffolding for that workflow. **Write no application, editor or compiler source code**, including empty or dummy source files, generated code, parser/writer prototypes, CLI entry points, application tests, SQL migrations, C++ modules, or deployment automation. YAML CI configuration and its stock validation commands, JSON Schema and synthetic declarative fixtures are permitted. Specimen SQL and module templates are Markdown field maps and review forms. Leave future source and test directories with READMEs only. Do not fetch, extract, render, pack or commit game content. Use original synthetic fixture descriptions with no game bytes, artwork, audio or credentials.

- Use `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design` as the sole work root. **Never touch `C:\Users\Admin\AntigravityProfiles\Projects Twow`**, including reading its files, probing its services, following a link into it, or pointing a task or tool at it. Resolve workspace-relative write paths and their existing parents before acting. Stop the affected operation if a symlink, junction or other redirection crosses the boundary.
- Treat all of `references/`, including Git metadata and `clone-manifest.json`, as read-only. Use existing local checkouts. Do not clone, fetch, reset, change branches, install dependencies, configure, build or launch those projects. Use Git read commands without optional index writes where applicable.
- Do not connect to a DB or game server, launch a game, apply SQL, reserve real IDs, choose a real client patch slot, build any application, or stage files for deployment. Preserve the README's later approval labels G3 for edits, G4 for build, and G5 for DB/server testing. This assignment grants none of those approvals.
- Inspect the root and any applicable instructions before writing. At reconnaissance time, the workspace root had no Git metadata and each reference was an independent repository. Do not initialize a repository or commit in a reference. If root Git metadata now exists, scope checks to that repository and preserve pre-existing user changes. Preserve existing prompt drafts under `docs/prompts/`.
- Keep compatibility, adoption and release decisions provisional until the evidence or owner approval named in the decision record exists. Do not assign a project license, vendor upstream files or bind the project to a toolchain in this phase.

## Paths and deliverables

Each leaf below is a required supporting file unless marked existing. Each brace-delimited group expands to one file per listed stem. All paths are relative to the project root. Runtime directories are documented by their parent README. Create no generated outputs.

```text
README.md                                     (existing, extend in place)
AGENTS.md
CONTRIBUTING.md
CHANGELOG.md
THIRD_PARTY_NOTICES.md
.editorconfig
.gitattributes
.gitignore
.github/
  workflows/scaffold-validation.yml
docs/
  index.md
  prompts/                                    (existing, read-only)
  project/{scope,milestones,glossary,open-questions}.md
  architecture/{overview,pipeline,coordinates,asset-resolution,cli-contract,artifact-bundle,server-export,determinism}.md
  compatibility/{client-matrix,format-matrix,dbc-layouts,server-cores}.md
  adr/
    README.md
    0001-scaffold-boundary.md
    0002-toolchain-and-adapters.md
    0003-client-profiles-and-formats.md
    0004-blueprint-and-coordinate-contract.md
    0005-asset-provenance-and-patch-policy.md
    0006-server-dialects-and-rollback.md
    0007-deterministic-bundles-and-validation.md
  references/
    README.md
    capability-matrix.md
    licensing-and-reuse.md
    audits/{salmiak,salmiak-celguar,noggit-cinder}.md
    audits/{MangosSuperUI,vale,stonegiant,warcraft-rs,Warcraft.NET,DBCD,WoWDBDefs,wow_dbc}.md
  runbooks/{scaffold-validation,local-input-preflight,future-client-smoke,future-server-smoke,future-rollback}.md
  checklists/{scaffold-acceptance,design-review,future-poc,future-release}.md
  qa/{validation-matrix,fixture-policy,evidence-format}.md
agents/
  README.md
  roles/{lead,governance,reference-auditor,architect,contract-author,build-steward,qa-reviewer,workflow-author}.md
  workflows/{parallel-scaffold,evidence-review,handoff}.md
schemas/
  README.md
  v1/{blueprint,target-profile,asset-catalog,id-allocation,diagnostics,bundle-manifest,validation-report,reference-audit}.schema.json
examples/
  README.md
  blueprints/{minimal-flat.json,minimal-flat.yaml}
  contracts/{target-profile,asset-catalog,id-allocation,diagnostics,bundle-manifest,validation-report,reference-audit}.example.json
templates/
  README.md
  planning/{adr,decision-log,work-package,handoff}.md
  content/{map-brief,encounter-brief,asset-intake}.md
  export/{server-forward-sql,server-rollback-sql,instance-module,client-install-notes,bundle-review}.md
  review/{reference-audit,validation-evidence,smoke-result}.md
eng/
  README.md
  toolchain.md
  validation/README.md
src/
  README.md
  {cli,compiler,assets,formats,geometry,preview,server-export,packaging}/README.md
  formats/{adt,wdt,wdl,dbc,mpq,wmo,m2}/README.md
tests/
  README.md
  {contract,compatibility,golden,smoke}/README.md
  fixtures/
    README.md
    invalid/{missing-target,invalid-tile,unknown-property,unsafe-archive-path}.json
    semantic/{duplicate-id,dangling-ref,profile-mismatch,case-collision}.json
    cases.json
artifacts/
  README.md
local-data/
  README.md
```

### Governance and navigation

- Extend `README.md` with present status, a docs entry point, input/output boundary, staged milestones and the current way to validate the scaffold. Keep the existing goal, reference context and approval labels. In `AGENTS.md`, state exact path guards, phase boundaries, ownership routing, tooling and reporting expectations. Point to details instead of duplicating them.
- In `CONTRIBUTING.md`, specify ownership, evidence citations, change review, checks and handoff format. Use `CHANGELOG.md` for the first unreleased scaffold entry. `THIRD_PARTY_NOTICES.md` indexes inspection-only dependencies and data sources and links to the detailed audit. A license text or attribution for shipped code belongs to a later adoption decision.
- `docs/index.md` is the navigable entry point for contracts, decisions, references, workflows, future operations and validation. `scope.md` defines the supported output classes and the smallest proof of concept (flat ground, one existing building, one portal, one boss, one chest, preview and rollback). `milestones.md` assigns verifiable exit evidence for scaffold, headless prototype, fixture-based format verification and approved in-game/DB acceptance. `glossary.md` defines project terms, including archive path, DBC profile, synthetic ID, tile and server dialect. `open-questions.md` records unresolved items with an owner role, confidence, decision gate, evidence needed and dependent deliverables.
- `.editorconfig` defines UTF-8, consistent newlines, final newline and per-format indentation. `.gitattributes` normalizes owned text and describes binary handling if binary output is added later. `.gitignore` covers the local reference tree, local inputs, generated artifacts, scratch results, IDE/build caches and local configuration. Preserve tracked documentation under `artifacts/` and `local-data/` with explicit exceptions. Keep evidence examples under `examples/` or `tests/fixtures/`.

### Reference audit

Treat the following as inspection leads. All 11 local HEADs matched the manifest at reconnaissance time. Re-read the local manifest and record the full observed SHA, expected prefix, and upstream URL for each audit. If there is a mismatch, preserve the checkout and mark the evidence accordingly. Cite pinned paths with a symbol and line where useful. Distinguish a README claim, an inspected call path or test, and target-build verification. Use these evidence labels consistently: `documented`, `source-inspected`, `fixture-verified` (only with observed results) and `unknown`. Absence of evidence is `unknown` unless bounded negative inspection is explicitly recorded. None of the leads below establishes Turtle `7272` compatibility.

| Checkout and manifest prefix | Start here | Specific question and observed license material |
|---|---|---|
| `salmiak` `b5f61b0` | `Salmiak.sln`, `Salmiak.Core/Salmiak.Core.csproj`, `Salmiak.Core/Formats/{AdtWriter,WdtFile,DbcFile,ServerMapFile}.cs`, `Salmiak.Core/IO/MpqArchiveWriter.cs`, `Salmiak/GlViewport.{Project,Export}.cs` | Trace an export from viewport/project state to the core calls. The core targets `net9.0` and lists SharpZipLib and MySqlConnector. Rendering and the WPF app have separate projects. Verify WDL and full export orchestration individually. No tracked license file was found in the initial check. Require explicit permission before reuse. |
| `salmiak-celguar` `92e42a1` | Corresponding project, viewport and format files, plus `Salmiak.Core/IO/AdtShadowInjector.cs` and README shadow/water notes | Compare directly with the primary checkout. Trace the actual MCSH and MCLQ differences and note where behavior depends on renderer or viewport state. No tracked license file was found in the initial check. Require explicit permission before reuse. |
| `noggit-cinder` `f0cbf27` | `VANILLA-1.12-SUPPORT.md`, `CMakeLists.txt`, `src/noggit/{MapTile.cpp,MapChunk.cpp}`, `src/external/` | Verify the Vanilla save path and the documented MCLQ, MH2O, MFBO, MCCV and WDT flag behavior. Inspect M2 v256/v257 read limits and client-specific archive/DBC assumptions. `COPYING` has GPLv3 text. Track embedded components separately. |
| `MangosSuperUI` `c04f490` | `MangosSuperUI.sln`, `MangosSuperUI/MangosSuperUI.csproj`, `MangosSuperUI/Services/WorldPacks/AdtDocument.cs`, `MangosSuperUI/Services/{AdtPatcherService,WdtReader}.cs`, `THIRD_PARTY_NOTICES.md` | Reference for content and world-pack delivery. Identify the declared core and DB dialect for each example. Keep SuperUI-specific assumptions out of the Turtle contract. `LICENSE` has GPLv2 text. Verify grant terms independently. |
| `vale` `38550d5` | `Cargo.toml`, `README.md`, `EDITOR.md`, `crates/{assets,edit,mangos,cli,editor}/` | Check the renderer-free editing model, lossless ADT editing, overlay staging, publishing and vmangos migration semantics independently. The project manifest declares GPL-3.0-or-later. Audit `vendor/` separately if a component becomes a candidate. |
| `stonegiant` `2675c52` | `CMakeLists.txt`, `CMakePresets.json`, `src/{libstonegiant-formats,libstonegiant-archive,stonegiant-headless,stonegiant-roundtrip}/`, `test/` | Find headless and round-trip entry points and their dependencies, including which modes still need graphics. README treats 3.3.5a as trusted and other MPQ clients as beta. `COPYING` has GPLv3 text. Read `THIRD-PARTY-NOTICES.md` for subcomponents. |
| `warcraft-rs` `476dd27` | Workspace `Cargo.toml`, `rust-toolchain.toml`, `file-formats/world-data/wow-{adt,wdt,wdl}/`, `file-formats/archives/wow-mpq/`, `file-formats/graphics/wow-{m2,wmo}/`, `file-formats/database/wow-cdbc/` | Test the README's Vanilla support claim against each crate's dispatch and fixture coverage, separating reader/writer, new-file/edit/round-trip and native dependencies. Check API/toolchain fit. MIT and Apache-2.0 license files are present. |
| `Warcraft.NET` `7789b2e` | `Warcraft.NET.sln`, `Warcraft.NET/Warcraft.NET.csproj`, `Docs/{ADT,WDT,WDL,WMO,M2}.md`, `Warcraft.NET.Tests/` | Use chunk docs and implementation for format comparison. Published targets in the local README start at 3.3.5. Treat 1.12 write support as unestablished. `LICENSE` has GPLv3 text. |
| `DBCD` `7230c49` | `DBCD.sln`, `DBCD/DBCD.csproj`, `DBCD.IO/DBCD.IO.csproj`, `DBCD.IO/Readers/WDBCReader.cs`, `DBCD.IO/Writers/WDBCWriter.cs` | Separate WDBC reader/writer evidence from the README's broader DB2 caveats. Record DBDefsLib dependency, current `net10.0;net11.0` targets, local-only definition loading and testing required for localized fields and string offsets on `7272`. MIT license. |
| `WoWDBDefs` `f707151` | `LICENSE.md`, `definitions/{Map,AreaTable,AreaTrigger,LiquidType}.dbd`, `manifest.json`, `code/C#/DBDefsLib/` | Inspect per-table build blocks. `Map.dbd` includes `1.12.1.5875`. The modern-oriented root manifest cannot establish Vanilla table availability. Reconcile the legacy LiquidType definition block with Noggit's note about table absence in its tested client before making any presence claim. Code and data grants differ, BSD-3-Clause and CC BY-SA 4.0 respectively. |
| `wow_dbc` `cb5279b` | `Cargo.toml`, `rxml/`, `wow_dbc/src/vanilla_tables/`, `wow_custom_dbc/`, `wow_dbc_converter/` | Compare generated Vanilla row definitions and WDBC write behavior with WoWDBDefs and the intended profile. Trace generated-definition provenance through the sources named in the README. MIT and Apache-2.0 license files are present. |

Use the audit template to capture language, project entry points, UI/native dependencies, data providers, fixture origin, known limits, read/write/round-trip coverage by format, and the next smallest verification. For Salmiak, trace inputs, in-memory state, side effects and corresponding pure data or serialization functions line by line through both export paths. Report an architecture lead separately from any code reuse recommendation. Compare Salmiak/celguar with Noggit Cinder for legacy ADT, warcraft-rs for WDL and isolated binary I/O, and DBCD/WoWDBDefs/wow_dbc for DBC layouts. Avoid copying upstream code or DBD data into the scaffold.

In `capability-matrix.md`, use one row per material repo/format/operation pair. Include profile, direction, confidence, pinned evidence, runtime and license concerns, proposed use, and what would falsify compatibility. Flag gaps in WDL generation, WDBC localization, archive precedence, and server extractor support. In `licensing-and-reuse.md`, record which component and exact license evidence apply, absence of permission where relevant, dependency/data distinctions, provenance and approval required before adopting or distributing. Use inspection-only status for every checkout in this phase.

### Architecture and decision records

Write design documentation with named boundaries and data flow. Limit implementation discussion to responsibilities, inputs, outputs, failure semantics and evidence needed.

| Document | Required content |
|---|---|
| `architecture/overview.md` | Text diagram of CLI boundary, normalization, asset providers, geometry, output adapters and validation. Include dependency direction with the core independent of GUI, renderer, game client, DB and core target. Distinguish blueprint model, asset metadata, target capabilities and staged output bundle. |
| `architecture/pipeline.md` | Stages for input, structural validation, normalization, profile/schema checks, read-only asset preflight, geometry, export planning, eventual artifact emission, verification and manifest finalization. Specify stage input/output ownership, read/write side effects, scope of dry run, and failure handling including partial output isolation. |
| `architecture/coordinates.md` | A proposed blueprint-local convention (units in game yards, +Z up, explicit yaw in degrees, documented right-handed frame), anchor, rotation order and tile indexing. Include synthetic origin, translated anchor, quarter-turn and tile-edge examples. Mark game-world axis mapping, real tile origin/quantization and numeric tolerances pending verification. Define eventual AABB transform inputs, approved overlap exemptions, support-height checks, clearance measurement and behavior when collision geometry is unavailable. |
| `architecture/asset-resolution.md` | Symbolic blueprint IDs, logical archive paths, allowed kinds, provenance and effective source selection. Define slash/case normalization rules for comparison, preserve original spelling, and address path traversal, duplicate normalized keys, and ambiguous precedence. Cover WMO root/group references, M2 versions, texture and creature/spell ID lookups. No network fallback, no asset bytes in review fixtures. |
| `architecture/cli-contract.md` | Future interface for `validate`, `plan`, `preview`, and `compile`, with documented flags and inputs, stdout/stderr and diagnostics, output ownership, dry-run behavior, exit categories and overwrite rules. Include a command behavior table. Mark commands as unavailable in this stage. Omit apply/deploy verbs. |
| `architecture/artifact-bundle.md` | Proposed bundle layout `client/loose/`, `client/patch/`, `preview/`, `server/sql/`, `server/module/`, `reports/` and a manifest at its root. File role, path, digest and target provenance. Decide staging/completion marker semantics and failure visibility. Document PNG orientation, scale, legend, bounds, WMO/M2 footprints, portal/encounter locations and diagnostic overlays. |
| `architecture/server-export.md` | Logical server entity and ID mapping, references and dependency order, independence of client DBC changes, and proposed forward/rollback pairing. Cover owned-row inserts, collision checks, preconditions and before-images for any future updates, reverse dependency order, guarded deletes, dry-run/apply/rollback evidence, and no DB network access from the future compiler by default. Keep scripts, content data, server map extraction and build approvals distinct. |
| `architecture/determinism.md` | Canonical inputs, stable ordering/tie-breaks, numeric limits and rounding, encoding, normalized filenames, digest representation, timestamps outside reproducible payloads, and tool/asset provenance. Define same-input bundle comparison and expected treatment of failure/incomplete states. |
| `compatibility/client-matrix.md` and `format-matrix.md` | Explicitly distinguish stock `1.12.1.5875` from Turtle `1.18.1.7272`. Track read/write/pass-through needs and fixture verification separately for ADT terrain and placement, WDT tile flags, WDL low-detail heights, DBC layout, WMO/M2/BLP as inputs, legacy MCLQ water and MPQ precedence. Avoid treating modern chunks or defaults as interchangeable. List unknowns, owner and test for each material claim. |
| `compatibility/dbc-layouts.md` | Table-level evidence for Map, AreaTable, AreaTrigger and candidate asset lookup tables. Track layout fingerprint, record/field width, locale fields, string blocks, primary/foreign keys and base-versus-target evidence. Treat table names and possible logical changes separately from proof that the table or field exists. |
| `compatibility/server-cores.md` | Describe VMaNGOS-oriented target research and distinguish CMaNGOS and SuperUI-specific references. Mark Turtle core revision, schema, dialect details, script hooks and extractor versions unknown until approved evidence exists. Specify an eventual core/schema fingerprint and refusal conditions for a mismatch. |

Each ADR has status, context, evidence, decision or open proposal, alternatives, consequences, verification and reopening trigger. ADR 0001 records the assigned scaffold boundary. Leave 0002 proposed with at least C#/.NET, Rust and mixed-tool/adapter options compared by headless feasibility, format coverage, target uncertainty, portability, licenses and verification effort. ADRs 0003–0007 record the proposed client profiles and format policy, blueprint/coordinate conventions, asset provenance and patch ownership, server dialect and rollback, and bundle/validation rules respectively. Add unresolved choices to the open-questions register via its owner. Keep runtime toolchain selection decoupled from scaffold validation tooling.

### Schemas, examples and fixtures

Use JSON Schema Draft 2020-12 with explicit versioned IDs, `$defs`, descriptions, required fields and closed object shapes. Pick a stable non-network-dependent URI namespace and register all schema documents locally for validation. Avoid time-sensitive defaults, silent coercion and unbounded free-form paths. Use `schemaVersion: 1` for document identity. Treat JSON as canonical, and specify a YAML subset mapping to exactly the same JSON data model. Require rejection of duplicate keys, custom tags, aliases and merge keys in the proposed input policy. Record which constraints the structural validator can enforce and which require the future parser or semantic validator.

| Schema | Minimum v1 contract |
|---|---|
| `blueprint` | Required project identity, target profile reference, map metadata and anchor, tile/terrain intent, placements, portal destinations, encounter and loot references, validation policy and intended artifact roles. Define map kind (world or instance), owned IDs, symbolic asset refs, tile and position types, explicit units and finite numeric ranges, model placement variants and optional later item/quest concepts. Keep POC terrain flat and water optional. Define origin, unique tile/placement identities, link targets and collision exemptions. |
| `target-profile` | Profile ID, client family/version/build and locale, supported format capabilities, source of evidence, archive precedence status, DBC layout identifiers, server dialect/schema fingerprint status and capability limitations. Represent unknowns explicitly. Maintain exact profile bindings so partial knowledge cannot imply authorization for future export. |
| `asset-catalog` | Profile and catalog identities, entries with symbolic ID, asset kind, logical path or typed numeric lookup, source alias, optional content digest, geometry metadata status and provenance. Distinguish metadata source from asset location. Require evidence for each resolution. Do not expose host paths. |
| `id-allocation` | Profile/dialect identity, namespace, symbolic identity, proposed ID, allocation state and ownership/provenance, plus placeholders for reservation evidence and collision handling. Scope allocation by core/table/type as applicable. Synthetic IDs remain fixture-only. |
| `diagnostics` | Report envelope and findings with stable code, severity, phase, message, optional document pointer and object/tile reference, and evidence/remediation fields. Define deterministic ordering and distinct representations for issues versus unavailable checks. Define how diagnostics are emitted and consumed by the validation report. |
| `bundle-manifest` | Manifest/bundle identity and status, blueprint digest, target profile, generator/version slot, dependency/provenance summary, sorted entries with relative path, artifact role, byte count and SHA-256, forward/rollback pair linkage, diagnostics linkage and evidence status. Define expected files on success and the publication rule for any later partial export. |
| `validation-report` | Subject identity, verification tier, individual check ID, status (`pass`, `fail`, `skipped`, `blocked`), expected and observed evidence, sanitized evidence location, validator version and links to diagnostics. Require reasons for skips and blockers. A scaffold pass cannot satisfy a runtime invariant. |
| `reference-audit` | Repo key, source URL, expected prefix, observed commit, license components, claims with operation/profile, repository-relative path or symbol, evidence level, reuse status and unresolved items. Supply a small JSON example matching the audit schema. Human audit Markdown remains authoritative for full observations. |

Provide a valid minimal-flat blueprint in both formats with identical data values. Use fictional paths and synthetic identifiers for one WMO placement, one portal, one boss and one chest. The fixture profile key `fixture-turtle-7272` targets build `7272` with synthetic evidence and no verified write capabilities. Use resolvable symbolic references in the matching synthetic contract examples. Show every major artifact role in the bundle manifest example and label all placeholder digests and evidence synthetic. Make the same profile key and symbolic IDs agree across examples. Check in source data examples only.

For `tests/fixtures/invalid/`, vary one isolated structural defect from the valid blueprint per file, including an unsafe logical archive path through a field actually typed as an archive path. If that field lives in the asset catalog, the case must target the asset-catalog schema. In `semantic/`, each fixture passes structural validation and represents duplicate ID, dangling reference, profile mismatch or normalized path collision. A case may reference companion valid examples by name. `cases.json` records path, schema, expected failing rule/code, and structural or semantic tier. Include the valid examples in the case matrix. Record exact case setup, so a future runner can distinguish the intended invalidity from unrelated failures.

### Templates, agent definitions and build scaffold

- Create fillable Markdown templates with a purpose line, placeholders, owner/approver, completion conditions and evidence. Planning templates cover alternatives, explicit scope, files owned, dependencies, checks and next owner. Content templates cover constraints, layout, encounter intent, client profile, asset provenance and expected QA. Export templates cover artifact naming, owned rows and keys, preconditions, dependency order, rollback match, C++ module responsibility and registration evidence, and future client placement/restore. Review templates cover evidence classification, verification scope, expected/observed results and how to reproduce. Inline empty form fields are sufficient. Keep the SQL and module forms free of executable contents.
- Define each agy2 role in `agents/roles/` with mission, input files, exact ownership, paths allowed, dependencies, acceptance checks, handoff format and escalation conditions. `agents/README.md` describes these as portable Markdown role definitions. Use any native agent metadata only if the active environment confirms that format and the assignment explicitly authorizes it. The three workflow docs cover work routing, read-only evidence review, and integrated handoff.
- The lead uses the active agy2 context and confirms eligible Antigravity provider instances from runtime discovery if delegation is available and authorized. Use observed instance IDs and the active model selection. Make independent assignments asynchronous, include the complete scope boundary in each, and use completion notifications. Avoid spawning a replacement provider or creating a new top-level thread. If the root lacks a Git base for worktrees, coordinate directory allowlists in the shared workspace. Use distinct Git worktrees only where real project history and the requested workflow support them. Tasks without a free worker slot may be queued or executed by the lead under the same ownership boundaries.
- `eng/README.md` describes stage targets and their intended task order. `eng/toolchain.md` records only the scaffold tooling needed now (JSON/YAML parser or schema validator, Markdown/path checks, CI runner) with versions to pin, platform and offline/local schema resolution assumptions. List future build and package boundaries alongside the ADR that will select the runtime toolchain. Do not add a compiler package manifest, runtime lockfile, compiler build target or empty test runner.
- `eng/validation/README.md` documents the stock-tool commands to mirror CI locally, the fixture-to-schema routing and the expected nonzero/zero outcome for negative/positive cases. `.github/workflows/scaffold-validation.yml` is a static CI definition for parsing owned YAML/JSON, checking schemas and local references, validating positives and verifying that negatives fail their intended schema check where the selected tooling can report it. Use pinned action/tool versions, read-only repository permissions and workspace-owned paths. Leave external services, production artifacts, runtime jobs and secrets out. Any check lacking an available supported tool is an identified manual check with recorded evidence. CI must surface deferred checks and must not report them as having run.
- Each `src/` placeholder README states its future responsibility, inputs/outputs, permitted dependency direction, associated ADR/schema and entry criteria. `tests/` placeholders map each verification tier to fixture policy and required evidence. `artifacts/README.md` documents ignored, isolated output roots and future retention/inspection. `local-data/README.md` documents inert examples for authorized, local-only inputs, expected metadata and the preflight boundary. No game data or runtime outputs are needed to validate the scaffold.

### QA and runbooks

- `docs/qa/validation-matrix.md` maps each requirement to a check ID, tier, owner, fixture/input, expected result, failure evidence and whether it is runnable now. Current tier: path/file boundary, presence, relative links, syntax, schemas, positive/negative fixture checks and JSON/YAML agreement. Later tiers: semantic blueprint, per-format round-trip and independent readback, deterministic bundle repeatability, geometry diagnostics, game loading, server core matching, apply/rollback recovery.
- `fixture-policy.md` distinguishes schema examples, synthetic negatives and future gated local fixtures. Require source, profile, expected behavior, redistribution permission if relevant and a safe evidence location. No borrowed game binaries or test data enter this phase. `evidence-format.md` defines exact command/tool version, check ID, exit code, relevant output or digest, evidence path, and actual status. A check may be blocked with a concrete reason.
- `runbooks/scaffold-validation.md` records preconditions, commands, expected outcomes and triage for schema references, fixtures, links, forbidden extensions/outputs and read-only checkout verification. `local-input-preflight.md` is a future operator procedure for authorizing asset locations, profile/build/locale evidence, archive and DBC fingerprints, path isolation and incomplete input reporting.
- `future-client-smoke.md` and `future-server-smoke.md` are gated procedures for an approved isolated environment. Specify client patch precedence/slot evidence, load and portal transfer, encounter/chest behavior, map/DBC agreement, server schema/checksum evidence and restore triggers. Label the G3/G4/G5 activities where they apply and require explicit authorization before execution. Use placeholders for future staging paths. `future-rollback.md` records paired forward/rollback artifacts, snapshot/backup verification, ordered rollback, restore validation and recovery from failure partway through.
- Each checklist contains observable assertions and a named evidence record. Scaffold acceptance is required now. Design review checks dependency and data boundaries. Future POC acceptance covers flat terrain/building/portal/boss/chest, PNG review, repeatable bundle, client/server smoke and rollback. Future release adds licensing/provenance, reproducibility, artifact pairing, known-risk signoff and target-specific verification.

## Parallel ownership and integration

Preflight jointly on read-only inputs. Freeze the path inventory and shared names in this prompt before granting writers their package. Package owners may publish draft interface facts through the lead during parallel work. No package writes another package's files. File-level integration fixes go back to the owner.

| Package | Exclusive write ownership | Handoff |
|---|---|---|
| A · Governance | Root `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`; `docs/index.md`, `docs/project/` | Project terminology, phase map, open decisions and cross-links. Finalize notice facts after B. |
| B · Reference audit | `docs/references/` | Pinned evidence and audit summaries for C and A. Optionally split audits into three disjoint groups (Salmiak pair/Noggit, MangosSuperUI/vale/stonegiant, remaining five). Give only the B lead the three aggregate documents. |
| C · Architecture | `docs/architecture/`, `docs/compatibility/`, `docs/adr/` | Draft integration contracts to D and F, evidence-bound compatibility claims after B. |
| D · Contracts | `schemas/`, `examples/`, `tests/fixtures/` | Schema IDs, file-to-schema map and expected valid/invalid outcomes to C, E and F. |
| E · Build scaffold | Root dotfiles listed above, `.github/`, `eng/`, `src/`, `artifacts/README.md`, `local-data/README.md` | Current check commands, CI status and placeholder inventory. Consume case routing from D. |
| F · QA and operations docs | `docs/qa/`, `docs/checklists/`, `docs/runbooks/`, `tests/README.md`, and the four test-tier READMEs | Validation matrix and observed scaffold evidence. Review test data paths owned by D. |
| G · Agent workflows and templates | `agents/`, `templates/` | File ownership rules, review forms, cross-agent handoff and operational templates. Share the audit form with B early. |

Start B, A, E and G independently as capacity permits. C and D can draft in parallel against the prescribed interface and settle names, versions, coordinate rules, profile IDs and artifact roles before finalizing. F can draft later-gate QA while D and E finalize the runnable scaffold checks. The lead records stale evidence and ownership conflicts, routes fixes, checks cross-links after all packages land, and runs an integrated acceptance sweep. The lead's integration role grants no concurrent write access to another package's files. Disjoint ownership applies even when one agent executes several packages sequentially.

## Definition of done and report

1. Compare actual file changes with the allowlist. Verify `references/` is unchanged using local HEAD/status and before/after manifest evidence. Use the root repository's diff checks only if it exists. Confirm no task accessed the protected sibling workspace. Preserve pre-existing changes.
2. Read every new document for phase boundaries, correct paths, internally consistent terminology and unsubstantiated compatibility claims. Check local links and filenames with case-sensitive comparison where tooling allows. Include all 11 pinned audits, synthesis, compatibility tables and ADR statuses.
3. Parse checked-in data and CI syntax, validate all schemas and positive examples, compare the parsed YAML and JSON blueprint values, and exercise each structural negative against its intended schema. Confirm semantic examples pass their structural checks. List future-only semantic assertions separately. Record tool versions, exit codes, failing case IDs and any blocked checks.
4. Confirm scaffold README instructions reproduce the checks with the documented tooling. Review CI for scoped inputs, precise check status and absence of application builds, application compilation placeholders, deployment, DB/network calls to game services, or data extraction.
5. Return the final file inventory grouped by package, check results, concrete limitations, proposed decisions, open target questions and the next owner for each. Every worker hands back assigned paths, citations/commit IDs for observed claims, commands and outcomes, changes relevant to other packages, unresolved items and the exact changed files. No runtime, game or server result may be inferred from scaffold evidence.
