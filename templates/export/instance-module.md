# Instance & Boss Module Worksheet (Inert Field Map)

> **Status:** **Design-only Markdown worksheet** (G0–G2). No C++ source, headers, stubs, or build edits belong to Phase 1.

## Module Header

| Field | Value |
|---|---|
| Owner | `<owner role>` |
| Module identity | `<moduleId>` |
| Target core / fingerprint | `<vMaNGOS rev / full server fingerprint>` |
| Approved build gate | `G4` (clean build), `G5` (isolated server smoke) |
| Binding keys | Map: `<mapIdRef>`, Creature: `<entry>`, Script name: `<scriptName>` |
| Registration unit & symbol | `<factory / loader symbol — pending core capture>` |
| Base type & signatures | `<ScriptedAI / InstanceData equivalents>` |
| Dependencies | `<headers / libs / DB rows>` |
| Persistence / version policy | `<versioned state fields>` |

## Encounter State Machine

States: `not-started` · `in-progress` · `failed` · `done`

- **Single authority rule:** Keep `InstanceData` authoritative for chest unlock and spawn relationships; keep `ScriptedAI` authoritative for combat timing/triggers. Never fire two authorities for one effect.

| Event / Hook | Equivalent (`ScriptedAI` / `InstanceData`) | Trigger / Args | Guard Condition | State Transition | Durable Side Effect | Duplicate / Replay Handling | Recovery / Restart Behavior |
|---|---|---|---|---|---|---|---|
| Reset / Evade | `Reset` / evade-home | Wipe or leash | `state == in-progress` | `-> failed -> not-started` | None | Idempotent reset | Respawn cleanly, no dup boss/chest |
| Combat entry | `Aggro` | First threat | `state == not-started` | `-> in-progress` | None | Ignore repeat aggro | Restart resumes cleanly |
| Combat loop | `UpdateAI` | Tick `diff` | `state == in-progress` | Stay / fail | Timed spell intent | Cancel on reset | Clear timers |
| Boss defeat | `JustDied` | Boss death | `state == in-progress` | `-> done` | Unlock chest (via `InstanceData`) | Ignore duplicate | Persist `done` state |
| Instance init/load | `Initialize` / `Save` / `Load` | Map create / DB load | Version match | Restore persisted state | Apply to late-loaded chests | Handle absent/stale GUIDs | Reconcile `in-progress` on restart |
| Object create | `OnCreatureCreate` / `OnObjectCreate` | Spawn load | Map match | Bind GUIDs | Apply saved lock state | Reapply idempotently | Tolerate load-order variance |

## Recovery & Smoke Proof
- Pair module revision and reload/restore evidence with the exact bundle digest under G4/G5.
