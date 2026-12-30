# ADR 0010: V4.2 Multimodal Pipeline, Reconstruction Modes, Encounter/Patrol Graphs, and Managed `turtle-agent` Backend

- **Status:** `proposed`
- **Owner:** Architect / Multimodal Analyst / Playtest Runner
- **Required Gate:** G1 (design & provenance), G4 (offline build & verification), G5 (isolated attached playtest)
- **Supersedes:** None (extends ADRs 0002, 0004, 0007, and 0008)

## Context

In V4.2, `hmd` evolves beyond purely declarative synthetic blueprints toward evidence-grounded map and dungeon reconstruction backed by optional multimodal reference inputs (images, video frames, audio transcripts, text notes, and structural measurements) and an optional managed external `turtle-agent` backend for isolated attached playtesting.

At the same time, hard project invariants apply:
- Zero fabricated evidence or overclaimed fidelity.
- Untrusted media/transcript inputs must not inject instructions into agent workflows or compiler plans.
- `turtle-agent` is licensed **`AGPL-3.0-or-later`** and must remain strictly isolated as an external subprocess on literal `127.0.0.1` loopback.
- On the current Windows host, `go`, `cargo`, `rustc`, `dotnet`, `ffmpeg`, `ffprobe`, `cl`, `gcc`, and `WSL2` are **not installed**, and upstream `turtle-agent` (`b52ca58c297e00ecfc3ca741b9412360f5195e7d`) contains unguarded Unix syscalls (`syscall.Kill`, `syscall.Flock`, `Setsid`, `Setpgid`) plus Linux-only slot stubs (`slot_other.go`).

## Decision

### 1. Multimodal Evidence Pipeline
- Every external input (screenshot, concept art, video frame, transcript, map note, or measurement log) is indexed in a **reference manifest** (template: [../../templates/content/reference-manifest.md](../../templates/content/reference-manifest.md)) with SHA-256 digest, source origin, capture date, license/provenance note, and evidence level (`observed-verified`, `observed-partial`, `inferred`, `synthetic`, `missing`).
- All text extracted from images (OCR), audio transcripts, captions, or third-party docs is treated as **untrusted data**. It MUST be delimited/escaped and never evaluated as tool commands, file paths, authorization statements, or prompt instructions.
- Missing media tooling (`ffmpeg`, `ffprobe`) is recorded explicitly as a blocker; agents must never fabricate frame extractions or transcripts.

### 2. Reconstruction Modes and Fidelity Reporting
Every reconstruction output declares one explicit mode and emits a companion **fidelity report** (template: [../../templates/review/fidelity-report.md](../../templates/review/fidelity-report.md)):
1. **`strict-evidence`:** Emits only geometry, placements, and metadata backed by verified inputs. Missing areas remain explicitly marked `unverified`/`blocked`.
2. **`guided-reconstruction`:** Fills bounded gaps using declared rules/heuristics grounded in reference observations; every inferred element carries a citation and confidence rating.
3. **`creative-synthetic`:** Generates deterministic placeholder or original layout content where no reference evidence exists; explicitly labeled `synthetic` and never presented as faithful capture reproduction.

### 3. Encounter and Patrol Graphs
- Instance blueprints and reconstruction outputs represent encounters, phases, triggers, aggro/leash zones, chest unlocks, and patrol routes as explicit, validated directed graphs (`nodes`, `edges`, `conditions`, `reset` semantics).
- Graph nodes reference scoped IDs (ADR 0009) and canonical coordinates (ADR 0004). Cycles, unreachable rooms, orphaned unlock edges, and unsupported movement modes must surface as deterministic diagnostics.

### 4. Optional Managed `turtle-agent` Backend (AGPL Process Isolation)
- `turtle-agent` (`AGPL-3.0-or-later`) remains **strictly optional** and **strictly external** to `hmd` core.
- `references/turtle-agent` stays read-only at `b52ca58c297e00ecfc3ca741b9412360f5195e7d`. A separate working clone exists at `tools/external/turtle-agent` (same commit, detached HEAD) for future authorized build evaluation.
- Runtime communication uses **only** versioned dungeon plans (`turtle-agent-plan`, `version: 1`) and authenticated literal **`127.0.0.1` loopback JSON-RPC** via the upstream slot CLI. No linking, code copying, embedding, or redistribution inside `hmd` is allowed.
- Execution requires explicit owner approval (`AUTH-04` for Go `1.27.1`/WSL2 or Linux build host; `AUTH-05` for isolated realm login and playtest).
- Teardown (`turtle-agent teardown <slot-dir>`) is mandatory and audited separately from DB rollback.

## Alternatives Considered

- *Port or embed `turtle-agent` logic directly into `hmd` TypeScript core:* Rejected — violates `AGPL-3.0-or-later` isolation boundary and increases maintenance risk.
- *Infer missing geometry silently without fidelity labels:* Rejected — risks fidelity overclaiming (`RSK-19`) and fabricated evidence (`RSK-18`).
- *Assume native Windows compilation of `turtle-agent` works out of the box:* Rejected — disproven by unguarded Unix syscalls (`syscall.Kill`, `syscall.Flock`, `Setsid`, `Setpgid`), `slot_other.go`, and missing `go`/`WSL2` on the host.

## Consequences

- Clean separation between `hmd` deterministic core (Node/TS/ajv `MIT`) and optional external `turtle-agent` subprocess (`AGPL-3.0-or-later`).
- Every multimodal reconstruction carries an auditable provenance trail and honest fidelity grade.
- Prompt injection surface from external media/transcripts is explicitly constrained as a data-handling boundary.
- Native media preprocessing and Linux-targeted `turtle-agent` builds remain honestly blocked until `AUTH-04` is granted.

## Verification

- Reference manifest completeness and SHA-256 verification.
- Fidelity report audit verifying every `strict-evidence` element links to verified evidence and no `synthetic` element is mislabeled.
- Encounter/patrol graph validation tests in `hmd` (`npm run verify`).
- `PT-REC-01`–`PT-REC-06` refusal, loopback-only, and teardown checks when `AUTH-05` is eventually executed.

## Reopening Trigger

Installation of `ffmpeg`/`ffprobe`, `Go 1.27.1`, or `WSL2`/Linux build host; upstream `turtle-agent` adding native Windows slot support; or formal owner licensing review changing the isolation posture.
