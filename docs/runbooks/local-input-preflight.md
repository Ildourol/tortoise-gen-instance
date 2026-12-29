# Runbook: Local Input Preflight (Future `G3` / `G4`)

> **Phase status:** **Future-only operator procedure.** Do **not** execute during G0–G2.
> All profile capture states for `vanilla-5875` and `turtle-7272` currently start **`pending`**.
> Never access `C:\Users\Admin\AntigravityProfiles\Projects Twow`. Keep `references/` and `docs/prompts/` read-only.

## Purpose

This runbook guides a future authorized operator in capturing, fingerprinting, and verifying user-supplied local client assets, archive precedence, DBC layouts, and server/extractor prerequisites **before** any compiler emission (`POC-01`). It produces sanitized metadata and digests only — raw game files stay in authorized local storage outside the repository.

## Authorization & Boundary Requirements

1. **Explicit approval required:** `G3` approval for designated isolated local paths/slots; `G4` approval for standalone readback tools and binary digests.
2. **Profile separation:** Establish **separate** authorized read-only roots for:
   - `vanilla-5875` — stock WoW `1.12.1` (build `5875`), comparison baseline only
   - `turtle-7272` — Turtle WoW `1.18.1` (build `7272`), acceptance target
3. **Never substitute:** A `5875` capture never satisfies a missing `7272` input or layout.
4. **No network fallback:** Disable GitHub/remote definition providers (e.g., DBCD network providers). Use local pinned files only.
5. **No write to installs:** All preflight reads are strictly read-only. Never modify a client archive, `local-data/` docs, or live database during preflight.

## Preflight Capture Procedure

### Step 1 · Record Environment & Client Identity
For each profile (`-5875` and `-7272`), record:
- Gate and approval ID
- Opaque root alias (do not leak private host usernames/paths in shared evidence)
- Client executable identity, SHA-256 digest, exact version/build string, and locale
- Tool/reader names, revisions, and binary digests used for inspection

### Step 2 · Inventory Ordered MPQ Archives (`MPQ-01`, `SPEC-MPQ-ORDER`)
- Enumerate base archives, unnumbered/numbered/lettered patches, and locale archives in candidate order.
- Record file sizes, SHA-256 digests, and listfile status (`present`, `absent`, or `incomplete`).
- Identify overlap witnesses (unique path vs. duplicate path with differing member digests) to observe base-vs-patch, numeric, letter, case/slash, and locale precedence.
- Cross-check tool policies (`salmiak` `MpqManager` vs. `warcraft-rs` `PatchChain`) against an **actual approved disposable-client observation** before declaring `MPQ-01` resolved.

### Step 3 · Capture Format Specimens (`SPEC-*`)
Following `docs/compatibility/format-matrix.md`, capture two records per specimen (`-5875` and `-7272`):
- Terrain & placement: `SPEC-ADT-DRY`, `SPEC-ADT-PLACED`
- Liquid (dry POC skips writing water): `SPEC-MCLQ-DRY`, `SPEC-MCLQ-WATER`, `SPEC-MCLQ-OCEAN`, `SPEC-MCLQ-MAGMA`, `SPEC-MCLQ-SLIME`, `SPEC-MCLQ-LAYERS`
- World/LOD: `SPEC-WDT-TERRAIN`, `SPEC-WDT-GLOBAL`, `SPEC-WDL-SPARSE`, `SPEC-WDL-CONTIGUOUS`
- Models & textures: `SPEC-WMO-SIMPLE`, `SPEC-WMO-GROUPS`, `SPEC-M2-V256`, `SPEC-M2-V257`, and one nominated BLP texture
- Tables: `SPEC-DBC-CORE` (`Map`, `AreaTable`, `AreaTrigger`) and `SPEC-DBC-LOOKUP` (`LiquidType`, `WMOAreaTable`, `CreatureDisplayInfo`, `CreatureModelData`, `Spell`)
- Archive payload: `SPEC-MPQ-PAYLOAD`

Label each capture `common-path` (same logical path in both profiles) or `profile-specific`. Set capture status to `observed-present`, `observed-absent` (with bounded search scope), or `inconclusive` — independently of check status.

### Step 4 · Independent Readback Verification
- Pair two genuinely independent readers or one reader plus a bounded structural range/offset check.
- Two wrappers around the same parser or generated table do **not** satisfy independence.
- For WDBC, validate header counts and complete row/string block bounds with checked arithmetic before decoding; check string termination and multi-locale/non-ASCII offsets.
- On disagreement between readers on the same input digest: preserve **both** outputs, delimit the disputed field/offset, mark `inconclusive`, assign an owner, and block dependent writes.

### Step 5 · Asset Dependencies & Geometry Metadata
- Confirm the POC building's WMO root, all group files, texture dependencies, local bounds, and whether **collision geometry** exists (render bounds alone cannot prove passable clearance).
- Confirm nominated creature, gameobject, spell, and item lookup IDs match the exact profile and approved `id-allocation` ranges.
- Record all asset locators with slash/case normalization rules; reject unsafe paths or duplicate normalized keys.

### Step 6 · Server & Extractor Fingerprint Check (Linkage to `POC-01` / `POC-06`)
- Complete the read-only worksheet in `docs/compatibility/server-cores.md` (mirrored in `templates/export/bundle-review.md`):
  - Core revision, binary SHA-256, build options
  - DB engine, dialect, `serverSchemaSha256`, full server fingerprint
  - Extractor inventory (`ad`, `vmap_extractor`, `vmap_assembler`, `mmap_generator`)
  - `ScriptedAI` / `InstanceData` entry points and `AiPlayerbot` status
  - Allocation ledger disjoint intervals

## Handling Incomplete or Conflicting Inputs

| Condition | Required Action |
|---|---|
| Missing specimen in target archive | Record `observed-absent` with exact search bounds; do **not** borrow from `vanilla-5875`. |
| Unverified DBC layout (`TARGET_DBC_LAYOUT_UNVERIFIED`) | Block all writes referencing that table until captured and verified. |
| Corrupt WDBC row count (`REC-05` / `TARGET_DBC_ROW_COUNT_INVALID`) | Refuse immediately before decoding; quarantine fault copy. |
| Ambiguous MPQ precedence (`TARGET_ARCHIVE_PRECEDENCE_UNKNOWN`) | Block asset resolution and emission until actual winner is proved. |
| Missing collision mesh (`GEOMETRY_COLLISION_UNAVAILABLE`) | Mark geometry/clearance checks blocked; never infer collision from visual AABB. |
| Unresolved server/schema fingerprint (`SERVER_SCHEMA_MISMATCH`) | Block SQL/module export; never silently switch dialect. |

## Outputs & Retention

- **Authorized local storage (private, untracked):** raw specimens, temporary extracts, full inventories.
- **Shared sanitized evidence (tracked/reviewed):** metadata, SHA-256 digests, bounded field comparisons, owner sign-offs, and `templates/review/validation-evidence.md` records.
- Never commit raw game bytes, host credentials, or unredacted captures.
