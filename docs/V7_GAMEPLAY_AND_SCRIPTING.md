# V7 Gameplay and Scripting Specification

> **Status:** Implementation-ready specification (not yet live-verified in an isolated realm).
> **Target core:** vMaNGOS 1.12.1 (vanilla / Turtle WoW-compatible baseline).
> **Scope:** Gameplay IR, backend capability routing, boss mechanics library, dynamic event state machines, instance lifecycle invariants, and quality rubric.

---

## 1. Gameplay IR & vMaNGOS 1.12.1 Backend Capability Matrix

All encounter, dungeon, raid, and world-event logic is authored in a backend-agnostic **Gameplay Intermediate Representation (Gameplay IR)**. Each IR node is routed to exactly one vMaNGOS 1.12.1 lowering tier:

- `native-sql` — Pure database rows (`creature_template`, `creature`, `gameobject_template`, `gameobject`, `creature_loot_template`, `game_event`, `areatrigger_*`, `pool_*`, `waypoints`, etc.) with no custom scripting.
- `eventai` — vMaNGOS Creature EventAI (`creature_ai_scripts`, `creature_ai_summons`, `creature_ai_texts`). Declarative event/action/target triples evaluated by the core.
- `scripted-cpp` — Compiled C++ `InstanceScript` / `BossAI` / `CreatureAI` / `GameObjectAI` registered with the vMaNGOS script loader. Required for stateful multi-phase encounters, custom aura/area checks, or coordinated boss/door/event orchestration.
- `unsupported` — Cannot be lowered faithfully on stock vMaNGOS 1.12.1 without core engine changes or client patches. Must be blocked or explicitly redesigned before export.

| Gameplay IR Capability | `native-sql` | `eventai` | `scripted-cpp` | `unsupported` | Notes |
|---|:---:|:---:|:---:|:---:|---|
| Static spawns, patrols (`waypoints`), loot tables | ✓ | — | — | — | Preferred tier; zero script overhead. |
| Respawn pooling & mutual exclusion (`pool_template`) | ✓ | — | — | — | Pair with explicit `pool_entry` ownership. |
| Simple single-target spell cast on timer / HP% | — | ✓ | — | — | Verify spell ID exists in target `Spell.dbc` first. |
| Phase transition by HP% with text yell & summons | — | ✓ | ✓ | — | Use `eventai` for standalone mobs; `scripted-cpp` if tied to doors/shared state. |
| Multi-boss council / shared health / linked aggro | — | — | ✓ | — | Requires shared `InstanceData` / `InstanceScript` state. |
| Dynamic encounter doors, levers, and barrier gating | — | — | ✓ | — | Tie `GOState` transitions to persistent `InstanceData` states. |
| Ground void zones / custom pulsing AoE hazards | — | — | ✓ | — | Uses invisible trigger NPCs + verified `Spell.dbc` AoE spells. |
| Conditional dialogue / escort / quest credit chains | — | ~ | ✓ | — | Trivial triggers via `eventai`; branching state requires `scripted-cpp`. |
| Client-side custom spell visuals / new mechanic opcodes | — | — | — | ✗ | Requires client patch or core modification; mark `unsupported`. |
| Cross-instance global shared mutable world state | — | — | — | ✗ | Outside per-instance lifecycle; redesign as bounded `game_event` or block. |

> **Routing rule:** Always choose the lowest-complexity sufficient tier (`native-sql` → `eventai` → `scripted-cpp`). Never fall back to `unsupported` silently; emit a hard gate failure with a remediation note.

---

## 2. Boss Mechanics Library & Spell Verification Rule

### 2.1 Reusable Boss Mechanics Catalog

Every boss encounter composes mechanics from a bounded, testable catalog:

1. **Tank pressure / mitigation check** — Periodic heavy strike, cleave, or armor-reduction debuff.
2. **Positional / floor hazard** — Expanding or pulsing void zone, breath cone, or knockback requiring movement.
3. **Add management** — Timed or HP-gated minion waves with explicit cap and leash behavior.
4. **Target selection / dispel check** — Debuff, curse, poison, or magic effect on non-tank player(s).
5. **Phase transition** — Distinct HP% or timer boundary resetting threat/adds/environment cleanly.
6. **Soft / hard enrage** — Escalating damage or wipe trigger bounding total encounter duration.
7. **Environmental interaction** — Clickable object, pillar LOS, or destructible shield tied to `InstanceData`.

Each mechanic entry in the IR must declare: `mechanicId`, `trigger`, `targetRule`, `spellId` (or `null` for pure geometry/state), `cooldownMs`, `telegraphText` or visual cue, `loweringTier`, and `counterplay`.

### 2.2 Spell Verification Rule (Non-Negotiable)

> **Never fabricate spell IDs.**

Before any `spellId` is emitted to SQL, EventAI, or C++ scripts:
1. It must be resolved against the target client/server `Spell.dbc` (or pinned verified reference table) for the exact build profile.
2. Record the verified `spellId`, `name`, `effect`, `range`, `castTimeMs`, and `verificationSource`.
3. If no verified spell ID exists in the target DBC, leave `spellId` unset (`UNVERIFIED`), stop export for that mechanic, and report a blocking gap. Do **not** invent placeholder IDs that might collide with real spells or crash the client.

---

## 3. Dynamic Event State Machines & Idempotent Rewards

Dynamic dungeon/raid events (e.g., gauntlet, escort, wave defense, ritual activation) are modeled as explicit finite state machines (FSMs):

```text
IDLE -> ARMED -> IN_PROGRESS -> COMPLETED
                      |              |
                      +-> FAILED ----+ (reset to IDLE on wipe/timeout)
```

### Required FSM Invariants

- **Single source of truth:** State transitions live in `InstanceData` (for `scripted-cpp`) or a bounded `game_event` / creature phase (for `native-sql` / `eventai`).
- **Explicit guards:** Every transition specifies trigger condition, actor check, and allowed source state(s). Duplicate triggers in the same state are no-ops.
- **No dangling actors:** On `FAILED` or `COMPLETED`, despawn temporary summons, cancel pending timers, and restore gated doors to their defined state.
- **Idempotent rewards:** Loot chests, quest credit, reputation, and unlock flags are gated by a persisted completion bit or one-shot reward flag (`NOT_STARTED -> PENDING -> GRANTED`). Re-entering the completion handler, re-killing a respawned trigger, or re-clicking a reward object **must never** duplicate rewards.

---

## 4. Instance Lifecycle Invariants

Every instanced dungeon or raid must satisfy all four lifecycle guarantees:

1. **Reset**
   - Manual reset and scheduled expiration return all encounters, doors, pools, and FSM states to their clean initial state.
   - Defeated bosses remain defeated across soft resets; trash respawn timers follow the declared policy.
2. **Wipe**
   - When no living, non-feigning players remain in combat, the active encounter transitions to `FAILED`/`RESET`:
     - Bosses and surviving adds evade, reset threat, restore full health, and return to home coordinates.
     - Temporary summons despawn; combat-locked entrance doors reopen.
     - Encounter timers and phase flags reset to initial values.
3. **Disconnect**
   - Player disconnect during an encounter must not soft-lock the instance or leave doors permanently closed.
   - Reconnecting inside the instance places the player in a valid, non-trapped state consistent with current encounter status (e.g., outside a locked boss room or dead at graveyard/corpse run path).
4. **Instance Isolation**
   - Mutable encounter state, boss kill flags, summoned NPCs, door states, and reward flags are strictly scoped to the `instanceId`.
   - Actions in instance `A` must never mutate instance `B` or the open world.

---

## 5. Gameplay Quality Rubric & Hard Gates

### 5.1 Quality Rubric (7 Dimensions, Sum = 100)

| # | Dimension | Weight | Evaluation Criteria |
|---|---|:---:|---|
| 1 | Encounter Pacing & Readability | **18** | Clear telegraphs, distinct phases, balanced downtime, fair reaction windows. |
| 2 | Mechanics Integrity & Counterplay | **20** | Every mechanic has an explicit counterplay; no unfair unavoidable one-shots. |
| 3 | Spell & Data Accuracy | **15** | 100% verified `spellId`s, valid faction/rank/loot references, no fabricated IDs. |
| 4 | State Machine & Reward Idempotency | **15** | Clean FSM transitions, zero dangling timers/summons, strictly idempotent rewards. |
| 5 | Instance Lifecycle Safety | **12** | Wipe, reset, disconnect, and instance isolation invariants fully specified. |
| 6 | Backend Tier Efficiency | **10** | Lowest-complexity tier used (`native-sql` → `eventai` → `scripted-cpp`); no hidden `unsupported`. |
| 7 | Playtestability & Observability | **10** | Clear logs/state transitions for automated `turtle-agent` or manual GM verification. |
| | **Total** | **100** | |

### 5.2 Hard Gates (Automatic Block Regardless of Score)

Any single failure below blocks export/release:

- **HG-01 · Fabricated spell ID** — Any unverified or invented `spellId` referenced in IR, SQL, EventAI, or C++.
- **HG-02 · Unresolved `unsupported` capability** — An IR node mapped to `unsupported` without redesign or explicit deferral.
- **HG-03 · Non-idempotent reward** — Any reward path (chest, credit, unlock) that can fire more than once per instance lifecycle.
- **HG-04 · Wipe / disconnect soft-lock** — A boss room door or FSM state that cannot recover on wipe or disconnect.
- **HG-05 · Cross-instance state leak** — Shared mutable state not scoped to `instanceId`.
- **HG-06 · Missing rollback pair** — Forward SQL change lacking a matching paired rollback SQL bound by `pairId`.

---

## 6. Implementation-Ready vs. Live-Verified Status

To preserve reporting honesty (see `AGENTS.md` §5–§6), every gameplay feature and encounter tracks two independent statuses:

| Status Label | Meaning | Permitted Claims |
|---|---|---|
| **Implementation-ready** | Spec, IR, capability routing, static spell checks, and SQL/script templates exist and pass offline workspace checks. | Design complete; ready for isolated build/deploy under `G3`/`G4`. |
| **Live-verified** | Compiled/loaded in an owner-approved isolated local vMaNGOS test realm (`G5`), exercised via smoke test or attached `turtle-agent` playtest, with recorded logs and rollback verification. | Verified in live isolated runtime for the exact tested build/commit. |

**Current V7 status:** All sections in this document are **implementation-ready**. **No** encounter, spell cast, FSM transition, or instance lifecycle test described here is **live-verified** yet; live verification requires explicit owner authorization (`AUTH-02`, `AUTH-03`, `AUTH-05`) in [docs/project/v42-authorization-register.md](project/v42-authorization-register.md).
