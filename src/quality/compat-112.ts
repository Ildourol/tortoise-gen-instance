/**
 * Clean-room Vanilla 1.12.1 compatibility linter and C1-C16 world-pack referential integrity auditor.
 *
 * Design references (clean-room TypeScript reimplementation, no upstream code copied):
 * - noggit-cinder (f0cbf27): Compat112Check.hpp
 * - MangosSuperUI (c04f490): WorldPackAudit.cs (C1-C16)
 */

const VANILLA_SPAWN_GUID_MAX = 0x00ff_ffff;
const VANILLA_U16_MAX = 65535;
const MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP = 0x8000;

/** LiquidType.dbc IDs supported in Vanilla 1.12.1 (plus 0-based MCLQ kind indices). */
const SUPPORTED_VANILLA_LIQUID_IDS = new Set<number>([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
]);

export type CompatSeverity = "error" | "warning";

export interface Vanilla112CompatFinding {
  readonly code:
    | "COMPAT_MISSING_MODEL"
    | "COMPAT_HIGH_RES_HOLES"
    | "COMPAT_UNKNOWN_AREA_ID"
    | "COMPAT_UNSUPPORTED_LIQUID"
    | "COMPAT_MODF_0X3E_NONZERO"
    | "COMPAT_MCAL_MISSING_0X8000"
    | "COMPAT_EMPTY_MCRF_REFS";
  readonly severity: CompatSeverity;
  readonly target: string;
  readonly message: string;
}

export interface Vanilla112ChunkSample {
  readonly index: number;
  readonly areaId?: number | undefined;
  readonly holesMode?: "low-res" | "high-res" | undefined;
  readonly hasHighResHoles?: boolean | undefined;
  readonly mcnkFlags?: number | undefined;
  readonly hasPackedMcal?: boolean | undefined;
  readonly liquidIds?: readonly number[] | undefined;
}

export interface Vanilla112ModfSample {
  readonly uniqueId: number;
  readonly unused0x3E?: number | undefined;
  readonly scale0x3E?: number | undefined;
}

export interface Vanilla112CompatBundle {
  readonly referencedModels?: readonly string[] | undefined;
  readonly availableModels?: readonly string[] | undefined;
  readonly knownAreaIds?: readonly number[] | undefined;
  readonly chunks?: readonly Vanilla112ChunkSample[] | undefined;
  readonly modfEntries?: readonly Vanilla112ModfSample[] | undefined;
  readonly liquidIds?: readonly number[] | undefined;
  readonly hasMh2o?: boolean | undefined;
  /** Optional total MDDF doodad count placed in the ADT (paired with totalMcrfDoodadRefs). */
  readonly mddfCount?: number | undefined;
  /** Optional total MODF WMO count placed in the ADT (paired with totalMcrfWmoRefs). */
  readonly modfCount?: number | undefined;
  /** Optional sum of MCNK.nDoodadRefs (offset 0x10) across all chunks. */
  readonly totalMcrfDoodadRefs?: number | undefined;
  /** Optional sum of MCNK.nMapObjRefs (offset 0x38) across all chunks. */
  readonly totalMcrfWmoRefs?: number | undefined;
}

export interface Vanilla112CompatReport {
  readonly ok: boolean;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly findings: readonly Vanilla112CompatFinding[];
}

function normalizePath(raw: string): string {
  return raw.replace(/\\/g, "/").trim().toLowerCase();
}

/**
 * Unified Vanilla 1.12.1 compatibility linter covering missing models, high-res holes,
 * unknown area IDs, unsupported liquid types / MH2O, MODF 0x3E !== 0, and packed MCAL missing 0x8000.
 */
export function checkVanilla112Compat(bundle: Vanilla112CompatBundle): Vanilla112CompatReport {
  const findings: Vanilla112CompatFinding[] = [];

  if (bundle.availableModels !== undefined) {
    const avail = new Set(bundle.availableModels.map(normalizePath));
    for (const model of bundle.referencedModels ?? []) {
      const norm = normalizePath(model);
      if (!avail.has(norm)) {
        findings.push({
          code: "COMPAT_MISSING_MODEL",
          severity: "error",
          target: model,
          message: `Referenced model "${model}" is missing from available assets.`,
        });
      }
    }
  }

  if (bundle.hasMh2o === true) {
    findings.push({
      code: "COMPAT_UNSUPPORTED_LIQUID",
      severity: "error",
      target: "MH2O",
      message: "MH2O liquid chunk is unsupported in Vanilla 1.12.1; use MCLQ.",
    });
  }

  if (
    (bundle.mddfCount ?? 0) > 0 &&
    bundle.totalMcrfDoodadRefs !== undefined &&
    bundle.totalMcrfDoodadRefs === 0
  ) {
    findings.push({
      code: "COMPAT_EMPTY_MCRF_REFS",
      severity: "error",
      target: "MCRF:MDDF",
      message: `ADT places ${bundle.mddfCount} MDDF doodads but MCNK.nDoodadRefs (0x10) sums to 0; WoW 1.12.1 will not render them.`,
    });
  }

  if (
    (bundle.modfCount ?? 0) > 0 &&
    bundle.totalMcrfWmoRefs !== undefined &&
    bundle.totalMcrfWmoRefs === 0
  ) {
    findings.push({
      code: "COMPAT_EMPTY_MCRF_REFS",
      severity: "error",
      target: "MCRF:MODF",
      message: `ADT places ${bundle.modfCount} MODF WMOs but MCNK.nMapObjRefs (0x38) sums to 0; WoW 1.12.1 will not render them.`,
    });
  }

  for (const liqId of bundle.liquidIds ?? []) {
    if (!SUPPORTED_VANILLA_LIQUID_IDS.has(liqId)) {
      findings.push({
        code: "COMPAT_UNSUPPORTED_LIQUID",
        severity: "error",
        target: `liquid:${liqId}`,
        message: `Liquid ID ${liqId} is not supported in Vanilla 1.12.1.`,
      });
    }
  }

  const knownAreas =
    bundle.knownAreaIds !== undefined ? new Set<number>(bundle.knownAreaIds) : undefined;

  for (const chunk of bundle.chunks ?? []) {
    const target = `MCNK:${chunk.index}`;

    if (chunk.holesMode === "high-res" || chunk.hasHighResHoles === true) {
      findings.push({
        code: "COMPAT_HIGH_RES_HOLES",
        severity: "error",
        target,
        message: `${target} uses high-resolution holes, which are unsupported in Vanilla 1.12.1.`,
      });
    }

    if (
      knownAreas !== undefined &&
      chunk.areaId !== undefined &&
      chunk.areaId !== 0 &&
      !knownAreas.has(chunk.areaId)
    ) {
      findings.push({
        code: "COMPAT_UNKNOWN_AREA_ID",
        severity: "warning",
        target,
        message: `${target} references unknown areaId ${chunk.areaId}.`,
      });
    }

    if (
      chunk.hasPackedMcal === true &&
      ((chunk.mcnkFlags ?? 0) & MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP) === 0
    ) {
      findings.push({
        code: "COMPAT_MCAL_MISSING_0X8000",
        severity: "warning",
        target,
        message: `${target} has packed 2048-byte MCAL without MCNK_FLAG_DO_NOT_FIX_ALPHA_MAP (0x8000).`,
      });
    }

    for (const liqId of chunk.liquidIds ?? []) {
      if (!SUPPORTED_VANILLA_LIQUID_IDS.has(liqId)) {
        findings.push({
          code: "COMPAT_UNSUPPORTED_LIQUID",
          severity: "error",
          target,
          message: `${target} references unsupported Vanilla liquid ID ${liqId}.`,
        });
      }
    }
  }

  for (const modf of bundle.modfEntries ?? []) {
    const val = modf.unused0x3E ?? modf.scale0x3E ?? 0;
    if (val !== 0) {
      findings.push({
        code: "COMPAT_MODF_0X3E_NONZERO",
        severity: "error",
        target: `MODF:${modf.uniqueId}`,
        message: `MODF entry ${modf.uniqueId} has non-zero field at offset 0x3E (${val}); Vanilla 1.12.1 requires 0.`,
      });
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const f of findings) {
    if (f.severity === "error") errorCount++;
    else warningCount++;
  }

  return {
    ok: errorCount === 0,
    errorCount,
    warningCount,
    findings,
  };
}

// ---------------------------------------------------------------------------
// World-pack C1-C16 cross-table referential integrity audit
// ---------------------------------------------------------------------------

export type WorldPackCheckId =
  | "C1"
  | "C2"
  | "C3"
  | "C4"
  | "C5"
  | "C6"
  | "C7"
  | "C8"
  | "C9"
  | "C10"
  | "C11"
  | "C12"
  | "C13"
  | "C14"
  | "C15"
  | "C16";

export interface WorldPackCreatureTemplate {
  readonly entry: number;
  readonly lootId?: number | undefined;
  readonly gossipMenuId?: number | undefined;
  readonly spellIds?: readonly number[] | undefined;
}

export interface WorldPackCreatureSpawn {
  readonly guid: number;
  readonly entry: number;
  readonly mapId?: number | undefined;
  readonly areaId?: number | undefined;
}

export interface WorldPackGossipMenu {
  readonly entry: number;
}

export interface WorldPackGossipMenuOption {
  readonly menuId: number;
  readonly id: number;
  readonly actionMenuId?: number | undefined;
}

export interface WorldPackLootEntry {
  readonly lootId: number;
  readonly itemId: number;
  readonly chance: number;
}

export interface WorldPackQuestTemplate {
  readonly entry: number;
  readonly itemIds?: readonly number[] | undefined;
}

export interface WorldPackQuestRelation {
  readonly creatureEntry: number;
  readonly questId: number;
}

export interface WorldPackEventAiScript {
  readonly id: number;
  readonly creatureId: number;
  readonly textIds?: readonly number[] | undefined;
  readonly castSpellIds?: readonly number[] | undefined;
}

export interface WorldPackBundle {
  readonly creatureTemplates?: readonly WorldPackCreatureTemplate[] | undefined;
  readonly creatureSpawns?: readonly WorldPackCreatureSpawn[] | undefined;
  readonly gossipMenus?: readonly WorldPackGossipMenu[] | undefined;
  readonly gossipMenuOptions?: readonly WorldPackGossipMenuOption[] | undefined;
  readonly lootTemplates?: readonly WorldPackLootEntry[] | undefined;
  readonly questTemplates?: readonly WorldPackQuestTemplate[] | undefined;
  readonly questRelations?: readonly WorldPackQuestRelation[] | undefined;
  readonly eventAiScripts?: readonly WorldPackEventAiScript[] | undefined;
  readonly eventAiTextIds?: readonly number[] | undefined;
  readonly knownMapIds?: readonly number[] | undefined;
  readonly knownAreaIds?: readonly number[] | undefined;
  readonly knownItemIds?: readonly number[] | undefined;
  readonly knownSpellIds?: readonly number[] | undefined;
}

export interface WorldPackAuditFinding {
  readonly checkId: WorldPackCheckId;
  readonly severity: CompatSeverity;
  readonly target: string;
  readonly message: string;
}

export interface WorldPackCheckSummary {
  readonly checkId: WorldPackCheckId;
  readonly ok: boolean;
  readonly findingCount: number;
}

export interface WorldPackAuditReport {
  readonly ok: boolean;
  readonly checks: readonly WorldPackCheckSummary[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly findings: readonly WorldPackAuditFinding[];
}

const ALL_CHECK_IDS: readonly WorldPackCheckId[] = [
  "C1",
  "C2",
  "C3",
  "C4",
  "C5",
  "C6",
  "C7",
  "C8",
  "C9",
  "C10",
  "C11",
  "C12",
  "C13",
  "C14",
  "C15",
  "C16",
];

/**
 * Runs C1-C16 cross-table referential integrity checks across creature templates, spawns,
 * gossip menus/options, loot templates, quests, EventAI texts/scripts, map/area IDs, and spell IDs.
 */
export function auditWorldPackContent(bundle: WorldPackBundle): WorldPackAuditReport {
  const findings: WorldPackAuditFinding[] = [];

  const creatureEntries = new Set<number>();
  for (const ct of bundle.creatureTemplates ?? []) {
    creatureEntries.add(ct.entry);
  }

  const gossipMenus = new Set<number>();
  for (const gm of bundle.gossipMenus ?? []) {
    gossipMenus.add(gm.entry);
  }

  const lootIds = new Set<number>();
  for (const le of bundle.lootTemplates ?? []) {
    lootIds.add(le.lootId);
  }

  const questEntries = new Set<number>();
  const duplicateQuestEntries = new Set<number>();
  for (const qt of bundle.questTemplates ?? []) {
    if (questEntries.has(qt.entry)) {
      duplicateQuestEntries.add(qt.entry);
    }
    questEntries.add(qt.entry);
  }

  const textIds = new Set<number>(bundle.eventAiTextIds ?? []);
  const knownMaps =
    bundle.knownMapIds !== undefined ? new Set<number>(bundle.knownMapIds) : undefined;
  const knownAreas =
    bundle.knownAreaIds !== undefined ? new Set<number>(bundle.knownAreaIds) : undefined;
  const knownItems =
    bundle.knownItemIds !== undefined ? new Set<number>(bundle.knownItemIds) : undefined;
  const knownSpells =
    bundle.knownSpellIds !== undefined ? new Set<number>(bundle.knownSpellIds) : undefined;

  // C1: Spawns reference existing creature_template
  // C2: Spawn GUIDs unique and within 24-bit Vanilla range
  // C14: Spawn mapId in knownMapIds
  // C15: Spawn areaId in knownAreaIds
  const seenGuids = new Set<number>();
  for (const spawn of bundle.creatureSpawns ?? []) {
    if (!creatureEntries.has(spawn.entry)) {
      findings.push({
        checkId: "C1",
        severity: "error",
        target: `spawn:${spawn.guid}`,
        message: `Creature spawn ${spawn.guid} references missing creature_template ${spawn.entry}.`,
      });
    }

    if (
      !Number.isInteger(spawn.guid) ||
      spawn.guid < 1 ||
      spawn.guid > VANILLA_SPAWN_GUID_MAX
    ) {
      findings.push({
        checkId: "C2",
        severity: "error",
        target: `spawn:${spawn.guid}`,
        message: `Creature spawn GUID ${spawn.guid} is outside 24-bit range [1, ${VANILLA_SPAWN_GUID_MAX}].`,
      });
    } else if (seenGuids.has(spawn.guid)) {
      findings.push({
        checkId: "C2",
        severity: "error",
        target: `spawn:${spawn.guid}`,
        message: `Duplicate creature spawn GUID ${spawn.guid}.`,
      });
    } else {
      seenGuids.add(spawn.guid);
    }

    if (knownMaps !== undefined && spawn.mapId !== undefined && !knownMaps.has(spawn.mapId)) {
      findings.push({
        checkId: "C14",
        severity: "error",
        target: `spawn:${spawn.guid}`,
        message: `Creature spawn ${spawn.guid} references unknown mapId ${spawn.mapId}.`,
      });
    }

    if (
      knownAreas !== undefined &&
      spawn.areaId !== undefined &&
      spawn.areaId !== 0 &&
      !knownAreas.has(spawn.areaId)
    ) {
      findings.push({
        checkId: "C15",
        severity: "warning",
        target: `spawn:${spawn.guid}`,
        message: `Creature spawn ${spawn.guid} references unknown areaId ${spawn.areaId}.`,
      });
    }
  }

  // C3: creature_template lootId exists
  // C4: creature_template gossipMenuId exists and <= 65535
  // C16: creature_template spellIds <= 65535 (and in knownSpells if provided)
  for (const ct of bundle.creatureTemplates ?? []) {
    if (ct.lootId !== undefined && ct.lootId !== 0 && !lootIds.has(ct.lootId)) {
      findings.push({
        checkId: "C3",
        severity: "error",
        target: `creature_template:${ct.entry}`,
        message: `Creature template ${ct.entry} references missing loot_template ${ct.lootId}.`,
      });
    }

    if (ct.gossipMenuId !== undefined && ct.gossipMenuId !== 0) {
      if (ct.gossipMenuId < 0 || ct.gossipMenuId > VANILLA_U16_MAX) {
        findings.push({
          checkId: "C4",
          severity: "error",
          target: `creature_template:${ct.entry}`,
          message: `Creature template ${ct.entry} gossipMenuId ${ct.gossipMenuId} exceeds u16 ceiling ${VANILLA_U16_MAX}.`,
        });
      } else if (!gossipMenus.has(ct.gossipMenuId)) {
        findings.push({
          checkId: "C4",
          severity: "error",
          target: `creature_template:${ct.entry}`,
          message: `Creature template ${ct.entry} references missing gossip_menu ${ct.gossipMenuId}.`,
        });
      }
    }

    for (const spellId of ct.spellIds ?? []) {
      if (spellId === 0) continue;
      if (!Number.isInteger(spellId) || spellId < 1 || spellId > VANILLA_U16_MAX) {
        findings.push({
          checkId: "C16",
          severity: "error",
          target: `creature_template:${ct.entry}`,
          message: `Creature template ${ct.entry} spellId ${spellId} exceeds Vanilla u16 ceiling ${VANILLA_U16_MAX}.`,
        });
      } else if (knownSpells !== undefined && !knownSpells.has(spellId)) {
        findings.push({
          checkId: "C16",
          severity: "error",
          target: `creature_template:${ct.entry}`,
          message: `Creature template ${ct.entry} references unknown spellId ${spellId}.`,
        });
      }
    }
  }

  // C5: gossip_menu_option references existing gossip_menu
  // C6: gossip_menu_option actionMenuId (if non-zero) references existing gossip_menu
  for (const opt of bundle.gossipMenuOptions ?? []) {
    if (!gossipMenus.has(opt.menuId)) {
      findings.push({
        checkId: "C5",
        severity: "error",
        target: `gossip_menu_option:${opt.menuId}:${opt.id}`,
        message: `Gossip option (${opt.menuId}, ${opt.id}) references missing gossip_menu ${opt.menuId}.`,
      });
    }
    if (
      opt.actionMenuId !== undefined &&
      opt.actionMenuId !== 0 &&
      !gossipMenus.has(opt.actionMenuId)
    ) {
      findings.push({
        checkId: "C6",
        severity: "error",
        target: `gossip_menu_option:${opt.menuId}:${opt.id}`,
        message: `Gossip option (${opt.menuId}, ${opt.id}) references missing action gossip_menu ${opt.actionMenuId}.`,
      });
    }
  }

  // C7: loot_template valid itemId and chance in (0, 100]
  for (const le of bundle.lootTemplates ?? []) {
    if (!Number.isInteger(le.itemId) || le.itemId <= 0) {
      findings.push({
        checkId: "C7",
        severity: "error",
        target: `loot:${le.lootId}:${le.itemId}`,
        message: `Loot entry in table ${le.lootId} has invalid itemId ${le.itemId}.`,
      });
    } else if (knownItems !== undefined && !knownItems.has(le.itemId)) {
      findings.push({
        checkId: "C7",
        severity: "error",
        target: `loot:${le.lootId}:${le.itemId}`,
        message: `Loot entry in table ${le.lootId} references unknown itemId ${le.itemId}.`,
      });
    }
    if (!Number.isFinite(le.chance) || le.chance <= 0 || le.chance > 100) {
      findings.push({
        checkId: "C7",
        severity: "error",
        target: `loot:${le.lootId}:${le.itemId}`,
        message: `Loot entry (${le.lootId}, ${le.itemId}) has invalid chance ${le.chance}; expected (0, 100].`,
      });
    }
  }

  // C8: quest_template unique positive IDs
  // C10: quest itemIds in knownItems (when provided)
  for (const qt of bundle.questTemplates ?? []) {
    if (!Number.isInteger(qt.entry) || qt.entry <= 0) {
      findings.push({
        checkId: "C8",
        severity: "error",
        target: `quest_template:${qt.entry}`,
        message: `Quest template has invalid non-positive entry ${qt.entry}.`,
      });
    } else if (duplicateQuestEntries.has(qt.entry)) {
      findings.push({
        checkId: "C8",
        severity: "error",
        target: `quest_template:${qt.entry}`,
        message: `Duplicate quest_template entry ${qt.entry}.`,
      });
    }

    if (knownItems !== undefined) {
      for (const itemId of qt.itemIds ?? []) {
        if (!knownItems.has(itemId)) {
          findings.push({
            checkId: "C10",
            severity: "error",
            target: `quest_template:${qt.entry}`,
            message: `Quest template ${qt.entry} references unknown itemId ${itemId}.`,
          });
        }
      }
    }
  }

  // C9: quest relations reference existing creature and quest
  for (const rel of bundle.questRelations ?? []) {
    if (!creatureEntries.has(rel.creatureEntry)) {
      findings.push({
        checkId: "C9",
        severity: "error",
        target: `quest_relation:${rel.creatureEntry}:${rel.questId}`,
        message: `Quest relation references missing creature_template ${rel.creatureEntry}.`,
      });
    }
    if (!questEntries.has(rel.questId)) {
      findings.push({
        checkId: "C9",
        severity: "error",
        target: `quest_relation:${rel.creatureEntry}:${rel.questId}`,
        message: `Quest relation references missing quest_template ${rel.questId}.`,
      });
    }
  }

  // C11: EventAI script references existing creature_template
  // C12: EventAI text references exist
  // C13: EventAI castSpellIds valid u16 and in knownSpells (if provided)
  for (const script of bundle.eventAiScripts ?? []) {
    if (!creatureEntries.has(script.creatureId)) {
      findings.push({
        checkId: "C11",
        severity: "error",
        target: `eventai:${script.id}`,
        message: `EventAI script ${script.id} references missing creature_template ${script.creatureId}.`,
      });
    }

    for (const tid of script.textIds ?? []) {
      if (!textIds.has(tid)) {
        findings.push({
          checkId: "C12",
          severity: "error",
          target: `eventai:${script.id}`,
          message: `EventAI script ${script.id} references missing text ID ${tid}.`,
        });
      }
    }

    for (const spellId of script.castSpellIds ?? []) {
      if (!Number.isInteger(spellId) || spellId < 1 || spellId > VANILLA_U16_MAX) {
        findings.push({
          checkId: "C13",
          severity: "error",
          target: `eventai:${script.id}`,
          message: `EventAI script ${script.id} castSpellId ${spellId} exceeds Vanilla u16 ceiling ${VANILLA_U16_MAX}.`,
        });
      } else if (knownSpells !== undefined && !knownSpells.has(spellId)) {
        findings.push({
          checkId: "C13",
          severity: "error",
          target: `eventai:${script.id}`,
          message: `EventAI script ${script.id} references unknown spellId ${spellId}.`,
        });
      }
    }
  }

  const countByCheck = new Map<WorldPackCheckId, number>();
  let errorCount = 0;
  let warningCount = 0;
  for (const f of findings) {
    countByCheck.set(f.checkId, (countByCheck.get(f.checkId) ?? 0) + 1);
    if (f.severity === "error") errorCount++;
    else warningCount++;
  }

  const checks: WorldPackCheckSummary[] = ALL_CHECK_IDS.map((checkId) => {
    const count = countByCheck.get(checkId) ?? 0;
    return {
      checkId,
      ok: !findings.some((f) => f.checkId === checkId && f.severity === "error"),
      findingCount: count,
    };
  });

  return {
    ok: errorCount === 0,
    checks,
    errorCount,
    warningCount,
    findings,
  };
}

export interface DungeonWallCollisionEvidence {
  /** Rays crossing sections of the intended solid perimeter. */
  readonly perimeterProbeCount: number;
  readonly blockedPerimeterProbeCount: number;
  /** Rays crossing the intended openings. */
  readonly gateProbeCount: number;
  readonly clearGateProbeCount: number;
}

export interface DungeonCompletenessInput {
  readonly mddfCount: number;
  readonly modfCount: number;
  readonly totalMcrfDoodadRefs: number;
  readonly totalMcrfWmoRefs: number;
  readonly wallCount?: number | undefined;
  /** Supply collision readback for the final extracted geometry. */
  readonly wallCollision?: DungeonWallCollisionEvidence | undefined;
  readonly holesCount: number;
  readonly missingAssetCount: number;
  readonly minDoodads?: number | undefined;
  readonly minWmos?: number | undefined;
  readonly minWalls?: number | undefined;
  readonly hasUnboundedMcal?: boolean | undefined;
  readonly playtestWalkVerified?: boolean | undefined;
  readonly playtestFallingDetected?: boolean | undefined;
}

export interface DungeonCompletenessFinding {
  readonly code:
    | "DUNGEON_MISSING_ASSETS"
    | "DUNGEON_TERRAIN_HOLES"
    | "DUNGEON_EMPTY_MCRF"
    | "DUNGEON_SPARSE_DOODADS"
    | "DUNGEON_SPARSE_WMOS"
    | "DUNGEON_SPARSE_WALLS"
    | "DUNGEON_WALL_COLLISION_EVIDENCE_INVALID"
    | "DUNGEON_WALL_COLLISION_GAPS"
    | "DUNGEON_GATE_COLLISION_BLOCKED"
    | "DUNGEON_UNBOUNDED_MCAL"
    | "DUNGEON_PLAYTEST_FALLING"
    | "DUNGEON_PLAYTEST_PENDING";
  readonly severity: CompatSeverity;
  readonly message: string;
}

export interface DungeonCompletenessReport {
  readonly ok: boolean;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly findings: readonly DungeonCompletenessFinding[];
}

/**
 * Audits whether a compiled dungeon ADT meets minimum enclosed-dungeon completeness
 * and playtest traversal rules (prevents empty open fields, missing MTEX[0] green terrain,
 * invisible MDDF/MODF objects, accidental 0x3C terrain holes, and falling bugs).
 */
export function auditDungeonCompleteness(
  input: DungeonCompletenessInput,
): DungeonCompletenessReport {
  const minDoodads = input.minDoodads ?? 80;
  const minWmos = input.minWmos ?? 6;
  const minWalls = input.minWalls ?? 16;
  const findings: DungeonCompletenessFinding[] = [];

  if (input.missingAssetCount > 0) {
    findings.push({
      code: "DUNGEON_MISSING_ASSETS",
      severity: "error",
      message: `${input.missingAssetCount} MTEX/MMDX/MWMO paths are missing from verified client MPQs (causes #00FF00 green terrain or invisible objects).`,
    });
  }

  if (input.holesCount > 0) {
    findings.push({
      code: "DUNGEON_TERRAIN_HOLES",
      severity: "error",
      message: `MCNK holes (offset 0x3C) sum to ${input.holesCount}; expected 0 unless explicitly carving (check nMapObjRefs is at 0x38).`,
    });
  }

  if (input.mddfCount > 0 && input.totalMcrfDoodadRefs === 0) {
    findings.push({
      code: "DUNGEON_EMPTY_MCRF",
      severity: "error",
      message: `ADT places ${input.mddfCount} MDDF doodads but MCNK.nDoodadRefs (0x10) sums to 0.`,
    });
  }

  if (input.modfCount > 0 && input.totalMcrfWmoRefs === 0) {
    findings.push({
      code: "DUNGEON_EMPTY_MCRF",
      severity: "error",
      message: `ADT places ${input.modfCount} MODF WMOs but MCNK.nMapObjRefs (0x38) sums to 0.`,
    });
  }

  if (input.mddfCount < minDoodads) {
    findings.push({
      code: "DUNGEON_SPARSE_DOODADS",
      severity: "error",
      message: `Only ${input.mddfCount} MDDF doodads placed (minimum ${minDoodads} for a packed dungeon).`,
    });
  }

  if (input.modfCount < minWmos) {
    findings.push({
      code: "DUNGEON_SPARSE_WMOS",
      severity: "error",
      message: `Only ${input.modfCount} MODF WMOs placed (minimum ${minWmos} for enclosed bastions/bridges/structures).`,
    });
  }

  if (input.wallCount !== undefined && input.wallCount < minWalls) {
    findings.push({
      code: "DUNGEON_SPARSE_WALLS",
      severity: "error",
      message: `Only ${input.wallCount} perimeter wall segments placed (minimum ${minWalls} for an enclosed dungeon).`,
    });
  }

  const wallCollision = input.wallCollision;
  if (wallCollision !== undefined) {
    const { perimeterProbeCount, blockedPerimeterProbeCount, gateProbeCount, clearGateProbeCount } = wallCollision;
    const counts = [perimeterProbeCount, blockedPerimeterProbeCount, gateProbeCount, clearGateProbeCount];
    if (
      !counts.every((count) => Number.isSafeInteger(count) && count >= 0) ||
      perimeterProbeCount === 0 || gateProbeCount === 0 ||
      blockedPerimeterProbeCount > perimeterProbeCount || clearGateProbeCount > gateProbeCount
    ) {
      findings.push({
        code: "DUNGEON_WALL_COLLISION_EVIDENCE_INVALID",
        severity: "error",
        message: "Collision readback must contain nonempty perimeter and gate probes with consistent counts.",
      });
    } else {
      if (blockedPerimeterProbeCount !== perimeterProbeCount) {
        findings.push({
          code: "DUNGEON_WALL_COLLISION_GAPS",
          severity: "error",
          message: `${perimeterProbeCount - blockedPerimeterProbeCount} perimeter collision probes passed through a planned wall.`,
        });
      }
      if (clearGateProbeCount !== gateProbeCount) {
        findings.push({
          code: "DUNGEON_GATE_COLLISION_BLOCKED",
          severity: "error",
          message: `${gateProbeCount - clearGateProbeCount} collision probes hit geometry inside planned gate openings.`,
        });
      }
    }
  }

  if (input.hasUnboundedMcal === true) {
    findings.push({
      code: "DUNGEON_UNBOUNDED_MCAL",
      severity: "error",
      message: "Unbounded or flat-chunk MCAL blend detected; use per-pixel 64x64 smoothstep masks bounded in both X and Y.",
    });
  }

  if (input.playtestFallingDetected === true) {
    findings.push({
      code: "DUNGEON_PLAYTEST_FALLING",
      severity: "error",
      message: "Playtest agent detected falling through terrain or floor seams.",
    });
  }

  if (input.playtestWalkVerified === false) {
    findings.push({
      code: "DUNGEON_PLAYTEST_PENDING",
      severity: "warning",
      message: "Headless playtest agent traversal has not yet been executed against an isolated live realm (requires AUTH-05).",
    });
  }

  const errorCount = findings.filter((f) => f.severity === "error").length;
  const warningCount = findings.length - errorCount;
  return {
    ok: errorCount === 0,
    errorCount,
    warningCount,
    findings,
  };
}
