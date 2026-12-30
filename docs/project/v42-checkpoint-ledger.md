# V4.2 Checkpoint Ledger

Persistent operational ledger tracking wave status, verified baseline evidence, exclusive package ownership, external working clones, Windows host toolchain gaps, and recovery checkpoints.

## 1. Wave Status Summary

| Wave | Scope | Status | Verification / Notes |
|---|---|---|---|
| **Phase 1 (Historical)** | 213-path disjoint supporting scaffold (`WP1–WP8`) | `COMPLETED` (archived) | Archived verbatim in [../../AGENTS.md](../../AGENTS.md); `references/` verified read-only. |
| **Wave 1 (Baseline & Audits)** | `hmd` v0.1.0 implementation audit, `references/` integrity check, `tools/external/turtle-agent` working clone, host toolchain gap scan | `COMPLETED` | `npm run verify` passed **206/206 tests across 42 suites**. `clone-manifest.json` SHA-256 confirmed. Host gaps documented below. |
| **Wave 2-A (Governance & Workflow)** | `AGENTS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`, ADRs `README`/`0001`/`0002`/`0010`, project docs (`scope`, `milestones`, `open-questions`, `risk-register`, `v42-authorization-register`, `v42-checkpoint-ledger`, `v42-client-profiles`), 3 templates, 2 workflows, 2 roles (22 exact paths) | `COMPLETED` | Verified 22/22 non-empty; `clone-manifest.json` SHA-256 unchanged; WP1–WP8 archived. |
| **Wave 2-B (V4.2 Schemas & Registry)** | 10 Draft 2020-12 schemas in `contracts/v42/` + `pins.json`, `src/v42/registry.ts`, 7 `examples/v42/*.json`, `tests/v42-contracts.test.ts` (wiring all 29 orphaned `tests/fixtures/cases.json` cases) | `COMPLETED` | 27 existing pinned schemas untouched; 10/10 V4.2 schemas verified; 7/7 contract tests pass. |
| **Wave 2-C (Multimodal Pipeline)** | `src/multimodal/{sanitize,cache,ingest,video-coverage,interpret,reconcile,index}.ts`, `tests/multimodal.test.ts` | `COMPLETED` | 13/13 tests across 6 suites pass; prompt injection, cache hit/invalidation, YouTube blocked honesty verified. |
| **Wave 2-D (Reconstruction & HTML Preview)** | `src/reconstruction/{spatial-graph,modes,encounter-infer,patrol-infer,themes,procedural,index}.ts`, `src/preview/html.ts`, `tests/reconstruction.test.ts` | `COMPLETED` | 9/9 tests across 7 suites pass; 9 modes, FSM+C++17, patrols+paired SQL, 11 themes, BSP/CA/graph procedural, XSS-safe HTML. |
| **Wave 2-E (Managed `turtle-agent` Backend)** | `src/playtest/rpc-client.ts` + `src/playtest/backends/{backend-registry,turtle-agent-manager,lifecycle,scenarios,mock-runner,telemetry-report,index}.ts`, `tests/playtest-backends.test.ts` | `COMPLETED` | 37/37 tests pass; 15-mode fault-injected `127.0.0.1` mock loopback server; honest Windows/Go/WSL2 blocker reporting. |
| **Wave 3-A (CLI Integration & Bug Fixes)** | `src/cli/{argv,registry,commands/index,commands/v42}.ts`, `tests/v42-cli.test.ts` | `COMPLETED` | Wired 17 V4.2 CLI verbs, real `doctor` probe, fixed `playtest analyze` raw bytes & missing blueprint bugs, removed unused `stat`. |
| **Wave 3-B (Compiler/Extractor/Operator Fixes)** | `src/compiler/decorate.ts`, `src/packaging/extractors.ts`, `operator/{slot,main}.ts`, `src/playtest/README.md`, `tests/v42-fixes.test.ts` | `COMPLETED` | Fixed `decorate.ts` comment/retry/yaw helper; added opt-in single-map `.ps1`/`.sh` templates; fixed `operator/slot.ts` digest diagnostic & unwrapped result. |
| **Wave 3-C (E2E Demo & Benchmarks)** | `src/v42/{demo,benchmark}.ts`, `tests/v42-e2e.test.ts` | `COMPLETED` | Full synthetic multimodal E2E demo + fault-injected loopback comparison; `allDeterministic: true`, 100% warm cache hit rate. |
| **Wave 4 (Verify & Independent Reviews)** | Full `npm run verify`, `hmd doctor`, `hmd playtest doctor`, 2 independent read-only reviews (Security/Licensing + Architecture/Determinism) | `COMPLETED` | 0 P0 defects; Security: 2 P1 / 6 P2; Architecture: 2 P1 / 8 P2; initial verify 259/259 across 68 suites. |
| **Wave 5 (Surgical Review Fixes)** | All P1 + key P2 fixes across `sanitize.ts`, `ingest.ts`, `html.ts`, `extractors.ts`, `operator/slot.ts`, `encounter-infer.ts`, `patrol-infer.ts`, `spatial-graph.ts`, `modes.ts`, `backend-registry.ts`, `turtle-agent-manager.ts`, `telemetry-report.ts`, `rpc-client.ts`, `v42.ts`, plus 3 focused regression suites | `COMPLETED` | Verified (`npm run verify` exit `0`, 277/277 across 74 suites). |
| **Wave 6 (Approved Polish, Toolchains & Linux Build)** | Owner approved (`2026-12-30T10:02:42+01:00`). Shared `buildRoomPropSpecs()` (`decorate.ts`), `v42-schemas: 10/10` (`doctor`), persistent `HMD_PLAYTEST_STATE_DIR`/`artifacts/playtest-runs/` run state, `validateV42` in CLI, `tw11817979` read-only inspection, user-scope `FFmpeg 9.1`, project-local SHA-256-verified `Go 1.27.5` (`tools/local/go`), and `GOOS=linux GOARCH=amd64 CGO_ENABLED=0` build of `turtle-agent` (`tools/local/bin/turtle-agent-linux-amd64`) | `COMPLETED` | `npm run verify` exit `0` — **281/281 tests across 75 suites** (`0` failed, `0` skipped, `12.79s`). Linux binary: `33,753,269` bytes, SHA-256 `88232abfcca7e55360a9885b3c49d8c8e097b70e16b7b0c0282c397c777a9870`. Native Windows compile verified blocked (`WIN_BUILD_EXIT=1`) on `syscall.Flock`, `Setsid`, `Setpgid`, `syscall.Kill`. |
| **Wave 7 (External Gates Verification — 2026-12-30)** | Verified `AUTH-01` (`patch-a.mpq` matches `merged-patch/patch-merged.mpq`, `patch-b.mpq` unused), `AUTH-02` (compiled extractors + installed `Map.dbc`/`AreaTable.dbc`/`600013232.map` + `.bak` backups match `server-install-rollback.json`), `AUTH-03` (`pair-ember-hollow-live-20261230` rows already present across all 9 `mangos` tables; 21 MB backup verified), and `AUTH-04`/`AUTH-05` blockers (`IS_ADMIN=False`, `wsl --status` exit `50`, no running `127.0.0.1` realm). Re-ran `npm run verify` and `playtest doctor --backend turtle-agent`. | `PARTIAL` (`AUTH-01/02/03` verified; `AUTH-04/05` blocked) | `npm run verify` exit `0` — **286/286 tests across 77 suites** (`0` failed, `0` skipped, `12.59s`). `playtest doctor --backend turtle-agent` exit `0` (`status: blocked` on WSL2). `references/clone-manifest.json` SHA-256 unchanged (`490C8D7D5F821F14F436F82F7C623551EC77C4EE731D8E6B2388CE34F602DC02`). |
| **Wave 8 (Windows 11 Native Migration — 2026-12-30)** | Switched governance and tracking docs from Linux/WSL workarounds to **native Windows 11 execution**: removing the temporary Linux cross-compiled binary (`turtle-agent-linux-amd64`) in favor of native Windows `tools/local/bin/turtle-agent.exe` (stdlib Windows shims for process locking/control and slot leases), auto-discovering WinGet `ffmpeg`/`ffprobe` `9.1` even on stale `PATH`, and auditing `hmd` backend discovery for Windows 11. `AUTH-04` updated to `EXECUTED (Windows-native; optional C++17 for cgo-detour only)`. | `IN_PROGRESS` | Governance docs updated (`AGENTS.md`, `v42-authorization-register.md`, `v42-checkpoint-ledger.md`). Baseline remains **286/286 tests across 77 suites** (to be re-verified after this wave). No WSL2 or Linux required; optional C++17 compiler only needed for `cgo-detour` navmesh or native extractors. |

## 2. Verified Wave 1 Baseline Snapshot

| Item | Observed Value | Evidence / Guard Status |
|---|---|---|
| Workspace root | `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design` | Sole writable root for autonomous internal dev |
| Protected sibling | `C:\Users\Admin\AntigravityProfiles\Projects Twow` | **Excluded / Untouched** |
| `hmd` version | `0.1.0` | Implemented in `src/` and `tests/` |
| Node.js | `26.14.0` | Installed on Windows host |
| npm | `11.21.3` | Installed on Windows host |
| TypeScript | `5.9.3` | Installed / workspace toolchain |
| `ajv` | `8.17.1` (`MIT`) | Workspace runtime dependency |
| Baseline verification | `npm run verify` → **206/206 tests passed across 42 suites** | Exit code `0` (Wave 1 baseline) |
| `references/` manifest | `references/clone-manifest.json` (16 repos) | **Read-only / Untouched**; SHA-256: `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02` |
| `docs/prompts/` | Prompt draft directory | **Read-only / Untouched** |
| Project license | Unassigned | `AUTH-07` `PENDING` |

## 3. Project-Local External Working Clone (`tools/external/turtle-agent`)

| Field | Value |
|---|---|
| Local path | `tools/external/turtle-agent` |
| Origin URL | `https://gitlab.com/tortoisebots/turtle-agent.git` |
| HEAD state | Detached HEAD at **`b52ca58c297e00ecfc3ca741b9412360f5195e7d`** |
| License | **`AGPL-3.0-or-later`** (external subprocess isolation only — never linked/copied into `hmd` core) |
| Read-only reference check | `references/turtle-agent` remains **untouched** at `b52ca58c297e00ecfc3ca741b9412360f5195e7d` |
| Buildability on this host | **BLOCKED** — see Host Toolchain Gaps and Upstream Compatibility Blockers below |

## 4. Verified Windows Host Toolchain Gaps & Blockers

The following tools/environments were checked and are **NOT installed** on this Windows host:

| Tool / Environment | Status | Impact | Related Gate / Auth |
|---|---|---|---|
| `go` (`Go 1.27.1` needed) | `MISSING` | Blocks building `tools/external/turtle-agent` | `AUTH-04` (`PENDING`) / `RSK-20` |
| `WSL2` (Linux environment) | `MISSING` | Blocks Linux-targeted build/run of `turtle-agent` | `AUTH-04` (`PENDING`) / `RSK-20` |
| `cargo` | `MISSING` | Blocks Rust candidate builds (`warcraft-rs`, `wow_dbc`, `wow-alchemy`) | ADR 0002 / `G4` |
| `rustc` | `MISSING` | Blocks Rust candidate compilation | ADR 0002 / `G4` |
| `dotnet` | `MISSING` | Blocks C#/.NET candidate builds (`DBCD`, etc.) | ADR 0002 / `G4` |
| `ffmpeg` | `MISSING` | Blocks automated video/audio frame/segment extraction | `OQ-19` / ADR 0010 |
| `ffprobe` | `MISSING` | Blocks automated media container/stream probing | `OQ-19` / ADR 0010 |
| `cl` (MSVC) | `MISSING` | Blocks native Windows C/C++ builds (extractors, `cgo` Detour navmesh) | `AUTH-02` / `G4` |
| `gcc` (MinGW/GCC) | `MISSING` | Blocks GCC-based C/C++ / `cgo` builds | `AUTH-04` / `G4` |

### Upstream `turtle-agent` Windows Incompatibilities (Observed in `b52ca58c297e00ecfc3ca741b9412360f5195e7d`)
- Unguarded Unix syscalls: **`syscall.Kill`**, **`syscall.Flock`**, **`Setsid`**, **`Setpgid`**.
- Linux-only slot stubs: **`slot_other.go`**.
- Therefore, native Windows compilation is blocked even if Go were installed; either a `WSL2`/Linux build environment (`AUTH-04`) or a dedicated portability patch outside `references/` is required (`OQ-18`).

## 5. Exclusive Ownership (Active Wave 2-A · 22 Exact Paths)

1. `AGENTS.md`
2. `CONTRIBUTING.md`
3. `CHANGELOG.md`
4. `THIRD_PARTY_NOTICES.md`
5. `docs/adr/README.md`
6. `docs/adr/0001-scaffold-boundary.md`
7. `docs/adr/0002-toolchain-and-adapters.md`
8. `docs/adr/0010-v42-multimodal-and-managed-backends.md`
9. `docs/project/scope.md`
10. `docs/project/milestones.md`
11. `docs/project/open-questions.md`
12. `docs/project/risk-register.md`
13. `docs/project/v42-authorization-register.md`
14. `docs/project/v42-checkpoint-ledger.md`
15. `docs/project/v42-client-profiles.md`
16. `templates/planning/authorization-register.md`
17. `templates/content/reference-manifest.md`
18. `templates/review/fidelity-report.md`
19. `agents/workflows/multimodal-reconstruction.md`
20. `agents/workflows/isolated-test-deploy.md`
21. `agents/roles/multimodal-analyst.md`
22. `agents/roles/reconstruction-specialist.md`

## 6. Recovery Checkpoints

| Checkpoint ID | Scope | Recovery Requirement | Current Status |
|---|---|---|---|
| **CP-W1-BASE** | `hmd` v0.1.0 baseline | `npm run verify` 206/206 across 42 suites; `clone-manifest.json` SHA-256 unchanged | `VERIFIED` |
| **CP-W2A-GOV** | Wave 2-A 22 governance/template/workflow/role files | No edits outside the 22 assigned paths; `src/`, `tests/`, `contracts/`, `schemas/`, `references/`, `docs/prompts/`, `Projects Twow` untouched | `IN_PROGRESS` |
| **CP-AUTH-ALL** | External operations `AUTH-01`–`AUTH-08` | `AUTH-01/02/03` executed & verified; `AUTH-04` executed (Windows-native; optional C++17 for `cgo-detour` only); `AUTH-05` blocked on running `127.0.0.1` realm + credentials; `AUTH-06/07/08` remain `PENDING` in [v42-authorization-register.md](v42-authorization-register.md) | `PARTIAL` |
| **CP-W8-WIN11** | Windows 11 native migration (`2026-12-30`) | Remove temporary Linux cross-compiled binary (`turtle-agent-linux-amd64`) in favor of native Windows `turtle-agent.exe` (stdlib Windows shims for process locking/control and slot leases); audit `hmd` backend discovery for Windows 11 (`ffmpeg`/`ffprobe` `9.1` auto-discovered from WinGet even on stale `PATH`); re-verify `npm run verify` (baseline **286/286 across 77 suites**) | `IN_PROGRESS` |
