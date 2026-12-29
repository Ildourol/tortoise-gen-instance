# OathForge → vMaNGOS Server Adapters

> **Status:** Design-only prose specification (G0–G2). No SQL, C++ code, or extractor commands are executed in this phase.

## 1. Server-Data Extractor Formats (`src/main/server-data/`)

| Artifact | OathForge 3.3.5a Reader Assumption | Target vMaNGOS Verification Requirement |
|---|---|---|
| `maps` (`grid-map.ts`) | `<map:3><x:2><y:2>.map`, TC `GridMap` header/version, `129×129` `v9` + `128×128` `v8`, liquid `-500` sentinel | Confirm `MAPS` header/version/build, area flags, height/liquid/hole sections, map ID width, and axis order against actual vMaNGOS `ad` output |
| `vmaps` (`vmap.ts`) | Hardcoded magic `VMAP_4.8`, `<map>.vmtree`, `<map>_<y>_<x>.vmtile`, `<model>.vmo` | Probe actual vMaNGOS `vmap_assembler` magic, tree/tile/model layout, internal coordinate mirroring (`MID - coord`), and ray-hit witness |
| `mmaps` (`mmap.ts`) | `MMAP` wrapper + `DNAV` v7, header offset `20B` (TC) or `56B` (AC), Detour `(Y,Z,X)` axes, `NAV` flags | Verify `MMAP` wrapper, `DNAV` offset/version, polyref width (32-bit vs 64-bit), tile filename pattern, and route connectivity with **both** vMaNGOS core and `turtle-agent` (when used) |
| Provider (`index.ts`) | Ambient folder lookup beside `dbcPath` (`ServerData`) | Replace with read-only, manifest-driven paths with recorded extractor revision and SHA-256 digests |

Finding matching magic bytes is insufficient to prove compatibility. Each stage requires independent extraction, load, and asymmetric witness verification under G4/G5.

## 2. Database Dialect Mapping (TrinityCore / AzerothCore → vMaNGOS)

OathForge's `src/main/database/*` and `src/main/world/objects.ts` assume TrinityCore / AzerothCore 3.3.5a schemas. Exclude live DB mutation code (`X`) and map **intent only** via the inert worksheets ([server-forward-sql.md](../../templates/export/server-forward-sql.md) and [server-rollback-sql.md](../../templates/export/server-rollback-sql.md)):

| Concept | OathForge 3.3.5a (TC/AC) | vMaNGOS Adapter Rule |
|---|---|---|
| Creature / GO identity | `entry`, `guid`, `map`, `phaseMask`, `spawnMask` | Verify target schema columns; drop unsupported `phaseMask`/`spawnMask` concepts or map explicitly |
| Position & orientation | Server `(X,Y,Z)`, orientation radians, GO quaternion | Verify vMaNGOS `position_x/y/z`, `orientation`, `rotation0..3` encoding & float precision |
| Movement / respawn | `spawntimesecs`, `MovementType`, `waypoint_data` | Map explicitly against fingerprinted `serverSchemaSha256` |
| Loot & conditions | `creature_loot_template`, `gameobject_loot_template`, `conditions` | Verify discriminator keys, group IDs, basis-point chance conversion, and condition table model |
| Items & quests | `item_template`, `quest_template` | Keep existing POC reward item read-only; omit quests unless full relation tables are verified |
| Instance registration | `instance_template` | Verify exact map key, reset/persistence columns, and script binding key |
| Live game events | `game-events.ts` (`game_event` + 3.3.5 `Holidays.dbc`) | Exclude live evaluation; express any required event intent as offline fingerprinted records |

## 3. Behavior & Scripting (`SmartAI` → `EventAI` / `ScriptedAI` / `InstanceData`)

OathForge's `src/renderer/src/core-plugins/smart-ai/` (`smart_scripts`) is **excluded (`X`)**. For each behavior chain (event, condition, action, target, timer, reset):
- Assign **exactly one** authority per effect: evidenced vMaNGOS EventAI rows, **or** a `ScriptedAI` hook, **or** `InstanceData` state.
- Never allow two authorities (e.g., both EventAI and `ScriptedAI`) to trigger the same boss death, chest unlock, or reward effect.
- Record unsupported semantics or missing hooks as blockers in the [instance-module.md](../../templates/export/instance-module.md) worksheet.
