# Runbook: Future Server Smoke & Extraction (`G3` / `G4` / `G5`)

> **Phase status:** **Future-only gated procedure.** All steps are currently **`pending`**.
> Do **not** connect to any DB or game server, apply SQL, run extractors, compile C++ modules, or launch services during G0–G2.
> Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`.

## Purpose

This runbook defines the gated sequence for validating server-side deliverables, running staged terrain/collision/navigation extraction in an isolated root, and verifying in-game boss/chest/reward behavior (`POC-06`, `POC-08`) on an **isolated, operator-owned test server** matching the fingerprinted profile.

## Required Gates & Approvals

| Gate | Scope Authorized |
|---|---|
| `G3` · Isolated edits | Exact target DB alias, reserved ID ranges, pre-state snapshot, paired `pairId`, change window |
| `G4` · Build & offline verification | C++ instance module build revision, extractor binary digests, offline SQL generation proof (`POC-06`) |
| `G5` · Isolated DB/server testing | Explicit authorization to apply forward SQL, activate module/maps, and execute `POC-08` smoke |

## Preconditions

1. Completed, verified worksheet from `docs/compatibility/server-cores.md` (mirrored in `templates/export/bundle-review.md`):
   - Core lineage, full commit, binary SHA-256, build options
   - DB engine, dialect, `serverSchemaSha256`, full server fingerprint
   - Extractor binary inventory (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`)
   - `ScriptedAI` / `InstanceData` entry points and `AiPlayerbot` status
   - Conflict-free ID allocation ledger
2. Complete bundle (`bundleId`, `manifestSha256`) with matching forward/rollback SQL `pairId` and `ownershipRef`.
3. Verified, usable **pre-state DB snapshot** and retained previous module/extractor trees for rollback.
4. Any mismatch in `serverSchemaSha256`, full server fingerprint, or reserved IDs **blocks** execution (`SERVER_SCHEMA_MISMATCH`).

---

## Part A · Staged Terrain, Collision & Navigation Extraction (`G4` / `G5`)

Execute in a **new isolated output root**; exclude stale caches or explicitly whitelist and digest them. Tool invocations below are described by **purpose only** — verify exact fork flags and options during G4.

| Stage | Extractor Purpose | Required Record |
|---|---|---|
| 1. Effective input check | Confirm approved patch member readback & effective archive winners for exact target profile | Input manifest, archive winner digests, selected map IDs, occupied tile list |
| 2. Terrain maps | Run fingerprinted `ad` equivalent to generate terrain map files (and DBCs if that fork emits them) | Tool SHA-256/options, input digest, output tree hashes/sizes, expected vs. produced tiles, header/version, axis/filename mapping, warnings, exit code |
| 3. Source collision | Run fingerprinted `vmap_extractor` to extract building/model collision geometry | Same per-stage manifest + group coverage vs. WMO root/groups |
| 4. Assembled VMAPs | Run fingerprinted `vmap_assembler` to produce server-loadable VMAP trees | Same per-stage manifest + magic/version check (do not assume `VMAP_4.8` without proof) |
| 5. Navigation meshes | Run fingerprinted `mmap_generator` to produce Detour `mmaps` after terrain & VMAP inputs exist | Same per-stage manifest + tile names, version/Detour ABI/polyref width (verify separately for server and `turtle-agent`) |

- **Critical rule:** File existence or exit code `0` does **not** prove traversability or core acceptance. Confirm the **server binary** actually loads the produced maps/VMAPs/MMAPs, and verify agreement at an asymmetric tile and collision witness.
- Mark any stage lacking required inputs as `blocked` (never substitute stale files).

---

## Part B · Paired Forward SQL Apply & Module Activation (`G5`)

1. **Pre-state verification:** Capture scoped row absence/before-images and confirm unrelated sentinel rows. Verify snapshot usability.
2. **Forward SQL apply:** Apply only the reviewed `pairId` forward SQL in dependency topological order (`templates/export/server-forward-sql.md`) under the approved transaction/checkpoint policy.
   - If interrupted after one group or commit state is ambiguous, **stop** immediately and follow `REC-02` in [future-rollback.md](future-rollback.md).
3. **Post-apply check:** Confirm exact expected row counts, scoped after-row fingerprints, and unchanged sentinel rows. Confirm idempotent retry semantics (no duplicate inserts).
4. **Module & extraction activation:** Deploy the G4-built instance module and approved map/VMAP/MMAP trees into the isolated server root (retaining previous trees for rollback). Start the isolated server and verify clean load/registration logs (`ScriptedAI` / `InstanceData` bindings).

---

## Part C · In-Game Encounter & Reward Smoke (`POC-08`)

Verify in the isolated test environment:
1. **Spawn integrity:** Exactly one boss spawn at the intended map/position/orientation; zero duplicates or orphans.
2. **Encounter lifecycle:** Boss enters combat (`in-progress`), supports evade/wipe reset (`not-started` / `failed`), and cleanly transitions to `done` on defeat.
3. **Chest & unlock ownership:** Exactly one chest spawn at the intended location; locked before defeat; unlocks only once after encounter completion (`InstanceData` authority).
4. **Reward integrity:** Exactly one controlled reward item with expected quantity/chance; verify inventory delta `0 -> 1` on a fresh test character.
5. **Replay / restart check:** Re-engage/reset or server restart produces zero duplicate boss, chest, or reward side effects.
6. **Optional bot corridor check (`AiPlayerbot`):** If in scope and supported by the fingerprinted core, verify bidirectional traversal, turns, and door states per `COORD-06`; otherwise record as out-of-scope/blocked with reason.

## Evidence & Stop Triggers

- Record results in `templates/review/smoke-result.md` and link to `docs/qa/poc-evidence.md` (`POC-08`).
- **Stop immediately and trigger [future-rollback.md](future-rollback.md)** on: `SERVER_SCHEMA_MISMATCH`, `SERVER_APPLY_INCOMPLETE` (`REC-02`), duplicate/orphan spawns or rewards, failed module registration, wrong map/portal alignment, or missing/stale extraction artifacts.
