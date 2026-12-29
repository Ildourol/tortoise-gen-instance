# Playtest Result Review Form (Inert Template)

> **Purpose:** Record the sanitized outcome, coverage, diagnostic attribution, and cleanup proof for one future attached `turtle-agent` run (G5). **Do not include credentials, tokens, account/character names, host paths, or real realm endpoints.**

## 1. Subject & Run Binding

| Field | Value |
|---|---|
| `runId` | `<run-id>` |
| `evidenceMode` | `synthetic \| observed` |
| `bundleId` | `<bundle-id>` |
| `bundleManifestSha256` | `<64-hex>` |
| `blueprintSha256` | `<64-hex>` |
| `targetProfileId` | `<profile-id>` |
| `planPath` / `planName` / `planVersion` | `playtest/dungeons/<name>.json` / `<name>` / `1` |
| `planSha256` | `<64-hex>` |
| `agentRevision` | `b52ca58c297e00ecfc3ca741b9412360f5195e7d` |
| `binarySha256` / `cgoNavmesh` | `<64-hex>` / `true \| false` |
| `loginBuild` / `worldBuild` | `7272` / `5875` |
| `serverAlias` / `mapId` | `<alias>` / `<uint32>` |
| `coreRevisionSha256` / `serverSchemaSha256` / `navigationSha256` | `<64-hex>` / `<64-hex>` / `<64-hex>` |
| `mode` | `leader \| commander` |
| `approvalId` / `status` / `expiresAt` | `<id>` / `pending \| approved \| expired \| refused` / `<utc-or-null>` |

## 2. Checkpoints & Outcome

| Checkpoint | Status | Timestamp (UTC, outside bundle) | Note |
|---|---|---|---|
| `offlineCheck` (G4 `plan-check`) | `pending` | `<null-or-utc>` | |
| `staged` | `pending` | `<null-or-utc>` | |
| `attached` | `pending` | `<null-or-utc>` | |
| `ready` | `pending` | `<null-or-utc>` | |
| `mapped` | `pending` | `<null-or-utc>` | |
| `combat` | `pending` | `<null-or-utc>` | |
| `terminal` | `pending` | `<null-or-utc>` | |
| `cleanup` | `pending` | `<null-or-utc>` | |

- **Project `outcome`:** `pending | running | passed | failed | blocked | cancelled | inconclusive`
- **Project `cleanup`:** `pending | verified | blocked`

## 3. Telemetry Coverage

| Field | Value |
|---|---|
| `telemetryReportId` / `telemetrySha256` | `<id>` / `<64-hex>` |
| `pollIntervalMs` / `firstSeq` / `lastSeq` | `<ms>` / `<n>` / `<n>` |
| `sequenceGaps` / `resets` | `<n>` / `<n>` |
| `stalePartyView` / `droppedObservations` | `true \| false` / `true \| false` |
| `mapsCovered` / `floorsCovered` / `actorsCovered` | `[...]` / `[...]` / `[...]` |

## 4. PT-01–PT-07 & Recovery Checklist

| Check ID | Status | Evidence Locator / Reason |
|---|---|---|
| `PT-01` Plan/schema/digest binding | `pending` | |
| `PT-02` Scope & attachment | `blocked` | |
| `PT-03` Portal crossing | `blocked` | |
| `PT-04` Live route & hazards | `blocked` | |
| `PT-05` Combat & chest/reward | `blocked` | |
| `PT-06` Feedback & coverage integrity | `pending` | |
| `PT-07` Cleanup & restoration | `blocked` | |

## 5. Diagnostic Findings (`playtest-feedback`)

| Code | Severity | Status | `planPointer` | `blueprintPointer` | `attribution` | Owner | Inert Suggestion |
|---|---|---|---|---|---|---|---|
| `<PLAYTEST_*>` | `<error\|warning\|info>` | `<open\|unresolved\|accepted\|deferred>` | `</...>` | `</...>` | `<observed\|inferred\|unresolved>` | `<role>` | `<text>` |

## 6. Teardown Verification & Signoff

- Run terminal verified: `[ ]`
- Owned bindings & hires cleared: `[ ]`
- Session logged out & PID exited: `[ ]`
- Loopback port closed & lease released: `[ ]`
- Reviewer / Approver / Date: `<role>` / `<approver>` / `<date>`
