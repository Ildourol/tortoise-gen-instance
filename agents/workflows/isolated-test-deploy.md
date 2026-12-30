# Workflow: Isolated Test Deploy (Conditionally Authorized)

Defines the gated procedure for deploying a verified `hmd` bundle to an **isolated local test environment** (`tw11817979` client, isolated server data/repack dirs, isolated test DB, and optional external `turtle-agent` playtest).

> **HARD STOP:** Every external step in this workflow is **`status=PENDING`** in [../../docs/project/v42-authorization-register.md](../../docs/project/v42-authorization-register.md). **Do NOT execute any step below without explicit, dated project owner approval recorded for the matching `AUTH-*` ID.**

## Preconditions

1. Target bundle is immutable, built cleanly inside the workspace, and passes `npm run verify`.
2. Protected boundaries verified untouched: `Projects Twow`, `references/`, `docs/prompts/`.
3. Client profile reconciliation checked ([../../docs/project/v42-client-profiles.md](../../docs/project/v42-client-profiles.md), `OQ-17`).
4. Required `AUTH-*` entries explicitly marked `APPROVED` by the project owner using [../../templates/planning/authorization-register.md](../../templates/planning/authorization-register.md).

## Staged Procedure

### Stage 1 · Client MPQ Copy (`AUTH-01`)
1. Record target directory listing and SHA-256 of any existing file in `C:\Users\Admin\Documents\wow clients\tw11817979\Data\`.
2. Back up any file that would be overwritten to the owner-approved backup directory.
3. Copy only the tested custom `patch-X.mpq` (never modify base archives).
4. Verify destination SHA-256 matches the immutable bundle manifest.

### Stage 2 · vMaNGOS Single-Map Extraction (`AUTH-02`)
1. Confirm compiled extractor binaries (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`) exist and owner-provided output directory is isolated and fresh.
2. Run extractors read-only against `C:\Users\Admin\Documents\wow clients\tw11817979\`.
3. Verify exit codes `0`, non-empty outputs, and input/output SHA-256 manifest.

### Stage 3 · Isolated DB Migration & Repack Update (`AUTH-03`)
1. Confirm `serverSchemaSha256` matches the bundle's paired SQL (`pairId`, `ownershipRef`).
2. Take a full backup / snapshot of the isolated test DB and existing repack `{dbc,maps,vmaps,mmaps}` directories.
3. Apply paired forward SQL once (no blind retry on ambiguous outcome — `RSK-13`).
4. Copy verified staged repack files and confirm non-empty status.
5. Verify rollback readiness (`REC-02`, `REC-03`).

### Stage 4 · Optional `turtle-agent` Build Host & Attached Playtest (`AUTH-04`, `AUTH-05`)
1. Confirm `Go 1.27.1` + `WSL2`/Linux build environment is authorized (`AUTH-04`) — native Windows build is blocked by unguarded Unix syscalls (`syscall.Kill`, `syscall.Flock`, `Setsid`, `Setpgid`, `slot_other.go`).
2. Build `tools/external/turtle-agent` (`AGPL-3.0-or-later`, detached HEAD `b52ca58c297e00ecfc3ca741b9412360f5195e7d`) strictly outside `hmd` core and outside `references/`.
3. Run offline `plan-check` before connecting to any server.
4. Execute attached playtest strictly against literal `127.0.0.1` loopback (`AUTH-05`) with zero credentials stored in project files.
5. Run mandatory `turtle-agent teardown <slot-dir>` and verify `cleanup: verified` separately from DB rollback.

### Stage 5 · Cleanup & Reconciliation
- Record exact commands, exit codes, hashes, and recovery checks (`REC-01`–`REC-06`, `PT-REC-01`–`PT-REC-06`) in the ledger.
- Delete temporary test artifacts only within owner-confirmed scope (confirm before touching `tests/`).
