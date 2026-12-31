# 04 · Creatures, Bosses & Loot

## Reference Multi-Boss Roster & Scripting Patterns (Archetype Example)
- **Friendly NPC:** Entrance questgiver framing the starting courtyard.
- **4-Boss Instance Pattern (for vMaNGOS EventAI / C++ boss scripts):**
  1. **Boss 1 (Courtyard Bruiser)** — *Entrance Wing*
     - *Charge & Knockback:* Charges a random non-tank player, knocks back, and slams for heavy physical damage.
     - *Cross Shockwave:* Telegraphed 4-direction frontal ground slam — players sidestep out of the lanes.
     - *Floor Traps:* Tosses pulsing traps onto the arena floor that detonate in an AoE if triggered.
     - *Multi-Hit Tank Burst:* Rapid melee burst on the tank.
  2. **Boss 2 (Beast + Skirmisher Duo)** — *Side Island / Oasis*
     - *Fixate Add Wave:* Marks a player, summoning a pack of fast adds that fixate on them.
     - *Poison DoT & Soft Enrage:* High-pressure poison DoT on tank + enrage below `30%` HP.
     - *Channelled Spin:* Periodic AoE hitting nearby targets.
     - *Skirmisher Add:* Interrupts, slows, and brief area denial around the arena.
  3. **Boss 3 (Prophet / Caster)** — *Market Terrace*
     - *Phase 1 — Spreading DoT & Ground Beams:* Disease/curse DoT on a random player + ground hazard pools.
     - *Phase 1 — Multi-Hit Burst:* Physical or holy burst on the tank.
     - *Phase 2 (`50%` HP) — Shadow/Intermission Phase:* Summons a priority add with drifting orbs; defeating the add returns the group to finish the boss.
  4. **Final Boss (Shielded Storm Lord)** — *Elevated Central Sanctum*
     - *Phase 1 (Shielded):* Takes reduced damage while summoning priority adds. Defeating each add drops the shield and triggers a shockwave.
     - *Phase 2 (Unshielded):* Knockback winds, stacking storm damage, and chain lightning bursts until defeated.
- **Trash Archetype Patterns (Scale to Room Size):**
  - *Melee Guard / Brute:* Cleave, Bleed, Whirlwind, Enrage.
  - *Caster / Darkcaster:* Shadowbolt, Curse/Disease DoT, Heal (interrupt priority), Knockback.
  - *Skirmisher / Scout:* Cone breath, poison dart.
  - *Beast / Scorpid:* Stackable armor-reducing poison sting.

## Free-Design Web Research Rule (For Any Future Dungeon / Raid / Zone)
- Whenever designing a dungeon, raid, or world area freely (or recreating an existing WoW instance), **search authoritative community guides first** (e.g., **Wowhead**, **Wowpedia**, **Icy Veins** Cataclysm/Classic/Retail dungeon & raid guides) for:
  1. Official zone map topology, subzone names, and bridge/wing flow.
  2. Canon boss names, phase transitions, tank/healer/DPS mechanics, and add waves.
  3. Signature trash packs and ability themes (cleaves, interrupts, dispels, fixates).
  4. Level-appropriate loot quality, item types, and gold ranges.
- Map imported abilities onto verified **WoW 1.12.1 / Turtle WoW spell IDs** in `spell_dbc` / `mangos` before writing EventAI or C++ scripts — never invent unverified spell IDs.

## Database & Loot Design Rules (`127.0.0.1:3306/mangos`)
- **Z-Height Sync:** Every `creature.position_z` must come from `evaluateHeightfield(spec, wx, wy)` so mobs never spawn floating or underground.
- **Boss Loot (`creature_loot_template`, level-60 5-player target):**
  - `4` level `58–62` rare BoP items (`quality = 3`, `groupid = 1`, `25%` each)
  - `1` epic chase item (`quality = 4`, `groupid = 0`, `6%`)
  - `2` normal level `55–60` green gear items (`quality = 2`, `groupid = 2`, `50%`)
  - `Major Healing Potion` (`13446`) + `Major Mana Potion` (`13444`)
  - Gold: `40s–1g40s` (standard bosses), `1g–2g50s` (final boss).
- **Trash Loot (`creature_loot_template`):**
  - `8` normal level `55–60` green weapons/armor (`quality = 2`, `groupid = 1`, `10%`)
  - Supplies: `Runecloth` (`14047`), `Rugged Leather` (`8170`), `Major Healing Potion` (`13446`), `Major Mana Potion` (`13444`) at `22%`.
  - Gold: `1s50c–6s`.
- **Always validate item IDs** against `item_template` before inserting — never invent fake item IDs.
- **Reload live server:** Restart `mangosd` (for new spawns/coordinates) or run `.reload creature_loot_template` (for loot-only updates).

## V7 SQL Export, Hard ID Ceilings & C1–C16 Content Integrity
- **Forward SQL emitter (`src/server-export/sql-forward.ts`):**
  - Automatically emits `movement_type = 2` (waypoint patrol) whenever a creature spawn has valid `waypoints` (`0` otherwise).
  - Emits `scale`, `mingold`, and `maxgold` columns directly on `creature_template` (`scale` defaults to `1.5` for bosses and `1.0` otherwise; `maxgold` is clamped `>= mingold`).
- **Vanilla 1.12.1 hard ID ceilings (`validateVanillaIdRanges` in `src/formats/adt/diff-and-id.ts`, citing `MangosSuperUI` `c04f490`):**
  - **24-bit spawn GUID:** `<= 0x00FF_FFFF` (`VANILLA_SPAWN_GUID_MAX`).
  - **Gossip menu ID:** `gossip_menu <= 65535` (`VANILLA_U16_MAX`).
  - **Spell ID:** `spellId <= 65535` (`VANILLA_U16_MAX`).
- **Cross-table world-pack content checks C1–C16 (`auditWorldPackContent` in `src/quality/compat-112.ts`):**
  - **Spawns & templates:** `C1` spawn references existing `creature_template`; `C2` spawn GUIDs unique & `<= 0x00FF_FFFF`; `C3` `creature_template` `lootId` exists; `C4` `gossipMenuId` exists & `<= 65535`; `C14` spawn `mapId` in `knownMapIds`; `C15` spawn `areaId` in `knownAreaIds`; `C16` `creature_template` `spellIds <= 65535` (and in `knownSpells` if supplied).
  - **Gossip & loot:** `C5` `gossip_menu_option` references existing `gossip_menu`; `C6` non-zero `actionMenuId` references existing `gossip_menu`; `C7` `loot_template` valid `itemId` and `chance` in `(0, 100]`.
  - **Quests & EventAI:** `C8` unique positive `quest_template` IDs; `C9` quest relations reference existing creature and quest; `C10` quest `itemIds` in `knownItems` (when supplied); `C11` EventAI script references existing `creature_template`; `C12` EventAI text references exist; `C13` EventAI `castSpellIds` valid `u16` and in `knownSpells` (if supplied).
