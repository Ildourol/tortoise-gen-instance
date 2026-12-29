# ADR 0006: Server Dialects, Offline SQL, Module, and Rollback

- **Status:** `proposed`
- **Owner:** Server/SQL/Script Specialist
- **Required Gate:** G1 (design), G3 (isolated DB/module scope), G5 (isolated server smoke & rollback)
- **Supersedes:** None

## Context

Server deliverables include spawn/loot/item/instance SQL (paired forward + rollback), a C++ boss/instance module, and profile-dependent map/VMAP/MMAP extraction. Turtle WoW's actual server core revision, SQL dialect, script hooks, and extractor versions are currently `unknown`. Mixing schemas from CMaNGOS, TrinityCore, AzerothCore, or MangosSuperUI risks destructive or silent corruption.

## Evidence

- `docs/architecture/server-export.md`
- `docs/compatibility/server-cores.md` (7-section fingerprint worksheet)
- `templates/export/{server-forward-sql,server-rollback-sql,instance-module,bundle-review}.md`

## Proposed Decision

1. **Offline emission only:** The future compiler emits SQL pairs and module worksheets offline with **zero DB network access** by default.
2. **Mandatory fingerprint binding:** Complete one server fingerprint worksheet per isolated `(core, DB, profile)`. Bind every SQL forward/rollback pair to `pairId`, `dialectId`, **`serverSchemaSha256`**, full server fingerprint, and `ownershipRef`. Mismatch refuses apply (`SERVER_SCHEMA_MISMATCH`).
3. **Explicit row ownership & no blind upserts:** Tag every row `bundle-owned-new`, `existing-approved-reference`, or authorized `owned-update`. Use bounded predicates, expected before/after row fingerprints, and topological dependency order. Never touch approved reference rows during rollback.
4. **Idempotent reverse-order rollback:** Every forward-owned row has one reverse action in reversed dependency order. Drift, unexpected multiplicity, or unowned dependents halt the group immediately. Document engine transaction limits and require checkpointed compensation + verified snapshot when atomicity cannot be proven.
5. **Single authority for module behavior:** Separate `ScriptedAI` (encounter timing/combat triggers) from `InstanceData` (authoritative chest unlock/spawn/persistence). One state transition or side effect per intended event.
6. **Distinct extraction stream:** Keep `ad`, `vmap_extractor`, `vmap_assembler`, and `mmap_generator` outputs separate from SQL/DBC and compiler emission.

## Alternatives Considered

- *Assume stock VMaNGOS schema for Turtle WoW:* Rejected — unverified core/schema assumptions risk data loss.
- *Direct DB apply from compiler CLI:* Rejected — violates phase separation and G3/G5 operator approval boundaries.

## Consequences

- Safe, reviewable, reversible offline deliverables.
- All real DB applies, module builds, and extractions remain blocked behind G3/G4/G5.

## Verification

- `semantic/bundle-missing-pair.json`, future `REC-02`, `REC-03`, `POC-06`, `POC-08`, and `POC-09`.

## Reopening Trigger

Any change in target core commit, DB engine/schema migration, script hook signature, or extractor binary revision.
