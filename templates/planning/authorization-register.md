# Authorization Register Entry Template

> Copy this template when requesting or recording project owner approval for any conditionally authorized operation (`AUTH-01`–`AUTH-08` or new operation). **Do not execute any external, host, DB, client, Git, licensing, or release action while `Status` is `PENDING`.**

## Entry Header

- **Authorization ID:** `AUTH-XX` (e.g. `AUTH-01`)
- **Requested Date / UTC:** `YYYY-MM-DDTHH:MM:SSZ`
- **Requesting Role / Agent:** `<role>`
- **Project Owner Approver:** `<owner-name-or-handle>`
- **Related Gate:** `G3 | G4 | G5 | G6`
- **Status:** `PENDING | APPROVED | EXECUTED | BLOCKED | REVOKED | EXPIRED`
- **Change Window / Expiry:** `<start> to <end>`

## Exact Scope

- **Operation:** `<exact command/action description>`
- **Absolute Source Path(s):** `<full path>`
- **Absolute Target Path(s) / Host / DB:** `<full path, literal 127.0.0.1:port, or DB name>`
- **Read Scope:** `<exact files/tables/dirs read>`
- **Write Scope:** `<exact files/tables/dirs modified or created>`
- **Explicit Exclusions:**
  - `C:\Users\Admin\AntigravityProfiles\Projects Twow` untouched
  - `references/` and `docs/prompts/` read-only
  - No public/production realms
  - No real credentials/tokens or extracted game assets committed

## Purpose & Risk Assessment

- **Purpose:** `<why this operation is needed>`
- **Linked Risks (`risk-register.md`):** `RSK-XX`
- **Host / Toolchain Blockers Checked:** `<e.g., go, WSL2, ffmpeg, ffprobe, cl, gcc, dotnet, cargo, rustc>`

## Backup & Rollback Plan

- **Pre-state Snapshot / Backup Location:** `<absolute path>`
- **Pre-state SHA-256 / DB Row Hash / Feature State:** `<digest>`
- **Rollback Steps (Reverse Order):**
  1. `<step 1>`
  2. `<step 2>`
- **Rollback Verification Check:** `<how pre-state restoration is proven>`
- **Recovery Owner (`REC-*` / `PT-REC-*`):** `<role>`

## Validation Tests

| Check | Exact Command / Assertion | Expected Outcome | Observed Result | Exit Code |
|---|---|---|---|---|
| Pre-check | `<command>` | `<expected>` | `<pending>` | `<n/a>` |
| Post-check | `<command>` | `<expected>` | `<pending>` | `<n/a>` |
| Rollback check (if executed) | `<command>` | `<expected>` | `<pending>` | `<n/a>` |

## Owner Approval Confirmation

- **Decision:** `PENDING | APPROVED | DENIED`
- **Conditions / Notes:** `<conditions>`
- **Confirmed Timestamp:** `<ISO-8601>`
