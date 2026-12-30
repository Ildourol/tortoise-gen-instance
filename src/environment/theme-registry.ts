/**
 * Pluggable Theme Pack Registry & Layered Dressing definitions for HMD V5.
 * Replaces single-theme (`"ember-dwarven"`) decoration limits with 15 distinct
 * theme packs, 7-layer dressing validation, and hybrid theme composition.
 */

export const THEME_IDS = [
  'desert-ancient-city',
  'dwarven-industrial',
  'undead-gothic',
  'pirate-coastal',
  'troll-jungle',
  'titan-archaeological',
  'orcish-fortress',
  'arcane-magical',
  'underground-fungal',
  'demonic-corrupted',
  'natural-forest',
  'frozen-fortress',
  'elemental-fire',
  'elemental-water',
  'scarlet-military',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export interface ThemePack {
  readonly id: ThemeId;
  readonly displayName: string;
  readonly architecturalGrammar: readonly string[];
  readonly paletteHint: readonly string[];
  readonly lightingMood: string;
  readonly creatureFamilies: readonly string[];
  readonly decorationDensityMultiplier: number;
  readonly environmentalEffects: readonly string[];
  readonly legacyAliases?: readonly string[];
}

export const THEME_PACKS: Readonly<Record<ThemeId, ThemePack>> = {
  'desert-ancient-city': {
    id: 'desert-ancient-city',
    displayName: 'Desert Ancient City',
    architecturalGrammar: ['sandstone-ziggurat', 'obelisk', 'colonnade', 'sunken-courtyard'],
    paletteHint: ['ochre', 'sun-bleached-sand', 'turquoise-inlay', 'gilded-bronze'],
    lightingMood: 'harsh-sunlit-gold',
    creatureFamilies: ['mummy', 'scarab', 'sand-elemental', 'nomad-raider'],
    decorationDensityMultiplier: 0.9,
    environmentalEffects: ['drifting-sand', 'heat-haze', 'dust-motes'],
  },
  'dwarven-industrial': {
    id: 'dwarven-industrial',
    displayName: 'Dwarven Industrial',
    architecturalGrammar: ['beveled-granite-arch', 'iron-gantry', 'foundry-hall', 'stone-bridge'],
    paletteHint: ['charcoal-iron', 'ember-orange', 'forged-brass', 'slate-stone'],
    lightingMood: 'warm-forge-glow',
    creatureFamilies: ['dark-iron-dwarf', 'clockwork-golem', 'slag-elemental', 'fire-hound'],
    decorationDensityMultiplier: 1.15,
    environmentalEffects: ['rising-embers', 'steam-vents', 'molten-heat-shimmer'],
    legacyAliases: ['ember-dwarven'],
  },
  'undead-gothic': {
    id: 'undead-gothic',
    displayName: 'Undead Gothic',
    architecturalGrammar: ['pointed-arch', 'ribbed-vault', 'crypt-alcove', 'wrought-iron-gate'],
    paletteHint: ['bone-ivory', 'decay-emerald', 'shadow-slate', 'tarnished-silver'],
    lightingMood: 'cold-moonlit-mist',
    creatureFamilies: ['skeleton', 'ghoul', 'lich', 'banshee'],
    decorationDensityMultiplier: 1.1,
    environmentalEffects: ['low-ground-fog', 'spectral-wisps', 'falling-ash'],
  },
  'pirate-coastal': {
    id: 'pirate-coastal',
    displayName: 'Pirate Coastal',
    architecturalGrammar: ['timber-pier', 'sea-cave', 'rigged-deck', 'stone-lighthouse'],
    paletteHint: ['weathered-oak', 'sea-teal', 'rusty-iron', 'lantern-amber'],
    lightingMood: 'overcast-salt-haze',
    creatureFamilies: ['buccaneer', 'crab', 'sea-giant', 'skeletal-sailor'],
    decorationDensityMultiplier: 1.05,
    environmentalEffects: ['sea-spray', 'swaying-lanterns', 'coastal-mist'],
  },
  'troll-jungle': {
    id: 'troll-jungle',
    displayName: 'Troll Jungle',
    architecturalGrammar: ['stepped-pyramid', 'carved-totem', 'mossy-bridge', 'canopy-wall'],
    paletteHint: ['jade-moss', 'terracotta', 'ritual-crimson', 'bark-brown'],
    lightingMood: 'dappled-humid-green',
    creatureFamilies: ['jungle-troll', 'raptor', 'bat', 'snake'],
    decorationDensityMultiplier: 1.25,
    environmentalEffects: ['pollen-drift', 'hanging-mist', 'falling-leaves'],
  },
  'titan-archaeological': {
    id: 'titan-archaeological',
    displayName: 'Titan Archaeological',
    architecturalGrammar: ['cyclopean-slab', 'rune-monolith', 'tiered-rotunda', 'vaulted-conduit'],
    paletteHint: ['ancient-bronze', 'starlight-blue', 'travertine-gold', 'patina-verdigris'],
    lightingMood: 'cool-vaulted-radiance',
    creatureFamilies: ['stone-watcher', 'titan-construct', 'trogg', 'earthern'],
    decorationDensityMultiplier: 0.95,
    environmentalEffects: ['floating-runes', 'arcane-dust', 'energy-arcs'],
  },
  'orcish-fortress': {
    id: 'orcish-fortress',
    displayName: 'Orcish Fortress',
    architecturalGrammar: ['spiked-palisade', 'iron-bunker', 'war-hall', 'watchtower'],
    paletteHint: ['blood-iron', 'soot-black', 'hide-brown', 'bone-spike'],
    lightingMood: 'smoky-brazier-amber',
    creatureFamilies: ['orc-warrior', 'warlock', 'worg', 'ogre'],
    decorationDensityMultiplier: 1.1,
    environmentalEffects: ['campfire-smoke', 'windblown-ash', 'banner-flutter'],
  },
  'arcane-magical': {
    id: 'arcane-magical',
    displayName: 'Arcane Magical',
    architecturalGrammar: ['floating-spire', 'astral-dome', 'marble-library', 'rune-circle'],
    paletteHint: ['amethyst-violet', 'astral-cyan', 'ivory-marble', 'starlight-gold'],
    lightingMood: 'luminous-arcane-bloom',
    creatureFamilies: ['arcane-elemental', 'spellweaver', 'mana-wyrm', 'animated-tome'],
    decorationDensityMultiplier: 1.0,
    environmentalEffects: ['mana-motes', 'levitating-shards', 'shimmering-portals'],
  },
  'underground-fungal': {
    id: 'underground-fungal',
    displayName: 'Underground Fungal',
    architecturalGrammar: ['cavern-shelf', 'giant-cap-canopy', 'mycelium-bridge', 'hollow-grotto'],
    paletteHint: ['bioluminescent-cyan', 'spore-violet', 'damp-umber', 'lichen-green'],
    lightingMood: 'bioluminescent-twilight',
    creatureFamilies: ['spore-walker', 'myconid', 'cave-spider', 'fungal-beetle'],
    decorationDensityMultiplier: 1.2,
    environmentalEffects: ['drifting-spores', 'dripping-condensation', 'soft-glow-pulses'],
  },
  'demonic-corrupted': {
    id: 'demonic-corrupted',
    displayName: 'Demonic Corrupted',
    architecturalGrammar: ['obsidian-spire', 'fel-obelisk', 'twisted-arch', 'sacrificial-dais'],
    paletteHint: ['fel-green', 'obsidian-black', 'brimstone-violet', 'charred-crimson'],
    lightingMood: 'harsh-fel-contrast',
    creatureFamilies: ['imp', 'felguard', 'succubus', 'dreadlord'],
    decorationDensityMultiplier: 1.15,
    environmentalEffects: ['fel-embers', 'corrupted-miasma', 'crackling-rifts'],
  },
  'natural-forest': {
    id: 'natural-forest',
    displayName: 'Natural Forest',
    architecturalGrammar: ['root-arch', 'timber-hollow', 'stone-cairn', 'mossy-ledge'],
    paletteHint: ['pine-emerald', 'sun-gold', 'lichen-sage', 'cedar-brown'],
    lightingMood: 'warm-canopy-filtered',
    creatureFamilies: ['bear', 'wolf', 'treant', 'satyr'],
    decorationDensityMultiplier: 1.2,
    environmentalEffects: ['sun-shafts', 'drifting-petals', 'fireflies'],
  },
  'frozen-fortress': {
    id: 'frozen-fortress',
    displayName: 'Frozen Fortress',
    architecturalGrammar: ['ice-bastion', 'frost-arch', 'glacier-bridge', 'carved-hall'],
    paletteHint: ['glacier-blue', 'frost-white', 'deep-indigo', 'frosted-iron'],
    lightingMood: 'crisp-arctic-twilight',
    creatureFamilies: ['frost-giant', 'ice-elemental', 'wendigo', 'frost-wyrm'],
    decorationDensityMultiplier: 0.95,
    environmentalEffects: ['blowing-snow', 'ice-crystal-sparkle', 'frost-breath-mist'],
  },
  'elemental-fire': {
    id: 'elemental-fire',
    displayName: 'Elemental Fire',
    architecturalGrammar: ['basalt-column', 'magma-bridge', 'volcanic-crater', 'obsidian-throne'],
    paletteHint: ['magma-orange', 'incandescent-yellow', 'basalt-charcoal', 'cinder-red'],
    lightingMood: 'intense-infernal-glow',
    creatureFamilies: ['fire-elemental', 'lava-giant', 'core-hound', 'flame-waker'],
    decorationDensityMultiplier: 0.85,
    environmentalEffects: ['rising-cinders', 'heat-distortion', 'lava-bubbles'],
  },
  'elemental-water': {
    id: 'elemental-water',
    displayName: 'Elemental Water',
    architecturalGrammar: ['coral-arch', 'sunken-temple', 'tidal-basin', 'pearl-colonnade'],
    paletteHint: ['abyssal-blue', 'aqua-foam', 'coral-rose', 'pearl-white'],
    lightingMood: 'rippling-caustic-blue',
    creatureFamilies: ['water-elemental', 'naga', 'hydras', 'deep-stalker'],
    decorationDensityMultiplier: 1.0,
    environmentalEffects: ['rising-bubbles', 'water-caustics', 'current-drift'],
  },
  'scarlet-military': {
    id: 'scarlet-military',
    displayName: 'Scarlet Military',
    architecturalGrammar: ['cloistered-courtyard', 'bastion-wall', 'barracks-hall', 'cathedral-nave'],
    paletteHint: ['scarlet-crimson', 'burnished-gold', 'limestone-ivory', 'dark-walnut'],
    lightingMood: 'crisp-candlelit-sanctum',
    creatureFamilies: ['crusader', 'myrmidon', 'monk', 'inquisitor'],
    decorationDensityMultiplier: 1.1,
    environmentalEffects: ['incense-smoke', 'stained-glass-beams', 'banner-sway'],
  },
};

export type DecorationLayerId = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface DecorationLayer {
  readonly layer: DecorationLayerId;
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
  readonly examples: readonly string[];
}

export const DECORATION_LAYERS: readonly DecorationLayer[] = [
  {
    layer: 1,
    name: 'Terrain/Floors/Walls',
    description: 'Foundational geometry defining walkable ground, elevation, and structural enclosure.',
    required: true,
    examples: ['heightfield', 'floor-tiles', 'perimeter-walls', 'cliffs'],
  },
  {
    layer: 2,
    name: 'Pillars/Arches/Stairs',
    description: 'Secondary architectural framing that guides sightlines and vertical transitions.',
    required: true,
    examples: ['columns', 'entry-arches', 'staircases', 'buttresses'],
  },
  {
    layer: 3,
    name: 'Furniture/Statues/Landmarks',
    description: 'Primary focal props establishing room identity and navigation anchors.',
    required: true,
    examples: ['altars', 'statues', 'tables', 'thrones', 'forges'],
  },
  {
    layer: 4,
    name: 'Clutter/Pottery/Rubble/Vegetation',
    description: 'Tertiary micro-dressing that adds lived-in texture, wear, and organic grounding.',
    required: false,
    examples: ['urns', 'crates', 'rubble-piles', 'vines', 'mushrooms'],
  },
  {
    layer: 5,
    name: 'Lights/Particles/Water/Ambient',
    description: 'Atmospheric layer providing mood lighting, fluids, and environmental motion.',
    required: true,
    examples: ['braziers', 'lanterns', 'fog-emitters', 'pools', 'embers'],
  },
  {
    layer: 6,
    name: 'Creatures/NPCs/InteractiveObjects',
    description: 'Dynamic actors, patrol groups, loot containers, and interactable gameobjects.',
    required: true,
    examples: ['bosses', 'patrol-packs', 'quest-npcs', 'chests', 'levers'],
  },
  {
    layer: 7,
    name: 'Storytelling/Secrets/Gameplay',
    description: 'Narrative beats, hidden paths, environmental clues, and encounter triggers.',
    required: false,
    examples: ['corpse-trails', 'lore-tomes', 'secret-doors', 'trap-plates'],
  },
];

export interface LayerCoverageReport {
  readonly valid: boolean;
  readonly presentLayers: readonly DecorationLayerId[];
  readonly missingRequired: readonly DecorationLayerId[];
  readonly missingOptional: readonly DecorationLayerId[];
  readonly unknownLayers: readonly number[];
  readonly coverageRatio: number;
}

export function validateLayerCoverage(presentLayers: readonly number[]): LayerCoverageReport {
  const validSet = new Set<DecorationLayerId>();
  const unknownLayers: number[] = [];

  for (const layer of presentLayers) {
    if (Number.isInteger(layer) && layer >= 1 && layer <= 7) {
      validSet.add(layer as DecorationLayerId);
    } else {
      unknownLayers.push(layer);
    }
  }

  const missingRequired: DecorationLayerId[] = [];
  const missingOptional: DecorationLayerId[] = [];

  for (const def of DECORATION_LAYERS) {
    if (!validSet.has(def.layer)) {
      if (def.required) {
        missingRequired.push(def.layer);
      } else {
        missingOptional.push(def.layer);
      }
    }
  }

  const presentSorted = Array.from(validSet).sort((a, b) => a - b) as DecorationLayerId[];
  const coverageRatio = presentSorted.length / DECORATION_LAYERS.length;

  return {
    valid: missingRequired.length === 0 && unknownLayers.length === 0,
    presentLayers: presentSorted,
    missingRequired,
    missingOptional,
    unknownLayers,
    coverageRatio,
  };
}

export interface CombinedTheme {
  readonly primaryId: ThemeId;
  readonly secondaryId?: ThemeId;
  readonly displayName: string;
  readonly architecturalGrammar: readonly string[];
  readonly paletteHint: readonly string[];
  readonly lightingMood: string;
  readonly creatureFamilies: readonly string[];
  readonly decorationDensityMultiplier: number;
  readonly environmentalEffects: readonly string[];
}

function mergeUnique(primary: readonly string[], secondary: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of primary) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  for (const item of secondary) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

export function combineThemes(primaryId: ThemeId, secondaryId?: ThemeId): CombinedTheme {
  const primary = THEME_PACKS[primaryId];
  if (secondaryId === undefined || secondaryId === primaryId) {
    return {
      primaryId: primary.id,
      displayName: primary.displayName,
      architecturalGrammar: [...primary.architecturalGrammar],
      paletteHint: [...primary.paletteHint],
      lightingMood: primary.lightingMood,
      creatureFamilies: [...primary.creatureFamilies],
      decorationDensityMultiplier: primary.decorationDensityMultiplier,
      environmentalEffects: [...primary.environmentalEffects],
    };
  }

  const secondary = THEME_PACKS[secondaryId];
  return {
    primaryId: primary.id,
    secondaryId: secondary.id,
    displayName: `${primary.displayName} + ${secondary.displayName}`,
    architecturalGrammar: mergeUnique(primary.architecturalGrammar, secondary.architecturalGrammar),
    paletteHint: mergeUnique(primary.paletteHint, secondary.paletteHint),
    lightingMood: `${primary.lightingMood} / ${secondary.lightingMood}`,
    creatureFamilies: mergeUnique(primary.creatureFamilies, secondary.creatureFamilies),
    decorationDensityMultiplier: Number(
      (primary.decorationDensityMultiplier * 0.7 + secondary.decorationDensityMultiplier * 0.3).toFixed(3),
    ),
    environmentalEffects: mergeUnique(primary.environmentalEffects, secondary.environmentalEffects),
  };
}

export function isThemeId(id: string): id is ThemeId {
  return Object.prototype.hasOwnProperty.call(THEME_PACKS, id);
}

export function listThemePacks(): readonly ThemePack[] {
  return THEME_IDS.map((id) => THEME_PACKS[id]);
}

export function getThemePack(id: string): ThemePack | undefined {
  if (isThemeId(id)) {
    return THEME_PACKS[id];
  }
  for (const pack of listThemePacks()) {
    if (pack.legacyAliases?.includes(id)) {
      return pack;
    }
  }
  return undefined;
}
