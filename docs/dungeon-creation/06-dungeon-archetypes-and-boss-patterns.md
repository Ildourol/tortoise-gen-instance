# 06 · 30-Agent Dungeon Archetypes, Decor Kits & Smart Index

> **Sources:** **30 parallel `research` sub-agents** auditing **Cataclysm Classic** (10), **Classic** (9), **TBC** (5), and **WotLK** (6) dungeons. Use the **Smart Index** below to instantly pull matching layout archetypes, decor kits, boss mechanics, and vMaNGOS 1.12.1 scripting patterns for any new dungeon, raid, or outdoor zone.

---

## Smart Index (Look Up by What You Are Building)

| Tag / Need | Best Reference Dungeons | Core vMaNGOS 1.12.1 Pattern |
|---|---|---|
| **Desert / Oasis / River City** | *Lost City of the Tol'vir*, *Zul'Farrak*, *Halls of Origination* | Open-air hub, pyramid wave event, gong/lever summon, fixate adds |
| **Jungle / Temple / Ziggurat** | *Zul'Gurub*, *Zul'Aman*, *Sunken Temple* | Ordered statue puzzle (`DATA_STATUE_ORDER`), avatar form switch, cauldrons |
| **Volcanic / Forge / Dwarf City** | *Blackrock Caverns*, *Blackrock Depths*, *Ragefire Chasm*, *Grim Batol* | Pull-and-blast chains, lava armor melt, dual-torch gate, weapon stance cycler |
| **Caves / Fungal / Aquatic** | *Wailing Caverns*, *Maraudon*, *Slave Pens & Underbog*, *Throne of the Tides* | Fang-lord bitmask escort, Scepter shortcut, totem/mushroom adds, immune shield + waves |
| **Gothic / Keep / Crypt / City** | *Shadowfang Keep*, *Scarlet Monastery*, *Scholomance*, *Stratholme*, *Culling of Stratholme*, *Halls of Reflection* | Fake-death resurrection duo, 6-room bitmask seal, timed wave run, Lich King escape gauntlet |
| **Arcane / Crystal / Sky / Titan** | *The Vortex Pinnacle*, *The Nexus & Oculus*, *Halls of Stone & Lightning*, *Magisters' Terrace*, *Shattered Halls & Mechanar* | Safe-zone ring AoE, pylon barrier unlock, Tribunal console defense, reflect shields |
| **Subterranean / Void / Nerubian** | *The Stonecore*, *Azjol-Nerub & Ahn'kahet*, *Mana-Tombs & Sethekk Halls* | Ground/air untargetable toggle, LoS pillar Arcane Explosion, shadow-clone illusions |
| **Overgrown Ruins / Multi-Wing** | *Dire Maul*, *Hellfire Ramparts & Blood Furnace* | 5-pylon unlock, Tribute pacify-guard chest, 4-wave pod gauntlet |

---

## 1. Cataclysm Classic (Agents 1–10)

| Dungeon | Layout Archetype | Signature Boss Mechanics | Reusable vMaNGOS Pattern |
|---|---|---|---|
| **Throne of the Tides** | Flooded underwater spire (linear → hub → branches) | *Naz'jar* (66/33% shield + adds), *Ulthok* (*Dark Fissure*, *Squeeze*), *Ghur'sha* (2-phase MC), *Ozumat* (defense) | HP-threshold immune shield + alive-add counter |
| **Blackrock Caverns** | Volcanic cavern + side alcove + magma forge | *Rom'ogg* (chains + *Skullcracker*), *Corla* (beam stacks), *Karsh* (lava melt), *Beauty* (whelps), *Obsidius* (image swap) | Timer-gated pull-and-blast with destructible chains |
| **The Stonecore** | Subterranean crystal cavern → high ledge | *Corborus* (burrow + spikes), *Slabhide* (air stalactites), *Ozruk* (reflect + *Ground Slam*), *Azil* (*Gravity Well*) | Two-phase ground/away toggle (`UNIT_FLAG_NOT_SELECTABLE`) |
| **The Vortex Pinnacle** | Open-air floating sky islands + Slipstreams | *Ertan* (expanding cyclone ring), *Altairus* (directional wind), *Asaad* (*Static Cling* + safe triangle) | Timed safe-zone / ring AoE via marker NPC |
| **Lost City of the Tol'vir** | Open-air walled river-island city + oasis + triangle | *Husam* (charge, cross *Shockwave*, traps), *Lockmaw & Augh* (*Scent of Blood*), *Barim* (shadow phase), *Siamat* (storm) | Fixate-to-add-wave (`SELECT_TARGET_RANDOM` + `AttackStart`) |
| **Grim Batol** | Aerial bombing intro → 4 indoor dwarven arenas | *Umbriss* (trogg buffs), *Throngus* (3-weapon cycle), *Drahga* (mount Valiona), *Erudax* (*Shadow Gale* eye) | Timed stance/weapon cycler (`SetVirtualItem()`) |
| **Halls of Origination** | Titan pyramid (gauntlet → 4-wing hub) | *Anhuur* (shield + snake-pit levers), *Ptah* (split), *Anraphet* (*Alpha Beams*), *Isiset* (turn-away), *Rajh* (energy) | Shield immunity + `OnGameObjectUse` lever counter |
| **Deadmines** | Mine → foundry → underground cove & ship | *Glubtok* (fire/frost walls), *Helix* (bombs), *Foe Reaper* (*Harvest*), *Ripsnarl* (fog adds), *Cookie* (food), *Vanessa* | HP-threshold phase-out fog + add wave |
| **Shadowfang Keep** | Vertical gothic fortress climb → parapet | *Ashbury* (burst), *Silverlaine* (worgen adds), *Springvale* (desecration), *Walden* (move/stop), *Godfrey* (*Pistol Barrage*) | Phase-gated add + ground-hazard loop |
| **Zul'Gurub & Zul'Aman** | Non-linear outdoor temple hubs / 4 animal wings | *Venoxis* (poison beams), *Mandokir* (gaze), *Kilnara* (panthers), *Zanzil* (elixirs), *Jin'do*, *Akil'zon*, *Nalorakk*, *Daakara* | Multi-phase avatar/form switch (`SetDisplayId`) |

---

## 2. Classic (Agents 11–19)

| Dungeon | Layout Archetype | Standout Mechanics & Decor | vMaNGOS 1.12.1 Pattern |
|---|---|---|---|
| **Wailing Caverns & RFC** | WC: ring-labyrinth cavern; RFC: compact lava-bridge tunnel | WC: 4 Fang Lords → Naralex escort wave (*Mutanus*); RFC: *Uppercut* over lava, cultist camps | `InstanceData` bitmask + `npc_escortAI` wave script |
| **Scarlet Monastery** | Dual key-gated wings (Armory arena / Cathedral + secret alcove) | *Herod* (Whirlwind + trainees), *Mograine/Whitemane* (fake-death → *Resurrection* duo), wall torch secret | Health-threshold fake-death + synced duo yell/rez |
| **Zul'Farrak** | Outdoor mountable desert ruin + central pyramid | **Pyramid Event** (cages → waves → Bly betrayal → door unlock), *Gahz'rilla* gong summon | GO-triggered wave spawner + NPC faction flip |
| **Maraudon** | Converging outer wings → inner waterfall grotto + portal skip | *Noxxion* (illusions), *Celebras* (redeemed NPC → Scepter shortcut), *Theradras* (knockbacks/dust) | Gossip/escort state swap + item-gated portal GO |
| **Sunken Temple** | Vertical concentric rings around sunken pit (watch Z-aggro!) | Ordered 6-statue puzzle (*Atal'alarion*), 6 mini-bosses → *Jammal'an*, *Hakkar*, *Eranikus* | `DATA_STATUE_ORDER` ordered GO click state machine |
| **Blackrock Depths** | Sprawling dual-tier dwarf city / prison / tavern / forge | Ring of Law random boss, Grim Guzzler flip, Tomb of Seven, Lyceum dual-torch, *Thaurissan/Moira* | `DATA_*` door flags + gossip faction flip |
| **Scholomance** | Multi-tier vertical crypt + 6 locked classrooms | *Kirtonos* summon, *Jandice* illusions, 6-room seal → *Gandling*, single-player alcove teleport | 6-boss bitmask unlock + alcove teleport/lock |
| **Stratholme** | Dual-wing burning city + 3-ziggurat hub | 45-min timed run (*Ysida*), 3 ziggurat acolyte clears, *Ramstein* wave, *Rivendare* skeletons | Countdown timer + ziggurat/acolyte gate counters |
| **Dire Maul** | 3-wing Highborne ruins (vertical jump / 5-pylon / Tribute) | *Pusillin* chase, 5-pylon unlock (*Immol'thar*), Tribute LoS skip + freeze trap + ogre suit | Bitmask guard survival check → tiered tribute chest |

---

## 3. The Burning Crusade (Agents 20–24)

| Dungeon | Layout Archetype | Standout Mechanics & Decor | vMaNGOS 1.12.1 Pattern |
|---|---|---|---|
| **Hellfire Ramparts & Blood Furnace** | Open-air ramparts + enclosed cell/pod gauntlet | *Vazruden/Nazan* drake swap, *Broggok* 4-wave pod gauntlet, *Keli'dan* channeler shield | Console/wave/channeler counter + dismount phase |
| **Slave Pens & Underbog** | Water-filled Coilfang mushroom caverns (jump/swim skips) | *Mennu* totems, *Quagmirrian* acid geyser, *Hungarfen* mushrooms, *Black Stalker* levitate | Totem/mushroom summons + directional knockback |
| **Mana-Tombs & Sethekk Halls** | Circular crystal ring / pillared sanctum | *Pandemonius* reflect, *Shaffar* beacons, *Syth* 4-element waves, *Ikiss* center-blink LoS explosion | HP-threshold phase flags + WMO LoS pillar geometry |
| **Shattered Halls & Mechanar** | Timed prison gauntlet / 2-floor elevator crystal wing | *Kargath* blade dance + adds, *Capacitus* alternating reflects, *Sepethrea* fire adds, *Pathaleon* MC | Elevator/door unlock counters + reflect/fixate auras |
| **Magisters' Terrace** | Gilded Blood Elf courtyard + domed terrace | *Selin* fel crystal drain, *Vexallus* energy adds, *Delrissa* 5-NPC PvP pack, *Kael'thas* phoenix/hover | `creature_linking` council pack + hover movegen |

---

## 4. Wrath of the Lich King (Agents 25–30)

| Dungeon | Layout Archetype | Standout Mechanics & Decor | vMaNGOS 1.12.1 Pattern |
|---|---|---|---|
| **Utgarde Keep & Pinnacle** | Vertical Norse fortress / outdoor rampart + harpoon corridor | *Keleseth* frost tomb, *Skarvald/Dalronn* ghost duo, *Ingvar* rez + LoS wail, *Skadi* harpoons, *Ymiron* statues | Linked-death ghost timers + harpoon GO triggers |
| **The Nexus & The Oculus** | Diamond 4-wing hub / 3D floating crystal rings | *Telestra* 3-way split, *Anomalus* rift shield, *Keristrasza* move-to-reset cold; *Oculus* drake roles | Barrier boss flags + trigger NPCs for spike lines |
| **Azjol-Nerub & Ahn'kahet** | Linear web tunnel drop / dual-platform gate + void sanctum | *Hadronox* climb race, *Anub'arak* submerge, *Nadox* immunity guardian, *Jedoga* sacrifices, *Volazj* clones | Web-door GO seals + aura-based clone illusions |
| **Halls of Stone & Lightning** | Circular Titan hub + Tribunal / linear ring → sanctum | *Brann* Tribunal wave defense, *Ionar* disperse sparks, *Loken* *Lightning Nova* range check, *Bjarngrim* stances | Console wave-defense gate + dispersing spark adds |
| **Culling of Stratholme** | Event-driven urban escort + 10-wave street defense | 10-wave Scourge timer (+timed boss), *Meathook* chains, *Salramm* corpse explode, *Mal'Ganis* 1% yield | `npc_escortAI` + wave timer + 1% evade finale |
| **Halls of Reflection** | Circular altar wave hall + reverse ice-wall escape corridor | 10 waves (*Falric*/*Marwyn*) + Lich King pursuit breaking ice barriers | Wave timers + gated `GameObject` ice barriers |
