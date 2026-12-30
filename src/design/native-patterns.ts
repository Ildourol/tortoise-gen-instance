export type NativePatternId =
  | 'hub-and-spoke'
  | 'looping-city'
  | 'branching-wings'
  | 'layered-fortress'
  | 'cavern-network'
  | 'temple-complex'
  | 'vertical-shortcut'
  | 'locked-gate-progression'
  | 'elevated-sanctum'
  | 'split-level-boss-arena';

export type NativePatternTopology =
  | 'radial'
  | 'loop'
  | 'tree'
  | 'layered'
  | 'mesh'
  | 'vertical'
  | 'gated'
  | 'tiered';

export interface NativePattern {
  readonly id: NativePatternId;
  readonly version: string;
  readonly name: string;
  readonly topology: NativePatternTopology;
  readonly referenceExamples: readonly string[];
  readonly suitableThemes: readonly string[];
  readonly prerequisites: readonly string[];
  readonly constraints: readonly string[];
  readonly failureModes: readonly string[];
  readonly performanceNotes: readonly string[];
  readonly provenance: string;
}

export interface NativePatternFilter {
  readonly theme?: string | undefined;
  readonly topology?: NativePatternTopology | undefined;
}

export const NATIVE_PATTERNS: readonly NativePattern[] = [
  {
    id: 'hub-and-spoke',
    version: '1.0.0',
    name: 'Hub and Spoke',
    topology: 'radial',
    referenceExamples: ['Sunken Temple', 'Blackrock Depths', 'Dire Maul'],
    suitableThemes: ['temple', 'city', 'ruins', 'sanctuary', 'fortress'],
    prerequisites: [
      'Distinct central landmark room with clear sightlines to radiating exits',
      'At least three distinct spoke destinations with recognizable silhouettes',
    ],
    constraints: [
      'Central hub radius must accommodate patrol clearance and radial portal spacing',
      'Each spoke entrance requires unique visual signage to prevent disorientation',
      'Return path to the hub must remain navigable without jumping or one-way traps',
    ],
    failureModes: [
      'Identical spoke entrances causing player looping and backtracking confusion',
      'Central hub overcrowded with aggro packs blocking safe regrouping',
      'Overly long spokes that reduce perceived connectivity to the hub',
    ],
    performanceNotes: [
      'Use WMO portal occlusion on spoke doorways so only active spoke wings render from the hub',
      'Avoid excessive transparent water or fire planes directly at hub sightline intersections',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'looping-city',
    version: '1.0.0',
    name: 'Looping City',
    topology: 'loop',
    referenceExamples: ['Blackrock Depths', 'Stratholme', 'Dire Maul'],
    suitableThemes: ['city', 'dwarf', 'undead', 'courtyard', 'urban'],
    prerequisites: [
      'Minimum of two interconnected street or corridor rings',
      'Secondary cross-streets or alleyways allowing lateral navigation',
    ],
    constraints: [
      'Street widths must support simultaneous combat and camera clearance for five-player parties',
      'Patrol routes should align with primary loops without overlapping chokepoints simultaneously',
      'Distinct district props and lighting temperatures must differentiate ring segments',
    ],
    failureModes: [
      'Flat featureless streets leading to repetitive traversal',
      'Chain-pulling cascades across thin walls or open plazas',
      'Missing loop-back shortcuts forcing long corpse runs',
    ],
    performanceNotes: [
      'Break long urban sightlines with angled buildings, gates, or archways to enable culling',
      'Group static street clutter per block so draw calls remain bounded inside dense districts',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'branching-wings',
    version: '1.0.0',
    name: 'Branching Wings',
    topology: 'tree',
    referenceExamples: ['Dire Maul', 'Maraudon', 'Uldaman', 'Scholomance'],
    suitableThemes: ['ruins', 'library', 'crypt', 'nature', 'archive'],
    prerequisites: [
      'Shared foyer or junction room anchoring two to four independent wings',
      'Wing-specific encounter pacing and thematic identity',
    ],
    constraints: [
      'Each wing must culminate in a clear objective, boss, or key unlock',
      'Junction signage must communicate relative difficulty or wing identity',
      'Avoid mandatory dead-end backtracks longer than one minute of travel',
    ],
    failureModes: [
      'One wing eclipsing others in length or reward density',
      'Players missing a branch exit due to poor lighting contrast',
      'Accidental pull leaks through shared foyer thresholds',
    ],
    performanceNotes: [
      'Isolate wing geometry behind separate WMO groups or closed portal frames',
      'Keep shared foyer lighting simple to prevent expensive shadow overlap across branches',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'layered-fortress',
    version: '1.0.0',
    name: 'Layered Fortress',
    topology: 'layered',
    referenceExamples: ['Shadowfang Keep', 'Blackrock Depths', 'Scholomance'],
    suitableThemes: ['fortress', 'keep', 'citadel', 'military', 'gothic'],
    prerequisites: [
      'At least two stacked floor plates connected by stairs, ramps, or battlements',
      'Exterior courtyard or gatehouse anchoring vertical escalation',
    ],
    constraints: [
      'Vertical separation between floors must preserve third-person camera headroom',
      'Ramps and stairs require clean collision slopes without snagging steps',
      'Interior-to-exterior transitions must guard against skybox or fog pop',
    ],
    failureModes: [
      'Disorienting identical stairwells across multiple stories',
      'AoE or aggro bleeding vertically through thin floor meshes',
      'Missing railings allowing accidental falls that reset encounters',
    ],
    performanceNotes: [
      'Use strict vertical floor slabs as occluders between interior stories',
      'Limit exterior courtyard draw distance via tall curtain walls and fog planes',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'cavern-network',
    version: '1.0.0',
    name: 'Cavern Network',
    topology: 'mesh',
    referenceExamples: ['Wailing Caverns', 'Maraudon', 'Uldaman'],
    suitableThemes: ['cavern', 'natural', 'underground', 'fungal', 'volcanic'],
    prerequisites: [
      'Organic winding tunnels linking vaulted chambers of varying scale',
      'Natural landmarks such as pools, crystal clusters, or bioluminescent flora',
    ],
    constraints: [
      'Tunnel cross-sections must keep minimum height and width for mounted or tall models',
      'Avoid sharp blind S-bends that break camera follow or patrol pathing',
      'Floor meshes must blend smoothly at tunnel-to-chamber junctions to prevent seams',
    ],
    failureModes: [
      'Players getting lost in visually identical rock corridors',
      'Unintended wall-clipping or stuck NPCs on jagged rock geometry',
      'Poor depth perception in overly dark monochrome caves',
    ],
    performanceNotes: [
      'Use curved tunnel segments to naturally occlude distant caverns without heavy portals',
      'Prefer vertex-lit organic terrain and reusable rock doodads over unique high-poly meshes',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'temple-complex',
    version: '1.0.0',
    name: 'Temple Complex',
    topology: 'layered',
    referenceExamples: ['Sunken Temple', 'Maraudon', 'Uldaman', 'Dire Maul'],
    suitableThemes: ['temple', 'sacred', 'ancient', 'ruins', 'troll'],
    prerequisites: [
      'Ceremonial axis or colonnade leading toward a central sanctum',
      'Symmetrical side chapels, galleries, or ritual chambers',
    ],
    constraints: [
      'Maintain strong axial sightlines from entry portico to focal altar or statue',
      'Pillars must be spaced widely enough for tanking and line-of-sight mechanics',
      'Ritual interactables require clear visual separation from ambient clutter',
    ],
    failureModes: [
      'Symmetric side wings causing complete loss of directional bearings',
      'Excessive pillar density frustrating ranged targeting and camera angles',
      'Submerged lower levels lacking obvious ascent ramps',
    ],
    performanceNotes: [
      'Instance repeating columns, braziers, and banners to minimize unique texture memory',
      'Place water planes strictly within bounded basins rather than spanning under dry floors',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'vertical-shortcut',
    version: '1.0.0',
    name: 'Vertical Shortcut',
    topology: 'vertical',
    referenceExamples: ['Shadowfang Keep', 'Blackrock Depths', 'Sunken Temple', 'Scholomance'],
    suitableThemes: ['fortress', 'temple', 'crypt', 'city', 'cavern'],
    prerequisites: [
      'Lower primary route and upper progression route sharing vertical overlap',
      'One-way drop, elevator, switchback ledge, or unlockable gate connecting levels',
    ],
    constraints: [
      'Non-lethal drop heights must account for fall damage thresholds',
      'Unlockable return shortcuts should be visibly teased from the early side',
      'Ensure navmesh/mmap connectivity handles one-way links cleanly without NPC warping',
    ],
    failureModes: [
      'Fatal fall damage when players take an intended drop shortcut',
      'Party splits where trailing players cannot follow an elevator or gate state',
      'Mobs pathing impossibly across vertical drop ledges instead of stairs',
    ],
    performanceNotes: [
      'Keep vertical shafts narrow enough that lower-level geometry culls when standing above',
      'Avoid moving platform WMO animations overlapping dense static lighting volumes',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'locked-gate-progression',
    version: '1.0.0',
    name: 'Locked Gate Progression',
    topology: 'gated',
    referenceExamples: ['Blackrock Depths', 'Stratholme', 'Shadowfang Keep', 'Scholomance'],
    suitableThemes: ['fortress', 'city', 'prison', 'crypt', 'keep'],
    prerequisites: [
      'Primary critical path segmented by one or more physical gates, keys, or levers',
      'Clear objective or boss drop tied to unlocking each gate',
    ],
    constraints: [
      'Locked gates must remain visibly transparent or framed to preview the destination',
      'Provide a clear in-world cue linking the key/lever room to the gate it opens',
      'Gate collision must cleanly block both player movement and line-of-sight abuse',
    ],
    failureModes: [
      'Soft-locked progression when a key item or event trigger fails to spawn',
      'Players missing the lever or side-room key due to poor contrast',
      'Exploitable gaps around gate frames allowing unintended skips',
    ],
    performanceNotes: [
      'Pair closed gates with active portal culling until the gate opens',
      'Keep gate state transitions lightweight using simple door animation scripts',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'elevated-sanctum',
    version: '1.0.0',
    name: 'Elevated Sanctum',
    topology: 'tiered',
    referenceExamples: ['Shadowfang Keep', 'Blackrock Depths', 'Dire Maul', 'Sunken Temple'],
    suitableThemes: ['temple', 'sanctuary', 'fortress', 'throne', 'arcane'],
    prerequisites: [
      'Dramatic final or sub-boss chamber positioned above the surrounding approach',
      'Grand ramp, staircase, or bridge providing a deliberate reveal moment',
    ],
    constraints: [
      'Approach angle must frame the sanctum focal point within the standard camera pitch',
      'Upper platform footprint must support full raid/party positioning and knockback safety',
      'Provide clear boundary edges or low parapets to signal drop-offs',
    ],
    failureModes: [
      'Approach stairs so steep that the camera collides with steps or ceiling arches',
      'Knockback abilities throwing players completely out of the playable arena',
      'Boss aggroing prematurely from below the approach ramp',
    ],
    performanceNotes: [
      'Control background vista geometry so elevated sightlines do not explode visible triangle count',
      'Use targeted focal lights on the sanctum dais rather than illuminating the entire chamber evenly',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
  {
    id: 'split-level-boss-arena',
    version: '1.0.0',
    name: 'Split-Level Boss Arena',
    topology: 'tiered',
    referenceExamples: ['Scholomance', 'Blackrock Depths', 'Uldaman', 'Maraudon'],
    suitableThemes: ['arena', 'crypt', 'vault', 'temple', 'volcanic'],
    prerequisites: [
      'Two distinct playable elevations connected by at least two ramps or stairs',
      'Central focal point or hazard separating or framing both tiers',
    ],
    constraints: [
      'At least two wide ramps must connect tiers to prevent single-chokepoint wipes',
      'Line-of-sight between upper and lower tiers should remain predictable for healers and casters',
      'Lower basin or pit must include safe recovery exits if players fall in',
    ],
    failureModes: [
      'Evade-bugging bosses when players kite across sharp tier transitions',
      'Single narrow ramp causing healers to fall out of range with no recovery route',
      'Camera clipping against upper balcony overhangs while fighting on the lower tier',
    ],
    performanceNotes: [
      'Simplify collision geometry on arena ramps and balustrades for reliable pathfinding',
      'Limit particle effects in the central pit so visibility remains crisp across both tiers',
    ],
    provenance: 'hmd-native-design-patterns/v6',
  },
];

export function getNativePattern(id: NativePatternId): NativePattern | undefined {
  return NATIVE_PATTERNS.find((pattern) => pattern.id === id);
}

export function findNativePatterns(filter?: NativePatternFilter): readonly NativePattern[] {
  if (!filter) {
    return NATIVE_PATTERNS;
  }

  const normalizedTheme = filter.theme?.trim().toLowerCase();
  const topology = filter.topology;

  return NATIVE_PATTERNS.filter((pattern) => {
    if (topology !== undefined && pattern.topology !== topology) {
      return false;
    }

    if (
      normalizedTheme !== undefined &&
      normalizedTheme.length > 0 &&
      !pattern.suitableThemes.some((theme) => theme.toLowerCase() === normalizedTheme)
    ) {
      return false;
    }

    return true;
  });
}
