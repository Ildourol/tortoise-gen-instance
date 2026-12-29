# Asset Intake: <Asset Label>

> **Status:** Read-only local reference intake form. Referencing an installed asset never implies permission to redistribute it.

| Field | Value |
|---|---|
| Asset ID (logical) | `<assetId>` |
| Kind | `wmo` / `m2` / `blp` / `creature` / `spell` / `texture` |
| Archive path | `<archive-relative path>` |
| Effective winner source | `<archive name + member SHA-256>` |
| Target profile | `wow-1.12.1-5875` / `turtle-1.18.1-7272` |
| Redistribution permitted? | `no` (pass-through / local reference only) |

## Dependency Closure Edges
| Parent | Child | Reason | Required? | Effective Source | Failure Mode |
|---|---|---|---|---|---|
| `<parent>` | `<child>` | `<group / texture / doodad>` | `yes/no` | `<archive>` | `<missing / cycle / mismatch>` |
