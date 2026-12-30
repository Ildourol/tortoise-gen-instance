# 04 · Creatures, Bosses & Loot

## Canon *Lost City of the Tol'vir* Roster & Scripting Mechanics (Wowpedia / Wowhead `zone=5396` / Icy Veins)
- **Friendly NPC:** `Captain Hadan` (entrance questgiver, `96009`).
- **4 Boss Encounters (+ Augh) with Key Ability Patterns (for vMaNGOS EventAI / C++ boss scripts):**
  1. **General Husam** (`96001`) — *The Warlord's Garrison*
     - *Bad Intentions:* Charges a random non-tank player, knocks back, and slams for heavy physical damage.
     - *Shockwave:* Telegraphed cross-pattern frontal ground slam (4 directions) — players sidestep out of the lanes.
     - *Mystic Trap:* Tosses pulsing traps onto the arena floor that detonate in an AoE if triggered (or expire after arming).
     - *Hammer Fist:* Rapid multi-hit melee burst on the tank.
  2. **Lockmaw** (`96002`) & **Augh** (`96003`) — *Oasis of the Fallen Prophet*
     - *Lockmaw — Scent of Blood:* Marks a player, summoning a pack of *Frenzied Crocolisks* that fixate on them.
     - *Lockmaw — Viscous Poison / Venomous Rage:* High-pressure poison DoT on tank + soft enrage below `30%` HP.
     - *Lockmaw — Dust Flail:* Periodic channelled spin hitting nearby targets.
     - *Augh — Paralytic Blow Dart / Whirlwind / Smoke Bomb:* Interrupts, slows, and brief area denial around the oasis.
  3. **High Prophet Barim** (`96004`) — *Terrace of the Augurs*
     - *Phase 1 — Plague of Ages:* Spreading disease DoT on a random player; *Heaven's Fury* golden sky beam pools to move out of.
     - *Phase 1 — Fifty Lashings:* Multi-hit physical burst on the tank.
     - *Phase 2 (`50%` HP) — Repentance (Shadow Realm):* Pulls party into shadow phase with a *Harbinger of Darkness* add and *Soul Fragments* drifting inward; defeating the add returns the group to finish Barim.
  4. **Siamat, Lord of the South Wind** (`96005`) — *Sanctum of the South Wind*
     - *Phase 1 (Shielded) — Deflecting Winds:* Takes massively reduced damage while summoning *Servants of Siamat* and *Minions of Siamat*. Defeating each Servant drops the shield slightly and deals shockwave damage.
     - *Phase 2 (Unshielded) — Storm Phase:* *Wailing Winds* knockback, *Absorb Storms* stacking damage, and *Chain Lightning* / *Depleting Winds* bursts until defeated.
- **Current V9 Trash Packs (`36` live spawns):** `Oathsworn Defender` (`96006`), `Pygmy Brute` (`96007`), `Sunken Crocolisk` (`96008`).
- **Trash Ability Patterns (Optional Future Variants):**
  - *Oathsworn Axemaster / Skinner / Myrmidon:* Cleave, Bleed, Whirlwind, Enrage.
  - *Neferset Darkcaster / Plaguebringer / Theurgist / Torturer:* Shadowbolt, Curse/Disease DoT, Heal (interrupt priority), Knockback.
  - *Pygmy Firebreather / Scout:* Cone flame breath, poison dart.
  - *Bonesnapper Scorpid:* Stackable armor-reducing poison sting.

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
