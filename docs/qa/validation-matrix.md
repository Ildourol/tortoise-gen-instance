# Validation Matrix

> **Phase status:** G0–G2 scaffold only. No application, compiler, editor, extractor, or agent runtime exists in this phase.
> All future-runtime, client, server, extraction, recovery, and live playtest checks remain explicitly `pending` or `blocked`.
> Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`. Keep `references/` and `docs/prompts/` read-only.

## Purpose

This matrix maps every scaffold and future-runtime requirement for **Project Headless Map Design** to a stable check ID, verification tier, owner role, fixture or input, expected outcome, failure evidence, and current runnability. It is the authoritative index reconciled by [scaffold-acceptance.md](../checklists/scaffold-acceptance.md), [future-poc.md](../checklists/future-poc.md), [future-release.md](../checklists/future-release.md), and [poc-evidence.md](poc-evidence.md).

## Status Vocabulary

| Status | Meaning |
|---|---|
| `pending` | Defined check not yet executed or awaiting prerequisite gate/input. Default for all future-runtime, client, server, recovery, and live playtest rows. |
| `pass` | Executed with recorded tool version, command, exit code, and verified output matching expectations. Never used for unexecuted or future-only checks. |
| `fail` | Executed and did not meet the required criterion; failure evidence is recorded. |
| `blocked` | Cannot execute because a prerequisite tool, local input, evidence item, or approval gate is missing. |
| `skipped` | Intentionally omitted under a documented scope decision or non-applicable profile. |

---

## 1. Current Scaffold Checks (`SC-01` – `SC-05`)

These checks belong to **G2 · Scaffold acceptance**. They use stock validation tools only against project-owned declarative files (no compiled app, no game data, no network calls to game services).

Proposed CI baseline: `ubuntu-24.04`, Node `22.16.0`, `ajv-cli@5.0.0` with `ajv@8.17.1`, Mike Farah `yq v4.45.4`, `jq 1.7.1`, and PowerShell `7.4.x` (local mirror).

| Check ID | Tier | Owner | Inputs / Fixtures | Expected Result | Failure Evidence | Runnable Now | Current Status |
|---|---|---|---|---|---|---|---|
| `SC-01` | Scaffold syntax & schema graph | Build/CI Steward (`WP5`) | All owned JSON schemas (15: 10 in `WP4`, 5 in `WP8`), JSON fixtures/examples, YAML blueprint & CI workflows, owned Markdown files | Strict single-document JSON parse; valid YAML parse; all 15 schemas compile under Draft 2020-12 (`ajv compile --spec=draft2020 --strict=true` with local `-r` aliases, no network resolution); valid Markdown fences, required paths, and relative links | Parse error, duplicate/unresolved `$id`, network schema lookup, missing file, broken relative link, or malformed fence. Distinguish parse errors from validator startup failures and invalid instances. | Yes (CI / when `ajv`, `jq`, `yq` are installed) | `pending` (local host lacks `ajv`, `jq`, `yq`, `pwsh`; requires CI or installed tools + integration pass) |
| `SC-02` | Positive routing & YAML/JSON equality | Blueprint/Schema Architect (`WP4`) & Playtest Runner (`WP8`) | `examples/blueprints/minimal-flat.{json,yaml}`, `blueprints/{world,area,instance}.example.json`, `examples/contracts/*.example.json`, `examples/playtest/*.example.json`, `examples/playtest/minimal-flat.json`, `fixtures/cli-{projection,failure}.example.json` | YAML converts cleanly via `yq eval -o=json` and equals JSON via `jq -e -s 'length == 2 and .[0] == .[1]'`; `minimal-flat.json` equals `blueprints/instance.example.json`; every example passes its routed schema with exit `0` | Nonzero exit code, schema validation error output, or structural mismatch between YAML and JSON encodings | Yes (with `ajv`, `jq`, `yq`) | `pending` (awaiting sibling packages + tools) |
| `SC-03` | Structural negative routing | Blueprint/Schema Architect (`WP4`) & Playtest Runner (`WP8`) | 5 core negatives + 3 playtest negatives in `tests/fixtures/invalid/*.json` routed via `tests/fixtures/cases.json` | `ajv validate --spec=draft2020 --strict=true --all-errors --errors=json` exits nonzero **for invalid data** with the exact expected `keyword`, `instancePath`, and `missingProperty` / `additionalProperty` where applicable | Exit `0` (false accept), wrong keyword/pointer, or nonzero validator/tooling crash (never counts as an expected negative pass) | Yes (with `ajv`) | `pending` (awaiting sibling packages + tools) |
| `SC-04` | Semantic fixture routing & registry | Blueprint/Schema Architect (`WP4`) & QA Reviewer (`WP6`) | 5 semantic fixtures in `tests/fixtures/semantic/*.json`, `tests/fixtures/cases.json`, `fixtures/{generation,cli,porting}.cases.json` | Every semantic fixture passes its **structural** schema (exit `0`) while recording its expected future semantic failure code and pointer in `cases.json` and this matrix | Structural validation failure on a semantic fixture, missing registry entry, or misclassified future-only check reported as passed | Yes (structural part only; semantic enforcement is future-only) | `pending` (awaiting sibling packages + tools) |
| `SC-05` | Scope, read-only & ownership | Coordinator (`WP1`) & QA Reviewer (`WP6`) | Full 213-path allowlist, `references/clone-manifest.json` + 16 repo HEAD/origin/status, `.gitignore`, `THIRD_PARTY_NOTICES.md` | Exact disjoint WP1–WP8 ownership; no extra/generated/source/secret files; `references/` unchanged (V3 before/after match); `docs/prompts/` untouched; `Projects Twow` never accessed | Unexpected path, modified reference repo or manifest hash, source code file, secret/credential, or missing notice link | Yes (`git`, PowerShell) | `pending` (awaiting integration across WP1–WP8) |

### Structural Negative Routing Summary (`SC-03`)

| Fixture Path | Schema | Expected Keyword & Pointer | Expected Future Code |
|---|---|---|---|
| `tests/fixtures/invalid/missing-target.json` | `blueprint` | `required` at root (missing `targetProfileId`) | `BLUEPRINT_TARGET_REQUIRED` |
| `tests/fixtures/invalid/invalid-tile.json` | `blueprint` | `maximum` at `/tiles/0/tileX` (`64`) | `BLUEPRINT_TILE_RANGE` |
| `tests/fixtures/invalid/unknown-property.json` | `blueprint` | `additionalProperties` at `/map` (`unlisted`) | `BLUEPRINT_UNKNOWN_PROPERTY` |
| `tests/fixtures/invalid/unsafe-archive-path.json` | `asset-catalog` | `pattern` at `/entries/0/locator/path` | `ASSET_ARCHIVE_PATH_UNSAFE` |
| `tests/fixtures/invalid/unsafe-bundle-path.json` | `bundle-manifest` | `pattern` at `/artifacts/0/path` | `BUNDLE_ARTIFACT_PATH_UNSAFE` |
| `tests/fixtures/invalid/playtest-plan-version.json` | `turtle-agent-plan` | `const` at `/version` (`2`) | `PLAYTEST_PLAN_VERSION_UNSUPPORTED` |
| `tests/fixtures/invalid/playtest-nonloopback.json` | `attached-runner-config` | `const` at `/rpc/host` (`192.0.2.1`) | `PLAYTEST_RPC_SCOPE_REFUSED` |
| `tests/fixtures/invalid/playtest-credential-field.json` | `attached-runner-config` | `additionalProperties` at root (`password`) | `PLAYTEST_SECRET_FIELD_FORBIDDEN` |

### Semantic Fixture Routing Summary (`SC-04`)

| Fixture Path | Schema (Must Pass Exit `0`) | Expected Pointer | Expected Future Code | Status |
|---|---|---|---|---|
| `tests/fixtures/semantic/duplicate-id.json` | `blueprint` | `/placements/1/id` | `BLUEPRINT_DUPLICATE_ID` | `pending` (future semantic validator) |
| `tests/fixtures/semantic/dangling-ref.json` | `blueprint` | `/placements/0/assetId` | `BLUEPRINT_REFERENCE_MISSING` | `pending` (future semantic validator) |
| `tests/fixtures/semantic/profile-mismatch.json` | `blueprint` + companion | `/targetProfileId` | `TARGET_PROFILE_MISMATCH` | `pending` (future semantic validator) |
| `tests/fixtures/semantic/case-collision.json` | `asset-catalog` | `/entries/1/locator/path` | `ASSET_PATH_COLLISION` | `pending` (future semantic validator) |
| `tests/fixtures/semantic/bundle-missing-pair.json` | `bundle-manifest` | `/rollbackPairs` | `BUNDLE_ROLLBACK_PAIR_MISSING` | `pending` (future semantic validator) |

### Description-Only Future Semantic / Parser / Geometry Cases

These cases are prose-specified for future parser, semantic, geometry, profile, and publication validators. None are executed at G2.

| Future Code | Category / Owner | Preconditions & Expected Result | Status |
|---|---|---|---|
| `INPUT_DUPLICATE_KEY` | Parser (`WP4`) | Duplicate JSON/YAML object key; fail closed before schema validation | `pending` |
| `INPUT_YAML_FEATURE_UNSUPPORTED` | Parser (`WP4`) | YAML aliases, merge keys, custom tags, or nonfinite numbers; reject before validation | `pending` |
| `TARGET_DBC_LAYOUT_UNVERIFIED` | Profile (`WP3`/`WP4`) | Unverified target DBC layout; block writes involving that table | `pending` |
| `TARGET_ARCHIVE_PRECEDENCE_UNKNOWN` | Profile (`WP2`/`WP3`) | Ambiguous target MPQ winner when ordering cannot be proved; block resolution | `pending` |
| `GEOMETRY_COLLISION_UNAVAILABLE` | Geometry (`WP3`/`WP4`) | Missing collision mesh for WMO/M2; emit error or blocked report per `missingCollision` | `pending` |
| `GEOMETRY_OVERLAP` | Geometry (`WP3`/`WP4`) | Unexempted solid overlap; fail geometry check | `pending` |
| `GEOMETRY_SUPPORT_MISSING` | Geometry (`WP3`/`WP4`) | Signed contact-minus-surface gap outside `supportToleranceYards` | `pending` |
| `GEOMETRY_CLEARANCE` | Geometry (`WP3`/`WP4`) | Corridor width below `requiredWidth` (e.g., `1.19 < 1.20` yards in `COORD-06`) | `pending` |
| `BUNDLE_STAGE_INCOMPLETE` | Publish (`WP3`/`WP5`) | Interrupted staging directory; never discoverable as a complete bundle | `pending` |
| `SERVER_SCHEMA_MISMATCH` | Server (`WP3`/`WP7`) | Core/schema descriptor fingerprint differs from `serverSchemaSha256`; block apply | `pending` |
| Playtest semantic gaps (`WP8`) | Playtest (`WP8`) | Swapped exterior/instance map IDs; manifest-to-plan hash mismatch; reversed avoidance bounds or contained route point; missing mode-specific loot proof | `pending` |

---

## 2. Coordinate Verification Checks (`COORD-01` – `COORD-06`)

Specified in `docs/architecture/coordinates.md` (owned by `WP3`). Numerical client binding (`P = (-Wy, Wx, Wz)`, `T = 1600/3`, `O = 32*T`, `C = T/16`) is a **design hypothesis** pending independent profile evidence for `vanilla-5875` and `turtle-7272`.

| Check ID | Scope | Expected Hand/Arithmetic Result | Gate | Current Status |
|---|---|---|---|---|
| `COORD-01` | Anchor & heading | Anchor `W=(100,-200,20)`, yaw `90°`, local `(30,10,5)` → `P=(190,130,25)`, `W=(130,-190,25)`, tile `(32,31)`, chunk `(5,12)` | G1–G2 design; G4/G5 profile proof | `pending` |
| `COORD-02` | Internal tile/chunk edges | `D=(T-0.001,75)` → tile `(0,0)` chunk `(15,2)`; `D=(T,75)` → tile `(1,0)` chunk `(0,2)`; linear index `(1,0)=1`, `(0,1)=64` | G1–G2 design; G4/G5 profile proof | `pending` |
| `COORD-03` | Map edges | `D=(0,0)` → `(0,0)/(0,0)`; `D=(64*T-0.001,64*T-0.001)` → `(63,63)/(15,15)`; `64*T` or `-0.001` rejected | G1–G2 design; G4/G5 profile proof | `pending` |
| `COORD-04` | WMO transform & elevation | Scale `1`, yaw `90°`, `P=(190,130,25)`, local AABB `[0,8]×[-2,3]×[-1,4]` → `[187,192]×[130,138]×[24,29]`; contact `24.0` vs surface `23.8` → `+0.2` gap (fails `0.125` tolerance) | G1–G2 design; G4 geometry check | `pending` |
| `COORD-05` | Preview pixel projection | `E in [180,212)`, `N in (112,144]`, `r=2`, `16×16` → `(190,130)` maps to `(5,7)` center `(191,129)`; `(180,144)` → `(0,0)`; `(212,130)` & `(190,112)` outside | G1–G2 design; G4 PNG check | `pending` |
| `COORD-06` | Signed support & corridor width | Radius `0.4`, wall margin `0.2` each side → nominal `1.20` yards passes, `1.19` fails; unresolved collision blocks | G1–G2 design; G4/G5 nav proof | `pending` |

---

## 3. Proof-of-Concept Acceptance Matrix (`POC-01` – `POC-10`)

Target acceptance profile: **isolated Turtle WoW `1.18.1.7272` (`turtle-7272`)** and its identified compatible server. Stock `1.12.1.5875` (`vanilla-5875`) is a comparison record only. Detailed evidence fields live in [poc-evidence.md](poc-evidence.md) and gate sign-off lives in [future-poc.md](../checklists/future-poc.md).

| Check ID | Tier / Gate | Owner | Summary Criterion | Runnable Now | Current Status |
|---|---|---|---|---|---|
| `POC-01` | G3/G4 · Inputs & preflight | Format/Client Specialist + Server Specialist | Authorized isolated assets, profile/archive/DBC fingerprints, building metadata, synthetic-to-owned ID mappings, server schema/extractor disposition | No (future-only) | `pending` |
| `POC-02` | G4 · Flat map formats | Format/Client Specialist | Single owned flat tile; independent readback of ADT, WDT occupancy, WDL heights/offsets, and DBC layout/IDs | No (future-only) | `pending` |
| `POC-03` | G4 · Building & geometry | Format/Client Specialist + QA Reviewer | Exactly one WMO placement, no M2 required, transformed bounds, support, collision evidence, clearance, and isolated negative witnesses | No (future-only) | `pending` |
| `POC-04` | G4 · Preview PNG | Build/CI Steward + QA Reviewer | Headless RGBA8 sRGB PNG decode, dimensions, orientation, origin/scale/legend, asymmetric pixel probes, and payload/pixel digests | No (future-only) | `pending` |
| `POC-05` | G4/G5 · Bundle & MPQ | Build/CI Steward + Format/Client Specialist | Two identical-input runs match manifest and digests; independent MPQ enumeration; approved slot winner in disposable client; interrupted stage test | No (future-only) | `pending` |
| `POC-06` | G3/G4 · Server export | Server/SQL/Script Specialist | Paired forward/rollback SQL, ownership/key graph, instance module responsibility/registration, schema fingerprint, offline generation, extractor disposition | No (future-only) | `pending` |
| `POC-07` | G5 · Client smoke | Format/Client Specialist + Environment Owner | Isolated `turtle-7272` load of map, flat terrain, WMO, exactly one portal arrival with expected map/pos/heading, archive winners, clean restart | No (future-only) | `pending` |
| `POC-08` | G5 · Server smoke | Server/SQL/Script Specialist + Environment Owner | Isolated core/DB boss spawn, combat/defeat/reset, chest unlock, one controlled reward, no duplicates/orphans, scoped row counts, extraction state | No (future-only) | `pending` |
| `POC-09` | G5 · Rollback & restore | Server/SQL/Script Specialist + QA Reviewer | Snapshot usability, forward → rollback → idempotent rerun, interrupted apply/rollback recovery, module/extractor restore, MPQ removal & client baseline recheck | No (future-only) | `pending` |
| `POC-10` | G5 · Attached playtest | Playtest Runner + Environment Owner | Same bundle bound to `PT-01`–`PT-07`, scope refusal, one recovery case, plus independent `POC-07`, `POC-08`, and `POC-09` evidence | No (future-only) | `pending` |

---

## 4. Failure Injection & Recovery Matrix (`REC-01` – `REC-06`)

All six rows are **description-only future-runtime checks**. Each requires a disposable authorized environment, an isolated fault trigger, a known-good baseline, pre-state/checkpoint evidence, and a prevalidated restore plan. A recovery test passes **only** when both the expected failure boundary **and** the reconciled final state (or safe block) are observed. Cross-referenced by [future-rollback.md](../runbooks/future-rollback.md).

| Check ID | Injected Condition | Expected Primary Diagnostic & Boundary | Required Recovery & Proof | Owner | Gate | Status |
|---|---|---|---|---|---|---|
| `REC-01` | Interrupted bundle publication (before manifest verification, or after stage manifest before promotion; plus lost post-promotion ack) | `BUNDLE_STAGE_INCOMPLETE`. Stage path is never discoverable as a published success; preexisting bundles untouched. | Quarantine stage; start fresh (or reverify exact subject/digests/roles/pairs) before same-filesystem promotion. For lost ack, verify existing manifest/digests before claiming success. Compare to clean build. | Build/CI Steward | G4 | `pending` |
| `REC-02` | Partial SQL apply (interrupted after one owned-row group; plus ambiguous commit state) | `SERVER_APPLY_INCOMPLETE`. Hold server activation. Distinguish aborted uncommitted tx from unknown commit state. | On atomic rollback, prove pre-state equals baseline. On checkpointed apply, classify every scoped row (baseline / exact after-image / divergent) and execute paired rollback or scoped snapshot restore. Verify unrelated sentinels and retry idempotency. | Server/SQL/Script Specialist | G5 | `pending` |
| `REC-03` | Partial rollback (interrupted after a reverse group; plus lost ack) | `SERVER_ROLLBACK_INCOMPLETE`. Hold activation; inspect dependency order and guarded row states. | Already-restored rows verify as no-ops; remaining matching rows reverse in dependency order. Drifted rows or unowned dependents block reconciliation for reviewed restore. Verify baseline + sentinels, repeat rollback for no-op, and record module/extractor/client restore separately. | Server/SQL/Script Specialist | G5 | `pending` |
| `REC-04` | Mismatched MPQ slot (manifest-valid archive placed in unauthorized slot/precedence) | `TARGET_ARCHIVE_SLOT_MISMATCH`. Stop acceptance, extraction, and dependent smoke checks despite successful readback. | Remove only the recorded test archive by path/digest; restore prior ordered inventory and winning digests; retry only in approved slot and verify actual mounted winner matches manifest. | Format/Client Specialist | G5 | `pending` |
| `REC-05` | Corrupt DBC row count (synthetic WDBC with row count one above payload) | `TARGET_DBC_ROW_COUNT_INVALID`. Controlled refusal before row/string decoding; no derived client/SQL/bundle output. | Quarantine fault copy; revalidate effective input digest, header counts/lengths, and layout independently. Good copy passes while corrupt copy remains rejected; no truncation or guessed count. | Format/Client Specialist | G4 | `pending` |
| `REC-06` | Out-of-bounds spawn coordinate (`Dx = 64*T` or wrong occupied tile) | `GEOMETRY_SPAWN_OUT_OF_BOUNDS` at boss position pointer. Block forward SQL and publication; no clamping/rounding into bounds. | Move spawn strictly inside intended occupied tile/floor, regenerate subject digest, rerun transforms/support/clearance and encoded DB position readback. Original fails; corrected passes; no DB change during validation. | Blueprint/Schema Architect | G4 | `pending` |

---

## 5. Attached Playtest Matrix (`PT-01` – `PT-07`)

Owned by `WP8` (Playtest Runner / `turtle-agent` Specialist). `turtle-agent` is an **external subprocess candidate** under `copyleft-review` (`AGPL-3.0-or-later`). Build, launch, and attachment require later explicit approval.

| Check ID | Scope | Expected Evidence & Boundary | Gate | Runnable Now | Current Status |
|---|---|---|---|---|---|
| `PT-01` | Offline plan, schema & digest binding | Scaffold tier: `turtle-agent-plan.schema.json`, `examples/playtest/minimal-flat.json`, negative fixtures, and manifest binding checks. Runtime tier (G4): `plan-check` with pinned agent + exact `mmaps` + spawn lint + transform/allocation cross-check with `POC-06`. | G2 (structural only) / G4 (loader & navmesh) | G2 structural only | `pending` (awaiting WP8 + tools; G4 part future-only) |
| `PT-02` | Test-scope & attachment | Valid G5 approval for isolated test realm, allowlisted login/world endpoints, literal `127.0.0.1` loopback RPC with `auth:"required"`, pinned binary digest, lease/PID ownership, `status` readiness | G5 | No (future-only) | `pending` |
| `PT-03` | Exterior-to-instance portal crossing | Real walk/portal transfer without GM teleport; `teleport_seq` correlated with outer position, trigger `65001`, and instance landing `(104,-198,25)` | G5 | No (future-only) | `pending` |
| `PT-04` | Live route & hazards | Ordered `via` → `to` route on matching map/floor via `path_to`/`walk_path` and `dungeon_run`; no `partial`/`no_path` on required segments; inclusive hazard box observation | G5 | No (future-only) | `pending` |
| `PT-05` | Combat, chest & reward | Boss `61001` defeat/reset, chest `62001` spawn `72001` unlock, item `64001` **inventory delta `0 -> 1`** (pre-held item alone cannot pass) | G5 | No (future-only) | `pending` |
| `PT-06` | Feedback & coverage integrity | Complete telemetry sequence (`since`/`next`/`oldest`/`dropped`/`more`), no unattributed critical gap, feedback codes mapped to plan/blueprint pointers | G5 | No (future-only) | `pending` |
| `PT-07` | Cleanup & lease restoration | Owned `dungeon_run` stopped, `turtle-agent teardown <slot-dir>` verified, session logged out, process exited, port closed, lease released. Does **not** prove DB rollback. | G5 | No (future-only) | `pending` |

---

## 6. Attached Playtest Recovery Matrix (`PT-REC-01` – `PT-REC-06`)

Description-only future-runtime checks cross-referenced with [future-rollback.md](../runbooks/future-rollback.md) and `docs/runbooks/future-attached-playtest.md`.

| Check ID | Fault / Scenario | Primary Stop Boundary | Authorized Next Action & Reconciled State | Owner | Gate | Status |
|---|---|---|---|---|---|---|
| `PT-REC-01` | Wrong target realm/endpoint before connection | Preflight refuses before opening socket/process | Confirm allowlist mismatch; abort attempt; zero connections, zero mutations, no active lease | Playtest Runner | G5 | `pending` |
| `PT-REC-02` | Stale unrelated listener on RPC port | Startup/acquire fails closed on port conflict | Do **not** kill by name or seize slot; owner investigates listener externally or allocates approved alternate loopback port | Playtest Runner | G5 | `pending` |
| `PT-REC-03` | Plan digest changed before start | Stage/attach verification rejects SHA-256 mismatch | Refuse `dungeon_run`; discard staged copy; re-verify bundle manifest and obtain approved matching plan before retry | Playtest Runner | G5 | `pending` |
| `PT-REC-04` | Lost `dungeon_run` start acknowledgment | Hold blind retry; reconcile `dungeon_status` and event log | Prove exactly one owned active run (or none) before deciding whether to monitor or safely cancel | Playtest Runner | G5 | `pending` |
| `PT-REC-05` | Missing/dropped critical telemetry sequence | Mark dependent `PT-03`–`PT-05` assertions `inconclusive`/`blocked` | Never infer pass from `done` or exit `0`; preserve gap evidence and re-run only under a new approved attempt if required | Playtest Runner | G5 | `pending` |
| `PT-REC-06` | Incomplete teardown (process/port/lease remains) | Retain lease ownership; mark `cleanup: blocked` | Isolate slot, do **not** force-release live lease or run blind kill; manual owner reconciliation until exit, port close, and lease release are verified | Playtest Runner + Environment Owner | G5 | `pending` |

---

## 7. Format, Specimen & Server Cross-Reference

Detailed per-profile records live in:
- `docs/compatibility/client-matrix.md` and `docs/compatibility/format-matrix.md` (`ADT-01/02`, `WATER-01`, `WDT-01`, `WDL-01`, `WMO-01`, `M2-01/02`, `BLP-01`, `DBC-01`, `MPQ-01/02`, and `SPEC-*` dual capture records for `-5875` and `-7272`, all `pending`)
- `docs/compatibility/dbc-layouts.md` (Map, AreaTable, AreaTrigger, LiquidType, WMOAreaTable, CreatureDisplayInfo, CreatureModelData, Spell)
- `docs/compatibility/server-cores.md` (VMaNGOS-oriented worksheet, `serverSchemaSha256`, full server fingerprint, extractors, scripts, AiPlayerbot, allocation ledger)
- `fixtures/porting.cases.json` (OathForge 1.12 port positive/refusal witnesses — all future-only)
- `fixtures/generation.cases.json` & `fixtures/cli.cases.json` (generation modes and CLI exit 0–6 contracts — all future-only runtime assertions)

No source-inspected reference, synthetic fixture, or schema pass establishes compatibility with `vanilla-5875` or `turtle-7272`.
