/**
 * Reusable Boss Mechanics Library for headless dungeon/raid encounter design.
 *
 * Defines canonical mechanic primitives mapped to backend capabilities and
 * generates structured boss design sheets without fabricating unverified spell IDs.
 */

export type BossMechanicPrimitiveId =
  | 'timed-ability'
  | 'hp-threshold-phase'
  | 'summon-adds'
  | 'interrupt'
  | 'dispel'
  | 'targeted-attack'
  | 'area-denial'
  | 'positional-mechanic'
  | 'environmental-interaction'
  | 'enrage'
  | 'phase-transition'
  | 'encounter-dialogue';

export type BossMechanicBackend =
  | 'eventai'
  | 'script-hook'
  | 'creature-ai'
  | 'gameobject-script'
  | 'hybrid';

export interface BossMechanicPrimitive {
  readonly id: BossMechanicPrimitiveId;
  readonly name: string;
  readonly targetBackend: BossMechanicBackend;
  readonly requiresVerifiedSpellId: boolean;
  readonly counterplayHint: string;
  readonly avoidWarning: string;
}

export const BOSS_MECHANIC_PRIMITIVES: Readonly<
  Record<BossMechanicPrimitiveId, BossMechanicPrimitive>
> = {
  'timed-ability': {
    id: 'timed-ability',
    name: 'Timed Ability',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: true,
    counterplayHint: 'Track cast cadence with defensives, interrupts, or positioning.',
    avoidWarning: 'Avoid overlapping heavy burst timers without a clear recovery window.',
  },
  'hp-threshold-phase': {
    id: 'hp-threshold-phase',
    name: 'HP Threshold Phase',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: false,
    counterplayHint: 'Coordinate DPS pacing and save cooldowns before phase transitions.',
    avoidWarning: 'Avoid stacking multiple phase triggers within a narrow HP band that can skip.',
  },
  'summon-adds': {
    id: 'summon-adds',
    name: 'Summon Adds',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: false,
    counterplayHint: 'Assign off-tank pickup, crowd control, and priority cleave or focus target.',
    avoidWarning: 'Avoid unbounded add spawning without a cap or despawn-on-reset rule.',
  },
  interrupt: {
    id: 'interrupt',
    name: 'Interruptible Cast',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: true,
    counterplayHint: 'Rotate player interrupts on a clearly telegraphed cast bar.',
    avoidWarning: 'Avoid uninterruptible one-shot casts disguised as routine filler spells.',
  },
  dispel: {
    id: 'dispel',
    name: 'Dispellable Effect',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: true,
    counterplayHint: 'Assign healers or hybrids to cleanse/purge matching aura types promptly.',
    avoidWarning: 'Avoid requiring dispel types unavailable to the intended party composition.',
  },
  'targeted-attack': {
    id: 'targeted-attack',
    name: 'Targeted Attack',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: true,
    counterplayHint: 'Call out the marked target so allies spread, soak, or use externals.',
    avoidWarning: 'Avoid silent targeting with zero visual/emote telegraph or reaction time.',
  },
  'area-denial': {
    id: 'area-denial',
    name: 'Area Denial',
    targetBackend: 'hybrid',
    requiresVerifiedSpellId: true,
    counterplayHint: 'Move out of hazard footprints and reposition the boss to preserve floor space.',
    avoidWarning: 'Avoid permanent puddles that fill the entire arena before the enrage timer.',
  },
  'positional-mechanic': {
    id: 'positional-mechanic',
    name: 'Positional Mechanic',
    targetBackend: 'creature-ai',
    requiresVerifiedSpellId: false,
    counterplayHint: 'Use facing, line-of-sight, knockback awareness, or spread/stack geometry.',
    avoidWarning: 'Avoid invisible line-of-sight or cliff hazards without clear arena landmarks.',
  },
  'environmental-interaction': {
    id: 'environmental-interaction',
    name: 'Environmental Interaction',
    targetBackend: 'gameobject-script',
    requiresVerifiedSpellId: false,
    counterplayHint: 'Interact with arena props, levers, shields, or cover at the right moment.',
    avoidWarning: 'Avoid non-resetting arena objects that permanently break subsequent pulls.',
  },
  enrage: {
    id: 'enrage',
    name: 'Enrage / Soft Enrage',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: true,
    counterplayHint: 'Maintain sustained DPS and execute cleanly before the hard/soft enrage.',
    avoidWarning: 'Avoid tuning the enrage timer tighter than the intended gear floor can clear.',
  },
  'phase-transition': {
    id: 'phase-transition',
    name: 'Phase Transition',
    targetBackend: 'script-hook',
    requiresVerifiedSpellId: false,
    counterplayHint: 'Reset positions, clear lingering adds/hazards, and prepare for new rules.',
    avoidWarning: 'Avoid leaving bosses invulnerable or untargetable indefinitely on edge cases.',
  },
  'encounter-dialogue': {
    id: 'encounter-dialogue',
    name: 'Encounter Dialogue',
    targetBackend: 'eventai',
    requiresVerifiedSpellId: false,
    counterplayHint: 'Use emote/yell cues to reinforce phase shifts and telegraph major mechanics.',
    avoidWarning: 'Avoid long unskippable RP intros that slow down wipe recovery.',
  },
};

export interface BossArenaSpec {
  readonly name: string;
  readonly shape: 'circular' | 'rectangular' | 'multi-tier' | 'corridor' | 'custom';
  readonly radiusOrSizeYards: string;
  readonly hazards?: readonly string[];
  readonly coverOrLineOfSight?: readonly string[];
}

export interface BossPartySpec {
  readonly size: number;
  readonly minLevel: number;
  readonly maxLevel: number;
  readonly roles: readonly ('tank' | 'healer' | 'dps' | 'ranged-dps' | 'melee-dps')[];
}

export interface BossMechanicInput {
  readonly primitiveId: BossMechanicPrimitiveId;
  readonly label: string;
  readonly trigger: string;
  readonly spellId?: number | null;
  readonly spellVerified?: boolean;
  readonly addEntryId?: number | null;
  readonly gameObjectEntryId?: number | null;
  readonly notes?: string;
}

export interface BossDesignSheetInput {
  readonly bossId: string;
  readonly name: string;
  readonly arena: BossArenaSpec;
  readonly intendedParty: BossPartySpec;
  readonly mechanics: readonly BossMechanicInput[];
  readonly resetBehavior?: readonly string[];
  readonly customDependencies?: readonly string[];
}

export interface BossTimelineEntry {
  readonly step: number;
  readonly primitiveId: BossMechanicPrimitiveId;
  readonly primitiveName: string;
  readonly label: string;
  readonly trigger: string;
  readonly targetBackend: BossMechanicBackend;
  readonly spellIdStatus: 'verified' | 'unverified' | 'missing' | 'not-required';
  readonly spellId: number | null;
  readonly notes: string | null;
}

export interface BossCounterplayEntry {
  readonly label: string;
  readonly primitiveId: BossMechanicPrimitiveId;
  readonly counterplayHint: string;
  readonly avoidWarning: string;
}

export interface BossDesignSheet {
  readonly bossId: string;
  readonly name: string;
  readonly arena: BossArenaSpec;
  readonly intendedParty: BossPartySpec;
  readonly timeline: readonly BossTimelineEntry[];
  readonly counterplay: readonly BossCounterplayEntry[];
  readonly dependencies: readonly string[];
  readonly resetBehavior: readonly string[];
  readonly testScenarios: readonly string[];
  readonly warnings: readonly string[];
}

const DEFAULT_RESET_BEHAVIOR: readonly string[] = [
  'Return boss to spawn coordinates with full health and cleared threat table on wipe or evade.',
  'Despawn all summoned adds and clear active temporary hazards/auras.',
  'Reset any interactive arena gameobjects and encounter phase flags.',
];

/**
 * Generates a structured BossDesignSheet from a high-level boss specification.
 * Flags missing or unverified spell IDs explicitly without fabricating IDs.
 */
export function generateBossDesignSheet(input: BossDesignSheetInput): BossDesignSheet {
  const timeline: BossTimelineEntry[] = [];
  const counterplay: BossCounterplayEntry[] = [];
  const dependencySet = new Set<string>(input.customDependencies ?? []);
  const warnings: string[] = [];

  input.mechanics.forEach((mechanic, index) => {
    const primitive = BOSS_MECHANIC_PRIMITIVES[mechanic.primitiveId];
    const hasSpellId = typeof mechanic.spellId === 'number' && Number.isInteger(mechanic.spellId) && mechanic.spellId > 0;
    const isVerified = mechanic.spellVerified === true;

    let spellIdStatus: BossTimelineEntry['spellIdStatus'];
    if (!primitive.requiresVerifiedSpellId && !hasSpellId) {
      spellIdStatus = 'not-required';
    } else if (!hasSpellId) {
      spellIdStatus = 'missing';
      warnings.push(
        `Mechanic "${mechanic.label}" (${primitive.id}) requires a verified spell ID, but none was provided. Do not fabricate an ID; verify against target client/server DBC.`,
      );
    } else if (!isVerified) {
      spellIdStatus = 'unverified';
      warnings.push(
        `Mechanic "${mechanic.label}" (${primitive.id}) references unverified spell ID ${mechanic.spellId}. Confirm existence and behavior in DBC/core before SQL export.`,
      );
    } else {
      spellIdStatus = 'verified';
    }

    timeline.push({
      step: index + 1,
      primitiveId: primitive.id,
      primitiveName: primitive.name,
      label: mechanic.label,
      trigger: mechanic.trigger,
      targetBackend: primitive.targetBackend,
      spellIdStatus,
      spellId: hasSpellId ? (mechanic.spellId ?? null) : null,
      notes: mechanic.notes ?? null,
    });

    counterplay.push({
      label: mechanic.label,
      primitiveId: primitive.id,
      counterplayHint: primitive.counterplayHint,
      avoidWarning: primitive.avoidWarning,
    });

    dependencySet.add(`backend:${primitive.targetBackend}`);
    if (typeof mechanic.addEntryId === 'number' && Number.isInteger(mechanic.addEntryId) && mechanic.addEntryId > 0) {
      dependencySet.add(`creature_template:${mechanic.addEntryId}`);
    }
    if (
      typeof mechanic.gameObjectEntryId === 'number' &&
      Number.isInteger(mechanic.gameObjectEntryId) &&
      mechanic.gameObjectEntryId > 0
    ) {
      dependencySet.add(`gameobject_template:${mechanic.gameObjectEntryId}`);
    }
    if (hasSpellId) {
      dependencySet.add(`spell:${mechanic.spellId}${isVerified ? '' : ' (unverified)'}`);
    }
  });

  if (input.mechanics.length === 0) {
    warnings.push('Boss specification defines no mechanics yet.');
  }

  const hasEnrage = input.mechanics.some((m) => m.primitiveId === 'enrage');
  if (!hasEnrage) {
    warnings.push('No enrage/soft-enrage mechanic defined; confirm whether indefinite stalling is intended.');
  }

  const resetBehavior =
    input.resetBehavior && input.resetBehavior.length > 0
      ? [...input.resetBehavior]
      : [...DEFAULT_RESET_BEHAVIOR];

  const testScenarios: string[] = [
    `Pull-to-kill smoke test for ${input.intendedParty.size}-player party (levels ${input.intendedParty.minLevel}-${input.intendedParty.maxLevel}).`,
    'Wipe and evade reset test confirming full HP, threat clear, add despawn, and arena object reset.',
  ];

  for (const entry of timeline) {
    testScenarios.push(
      `Step ${entry.step} (${entry.primitiveId}): verify "${entry.label}" fires on trigger "${entry.trigger}".`,
    );
  }

  return {
    bossId: input.bossId,
    name: input.name,
    arena: input.arena,
    intendedParty: input.intendedParty,
    timeline,
    counterplay,
    dependencies: [...dependencySet].sort(),
    resetBehavior,
    testScenarios,
    warnings,
  };
}
