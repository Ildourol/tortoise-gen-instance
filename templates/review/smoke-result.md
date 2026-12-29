# Smoke Result Form (Future G5 Only)

> **Status:** Inert template. Do not record simulated results as live G5 smoke passes.

| Field | Value |
|---|---|
| Bundle ID / manifest SHA-256 | `<bundleId / sha256>` |
| Target profile | `wow-1.12.1-5875` / `turtle-1.18.1-7272` |
| Isolated environment alias | `<alias — never production>` |
| Approval ref & expiry | `<approvalRef / expiry>` |
| Core / `serverSchemaSha256` | `<pending>` |
| Operator / Reviewer | `<operator / reviewer>` |
| Outcome | `pending` / `passed` / `failed` / `blocked` / `inconclusive` |

## Observations
| Area | Expected | Observed | Evidence Ref (sanitized) | Pass? |
|---|---|---|---|---|
| Client patch effective winner | `<mpq member SHA-256>` | `<pending>` | `<ref>` | `pending` |
| Map / portal entry | `<tile/coords>` | `<pending>` | `<ref>` | `pending` |
| Boss / chest / reward | `<spawn/item>` | `<pending>` | `<ref>` | `pending` |
| Server `maps` / `vmaps` / `mmaps` load | `<no errors>` | `<pending>` | `<ref>` | `pending` |
| Rollback & restore | `<exact pre-state>` | `<pending>` | `<ref>` | `pending` |
