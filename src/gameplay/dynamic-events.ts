/**
 * V7 Dynamic Events & Instance Lifecycle engine.
 *
 * Provides strictly bounded event templates and an instance-scoped,
 * deterministic state machine enforcing legal lifecycle transitions and
 * idempotent reward claims.
 */

export type EventTemplateId =
  | 'arena-waves'
  | 'ambush'
  | 'prisoner-rescue'
  | 'escort'
  | 'ritual-interrupt'
  | 'optional-summon'
  | 'defense-sequence'
  | 'staged-boss-intro';

export type EventState = 'idle' | 'active' | 'completed' | 'failed' | 'reset';

export type EventFailureBehavior =
  | 'despawn-and-reset'
  | 'seal-and-retry'
  | 'respawn-escort-at-start'
  | 'abort-and-cleanup';

export interface EventTemplate {
  readonly id: EventTemplateId;
  readonly label: string;
  readonly startCondition: string;
  /** Strictly bounded maximum wave count (>= 1). */
  readonly maxWaves: number;
  /** Maximum active duration in seconds before timeout failure. */
  readonly timeoutSeconds: number;
  readonly failureBehavior: EventFailureBehavior;
  readonly cleanupActions: readonly string[];
  readonly retryable: boolean;
  readonly idempotentReward: boolean;
}

export const EVENT_TEMPLATES: Readonly<Record<EventTemplateId, EventTemplate>> = {
  'arena-waves': {
    id: 'arena-waves',
    label: 'Arena Waves',
    startCondition: 'party_enters_arena_trigger',
    maxWaves: 5,
    timeoutSeconds: 300,
    failureBehavior: 'despawn-and-reset',
    cleanupActions: ['despawn_wave_adds', 'open_arena_gates', 'reset_trigger_flag'],
    retryable: true,
    idempotentReward: true,
  },
  ambush: {
    id: 'ambush',
    label: 'Ambush',
    startCondition: 'player_crosses_tripwire',
    maxWaves: 2,
    timeoutSeconds: 120,
    failureBehavior: 'abort-and-cleanup',
    cleanupActions: ['despawn_ambushers', 'clear_tripwire_lock'],
    retryable: true,
    idempotentReward: true,
  },
  'prisoner-rescue': {
    id: 'prisoner-rescue',
    label: 'Prisoner Rescue',
    startCondition: 'cage_interact_or_key_used',
    maxWaves: 3,
    timeoutSeconds: 240,
    failureBehavior: 'despawn-and-reset',
    cleanupActions: ['despawn_guards', 'relock_cage', 'respawn_prisoner'],
    retryable: true,
    idempotentReward: true,
  },
  escort: {
    id: 'escort',
    label: 'Escort',
    startCondition: 'gossip_start_escort',
    maxWaves: 4,
    timeoutSeconds: 420,
    failureBehavior: 'respawn-escort-at-start',
    cleanupActions: ['despawn_escort_adds', 'respawn_escort_npc_at_origin', 'clear_waypoint_state'],
    retryable: true,
    idempotentReward: true,
  },
  'ritual-interrupt': {
    id: 'ritual-interrupt',
    label: 'Ritual Interrupt',
    startCondition: 'enter_ritual_circle',
    maxWaves: 3,
    timeoutSeconds: 180,
    failureBehavior: 'seal-and-retry',
    cleanupActions: ['cancel_ritual_channel', 'despawn_acolytes', 'reset_ritual_visuals'],
    retryable: true,
    idempotentReward: true,
  },
  'optional-summon': {
    id: 'optional-summon',
    label: 'Optional Summon',
    startCondition: 'interact_summoning_focus',
    maxWaves: 1,
    timeoutSeconds: 300,
    failureBehavior: 'despawn-and-reset',
    cleanupActions: ['despawn_summoned_boss', 'restore_summoning_focus'],
    retryable: true,
    idempotentReward: true,
  },
  'defense-sequence': {
    id: 'defense-sequence',
    label: 'Defense Sequence',
    startCondition: 'activate_defense_pylon',
    maxWaves: 6,
    timeoutSeconds: 360,
    failureBehavior: 'despawn-and-reset',
    cleanupActions: ['despawn_attackers', 'restore_pylon_hp', 'reset_barrier_doors'],
    retryable: true,
    idempotentReward: true,
  },
  'staged-boss-intro': {
    id: 'staged-boss-intro',
    label: 'Staged Boss Intro',
    startCondition: 'boss_room_threshold_crossed',
    maxWaves: 2,
    timeoutSeconds: 180,
    failureBehavior: 'abort-and-cleanup',
    cleanupActions: ['despawn_intro_minions', 'reset_boss_to_home', 'open_boss_door'],
    retryable: true,
    idempotentReward: true,
  },
};

export interface EventTransitionRecord {
  readonly from: EventState;
  readonly to: EventState;
  readonly atMs: number;
  readonly note?: string;
}

export interface EventSnapshot {
  readonly instanceId: string;
  readonly templateId: EventTemplateId;
  readonly state: EventState;
  readonly wave: number;
  readonly maxWaves: number;
  readonly startedAtMs: number | null;
  readonly completedAtMs: number | null;
  readonly failedAtMs: number | null;
  readonly rewardClaimed: boolean;
  readonly rewardClaimCount: number;
  readonly cleanupExecuted: boolean;
  readonly failureReason: string | null;
  readonly history: readonly EventTransitionRecord[];
}

export interface RewardClaimResult {
  readonly claimed: true;
  readonly instanceId: string;
  readonly templateId: EventTemplateId;
  readonly claimantId?: string;
}

export interface EventStateMachine {
  readonly instanceId: string;
  readonly templateId: EventTemplateId;
  readonly template: EventTemplate;
  getState(): EventState;
  getSnapshot(): EventSnapshot;
  start(atMs?: number): EventSnapshot;
  advanceWave(): EventSnapshot;
  complete(atMs?: number): EventSnapshot;
  fail(reason: string, atMs?: number): EventSnapshot;
  reset(atMs?: number): EventSnapshot;
  claimReward(claimantId?: string): RewardClaimResult;
}

const LEGAL_TRANSITIONS: Readonly<Record<EventState, readonly EventState[]>> = {
  idle: ['active'],
  active: ['completed', 'failed', 'reset'],
  completed: ['reset'],
  failed: ['reset'],
  reset: ['active'],
};

function assertTransition(from: EventState, to: EventState, instanceId: string): void {
  const allowed = LEGAL_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new Error(
      `Illegal dynamic event transition for instance "${instanceId}": ${from} -> ${to}`,
    );
  }
}

export function createEventStateMachine(
  templateId: EventTemplateId,
  instanceId: string,
): EventStateMachine {
  const trimmedInstanceId = instanceId.trim();
  if (trimmedInstanceId.length === 0) {
    throw new Error('Dynamic event instanceId must be a non-empty string.');
  }

  const template = EVENT_TEMPLATES[templateId];
  if (!template) {
    throw new Error(`Unknown dynamic event templateId: "${String(templateId)}"`);
  }

  if (!Number.isInteger(template.maxWaves) || template.maxWaves < 1) {
    throw new Error(
      `Dynamic event template "${template.id}" has invalid maxWaves: ${template.maxWaves}`,
    );
  }

  let state: EventState = 'idle';
  let wave = 0;
  let startedAtMs: number | null = null;
  let completedAtMs: number | null = null;
  let failedAtMs: number | null = null;
  let rewardClaimed = false;
  let rewardClaimCount = 0;
  let cleanupExecuted = false;
  let failureReason: string | null = null;
  const history: EventTransitionRecord[] = [];

  function snapshot(): EventSnapshot {
    return {
      instanceId: trimmedInstanceId,
      templateId: template.id,
      state,
      wave,
      maxWaves: template.maxWaves,
      startedAtMs,
      completedAtMs,
      failedAtMs,
      rewardClaimed,
      rewardClaimCount,
      cleanupExecuted,
      failureReason,
      history: history.slice(),
    };
  }

  function recordTransition(next: EventState, atMs: number, note?: string): void {
    const entry: EventTransitionRecord =
      note !== undefined ? { from: state, to: next, atMs, note } : { from: state, to: next, atMs };
    history.push(entry);
    state = next;
  }

  return {
    instanceId: trimmedInstanceId,
    templateId: template.id,
    template,

    getState(): EventState {
      return state;
    },

    getSnapshot(): EventSnapshot {
      return snapshot();
    },

    start(atMs = Date.now()): EventSnapshot {
      assertTransition(state, 'active', trimmedInstanceId);
      wave = 1;
      startedAtMs = atMs;
      completedAtMs = null;
      failedAtMs = null;
      cleanupExecuted = false;
      failureReason = null;
      recordTransition('active', atMs, 'started');
      return snapshot();
    },

    advanceWave(): EventSnapshot {
      if (state !== 'active') {
        throw new Error(
          `Cannot advance wave for instance "${trimmedInstanceId}" while in state "${state}".`,
        );
      }
      if (wave >= template.maxWaves) {
        throw new Error(
          `Wave limit reached for instance "${trimmedInstanceId}" (${template.maxWaves}/${template.maxWaves}).`,
        );
      }
      wave += 1;
      return snapshot();
    },

    complete(atMs = Date.now()): EventSnapshot {
      assertTransition(state, 'completed', trimmedInstanceId);
      completedAtMs = atMs;
      cleanupExecuted = true;
      recordTransition('completed', atMs, 'completed');
      return snapshot();
    },

    fail(reason: string, atMs = Date.now()): EventSnapshot {
      assertTransition(state, 'failed', trimmedInstanceId);
      failedAtMs = atMs;
      failureReason = reason;
      cleanupExecuted = true;
      recordTransition('failed', atMs, reason);
      return snapshot();
    },

    reset(atMs = Date.now()): EventSnapshot {
      assertTransition(state, 'reset', trimmedInstanceId);
      if (!template.retryable && state === 'failed') {
        throw new Error(
          `Dynamic event "${template.id}" in instance "${trimmedInstanceId}" is not retryable.`,
        );
      }
      wave = 0;
      startedAtMs = null;
      completedAtMs = null;
      failedAtMs = null;
      cleanupExecuted = true;
      failureReason = null;
      recordTransition('reset', atMs, 'reset');
      return snapshot();
    },

    claimReward(claimantId?: string): RewardClaimResult {
      if (state !== 'completed') {
        throw new Error(
          `Cannot claim reward for instance "${trimmedInstanceId}" while in state "${state}".`,
        );
      }
      if (rewardClaimed && template.idempotentReward) {
        throw new Error(
          `Duplicate reward claim rejected for instance "${trimmedInstanceId}" (template "${template.id}").`,
        );
      }
      rewardClaimed = true;
      rewardClaimCount += 1;
      return claimantId !== undefined
        ? {
            claimed: true,
            instanceId: trimmedInstanceId,
            templateId: template.id,
            claimantId,
          }
        : {
            claimed: true,
            instanceId: trimmedInstanceId,
            templateId: template.id,
          };
    },
  };
}
