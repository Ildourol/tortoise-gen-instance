# Evidence Format

> **Phase status:** G0–G2 scaffold only. Evidence records distinguish **scaffold checks**, **source-inspected observations**, **profile capture states**, and **future runtime acceptance** so none can be mistaken for another.

## Purpose

This document defines the required fields, status labels, redaction rules, and storage separation for all verification evidence produced during scaffold validation (G2) and future gated phases (G3–G6). Fillable templates live under `templates/review/` (`validation-evidence.md`, `reference-audit.md`, `smoke-result.md`, `poc-evidence.md`, `playtest-result.md`).

## Evidence Layers (Never Conflate)

| Layer | Label / Source | What It Proves | What It Cannot Prove |
|---|---|---|---|
| **Scaffold validation** | `SC-01`–`SC-05` via stock tools (`ajv`, `jq`, `yq`, `git`, PowerShell) | File presence, syntax, Draft 2020-12 schema conformance, positive/negative routing, YAML/JSON parity, read-only baselines | Compiler correctness, semantic validity, byte fidelity, or client/server compatibility |
| **Source inspection** | `documented` / `source-inspected` with repo key + full 40-char commit SHA + path + symbol/lines | What a pinned reference repo's source or docs appear to do | Behavior of `vanilla-5875` or `turtle-7272`, or headless runtime execution |
| **Fixture verification (team-run)** | `fixture-verified` (future G4 only) | Behavior observed by this team on synthetic or approved local fixtures | In-game loading, server acceptance, or release readiness |
| **Profile capture** | `observed-present` / `observed-absent` / `inconclusive` (starts `pending`) | Whether a real local client/server build/locale exhibits a specific feature or layout | Whether this project's writer produces accepted bytes |
| **Runtime acceptance** | `POC-01`–`POC-10`, `PT-02`–`PT-07`, `REC-01`–`REC-06`, `PT-REC-01`–`PT-REC-06` (G5) | Observed behavior in an isolated authorized environment for one exact bundle digest | Other builds, locales, cores, or production realms |

## Mandatory Fields per Evidence Record

Every recorded check execution (whether scaffold or future runtime) must include:

| Field | Requirement |
|---|---|
| `evidenceId` | Stable unique identifier for this evidence item |
| `checkId` | Exact ID from [validation-matrix.md](validation-matrix.md) (e.g., `SC-01`, `POC-02`, `REC-04`, `PT-01`) |
| `subject` | Subject identity: file/path for scaffold, or `projectId`, `blueprintSha256`, `bundleId`, `manifestSha256`, `targetProfileId`, `build`, `locale` for future bundles |
| `evidenceMode` | `synthetic` or `observed` (synthetic can never satisfy observed runtime gates) |
| `gate` | Gate under which the check ran (`G0`–`G6`) |
| `command` | Exact command or manual procedure executed (no secrets, no raw tokens) |
| `toolVersion` | Exact tool name and version (e.g., `ajv-cli 5.0.0`, `jq 1.7.1`, `yq v4.45.4`, `node 22.x`, or `MISSING`) |
| `exitCode` | Exact numeric exit code (`0`, nonzero, or `not-run` if blocked) |
| `expected` | Expected result (e.g., exit `0`, or nonzero with `maximum` at `/tiles/0/tileX`) |
| `observed` | Actual concise output summary, matched keyword/pointer, or SHA-256 digest |
| `status` | `pass`, `fail`, `blocked`, `skipped`, or `pending` |
| `reason` | Mandatory concrete reason whenever `status` is `blocked`, `skipped`, or `fail` |
| `evidencePath` | Sanitized workspace-relative or approved evidence locator (no raw private capture dumps) |
| `recordedBy` / `reviewer` | Role or agent identifier |
| `recordedAt` | Timestamp kept **outside** reproducible canonical bundle payloads |

## Reference Citation Format

When citing a pinned reference repository in audits, matrices, or ADRs, always provide:
1. Repository key (e.g., `salmiak`, `turtle-agent`, `OathForge`)
2. Full 40-character observed commit SHA (plus expected manifest prefix if different)
3. Repository-relative path
4. Symbol name or line range
5. Evidence level (`documented`, `source-inspected`, or `unknown`)

## Local Specimen Capture Record Format

For future G3/G4 local client captures (`SPEC-*`), record one entry per **specimen × profile × reader × operation**:
- `specimenId` (with `-5875` or `-7272` suffix), capture status (`pending` → `observed-present` | `observed-absent` | `inconclusive`), gate/approval ID
- Client executable identity & SHA-256, exact build/locale, archive inventory fingerprint
- Archive alias, normalized member identity, member size & SHA-256, search bounds & selector alternatives
- Reader/component revision, features & dispatch branch, observed fields with offsets/units
- Exact command/procedure, exit/status, sanitized evidence locator, and reviewer
- Paired normalized comparison table: semantic field, expected relationship, reader A value, reader B (or bounded structural) value, tolerance, result

If independent readers disagree on the same input digest, preserve **both** outputs, delimit the disputed field/offset, mark `inconclusive`, assign an owner, and block dependent claims.

## Recovery Evidence Format (`REC-*` / `PT-REC-*`)

For future recovery tests, additionally record:
- Run-subject ID, `bundleId` / `pairId` (when determined)
- Planned action vs. observed action
- Explicit pre-state digest and post-state/reconciled digest
- Original injected failure code and observed stop boundary
- Recovery owner, authorized next action, and proof that unrelated boundary rows/bundles remained unchanged

## Redaction & Hygiene Rules

- **Never include:** passwords, RPC bearer tokens, session cookies, account/character names, raw chat logs, real realm endpoints/IPs, unrelated player GUIDs, host-specific secret paths, or raw binary game payloads.
- Use opaque operator aliases (e.g., `isolated-realm-a`, `slot-01`, `actor-leader`).
- Keep raw captures and upstream `settings.json` strictly in authorized private storage outside the project tree.
- A redaction failure **quarantines** the evidence and blocks publication until resolved.
- Timestamps, approval records, and runtime statuses live **outside** canonical deterministic bundle payloads so re-running identical inputs yields identical bundle bytes.

## Scaffold Example: Recording a Blocked Local Check

```text
evidenceId:   ev-sc01-local-2026-12-29
checkId:      SC-01
subject:      docs/qa/*, docs/runbooks/*, docs/checklists/*, tests/*/README.md
evidenceMode: synthetic
gate:         G2
command:      ajv compile --spec=draft2020 --strict=true -s schemas/v1/blueprint.schema.json
toolVersion:  ajv: MISSING (node present)
exitCode:     not-run
expected:     exit 0 for all 15 schemas
observed:     blocked — ajv-cli, jq, yq, and pwsh are not installed on local PATH
status:       blocked
reason:       Required stock validators absent locally; execute in pinned CI or after tool setup
evidencePath: docs/runbooks/scaffold-validation.md
```
