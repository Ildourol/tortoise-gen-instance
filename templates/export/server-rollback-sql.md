# Server Rollback SQL Worksheet (Inert Field Map)

> **Status:** **Non-executable Markdown worksheet** (G0–G2). Use the exact `pairId` header from [server-forward-sql.md](server-forward-sql.md). Never use global destructive deletes, table-wide cleanup, disabling integrity checks, or irreversible live applies.

## Pair Header

| Field | Value |
|---|---|
| `pairId` | `<must match forward worksheet>` |
| Bundle ID / manifest digest | `<bundleId / sha256>` |
| Dialect | `<vMaNGOS rev>` |
| `serverSchemaSha256` | `<pending>` |
| Full server fingerprint | `<pending>` |
| `ownershipRef` | `<ownershipRef>` |
| Isolated DB alias | `<alias — never production>` |
| Pre-state snapshot locator / digest | `<pending>` |
| Transaction / compensation model | `<atomic txn OR checkpointed compensation with owner review>` |
| Approver / Independent reviewer | `<owner / reviewer>` |

## Reverse Dependency Actions (One Per Forward-Owned Row)

| Rollback Ordinal | Logical Entity ID | Schema.Table & Key Tuple | Before-Image Auth / Digest | Expected Forward After-Image | Action (Prose) | No-Op / Stop Rule | Expected Affected Count | Validation Query Intent | State Checkpoint | Reviewer |
|---|---|---|---|---|---|---|---|---|---|---|
| `1` | `<id>` | `<table (pk)>` | `<sha256>` | `<after-sha256>` | Delete verified pair-owned insert OR restore captured before-image | Absent = no-op only if pre-state was absent; drift/multiplicity/unowned dependent = **STOP** | `1` / `0` | Verify exact key matches pre-state | `<ckpt>` | `<reviewer>` |

## Safety Rules
- **Owned insert:** Remove only a verified pair-owned row with matching after-image and no unowned dependents.
- **Authorized update:** Restore captured before-image only while matching forward after-image still exists; if already equal to before-image, no-op.
- **Approved reference rows:** **Never modify or delete.**
- **Separation:** Track DB rollback separately from core/module, extractor, and client archive restoration.
