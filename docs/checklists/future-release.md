# Checklist: Future Release Review (`G6`)

> **Phase status:** **Future-only release gate (`G6`).** All items are currently **`pending`**.
> `G6` accepts **only** an explicitly identified, reproducible bundle digest accompanied by scoped `G3`–`G5` evidence and current licensing/provenance review. A scaffold pass (`G2`) cannot satisfy any runtime release row.

## Release Subject Identification

- **Bundle ID:** `<pending>`
- **Manifest SHA-256:** `<pending>`
- **Blueprint SHA-256:** `<pending>`
- **Target Profile / Build / Locale:** `<pending>` (e.g., `turtle-7272`, build `7272`, exact locale)
- **Server Core / Schema SHA-256:** `<pending>`
- **Scaffold G2 Approval Ref (separate from runtime):** `<pending>`
- **Runtime Approval Refs:** `G3` `<pending>` · `G4` `<pending>` · `G5` `<pending>` · `G6` `<pending>`

## Artifact-by-Artifact Release Ledger

Every mandatory row requires an explicit approval or refusal. An omitted optional feature needs a documented scope decision, updated `requestedRoles[]`, and coherent matching manifest.

| Artifact / Register | Manifest Path | Digest | Check IDs | Approval / Gate | Profile / Core Scope | Owner | Status | Omission Reason (if any) |
|---|---|---|---|---|---|---|---|---|
| ADT (`client-adt`) | `<pending>` | `<pending>` | `POC-01`, `POC-02`, `ADT-01/02` | G4 (gen) / G5 (install) | `turtle-7272` | Format/Client Specialist | `pending` | — |
| WDT (`client-wdt`) | `<pending>` | `<pending>` | `POC-01`, `POC-02`, `WDT-01` | G4 (gen) / G5 (install) | `turtle-7272` | Format/Client Specialist | `pending` | — |
| WDL (`client-wdl`) | `<pending>` | `<pending>` | `POC-01`, `POC-02`, `WDL-01` | G4 (gen) / G5 (install) | `turtle-7272` | Format/Client Specialist | `pending` | — |
| Each requested DBC (`client-dbc`) | `<pending>` | `<pending>` | `POC-01`, `POC-02`, `DBC-01`, `REC-05` | G4 (gen) / G5 (install) | `turtle-7272` + locale | Format/Client Specialist | `pending` | — |
| MPQ & authorized client slot (`client-mpq`) | `<pending>` | `<pending>` | `POC-05`, `POC-07`, `MPQ-01/02`, `REC-04` | G3 (slot) / G4 (verify) / G5 (smoke) | `turtle-7272` + slot | Format/Client Specialist | `pending` | — |
| Preview PNG & geometry diagnostics (`preview-png`) | `<pending>` | `<pending>` | `POC-03`, `POC-04`, `COORD-04`–`06` | G4 | `turtle-7272` | Build/CI Steward & QA | `pending` | — |
| Forward SQL (`server-forward-sql`) | `<pending>` | `<pending>` | `POC-06`, `POC-08`, `REC-02`, `REC-06` | G3 / G4 / G5 | Exact `serverSchemaSha256` | Server/SQL/Script Specialist | `pending` | — |
| Rollback SQL (`server-rollback-sql`) | `<pending>` | `<pending>` | `POC-06`, `POC-09`, `REC-03` | G3 / G4 / G5 | Matching `pairId` | Server/SQL/Script Specialist | `pending` | — |
| Instance C++ module (`server-instance-module`) | `<pending>` | `<pending>` | `POC-06`, `POC-08`, `POC-09` | G3 / G4 (build) / G5 (load) | Exact core fingerprint | Server/SQL/Script Specialist | `pending` | — |
| Terrain maps / VMAPs / MMAPs (when required) | `<pending>` | `<pending>` | `POC-06`, `POC-08`, `POC-09` | G4 (extract) / G5 (load) | Extractor rev + core | Server/SQL/Script Specialist | `pending` | — |
| `turtle-agent-plan` | `playtest/dungeons/<name>.json` | `<pending>` | `PT-01` (G2/G4), `PT-02`–`PT-07`, `POC-10` | G4 (loader/mmap) / G5 (isolated run) | Pinned agent + `7272`/`5875` | Playtest Runner | `pending` | — |
| Diagnostics, validation & playtest reports | `<pending>` | `<pending>` | `SC-01`–`05`, `POC-03`–`10`, `PT-06`, `PT-07` | G4 / G5 (redacted only) | Same bundle digest | QA Reviewer & Playtest Runner | `pending` | — |
| Bundle manifest, rollback & provenance | `manifest.json` | `<pending>` | `POC-05`, `POC-09`, `REC-01` | G6 | Full package | Coordinator & License Auditor | `pending` | — |

## Release Gate Conditions

- [ ] Reproducibility verified: two independent clean runs yield identical canonical manifest & artifact digests (`POC-05`).
- [ ] All requested roles complete, verified, and free of unresolved required blockers.
- [ ] Licensing, provenance, and attribution review current for every shipped/linked/subprocess component (`docs/references/licensing-and-reuse.md`, `THIRD_PARTY_NOTICES.md`), including separate review of `turtle-agent` (`AGPL-3.0-or-later`), data definitions, fonts, and binaries.
- [ ] Known limitations, open target questions, and residual risks accepted against the exact artifact digests.
- [ ] Zero credentials, private settings, raw captures, or unapproved game bytes included in release reports or repo.
- [ ] Timestamps and approval signatures stored **outside** canonical reproducible bundle bytes.

## Sign-Off Record

- **Project Owner (`G6`):** `<pending>`
- **QA Reviewer:** `<pending>`
- **License / Provenance Auditor:** `<pending>`
- **Release Verdict:** `pending`
