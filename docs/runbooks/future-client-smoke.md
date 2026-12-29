# Runbook: Future Client Smoke (`G3` / `G4` / `G5`)

> **Phase status:** **Future-only gated procedure.** All steps are currently **`pending`**.
> Do **not** launch a game client, pick a real patch slot, or stage files during G0–G2.
> Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`.

## Purpose

This runbook verifies an already-compiled, complete, manifest-verified proof-of-concept bundle inside an **isolated, approved Turtle WoW `1.18.1` (build `7272`) client** (`POC-05` slot check and `POC-07` client smoke). Stock `1.12.1.5875` is a comparison baseline only and cannot satisfy `7272` acceptance.

## Required Gates & Approvals

| Gate | Scope Authorized |
|---|---|
| `G3` · Isolated edits | Exact disposable client copy path, approved `patch-X.mpq` slot name, restore checkpoint, and change window |
| `G4` · Build & offline verification | Complete bundle digest (`manifestSha256`), independent MPQ readback, `POC-02`–`POC-05` passing evidence |
| `G5` · Isolated client smoke | Explicit authorization to launch the isolated client and execute read/load/portal observations |

## Preconditions

1. Verified `bundleId`, `manifestSha256`, `blueprintSha256`, `targetProfileId` (`turtle-7272`), exact client `build` (`7272`), and `locale`.
2. Clean isolated client baseline inventory recorded (ordered base/patch/locale archive list + SHA-256 digests).
3. Approved rollback record prepared in [future-rollback.md](future-rollback.md) before placing any file in the disposable client directory.
4. No real production or shared player client is used.

## Staged Procedure

### Step 1 · Stage Patch in Approved Slot (`G3` / `G5`)
- Verify the staged MPQ SHA-256 matches `client/patch/<approved-name>` in the canonical bundle manifest.
- Confirm the slot name **exactly** matches the authorized profile slot (no guessed slot, no overwriting existing base/patch archives).
- Place the single approved overlay file using the placeholders recorded in `templates/export/client-install-notes.md`.

### Step 2 · Verify Effective Archive Precedence (`MPQ-01`, `POC-05`, `REC-04`)
- Confirm the disposable client mounts the expected archive and that overlapping member paths resolve to the **bundle manifest's winning digests**.
- If a wrong slot or unexpected winner occurs (`TARGET_ARCHIVE_SLOT_MISMATCH`), **stop immediately**, record `REC-04` failure evidence, and restore the baseline inventory per [future-rollback.md](future-rollback.md).

### Step 3 · Load Target Map & Inspect Visuals (`POC-07`)
- Enter the isolated test environment and load the compiled map (`vault-map` equivalent in real owned IDs).
- Observe and record:
  1. Flat terrain height, texture, tile seams, and absence of missing/corrupt chunk artifacts.
  2. Exactly one expected WMO building at the intended position, orientation, and ground contact (no floating or unexpected clipping).
  3. Zero unexpected client crash, asset-missing, or loading error logs.
  4. DBC alignment: map name/entry, area identity, and portal trigger agree with the paired server export.

### Step 4 · Verify Single Portal Transfer (`POC-07`)
- Cross the single approved exterior-to-instance portal without GM teleport.
- Confirm **exactly one** arrival on the target map at the expected world position and heading (within documented profile tolerance).

### Step 5 · Clean Restart Repeat Check (`POC-07`)
- Close the client cleanly, restart it from the same isolated directory, and re-verify map load and asset resolution to rule out stale cache effects.

### Step 6 · Record Evidence
- Fill `templates/review/smoke-result.md` and link to `docs/qa/poc-evidence.md` (`POC-07`).
- Include: `bundleId`, `manifestSha256`, exact build/locale, approved slot alias, mounted winner digests, observed load/portal outcome, clean-restart outcome, and sanitized log excerpts.
- **Do not** attach raw game bytes, private screenshots containing real account info, or unredacted host paths.

## Stop & Restore Triggers

Immediately halt client smoke and execute the client-layer restore in [future-rollback.md](future-rollback.md) if any of the following occurs:
- Mismatched `manifestSha256`, archive member digest, or slot winner (`REC-04`).
- Client crash, severe render/collision defect, or missing WMO/group/texture dependency.
- Wrong map ID, failed portal transfer, or landing outside the owned flat tile.
- Evidence of unapproved modification to any baseline archive.
