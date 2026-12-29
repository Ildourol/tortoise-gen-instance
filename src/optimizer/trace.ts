import { HmdError } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import { parse } from "../core/json.ts";
import { validate } from "../core/registry.ts";
import type {
  Blueprint,
  J,
  Limits,
  Patch,
  ScoreRecord,
  Sha,
  TraceDoc,
} from "../core/types.ts";
import { applyPatchToBlueprint } from "./mutations.ts";

const TRACE_LIMITS: Limits = {
  jsonBytes: 16 * 1024 * 1024,
  depth: 64,
  tiles: 64,
  entities: 1000,
  visits: 10000,
  states: 10000,
  files: 256,
  memberBytes: 1024 * 1024,
  expandedBytes: 1024 * 1024,
  pixels: 1024,
  envelopeBytes: 16 * 1024 * 1024,
  workers: 1,
  cacheBytes: 1024 * 1024,
};

export type TrialTraceEntry = TraceDoc["iterations"][number]["trials"][number];
export type IterationTraceEntry = TraceDoc["iterations"][number];

export function buildTrace(params: {
  readonly inputSha256: Sha;
  readonly profileSha256: Sha;
  readonly policySha256: Sha;
  readonly dependencyDigests: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly budgets: { readonly iterations: number; readonly evaluations: number };
  readonly baseline: ScoreRecord;
  readonly best: ScoreRecord;
  readonly iterations: readonly IterationTraceEntry[];
  readonly evaluationsUsed: number;
  readonly eligible: boolean;
  readonly stopReason: TraceDoc["stopReason"];
}): TraceDoc {
  const doc: TraceDoc = {
    schemaVersion: 1,
    objectiveRevision: 1,
    inputSha256: params.inputSha256,
    profileSha256: params.profileSha256,
    policySha256: params.policySha256,
    dependencyDigests: { ...params.dependencyDigests },
    seed: (Math.floor(params.seed) >>> 0) % 4294967296,
    budgets: {
      iterations: params.budgets.iterations,
      evaluations: params.budgets.evaluations,
    },
    baseline: params.baseline,
    best: params.best,
    iterations: [...params.iterations],
    evaluationsUsed: params.evaluationsUsed,
    eligible: params.eligible,
    stopReason: params.stopReason,
  };
  return validateTrace(doc);
}

export function validateTrace(trace: TraceDoc): TraceDoc {
  const parsed = parse(canonical(trace as unknown as J), TRACE_LIMITS);
  return validate("trace", parsed);
}

export function traceDigest(trace: TraceDoc): Sha {
  return sha256(canonical(trace as unknown as J));
}

export function replayTrace(
  original: Blueprint,
  trace: TraceDoc,
  patchLookup: ReadonlyMap<string, Patch>,
): Blueprint {
  let current: Blueprint = original;
  let currentSha = sha256(canonical(current as unknown as J));

  if (currentSha !== trace.inputSha256) {
    throw new HmdError({
      exit: 2,
      code: "TRACE_REPLAY_INPUT_MISMATCH",
      stage: "optimizer",
      message: "Original blueprint digest does not match trace inputSha256.",
      path: "/inputSha256",
      span: null,
      profile: null,
      expected: trace.inputSha256,
      observed: currentSha,
      retryable: false,
    });
  }

  for (const iter of trace.iterations) {
    if (currentSha !== iter.parentSha256) {
      throw new HmdError({
        exit: 2,
        code: "TRACE_REPLAY_PARENT_MISMATCH",
        stage: "optimizer",
        message: `Iteration ${iter.index} parent digest mismatch during replay.`,
        path: `/iterations/${iter.index}/parentSha256`,
        span: null,
        profile: null,
        expected: iter.parentSha256,
        observed: currentSha,
        retryable: false,
      });
    }
    if (iter.selectedOrdinal === null) continue;
    const trial = iter.trials.find((t) => t.ordinal === iter.selectedOrdinal);
    if (!trial) {
      throw new HmdError({
        exit: 2,
        code: "TRACE_REPLAY_MISSING_TRIAL",
        stage: "optimizer",
        message: `Selected ordinal ${iter.selectedOrdinal} not found in iteration ${iter.index}.`,
        path: `/iterations/${iter.index}/selectedOrdinal`,
        span: null,
        profile: null,
        expected: iter.selectedOrdinal,
        observed: null,
        retryable: false,
      });
    }
    const patch = patchLookup.get(trial.candidateSha256);
    if (!patch) {
      throw new HmdError({
        exit: 2,
        code: "TRACE_REPLAY_MISSING_PATCH",
        stage: "optimizer",
        message: `Patch for candidate ${trial.candidateSha256} not found during replay.`,
        path: `/iterations/${iter.index}/trials/${iter.selectedOrdinal}`,
        span: null,
        profile: null,
        expected: trial.candidateSha256,
        observed: null,
        retryable: false,
      });
    }
    const applied = applyPatchToBlueprint(current, patch);
    if (!applied.ok) {
      throw new HmdError({
        exit: 2,
        code: applied.code,
        stage: "optimizer",
        message: `Failed to apply patch during trace replay at iteration ${iter.index}.`,
        path: `/iterations/${iter.index}`,
        span: null,
        profile: null,
        expected: "applicable patch",
        observed: applied.code,
        retryable: false,
      });
    }
    current = applied.blueprint;
    currentSha = sha256(canonical(current as unknown as J));
    if (currentSha !== trial.candidateSha256) {
      throw new HmdError({
        exit: 2,
        code: "TRACE_REPLAY_CANDIDATE_MISMATCH",
        stage: "optimizer",
        message: `Replayed candidate digest mismatch at iteration ${iter.index}.`,
        path: `/iterations/${iter.index}/trials/${iter.selectedOrdinal}/candidateSha256`,
        span: null,
        profile: null,
        expected: trial.candidateSha256,
        observed: currentSha,
        retryable: false,
      });
    }
  }

  if (currentSha !== trace.best.subjectSha256) {
    throw new HmdError({
      exit: 2,
      code: "TRACE_REPLAY_BEST_MISMATCH",
      stage: "optimizer",
      message: "Replayed final blueprint digest does not match trace best.subjectSha256.",
      path: "/best/subjectSha256",
      span: null,
      profile: null,
      expected: trace.best.subjectSha256,
      observed: currentSha,
      retryable: false,
    });
  }

  return current;
}
