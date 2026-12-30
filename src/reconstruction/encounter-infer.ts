import { canonical, sha256 } from "../core/hash.ts";

export type EncounterEventKind =
  | "pull"
  | "phase-change"
  | "hp-threshold"
  | "cast"
  | "add-spawn"
  | "interrupt"
  | "dispel"
  | "enrage"
  | "hazard"
  | "door"
  | "yell"
  | "wipe"
  | "reset"
  | "death";

export type SpellValidationStatus =
  | "verified"
  | "equivalent"
  | "custom-approval-required"
  | "unsupported";

export type UncertaintyLevel = "low" | "medium" | "high";

export interface EncounterObservation {
  readonly id: string;
  readonly timestampMs: number;
  readonly kind: EncounterEventKind;
  readonly sourceId: string;
  readonly actor?: string;
  readonly spellId?: number;
  readonly spellName?: string;
  readonly hpPercent?: number;
  readonly phaseLabel?: string;
  readonly addEntry?: number;
  readonly addCount?: number;
  readonly doorId?: string;
  readonly yellText?: string;
  readonly notes?: string;
}

export interface SpellCatalogEntry {
  readonly spellId: number;
  readonly name: string;
  readonly status: SpellValidationStatus;
  readonly equivalentTo?: number;
  readonly note?: string;
}

export interface InferredSpellTiming {
  readonly spellId: number | null;
  readonly spellName: string;
  readonly sampleCount: number;
  readonly intervalsMs: readonly number[];
  readonly minIntervalMs: number | null;
  readonly maxIntervalMs: number | null;
  readonly medianIntervalMs: number | null;
  readonly isApproximate: true;
  readonly uncertainty: UncertaintyLevel;
  readonly alternativeInterpretations: readonly string[];
  readonly validationStatus: SpellValidationStatus;
  readonly validationNote: string;
}

export interface InferredPhase {
  readonly id: string;
  readonly index: number;
  readonly label: string;
  readonly enterHpPercent: number | null;
  readonly enterReason: string;
  readonly spells: readonly InferredSpellTiming[];
  readonly addWaves: readonly {
    readonly addEntry: number | null;
    readonly count: number;
    readonly timestampMs: number;
    readonly sourceId: string;
  }[];
  readonly yells: readonly string[];
  readonly hazards: readonly string[];
  readonly doors: readonly string[];
  readonly interrupts: readonly number[];
  readonly dispels: readonly number[];
}

export interface EncounterFsm {
  readonly schemaVersion: 1;
  readonly fsmId: string;
  readonly encounterName: string;
  readonly bossEntry: number | null;
  readonly pullObserved: boolean;
  readonly wipeObserved: boolean;
  readonly resetObserved: boolean;
  readonly enrageObservedMs: number | null;
  readonly persistenceNotes: readonly string[];
  readonly phases: readonly InferredPhase[];
  readonly transitions: readonly {
    readonly fromPhaseId: string;
    readonly toPhaseId: string;
    readonly trigger: string;
    readonly evidenceIds: readonly string[];
  }[];
  readonly overallUncertainty: UncertaintyLevel;
  readonly timerDisclaimer: string;
}

export interface InferEncounterOptions {
  readonly encounterName: string;
  readonly bossEntry?: number;
  readonly spellCatalog?: readonly SpellCatalogEntry[];
  readonly persistenceNotes?: readonly string[];
}

export interface CppGeneratorOptions {
  readonly className: string;
  readonly scriptName: string;
  readonly sourceRevision?: string;
  readonly targetDialect?: "vmangos-1.12.1" | "turtle-1.18.1";
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

function assessUncertainty(sampleCount: number, intervals: readonly number[]): UncertaintyLevel {
  if (sampleCount < 2 || intervals.length === 0) return "high";
  const min = Math.min(...intervals);
  const max = Math.max(...intervals);
  if (sampleCount >= 4 && max - min <= Math.max(1000, min * 0.2)) return "low";
  return "medium";
}

function validateSpell(
  spellId: number | undefined,
  spellName: string,
  catalogMap: ReadonlyMap<number, SpellCatalogEntry>,
): { readonly status: SpellValidationStatus; readonly note: string } {
  if (spellId === undefined) {
    return {
      status: "custom-approval-required",
      note: `Spell '${spellName}' has no observed numeric ID; do NOT invent a spell ID.`,
    };
  }
  const entry = catalogMap.get(spellId);
  if (entry === undefined) {
    return {
      status: "custom-approval-required",
      note: `Spell ID ${spellId} (${spellName}) is not in the provided target profile catalog.`,
    };
  }
  return {
    status: entry.status,
    note:
      entry.note ??
      (entry.equivalentTo !== undefined
        ? `Catalog marks ${spellId} equivalent to ${entry.equivalentTo}.`
        : `Catalog status: ${entry.status}.`),
  };
}

export function inferEncounterFsm(
  observations: readonly EncounterObservation[],
  options: InferEncounterOptions,
): EncounterFsm {
  const sorted = [...observations].sort((a, b) => {
    if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
    return a.id.localeCompare(b.id);
  });

  const catalogMap = new Map<number, SpellCatalogEntry>(
    (options.spellCatalog ?? []).map((c) => [c.spellId, c]),
  );

  let pullObserved = false;
  let wipeObserved = false;
  let resetObserved = false;
  let enrageObservedMs: number | null = null;
  let pullTimeMs = sorted[0]?.timestampMs ?? 0;

  interface PhaseBucket {
    id: string;
    index: number;
    label: string;
    enterHpPercent: number | null;
    enterReason: string;
    enterEvidenceIds: string[];
    casts: EncounterObservation[];
    addWaves: {
      addEntry: number | null;
      count: number;
      timestampMs: number;
      sourceId: string;
    }[];
    yells: string[];
    hazards: string[];
    doors: string[];
    interrupts: number[];
    dispels: number[];
  }

  const buckets: PhaseBucket[] = [
    {
      id: "phase-1",
      index: 1,
      label: "Phase 1",
      enterHpPercent: 100,
      enterReason: "Encounter pull",
      enterEvidenceIds: [],
      casts: [],
      addWaves: [],
      yells: [],
      hazards: [],
      doors: [],
      interrupts: [],
      dispels: [],
    },
  ];
  let current = buckets[0]!;

  for (const obs of sorted) {
    switch (obs.kind) {
      case "pull":
        pullObserved = true;
        pullTimeMs = obs.timestampMs;
        current.enterEvidenceIds.push(obs.id);
        break;
      case "phase-change":
      case "hp-threshold": {
        const nextIdx = buckets.length + 1;
        const nextLabel = obs.phaseLabel ?? `Phase ${nextIdx}`;
        const nextBucket: PhaseBucket = {
          id: `phase-${nextIdx}`,
          index: nextIdx,
          label: nextLabel,
          enterHpPercent: obs.hpPercent ?? null,
          enterReason:
            obs.hpPercent !== undefined
              ? `HP threshold ${obs.hpPercent}%`
              : obs.notes ?? `Observed ${obs.kind}`,
          enterEvidenceIds: [obs.id],
          casts: [],
          addWaves: [],
          yells: [],
          hazards: [],
          doors: [],
          interrupts: [],
          dispels: [],
        };
        buckets.push(nextBucket);
        current = nextBucket;
        break;
      }
      case "cast":
        current.casts.push(obs);
        break;
      case "add-spawn":
        current.addWaves.push({
          addEntry: obs.addEntry ?? null,
          count: obs.addCount ?? 1,
          timestampMs: obs.timestampMs,
          sourceId: obs.sourceId,
        });
        break;
      case "interrupt":
        if (obs.spellId !== undefined) current.interrupts.push(obs.spellId);
        break;
      case "dispel":
        if (obs.spellId !== undefined) current.dispels.push(obs.spellId);
        break;
      case "enrage":
        enrageObservedMs = Math.max(0, obs.timestampMs - pullTimeMs);
        break;
      case "hazard":
        current.hazards.push(obs.notes ?? obs.spellName ?? "environmental-hazard");
        break;
      case "door":
        current.doors.push(obs.doorId ?? obs.notes ?? "encounter-door");
        break;
      case "yell":
        if (obs.yellText !== undefined) current.yells.push(obs.yellText);
        break;
      case "wipe":
        wipeObserved = true;
        break;
      case "reset":
        resetObserved = true;
        break;
      case "death":
        break;
    }
  }

  const phases: InferredPhase[] = buckets.map((b) => {
    const grouped = new Map<string, EncounterObservation[]>();
    for (const c of b.casts) {
      const key = `${c.spellId ?? "unknown"}:${c.spellName ?? "unnamed"}`;
      const arr = grouped.get(key) ?? [];
      arr.push(c);
      grouped.set(key, arr);
    }

    const spells: InferredSpellTiming[] = [...grouped.values()].map((list) => {
      const first = list[0]!;
      const spellId = first.spellId;
      const spellName = first.spellName ?? (spellId !== undefined ? `spell_${spellId}` : "unknown_spell");
      const intervals: number[] = [];
      for (let i = 1; i < list.length; i++) {
        intervals.push(list[i]!.timestampMs - list[i - 1]!.timestampMs);
      }
      const uncertainty = assessUncertainty(list.length, intervals);
      const validation = validateSpell(spellId, spellName, catalogMap);
      const alternatives: string[] = [
        "Fixed periodic cooldown timer",
        "Event-driven or HP-gated trigger",
      ];
      if (intervals.length > 0 && Math.max(...intervals) - Math.min(...intervals) > 1500) {
        alternatives.push("Randomized cooldown range or player-range dependent cast");
      }
      return {
        spellId: spellId ?? null,
        spellName,
        sampleCount: list.length,
        intervalsMs: intervals,
        minIntervalMs: intervals.length > 0 ? Math.min(...intervals) : null,
        maxIntervalMs: intervals.length > 0 ? Math.max(...intervals) : null,
        medianIntervalMs: median(intervals),
        isApproximate: true,
        uncertainty,
        alternativeInterpretations: alternatives,
        validationStatus: validation.status,
        validationNote: validation.note,
      };
    });

    return {
      id: b.id,
      index: b.index,
      label: b.label,
      enterHpPercent: b.enterHpPercent,
      enterReason: b.enterReason,
      spells,
      addWaves: b.addWaves,
      yells: b.yells,
      hazards: b.hazards,
      doors: b.doors,
      interrupts: [...new Set(b.interrupts)].sort((x, y) => x - y),
      dispels: [...new Set(b.dispels)].sort((x, y) => x - y),
    };
  });

  const transitions = [];
  for (let i = 0; i < buckets.length - 1; i++) {
    transitions.push({
      fromPhaseId: buckets[i]!.id,
      toPhaseId: buckets[i + 1]!.id,
      trigger: buckets[i + 1]!.enterReason,
      evidenceIds: buckets[i + 1]!.enterEvidenceIds,
    });
  }

  const allSpellUncertainties = phases.flatMap((p) => p.spells.map((s) => s.uncertainty));
  const overallUncertainty: UncertaintyLevel = allSpellUncertainties.includes("high")
    ? "high"
    : allSpellUncertainties.includes("medium")
      ? "medium"
      : allSpellUncertainties.length === 0
        ? "high"
        : "low";

  const fsmId = `fsm-${sha256(
    canonical([
      options.encounterName,
      options.bossEntry ?? null,
      sorted.map((o) => o.id),
    ]),
  ).slice(0, 12)}`;

  return {
    schemaVersion: 1,
    fsmId,
    encounterName: options.encounterName,
    bossEntry: options.bossEntry ?? null,
    pullObserved,
    wipeObserved,
    resetObserved,
    enrageObservedMs,
    persistenceNotes: options.persistenceNotes ?? [],
    phases,
    transitions,
    overallUncertainty,
    timerDisclaimer:
      "Repeated cast observations indicate approximate intervals only and never prove an exact server-side timer.",
  };
}

function sanitizeCppIdent(name: string): string {
  const cleaned = name.replaceAll(/[^A-Za-z0-9_]/g, "_");
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function sanitizeCppBlockComment(value: string): string {
  return value.replaceAll("\0", "").replaceAll("*/", "* /");
}

function sanitizeCppLineComment(value: string): string {
  return value.replaceAll("\0", "").replaceAll(/[\r\n]+/g, " ");
}

export function generateVmangosBossAiCpp(
  fsm: EncounterFsm,
  options: CppGeneratorOptions,
): string {
  const cls = sanitizeCppIdent(options.className);
  const dialect = options.targetDialect ?? "vmangos-1.12.1";
  const rev = options.sourceRevision ?? "unpinned-local";

  const phaseEnumEntries = fsm.phases.map((p) => `    PHASE_${p.index} = ${p.index},`).join("\n");
  const timerDecls: string[] = [];
  const timerResets: string[] = [];
  const phaseCases: string[] = [];

  for (const phase of fsm.phases) {
    const phaseLines: string[] = [];
    for (let i = 0; i < phase.spells.length; i++) {
      const sp = phase.spells[i]!;
      const tName = `m_phase${phase.index}Spell${i}Timer`;
      const constName = `SPELL_${sanitizeCppIdent(sp.spellName).toUpperCase()}`;
      const intervalMs = sp.medianIntervalMs ?? 8000;
      timerDecls.push(`    uint32 ${tName};`);
      timerResets.push(`        ${tName} = ${intervalMs}u; // approximate (${sp.validationStatus})`);
      if (sp.spellId !== null && (!Number.isSafeInteger(sp.spellId) || sp.spellId < 0)) {
        throw new Error(
          `Invalid spellId ${String(sp.spellId)} for spell '${sp.spellName}': must be a non-negative safe integer.`,
        );
      }
      const castExpr =
        sp.spellId !== null
          ? `DoCastSpellIfCan(m_creature->GetVictim(), ${sp.spellId}u /* ${constName} */)`
          : `/* TODO: supply approved spell ID for ${sanitizeCppBlockComment(sp.spellName)} */ DoCastSpellIfCan(m_creature->GetVictim(), 0u)`;
      phaseLines.push(`                if (${tName} <= diff)`);
      phaseLines.push(`                {`);
      phaseLines.push(`                    if (${castExpr} == CAST_OK)`);
      phaseLines.push(`                        ${tName} = ${intervalMs}u;`);
      phaseLines.push(`                }`);
      phaseLines.push(`                else ${tName} -= diff;`);
    }
    phaseCases.push(
      `            case PHASE_${phase.index}:\n${phaseLines.length > 0 ? phaseLines.join("\n") : "                break;"}\n                break;`,
    );
  }

  const transitionChecks: string[] = [];
  for (let i = 1; i < fsm.phases.length; i++) {
    const p = fsm.phases[i]!;
    if (p.enterHpPercent !== null) {
      transitionChecks.push(
        `        if (m_phase < PHASE_${p.index} && m_creature->GetHealthPercent() <= ${p.enterHpPercent}.0f && !m_phaseEntered[${p.index}])\n` +
          `        {\n` +
          `            m_phaseEntered[${p.index}] = true;\n` +
          `            m_phase = PHASE_${p.index};\n` +
          `            OnEnterPhase(${p.index});\n` +
          `        }`,
      );
    }
  }

  const enrageMs = fsm.enrageObservedMs ?? 0;

  return `/*
 * PROVENANCE HEADER (AUTO-GENERATED SCAFFOLD)
 * Encounter: ${sanitizeCppBlockComment(fsm.encounterName)}
 * FSM ID: ${fsm.fsmId}
 * Target Dialect: ${sanitizeCppBlockComment(dialect)}
 * Source Revision: ${sanitizeCppBlockComment(rev)}
 * Overall Uncertainty: ${fsm.overallUncertainty}
 * Disclaimer: ${sanitizeCppBlockComment(fsm.timerDisclaimer)}
 * NOTE: Requires human review, verified spell IDs, and owner gate approval before compiling/running.
 */

#include "scriptPCH.h"
#include <array>

struct ${cls} final : public ScriptedAI
{
    enum Phase : uint32
    {
${phaseEnumEntries}
    };

    explicit ${cls}(Creature* pCreature) : ScriptedAI(pCreature)
    {
        Reset();
    }

    uint32 m_phase = PHASE_1;
    uint32 m_enrageTimer = ${enrageMs}u;
    bool m_enraged = false;
    bool m_encounterStarted = false;
    bool m_despawnedAdds = false;
    std::array<bool, ${fsm.phases.length + 1}> m_phaseEntered{};
${timerDecls.join("\n")}

    void Reset() override
    {
        m_phase = PHASE_1;
        m_enrageTimer = ${enrageMs}u;
        m_enraged = false;
        m_encounterStarted = false;
        m_despawnedAdds = false;
        m_phaseEntered.fill(false);
        m_phaseEntered[1] = true;
${timerResets.join("\n")}
        DespawnEncounterAdds();
    }

    void Aggro(Unit* /*pWho*/) override
    {
        if (m_encounterStarted)
            return; // duplicate-event guard
        m_encounterStarted = true;
    }

    void EnterEvadeMode() override
    {
        Reset();
        ScriptedAI::EnterEvadeMode();
    }

    void JustDied(Unit* /*pKiller*/) override
    {
        DespawnEncounterAdds();
    }

    void DespawnEncounterAdds()
    {
        if (m_despawnedAdds)
            return;
        m_despawnedAdds = true;
        // TODO: despawn tracked add summons via ObjectGuid list.
    }

    void OnEnterPhase(uint32 phaseIndex)
    {
        switch (phaseIndex)
        {
${fsm.phases
  .map(
    (p) =>
      `            case ${p.index}:\n                // Enter ${sanitizeCppLineComment(p.label)}: ${sanitizeCppLineComment(p.enterReason)}\n                break;`,
  )
  .join("\n")}
            default:
                break;
        }
    }

    void UpdateAI(const uint32 diff) override
    {
        if (!m_creature->SelectHostileTarget() || !m_creature->GetVictim())
            return;

        if (${enrageMs}u > 0u && !m_enraged)
        {
            if (m_enrageTimer <= diff)
            {
                m_enraged = true;
                // TODO: cast verified enrage spell ID.
            }
            else
                m_enrageTimer -= diff;
        }

${transitionChecks.join("\n\n")}

        switch (m_phase)
        {
${phaseCases.join("\n")}
            default:
                break;
        }

        DoMeleeAttackIfReady();
    }
};

CreatureAI* GetAI_${cls}(Creature* pCreature)
{
    return new ${cls}(pCreature);
}
`;
}
