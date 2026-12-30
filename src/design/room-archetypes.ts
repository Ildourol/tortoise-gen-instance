export type RoomArchetypeId =
  | 'marketplace'
  | 'temple'
  | 'oasis'
  | 'military-barracks'
  | 'treasure-vault'
  | 'abandoned-ruins'
  | 'kitchen'
  | 'library'
  | 'prison'
  | 'workshop'
  | 'garden'
  | 'sewer'
  | 'laboratory'
  | 'crypt'
  | 'watchtower'
  | 'ritual-chamber'
  | 'hidden-passage'
  | 'courtyard'
  | 'colonnade'
  | 'dock'
  | 'forge'
  | 'dining-hall'
  | 'observatory'
  | 'armory'
  | 'cistern'
  | 'catacomb'
  | 'arena'
  | 'throne-room'
  | 'gatehouse'
  | 'shrine';

export type RoomArchetypeCategory =
  | 'civic'
  | 'sacred'
  | 'natural'
  | 'military'
  | 'utility'
  | 'arcane'
  | 'funerary'
  | 'transit';

export type RoomTypicalSize = 'small' | 'medium' | 'large';

export interface RoomArchetype {
  readonly id: RoomArchetypeId;
  readonly name: string;
  readonly category: RoomArchetypeCategory;
  readonly typicalSize: RoomTypicalSize;
  readonly allowEmptyArenaCenter: boolean;
  readonly requiredLayers: readonly string[];
  readonly propMotifs: readonly string[];
  readonly inhabitantBehaviors: readonly string[];
  readonly gameplayHooks: readonly string[];
}

export interface RoomArchetypeFilter {
  readonly category?: RoomArchetypeCategory | undefined;
  readonly typicalSize?: RoomTypicalSize | undefined;
}

export const ROOM_ARCHETYPES: readonly RoomArchetype[] = [
  {
    id: 'marketplace',
    name: 'Marketplace',
    category: 'civic',
    typicalSize: 'large',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'stalls', 'props', 'lighting', 'spawns'],
    propMotifs: ['awning', 'crate', 'barrel', 'rug', 'scale', 'coin-pile'],
    inhabitantBehaviors: ['vendor-idle', 'patrol-guard', 'crowd-wander'],
    gameplayHooks: ['trade-hub', 'quest-giver', 'ambush-cover'],
  },
  {
    id: 'temple',
    name: 'Temple',
    category: 'sacred',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'pillars', 'altar', 'lighting', 'spawns'],
    propMotifs: ['altar', 'brazier', 'banner', 'statue', 'incense-burner'],
    inhabitantBehaviors: ['chanting-acolyte', 'priest-sermon', 'sentinel-guard'],
    gameplayHooks: ['boss-arena', 'blessing-shrine', 'relic-pedestal'],
  },
  {
    id: 'oasis',
    name: 'Oasis',
    category: 'natural',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['terrain', 'water', 'foliage', 'props', 'spawns'],
    propMotifs: ['palm-tree', 'reed', 'water-basin', 'tent', 'campfire'],
    inhabitantBehaviors: ['graze', 'rest-by-water', 'camp-watch'],
    gameplayHooks: ['rest-point', 'gathering-node', 'water-crossing'],
  },
  {
    id: 'military-barracks',
    name: 'Military Barracks',
    category: 'military',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'walls', 'furniture', 'lighting', 'spawns'],
    propMotifs: ['bunk-bed', 'footlocker', 'weapon-rack', 'table', 'banner'],
    inhabitantBehaviors: ['drill-formation', 'sleep-shift', 'officer-patrol'],
    gameplayHooks: ['reinforcement-spawn', 'alarm-bell', 'loot-locker'],
  },
  {
    id: 'treasure-vault',
    name: 'Treasure Vault',
    category: 'civic',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'reinforced-walls', 'vault-door', 'props', 'lighting'],
    propMotifs: ['gold-heap', 'chest', 'pedestal', 'iron-grate', 'lockbox'],
    inhabitantBehaviors: ['stationary-guardian', 'trap-watcher', 'construct-patrol'],
    gameplayHooks: ['locked-door', 'treasure-cache', 'pressure-trap'],
  },
  {
    id: 'abandoned-ruins',
    name: 'Abandoned Ruins',
    category: 'natural',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['terrain', 'rubble', 'broken-walls', 'foliage', 'spawns'],
    propMotifs: ['collapsed-pillar', 'rubble-pile', 'vine', 'cracked-slab', 'bones'],
    inhabitantBehaviors: ['scavenger-roam', 'ambush-hide', 'nest-guard'],
    gameplayHooks: ['secret-stash', 'line-of-sight-breaks', 'collapsed-shortcut'],
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    category: 'utility',
    typicalSize: 'small',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'hearth', 'furniture', 'props', 'lighting'],
    propMotifs: ['hearth', 'cauldron', 'butcher-block', 'hanging-pots', 'sack'],
    inhabitantBehaviors: ['cook-stir', 'server-carry', 'pest-scurry'],
    gameplayHooks: ['consumable-loot', 'fire-hazard', 'side-door-flank'],
  },
  {
    id: 'library',
    name: 'Library',
    category: 'arcane',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'shelves', 'furniture', 'lighting', 'spawns'],
    propMotifs: ['bookshelf', 'lectern', 'scroll-rack', 'globe', 'candelabra'],
    inhabitantBehaviors: ['scholar-read', 'librarian-patrol', 'floating-tome'],
    gameplayHooks: ['lore-object', 'spell-scroll-loot', 'secret-bookcase'],
  },
  {
    id: 'prison',
    name: 'Prison',
    category: 'military',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'cells', 'bars', 'lighting', 'spawns'],
    propMotifs: ['iron-bars', 'shackles', 'straw-bed', 'chain', 'key-rack'],
    inhabitantBehaviors: ['jailer-patrol', 'prisoner-cower', 'cell-pace'],
    gameplayHooks: ['rescue-event', 'cell-key-drop', 'lever-gate'],
  },
  {
    id: 'workshop',
    name: 'Workshop',
    category: 'utility',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'benches', 'props', 'lighting', 'spawns'],
    propMotifs: ['workbench', 'tool-rack', 'blueprint-table', 'gear', 'crate'],
    inhabitantBehaviors: ['artisan-craft', 'apprentice-fetch', 'tinker-inspect'],
    gameplayHooks: ['crafting-station', 'repair-vendor', 'puzzle-device'],
  },
  {
    id: 'garden',
    name: 'Garden',
    category: 'natural',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['terrain', 'foliage', 'paths', 'props', 'lighting'],
    propMotifs: ['hedge', 'flower-bed', 'fountain', 'stone-bench', 'trellis'],
    inhabitantBehaviors: ['gardener-tend', 'pollinator-hover', 'peaceful-wander'],
    gameplayHooks: ['herb-node', 'sanctuary-buff', 'hidden-alcove'],
  },
  {
    id: 'sewer',
    name: 'Sewer',
    category: 'utility',
    typicalSize: 'large',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'water', 'pipes', 'grates', 'spawns'],
    propMotifs: ['sludge-channel', 'iron-grate', 'brick-arch', 'pipe-valve', 'moss'],
    inhabitantBehaviors: ['slime-ooze', 'rat-pack-patrol', 'lurker-ambush'],
    gameplayHooks: ['stealth-bypass', 'poison-hazard', 'floodgate-valve'],
  },
  {
    id: 'laboratory',
    name: 'Laboratory',
    category: 'arcane',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'benches', 'apparatus', 'lighting', 'spawns'],
    propMotifs: ['alembic', 'potion-rack', 'experiment-table', 'specimen-jar', 'coil'],
    inhabitantBehaviors: ['alchemist-brew', 'volatile-patrol', 'bound-test-subject'],
    gameplayHooks: ['alchemy-station', 'unstable-canister', 'buff-elixir'],
  },
  {
    id: 'crypt',
    name: 'Crypt',
    category: 'funerary',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'tombs', 'walls', 'lighting', 'spawns'],
    propMotifs: ['sarcophagus', 'urn', 'cobweb', 'skull-pile', 'wall-sconce'],
    inhabitantBehaviors: ['undead-rise', 'wraith-hover', 'coffin-dormant'],
    gameplayHooks: ['seal-breaking', 'miniboss-tomb', 'cursed-relic'],
  },
  {
    id: 'watchtower',
    name: 'Watchtower',
    category: 'military',
    typicalSize: 'small',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'stairs', 'parapet', 'lighting', 'spawns'],
    propMotifs: ['signal-brazier', 'spyglass', 'arrow-slit', 'crate', 'banner'],
    inhabitantBehaviors: ['lookout-scan', 'archer-volley', 'stair-guard'],
    gameplayHooks: ['high-ground', 'alarm-beacon', 'range-check'],
  },
  {
    id: 'ritual-chamber',
    name: 'Ritual Chamber',
    category: 'arcane',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'runes', 'pillars', 'lighting', 'spawns'],
    propMotifs: ['summoning-circle', 'obelisk', 'candle-ring', 'chalice', 'floating-crystal'],
    inhabitantBehaviors: ['channel-ritual', 'cultist-circle', 'boss-phase-cast'],
    gameplayHooks: ['boss-arena', 'interrupt-ritual', 'portal-activation'],
  },
  {
    id: 'hidden-passage',
    name: 'Hidden Passage',
    category: 'transit',
    typicalSize: 'small',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'walls', 'secret-door', 'lighting'],
    propMotifs: ['sliding-stone', 'torch-lever', 'dust-trail', 'narrow-arch'],
    inhabitantBehaviors: ['stealth-patrol', 'assassin-wait'],
    gameplayHooks: ['shortcut', 'discovery-secret', 'flank-route'],
  },
  {
    id: 'courtyard',
    name: 'Courtyard',
    category: 'civic',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'perimeter-walls', 'foliage', 'lighting', 'spawns'],
    propMotifs: ['central-fountain', 'planter', 'banner-pole', 'stone-bench', 'archway'],
    inhabitantBehaviors: ['guard-loop', 'courtier-stroll', 'duel-practice'],
    gameplayHooks: ['boss-arena', 'wave-encounter', 'multi-exit-hub'],
  },
  {
    id: 'colonnade',
    name: 'Colonnade',
    category: 'transit',
    typicalSize: 'large',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'pillars', 'roof-trim', 'lighting', 'spawns'],
    propMotifs: ['fluted-column', 'statue', 'brazier', 'fallen-petal', 'mosaic-tile'],
    inhabitantBehaviors: ['procession-walk', 'column-ambush', 'sentinel-line'],
    gameplayHooks: ['sightline-cover', 'gauntlet-run', 'chase-corridor'],
  },
  {
    id: 'dock',
    name: 'Dock',
    category: 'transit',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['water', 'planks', 'pilings', 'props', 'spawns'],
    propMotifs: ['bollard', 'rope-coil', 'cargo-crate', 'mooring-post', 'lantern'],
    inhabitantBehaviors: ['dockhand-haul', 'sailor-idle', 'smuggler-exchange'],
    gameplayHooks: ['boat-travel', 'water-hazard', 'cargo-smuggle'],
  },
  {
    id: 'forge',
    name: 'Forge',
    category: 'utility',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'hearth', 'anvils', 'lighting', 'spawns'],
    propMotifs: ['anvil', 'bellows', 'molten-trough', 'ingot-stack', 'hammer-rack'],
    inhabitantBehaviors: ['smith-hammer', 'stoke-fire', 'golem-haul'],
    gameplayHooks: ['blacksmith-station', 'fire-hazard', 'weapon-temper'],
  },
  {
    id: 'dining-hall',
    name: 'Dining Hall',
    category: 'civic',
    typicalSize: 'large',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'tables', 'hearth', 'lighting', 'spawns'],
    propMotifs: ['long-table', 'bench', 'chandelier', 'feast-platter', 'goblet'],
    inhabitantBehaviors: ['feast-sit', 'toast-cheer', 'patrol-aisle'],
    gameplayHooks: ['social-encounter', 'table-cover', 'poisoned-feast'],
  },
  {
    id: 'observatory',
    name: 'Observatory',
    category: 'arcane',
    typicalSize: 'medium',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'dome', 'instruments', 'lighting', 'spawns'],
    propMotifs: ['telescope', 'orrery', 'star-chart', 'brass-ring', 'lens-stand'],
    inhabitantBehaviors: ['astronomer-measure', 'construct-orbit', 'beam-align'],
    gameplayHooks: ['alignment-puzzle', 'boss-arena', 'cosmic-lore'],
  },
  {
    id: 'armory',
    name: 'Armory',
    category: 'military',
    typicalSize: 'small',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'racks', 'walls', 'lighting', 'spawns'],
    propMotifs: ['weapon-rack', 'armor-stand', 'shield-mount', 'ammo-crate', 'grindstone'],
    inhabitantBehaviors: ['quartermaster-guard', 'inspect-gear'],
    gameplayHooks: ['equipment-cache', 'locked-rack', 'buff-pickup'],
  },
  {
    id: 'cistern',
    name: 'Cistern',
    category: 'utility',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'water', 'pillars', 'lighting', 'spawns'],
    propMotifs: ['submerged-step', 'stone-arch', 'water-wheel', 'mossy-pillar', 'chain'],
    inhabitantBehaviors: ['aquatic-patrol', 'surface-ambush', 'valve-tender'],
    gameplayHooks: ['water-level-puzzle', 'underwater-chest', 'boss-arena'],
  },
  {
    id: 'catacomb',
    name: 'Catacomb',
    category: 'funerary',
    typicalSize: 'large',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'alcoves', 'bones', 'lighting', 'spawns'],
    propMotifs: ['ossuary-niche', 'skull-wall', 'cracked-urn', 'hanging-cage', 'tallow-candle'],
    inhabitantBehaviors: ['bone-swarm', 'lurker-patrol', 'necro-wander'],
    gameplayHooks: ['maze-navigation', 'ambush-alcoves', 'secret-tomb'],
  },
  {
    id: 'arena',
    name: 'Arena',
    category: 'military',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'barriers', 'stands', 'lighting', 'spawns'],
    propMotifs: ['sand-pit', 'portcullis', 'banner', 'weapon-stand', 'blood-stain'],
    inhabitantBehaviors: ['gladiator-duel', 'crowd-cheer', 'boss-charge'],
    gameplayHooks: ['boss-arena', 'gauntlet-waves', 'gate-release'],
  },
  {
    id: 'throne-room',
    name: 'Throne Room',
    category: 'civic',
    typicalSize: 'large',
    allowEmptyArenaCenter: true,
    requiredLayers: ['floor', 'dais', 'pillars', 'lighting', 'spawns'],
    propMotifs: ['throne', 'red-carpet', 'royal-banner', 'brazier', 'guard-statue'],
    inhabitantBehaviors: ['ruler-sit', 'royal-guard-flank', 'court-bow'],
    gameplayHooks: ['boss-arena', 'faction-turnin', 'audience-cutscene'],
  },
  {
    id: 'gatehouse',
    name: 'Gatehouse',
    category: 'military',
    typicalSize: 'medium',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'walls', 'portcullis', 'lighting', 'spawns'],
    propMotifs: ['portcullis', 'drawbridge-chain', 'murder-hole', 'brazier', 'guard-post'],
    inhabitantBehaviors: ['gate-sentry', 'winch-operator', 'patrol-rampart'],
    gameplayHooks: ['entry-chokepoint', 'gate-lever', 'siege-defense'],
  },
  {
    id: 'shrine',
    name: 'Shrine',
    category: 'sacred',
    typicalSize: 'small',
    allowEmptyArenaCenter: false,
    requiredLayers: ['floor', 'altar', 'props', 'lighting'],
    propMotifs: ['small-altar', 'offering-bowl', 'prayer-ribbon', 'statuette', 'candle'],
    inhabitantBehaviors: ['pilgrim-kneel', 'spirit-hover'],
    gameplayHooks: ['buff-shrine', 'checkpoint', 'offering-interact'],
  },
];

const ROOM_ARCHETYPE_BY_ID: ReadonlyMap<string, RoomArchetype> = new Map(
  ROOM_ARCHETYPES.map((archetype) => [archetype.id, archetype]),
);

export function getRoomArchetype(id: string): RoomArchetype | undefined {
  return ROOM_ARCHETYPE_BY_ID.get(id);
}

export function filterRoomArchetypes(
  filter: RoomArchetypeFilter = {},
): readonly RoomArchetype[] {
  return ROOM_ARCHETYPES.filter((archetype) => {
    if (filter.category !== undefined && archetype.category !== filter.category) {
      return false;
    }
    if (filter.typicalSize !== undefined && archetype.typicalSize !== filter.typicalSize) {
      return false;
    }
    return true;
  });
}
