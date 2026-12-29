# DBC / WDBC Layout Compatibility Evidence

> **Phase status:** Design scaffold only (G0–G2). **No local client DBC files have been inspected.** Definitions from `wow_dbc` and `WoWDBDefs` are **source hypotheses** only; actual table presence, column counts, locale slots, and custom fields on both `vanilla-5875` and `turtle-7272` remain **`pending` capture**.

## 1. Per-Table, Per-Profile Evidence Matrix

| Table | Profile | Planned Role | Source-Inspected Hypothesis (`wow_dbc` / `WoWDBDefs`) | Capture Status | Locale / String Block | Primary / Foreign Keys | Blockers & Notes |
|---|---|---|---|---|---|---|---|
| **`Map`** | `vanilla-5875` | Planned write (new map row) | `wow_dbc` generated Vanilla: 42 fields / 168 B; `WoWDBDefs` `definitions/Map.dbd` names `1.12.1.5875` explicitly | `pending` | Verify string offsets, locale slot count/flags (compare OathForge later 66-col / 16-string Loc hypothesis — never clone a later template row!) | PK: `ID` (must equal server `instance_template` map key) | Do not infer 7272 layout from 5875. |
| **`Map`** | `turtle-7272` | Planned write (POC) | Hypothesis only until captured | `pending` | `pending` | PK: `ID` (`map:60001` synthetic) | Turtle custom maps/columns must be observed locally before any write. |
| **`AreaTable`** | `vanilla-5875` | Conditional write (`edit-area`) | `wow_dbc` generated Vanilla: 25 fields / 100 B | `pending` | `pending` | PK: `ID`; FK: `ContinentID` → `Map`, `ParentAreaID` → `AreaTable` | Verify zone/area bit & liquid array separately. |
| **`AreaTable`** | `turtle-7272` | Conditional write (`edit-area`) | Hypothesis only until captured | `pending` | `pending` | PK: `ID`; FK: `ContinentID`, `ParentAreaID` | Verify extractor area-flag mapping on target core. |
| **`AreaTrigger`** | `vanilla-5875` | Conditional write (portal) | `wow_dbc` generated Vanilla: 10 fields / 40 B | `pending` | N/A (numeric fields; check box yaw/extents) | PK: `ID`; FK: `ContinentID` → `Map` | Compare 10 fields incl. box yaw even when byte widths match later formats. |
| **`AreaTrigger`** | `turtle-7272` | Conditional write (POC portal) | Hypothesis only until captured | `pending` | N/A | PK: `ID` (`trigger:65001` synthetic) | Must match server trigger/transfer row exactly. |
| **`LiquidType`** | `vanilla-5875` | Lookup (water deferred) | `wow_dbc` generated Vanilla: 4 fields / 16 B; Noggit Vanilla policy skips it with synthetic defs | `pending` | `pending` | PK: `ID` | Existence in local archive is unverified; compare 4-field hypothesis vs. later material/texture fields. |
| **`LiquidType`** | `turtle-7272` | Lookup (water deferred) | Hypothesis only until captured | `pending` | `pending` | PK: `ID` | Do not assume universal presence or absence. |
| **`WMOAreaTable`** | `vanilla-5875` | Lookup only | Noggit Vanilla policy skips it in its tested setup | `pending` | `pending` | PK: `ID`; FK: `WMOID`, `AreaTableID` | Check actual archive presence before relying on lookup. |
| **`WMOAreaTable`** | `turtle-7272` | Lookup only | Hypothesis only until captured | `pending` | `pending` | PK: `ID`; FK: `WMOID`, `AreaTableID` | Never write without verified layout & need. |
| **`CreatureDisplayInfo`** | `vanilla-5875` | Lookup only (`creature` asset) | Lookup table for model binding | `pending` | Verify texture strings if present | PK: `ID`; FK: `ModelID` → `CreatureModelData` | Display ID ≠ server `creature_template` entry ≠ spawn GUID. |
| **`CreatureDisplayInfo`** | `turtle-7272` | Lookup only (`creature` asset) | Hypothesis only until captured | `pending` | `pending` | PK: `ID`; FK: `ModelID` | Verify locally for chosen POC boss appearance. |
| **`CreatureModelData`** | `vanilla-5875` | Lookup only | Model path/scale/bounds metadata | `pending` | Model path string offset | PK: `ID` | Verify M2 path resolution via `MPQ-01`. |
| **`CreatureModelData`** | `turtle-7272` | Lookup only | Hypothesis only until captured | `pending` | `pending` | PK: `ID` | Verify locally if boss lookup references it. |
| **`Spell`** | `vanilla-5875` | Lookup only (`spell` asset) | Read-only spell lookup | `pending` | `pending` | PK: `ID` | Client lookup is independent of server cast behavior. |
| **`Spell`** | `turtle-7272` | Lookup only (`spell` asset) | Hypothesis only until captured | `pending` | `pending` | PK: `ID` | Record custom Turtle spell columns separately if encountered. |

## 2. Required Table Fingerprint Fields (At Capture Time)

For every captured WDBC file, record:
- Magic (`WDBC`), `recordCount`, `fieldCount`, `recordSize`, `stringBlockSize`
- Checked arithmetic verification: `headerSize (20) + recordCount * recordSize + stringBlockSize == fileSize` (fail closed with `TARGET_DBC_ROW_COUNT_INVALID` on mismatch — see `REC-05`)
- Layout revision / DBD commit hash, field order & types, locale slot count/flags, character encoding
- String offset convention (empty string offset `0`, shared offsets, non-ASCII/multi-locale witness, null termination within declared string block)
- Effective archive source alias & member SHA-256
- Client/server key agreement witness

## 3. Cross-References

- Format specimens (`SPEC-DBC-CORE`, `SPEC-DBC-LOOKUP`): [format-matrix.md](format-matrix.md)
- Asset catalog lookup rules: [asset-resolution.md](../architecture/asset-resolution.md)
- Recovery check `REC-05`: [validation-matrix.md](../qa/validation-matrix.md)
- Profile & format ADR: [ADR 0003](../adr/0003-client-profiles-and-formats.md)
