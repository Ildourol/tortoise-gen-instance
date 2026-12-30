export const THEME_IDS = [
  "scarlet",
  "blackrock",
  "undead-crypt",
  "troll-temple",
  "night-elf-ruins",
  "dwarven-excavation",
  "goblin-laboratory",
  "pirate",
  "forest",
  "frozen",
  "volcanic",
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export interface ThemeAtmosphere {
  readonly mood: string;
  readonly ambientHex: string;
  readonly fogHex: string;
  readonly sunHex: string;
  readonly fogStartYards: number;
  readonly fogEndYards: number;
  readonly lightIntensity: number;
}

export interface ThemePropCategory {
  readonly role: string;
  readonly label: string;
  readonly defaultDensity: number;
  readonly clearanceRadiusYards: number;
  readonly allowOverlap: boolean;
}

export interface ThemeDensityDefaults {
  readonly propsPer100SqYards: number;
  readonly lightsPerRoom: number;
  readonly decalsPerWall: number;
  readonly foliageFactor: number;
}

export interface ThemeVariationRules {
  readonly yawJitterDeg: number;
  readonly scaleMin: number;
  readonly scaleMax: number;
  readonly hueShiftAllowed: boolean;
  readonly mirrorAllowed: boolean;
}

export interface ThemeCollisionClearances {
  readonly minWalkwayYards: number;
  readonly minDoorwayYards: number;
  readonly minHeadroomYards: number;
  readonly wallBufferYards: number;
}

export interface ThemeDefinition {
  readonly id: ThemeId;
  readonly displayName: string;
  readonly description: string;
  readonly atmosphere: ThemeAtmosphere;
  readonly materialTags: readonly string[];
  readonly propCategories: readonly ThemePropCategory[];
  readonly densityDefaults: ThemeDensityDefaults;
  readonly variationRules: ThemeVariationRules;
  readonly collisionClearances: ThemeCollisionClearances;
  readonly requiredAssetRoles: readonly string[];
}

export interface AssetCatalogCandidate {
  readonly role: string;
  readonly logicalPath: string;
  readonly status: "verified" | "unverified" | "synthetic";
  readonly themeTags: readonly string[];
}

export interface ResolvedAssetEntry {
  readonly role: string;
  readonly logicalPath: string;
  readonly status: "verified" | "unverified" | "synthetic";
  readonly resolution: "exact-role" | "substitution";
  readonly note: string;
}

export interface AssetSubstitutionOption {
  readonly missingRole: string;
  readonly candidateLogicalPath: string;
  readonly candidateStatus: "verified" | "unverified" | "synthetic";
  readonly sharedTags: readonly string[];
  readonly reason: string;
}

export interface ThemeResolutionReport {
  readonly themeId: ThemeId;
  readonly resolved: readonly ResolvedAssetEntry[];
  readonly missingRoles: readonly string[];
  readonly substitutions: readonly AssetSubstitutionOption[];
  readonly complete: boolean;
}

export const THEMES: Readonly<Record<ThemeId, ThemeDefinition>> = {
  scarlet: {
    id: "scarlet",
    displayName: "Scarlet Monastery",
    description: "Sunlit gothic cloisters, crimson banners, gilded stonework, and warm candlelit chapels.",
    atmosphere: {
      mood: "solemn-warm",
      ambientHex: "#6e4e44",
      fogHex: "#9e7b6b",
      sunHex: "#ffdca8",
      fogStartYards: 28,
      fogEndYards: 120,
      lightIntensity: 0.9,
    },
    materialTags: ["sandstone", "crimson-cloth", "gilded-iron", "stained-glass", "terracotta"],
    propCategories: [
      { role: "banner", label: "Crimson Banner", defaultDensity: 0.6, clearanceRadiusYards: 1.0, allowOverlap: false },
      { role: "brazier", label: "Gilded Brazier", defaultDensity: 0.4, clearanceRadiusYards: 1.2, allowOverlap: false },
      { role: "pew", label: "Chapel Bench", defaultDensity: 0.5, clearanceRadiusYards: 1.5, allowOverlap: false },
      { role: "statue", label: "Crusader Statue", defaultDensity: 0.15, clearanceRadiusYards: 2.0, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 4.5, lightsPerRoom: 3, decalsPerWall: 2, foliageFactor: 0.15 },
    variationRules: { yawJitterDeg: 5, scaleMin: 0.95, scaleMax: 1.08, hueShiftAllowed: false, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.5, minDoorwayYards: 4.0, minHeadroomYards: 6.0, wallBufferYards: 1.0 },
    requiredAssetRoles: ["scarlet.wall", "scarlet.floor", "scarlet.banner", "scarlet.brazier"],
  },
  blackrock: {
    id: "blackrock",
    displayName: "Blackrock Stronghold",
    description: "Dark iron stonework, forged grates, suspended chains, and ember-lit foundry halls.",
    atmosphere: {
      mood: "oppressive-ember",
      ambientHex: "#3a2925",
      fogHex: "#4d2c22",
      sunHex: "#ff9b54",
      fogStartYards: 22,
      fogEndYards: 95,
      lightIntensity: 0.72,
    },
    materialTags: ["basalt", "dark-iron", "slag", "soot", "obsidian"],
    propCategories: [
      { role: "chain", label: "Forged Chain", defaultDensity: 0.5, clearanceRadiusYards: 0.8, allowOverlap: true },
      { role: "anvil", label: "Iron Anvil", defaultDensity: 0.25, clearanceRadiusYards: 1.5, allowOverlap: false },
      { role: "brazier", label: "Foundry Brazier", defaultDensity: 0.5, clearanceRadiusYards: 1.4, allowOverlap: false },
      { role: "cage", label: "Hanging Cage", defaultDensity: 0.2, clearanceRadiusYards: 1.2, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 5.0, lightsPerRoom: 4, decalsPerWall: 2, foliageFactor: 0.0 },
    variationRules: { yawJitterDeg: 15, scaleMin: 0.9, scaleMax: 1.15, hueShiftAllowed: false, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 5.0, minDoorwayYards: 4.5, minHeadroomYards: 6.5, wallBufferYards: 1.2 },
    requiredAssetRoles: ["blackrock.wall", "blackrock.floor", "blackrock.iron-grate", "blackrock.brazier"],
  },
  "undead-crypt": {
    id: "undead-crypt",
    displayName: "Undead Crypt",
    description: "Cold moss-stained masonry, sarcophagi, cobwebs, and pale green ghostly lanterns.",
    atmosphere: {
      mood: "eerie-cold",
      ambientHex: "#2d3b38",
      fogHex: "#31423e",
      sunHex: "#8be0b8",
      fogStartYards: 18,
      fogEndYards: 80,
      lightIntensity: 0.55,
    },
    materialTags: ["weathered-stone", "moss", "bone", "wrought-iron", "cobweb"],
    propCategories: [
      { role: "sarcophagus", label: "Stone Sarcophagus", defaultDensity: 0.45, clearanceRadiusYards: 1.6, allowOverlap: false },
      { role: "lantern", label: "Soul Lantern", defaultDensity: 0.4, clearanceRadiusYards: 0.8, allowOverlap: false },
      { role: "cobweb", label: "Corner Cobweb", defaultDensity: 0.7, clearanceRadiusYards: 0.4, allowOverlap: true },
      { role: "bone-pile", label: "Bone Pile", defaultDensity: 0.35, clearanceRadiusYards: 1.0, allowOverlap: true },
    ],
    densityDefaults: { propsPer100SqYards: 4.8, lightsPerRoom: 2, decalsPerWall: 3, foliageFactor: 0.05 },
    variationRules: { yawJitterDeg: 20, scaleMin: 0.9, scaleMax: 1.2, hueShiftAllowed: true, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.0, minDoorwayYards: 4.0, minHeadroomYards: 5.0, wallBufferYards: 0.9 },
    requiredAssetRoles: ["crypt.wall", "crypt.floor", "crypt.sarcophagus", "crypt.lantern"],
  },
  "troll-temple": {
    id: "troll-temple",
    displayName: "Troll Temple",
    description: "Overgrown stepped ziggurats, carved stone masks, tikis, and humid torchlit corridors.",
    atmosphere: {
      mood: "humid-ritual",
      ambientHex: "#3c4a39",
      fogHex: "#495c44",
      sunHex: "#d7e892",
      fogStartYards: 24,
      fogEndYards: 105,
      lightIntensity: 0.78,
    },
    materialTags: ["mossy-limestone", "jade", "bamboo", "vine", "weathered-gold"],
    propCategories: [
      { role: "tiki", label: "Carved Tiki", defaultDensity: 0.45, clearanceRadiusYards: 1.1, allowOverlap: false },
      { role: "brazier", label: "Ritual Torch", defaultDensity: 0.45, clearanceRadiusYards: 1.1, allowOverlap: false },
      { role: "vine", label: "Hanging Vine", defaultDensity: 0.65, clearanceRadiusYards: 0.5, allowOverlap: true },
      { role: "altar", label: "Sacrificial Altar", defaultDensity: 0.12, clearanceRadiusYards: 2.2, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 5.2, lightsPerRoom: 3, decalsPerWall: 2, foliageFactor: 0.55 },
    variationRules: { yawJitterDeg: 25, scaleMin: 0.88, scaleMax: 1.18, hueShiftAllowed: true, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.5, minDoorwayYards: 4.0, minHeadroomYards: 5.8, wallBufferYards: 1.0 },
    requiredAssetRoles: ["troll.wall", "troll.floor", "troll.tiki", "troll.torch"],
  },
  "night-elf-ruins": {
    id: "night-elf-ruins",
    displayName: "Night Elf Ruins",
    description: "Ancient marble arches, moonlit alcoves, silver filigree, and encroaching forest roots.",
    atmosphere: {
      mood: "serene-twilight",
      ambientHex: "#313b5c",
      fogHex: "#414c78",
      sunHex: "#c4d6ff",
      fogStartYards: 30,
      fogEndYards: 140,
      lightIntensity: 0.68,
    },
    materialTags: ["pale-marble", "silver-trim", "moss-stone", "ancient-bark", "moonwater"],
    propCategories: [
      { role: "pillar", label: "Broken Marble Pillar", defaultDensity: 0.4, clearanceRadiusYards: 1.5, allowOverlap: false },
      { role: "lantern", label: "Moonwell Brazier", defaultDensity: 0.35, clearanceRadiusYards: 1.0, allowOverlap: false },
      { role: "roots", label: "Overgrown Roots", defaultDensity: 0.5, clearanceRadiusYards: 0.8, allowOverlap: true },
      { role: "statue", label: "Sentinel Statue", defaultDensity: 0.15, clearanceRadiusYards: 2.0, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 3.8, lightsPerRoom: 2, decalsPerWall: 1, foliageFactor: 0.6 },
    variationRules: { yawJitterDeg: 10, scaleMin: 0.92, scaleMax: 1.12, hueShiftAllowed: false, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.5, minDoorwayYards: 4.2, minHeadroomYards: 6.5, wallBufferYards: 1.0 },
    requiredAssetRoles: ["nightelf.wall", "nightelf.floor", "nightelf.pillar", "nightelf.lantern"],
  },
  "dwarven-excavation": {
    id: "dwarven-excavation",
    displayName: "Dwarven Excavation",
    description: "Geometric granite vaults, timber scaffolding, mining carts, and amber lantern tunnels.",
    atmosphere: {
      mood: "industrial-warm",
      ambientHex: "#4f463c",
      fogHex: "#695d4f",
      sunHex: "#ffd28a",
      fogStartYards: 25,
      fogEndYards: 110,
      lightIntensity: 0.82,
    },
    materialTags: ["granite", "brass", "timber", "packed-dirt", "iron-rail"],
    propCategories: [
      { role: "scaffold", label: "Timber Scaffolding", defaultDensity: 0.35, clearanceRadiusYards: 1.6, allowOverlap: false },
      { role: "crate", label: "Supply Crate", defaultDensity: 0.5, clearanceRadiusYards: 1.0, allowOverlap: false },
      { role: "lantern", label: "Miner Lantern", defaultDensity: 0.55, clearanceRadiusYards: 0.6, allowOverlap: false },
      { role: "minecart", label: "Ore Cart", defaultDensity: 0.2, clearanceRadiusYards: 1.7, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 4.6, lightsPerRoom: 3, decalsPerWall: 1, foliageFactor: 0.0 },
    variationRules: { yawJitterDeg: 8, scaleMin: 0.94, scaleMax: 1.08, hueShiftAllowed: false, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.5, minDoorwayYards: 4.2, minHeadroomYards: 5.5, wallBufferYards: 1.0 },
    requiredAssetRoles: ["dwarf.wall", "dwarf.floor", "dwarf.scaffold", "dwarf.lantern"],
  },
  "goblin-laboratory": {
    id: "goblin-laboratory",
    displayName: "Goblin Laboratory",
    description: "Riveted brass pipes, leaking vats, unstable coils, and haphazard wooden catwalks.",
    atmosphere: {
      mood: "chaotic-electric",
      ambientHex: "#3e4238",
      fogHex: "#515a45",
      sunHex: "#d4ff7a",
      fogStartYards: 22,
      fogEndYards: 95,
      lightIntensity: 0.85,
    },
    materialTags: ["riveted-metal", "copper-pipe", "grease", "scrap-wood", "glass-vat"],
    propCategories: [
      { role: "vat", label: "Bubbling Vat", defaultDensity: 0.3, clearanceRadiusYards: 1.8, allowOverlap: false },
      { role: "pipe", label: "Steam Pipe", defaultDensity: 0.6, clearanceRadiusYards: 0.7, allowOverlap: true },
      { role: "crate", label: "Volatile Crate", defaultDensity: 0.45, clearanceRadiusYards: 1.1, allowOverlap: false },
      { role: "coil", label: "Arc Coil", defaultDensity: 0.25, clearanceRadiusYards: 1.3, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 6.0, lightsPerRoom: 4, decalsPerWall: 2, foliageFactor: 0.0 },
    variationRules: { yawJitterDeg: 35, scaleMin: 0.85, scaleMax: 1.25, hueShiftAllowed: true, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.2, minDoorwayYards: 4.0, minHeadroomYards: 5.2, wallBufferYards: 0.9 },
    requiredAssetRoles: ["goblin.wall", "goblin.floor", "goblin.vat", "goblin.pipe"],
  },
  pirate: {
    id: "pirate",
    displayName: "Pirate Cove",
    description: "Sea-salted planks, smuggling docks, coiled ropes, barrels, and swaying oil lanterns.",
    atmosphere: {
      mood: "salty-dim",
      ambientHex: "#3a454d",
      fogHex: "#526370",
      sunHex: "#ffdca0",
      fogStartYards: 26,
      fogEndYards: 125,
      lightIntensity: 0.76,
    },
    materialTags: ["weathered-plank", "rope", "canvas", "wet-stone", "rusted-iron"],
    propCategories: [
      { role: "barrel", label: "Grog Barrel", defaultDensity: 0.6, clearanceRadiusYards: 0.9, allowOverlap: false },
      { role: "crate", label: "Cargo Crate", defaultDensity: 0.45, clearanceRadiusYards: 1.1, allowOverlap: false },
      { role: "lantern", label: "Ship Lantern", defaultDensity: 0.4, clearanceRadiusYards: 0.6, allowOverlap: false },
      { role: "cannon", label: "Deck Cannon", defaultDensity: 0.15, clearanceRadiusYards: 1.8, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 5.4, lightsPerRoom: 3, decalsPerWall: 2, foliageFactor: 0.1 },
    variationRules: { yawJitterDeg: 25, scaleMin: 0.9, scaleMax: 1.12, hueShiftAllowed: false, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.5, minDoorwayYards: 4.0, minHeadroomYards: 5.0, wallBufferYards: 0.9 },
    requiredAssetRoles: ["pirate.plank", "pirate.floor", "pirate.barrel", "pirate.lantern"],
  },
  forest: {
    id: "forest",
    displayName: "Ancient Forest",
    description: "Dappled canopy clearings, mossy boulders, gnarled roots, and soft earth trails.",
    atmosphere: {
      mood: "verdant-calm",
      ambientHex: "#3c5438",
      fogHex: "#5a7a54",
      sunHex: "#fff2bd",
      fogStartYards: 35,
      fogEndYards: 160,
      lightIntensity: 0.92,
    },
    materialTags: ["soil", "moss", "bark", "fern", "river-stone"],
    propCategories: [
      { role: "tree", label: "Canopy Tree", defaultDensity: 0.4, clearanceRadiusYards: 2.2, allowOverlap: false },
      { role: "boulder", label: "Mossy Boulder", defaultDensity: 0.35, clearanceRadiusYards: 1.6, allowOverlap: false },
      { role: "fern", label: "Undergrowth Fern", defaultDensity: 0.75, clearanceRadiusYards: 0.5, allowOverlap: true },
      { role: "log", label: "Fallen Log", defaultDensity: 0.2, clearanceRadiusYards: 1.4, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 5.8, lightsPerRoom: 1, decalsPerWall: 0, foliageFactor: 0.85 },
    variationRules: { yawJitterDeg: 180, scaleMin: 0.8, scaleMax: 1.3, hueShiftAllowed: true, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.5, minDoorwayYards: 4.5, minHeadroomYards: 8.0, wallBufferYards: 1.0 },
    requiredAssetRoles: ["forest.ground", "forest.tree", "forest.boulder", "forest.fern"],
  },
  frozen: {
    id: "frozen",
    displayName: "Frozen Cavern",
    description: "Glacial blue ice walls, hanging icicles, drifted snow ledges, and crisp frosty haze.",
    atmosphere: {
      mood: "frigid-crisp",
      ambientHex: "#4d6780",
      fogHex: "#7ca2c4",
      sunHex: "#e6f5ff",
      fogStartYards: 24,
      fogEndYards: 130,
      lightIntensity: 0.88,
    },
    materialTags: ["glacial-ice", "packed-snow", "frost-stone", "icicle", "permafrost"],
    propCategories: [
      { role: "icicle", label: "Hanging Icicle", defaultDensity: 0.55, clearanceRadiusYards: 0.6, allowOverlap: true },
      { role: "crystal", label: "Frost Crystal", defaultDensity: 0.3, clearanceRadiusYards: 1.2, allowOverlap: false },
      { role: "drift", label: "Snow Drift", defaultDensity: 0.5, clearanceRadiusYards: 1.4, allowOverlap: true },
      { role: "boulder", label: "Rimed Boulder", defaultDensity: 0.25, clearanceRadiusYards: 1.6, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 4.0, lightsPerRoom: 2, decalsPerWall: 1, foliageFactor: 0.0 },
    variationRules: { yawJitterDeg: 180, scaleMin: 0.85, scaleMax: 1.28, hueShiftAllowed: true, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 4.8, minDoorwayYards: 4.5, minHeadroomYards: 6.0, wallBufferYards: 1.1 },
    requiredAssetRoles: ["frozen.wall", "frozen.floor", "frozen.icicle", "frozen.crystal"],
  },
  volcanic: {
    id: "volcanic",
    displayName: "Volcanic Caldera",
    description: "Jagged magma trenches, glowing basalt columns, ash plumes, and radiant heat distortion.",
    atmosphere: {
      mood: "searing-intense",
      ambientHex: "#4d271e",
      fogHex: "#6e311d",
      sunHex: "#ff7b3b",
      fogStartYards: 20,
      fogEndYards: 100,
      lightIntensity: 0.84,
    },
    materialTags: ["charred-basalt", "magma", "ash", "sulfur", "obsidian"],
    propCategories: [
      { role: "pillar", label: "Basalt Column", defaultDensity: 0.35, clearanceRadiusYards: 1.8, allowOverlap: false },
      { role: "vent", label: "Sulfur Vent", defaultDensity: 0.25, clearanceRadiusYards: 1.5, allowOverlap: false },
      { role: "boulder", label: "Scorched Boulder", defaultDensity: 0.4, clearanceRadiusYards: 1.5, allowOverlap: false },
      { role: "crystal", label: "Ember Shard", defaultDensity: 0.2, clearanceRadiusYards: 1.0, allowOverlap: false },
    ],
    densityDefaults: { propsPer100SqYards: 3.9, lightsPerRoom: 3, decalsPerWall: 1, foliageFactor: 0.0 },
    variationRules: { yawJitterDeg: 180, scaleMin: 0.85, scaleMax: 1.35, hueShiftAllowed: true, mirrorAllowed: true },
    collisionClearances: { minWalkwayYards: 5.0, minDoorwayYards: 4.5, minHeadroomYards: 6.5, wallBufferYards: 1.3 },
    requiredAssetRoles: ["volcanic.wall", "volcanic.floor", "volcanic.pillar", "volcanic.vent"],
  },
};

export function listThemes(): readonly ThemeDefinition[] {
  return THEME_IDS.map((id) => THEMES[id]);
}

export function getTheme(id: ThemeId): ThemeDefinition {
  return THEMES[id];
}

export function resolveThemeAssets(
  themeId: ThemeId,
  catalog: readonly AssetCatalogCandidate[],
): ThemeResolutionReport {
  const theme = THEMES[themeId];
  const materialSet = new Set(theme.materialTags.map((t) => t.toLowerCase()));
  const resolved: ResolvedAssetEntry[] = [];
  const missingRoles: string[] = [];
  const substitutions: AssetSubstitutionOption[] = [];

  for (const role of theme.requiredAssetRoles) {
    const exact = catalog.find((c) => c.role === role);
    if (exact !== undefined) {
      resolved.push({
        role,
        logicalPath: exact.logicalPath,
        status: exact.status,
        resolution: "exact-role",
        note:
          exact.status === "verified"
            ? "Matched verified catalog entry."
            : `Matched ${exact.status} catalog entry; not verified against live MPQ.`,
      });
      continue;
    }

    missingRoles.push(role);
    const roleSuffix = role.includes(".") ? role.slice(role.indexOf(".") + 1) : role;
    const candidates = catalog
      .map((c) => {
        const sharedTags = c.themeTags.filter((t) => materialSet.has(t.toLowerCase()));
        const suffixMatch = c.role.endsWith(`.${roleSuffix}`) || c.role === roleSuffix;
        return { candidate: c, sharedTags, suffixMatch };
      })
      .filter((entry) => entry.suffixMatch || entry.sharedTags.length > 0)
      .sort((a, b) => {
        if (a.suffixMatch !== b.suffixMatch) return a.suffixMatch ? -1 : 1;
        if (a.sharedTags.length !== b.sharedTags.length) {
          return b.sharedTags.length - a.sharedTags.length;
        }
        return a.candidate.logicalPath.localeCompare(b.candidate.logicalPath);
      });

    for (const { candidate, sharedTags, suffixMatch } of candidates.slice(0, 3)) {
      substitutions.push({
        missingRole: role,
        candidateLogicalPath: candidate.logicalPath,
        candidateStatus: candidate.status,
        sharedTags,
        reason: suffixMatch
          ? `Role suffix '.${roleSuffix}' matches; requires explicit owner approval.`
          : `Shares theme material tags (${sharedTags.join(", ")}); requires explicit owner approval.`,
      });
    }
  }

  return {
    themeId,
    resolved,
    missingRoles,
    substitutions,
    complete: missingRoles.length === 0,
  };
}
