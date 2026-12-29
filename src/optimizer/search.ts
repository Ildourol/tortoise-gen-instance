import { cmpQ } from "../core/coords.ts";
import { HmdError } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type {
  Blueprint,
  Build,
  Cache,
  Inputs,
  J,
  Parsed,
  Patch,
  Policy,
  Score,
  Sha,
  TraceDoc,
} from "../core/types.ts";
import { applyPatchToBlueprint, mutations } from "./mutations.ts";
import { compareScores, score, toScoreRecord } from "./score.ts";
import type { IterationTraceEntry, TrialTraceEntry } from "./trace.ts";

export type EvaluateFn = (i: Inputs, cache: Cache | null) => Promise<Build>;

export type SearchOutput = {
  readonly baselineScore: Score;
  readonly bestScore: Score;
  readonly bestBlueprint: Blueprint;
  readonly bestInputs: Inputs;
  readonly bestBuild: Build;
  readonly iterations: readonly IterationTraceEntry[];
  readonly evaluationsUsed: number;
  readonly stopReason: TraceDoc["stopReason"];
  readonly patchByCandidateSha: ReadonlyMap<string, Patch>;
};

export function makeCandidateInputs(base: Inputs, blueprint: Blueprint): Inputs {
  const bytes = canonical(blueprint as unknown as J);
  const raw = sha256(bytes);
  const source: Parsed = {
    value: blueprint as unknown as J,
    decimal: new Map(),
    raw,
  };
  return {
    ...base,
    source,
    blueprint,
  };
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new HmdError({
      exit: 4,
      code: "OPTIMIZE_ABORTED",
      stage: "optimizer",
      message: "Optimization cancelled via AbortSignal.",
      path: null,
      span: null,
      profile: null,
      expected: "active signal",
      observed: "aborted",
      retryable: false,
    });
  }
}

function witnessDeficitMap(b: Build): Map<string, [bigint, bigint]> {
  const map = new Map<string, [bigint, bigint]>();
  for (const w of b.review.witnesses) {
    const key = `${w.finding.code}:${w.entity}`;
    const prev = map.get(key);
    if (!prev || cmpQ(w.deficit, prev) > 0) {
      map.set(key, [w.deficit[0], w.deficit[1]]);
    }
  }
  return map;
}

function hasSafetyRegression(parentBuild: Build, candidateBuild: Build): string | null {
  const parentErrors = new Set<string>();
  for (const f of parentBuild.review.report.findings) {
    if (f.severity === "error") {
      parentErrors.add(`${f.code}:${f.objectId ?? ""}`);
    }
  }
  const candidateErrors = new Set<string>();
  for (const f of candidateBuild.review.report.findings) {
    if (f.severity === "error") {
      const key = `${f.code}:${f.objectId ?? ""}`;
      candidateErrors.add(key);
      if (!parentErrors.has(key)) {
        return "NEW_BLOCKING_WITNESS";
      }
    }
  }
  if (parentErrors.size === 0 && candidateErrors.size > 0) {
    return "VALIDITY_REGRESSION";
  }

  const parentDeficits = witnessDeficitMap(parentBuild);
  const candidateDeficits = witnessDeficitMap(candidateBuild);
  for (const [key, cDef] of candidateDeficits) {
    const pDef = parentDeficits.get(key);
    if (pDef && cmpQ(cDef, pDef) > 0) {
      return "DEFICIT_WORSENED";
    }
  }

  return null;
}

function sameSafetyRank(a: Score, b: Score): boolean {
  return a.errors.length === b.errors.length && cmpQ(a.deficit, b.deficit) === 0;
}

export async function runSearch(
  baseInputs: Inputs,
  policy: Policy,
  iterationBudget: number,
  evaluationBudget: number,
  cache: Cache | null,
  evaluateFn: EvaluateFn,
): Promise<SearchOutput> {
  if (!Number.isSafeInteger(iterationBudget) || iterationBudget < 1 || iterationBudget > 100) {
    throw new HmdError({
      exit: 2,
      code: "OPTIMIZE_INVALID_BUDGET",
      stage: "optimizer",
      message: "Iteration budget must be an integer in [1, 100].",
      path: "/budgets/iterations",
      span: null,
      profile: null,
      expected: "integer in [1, 100]",
      observed: iterationBudget,
      retryable: false,
    });
  }
  if (!Number.isSafeInteger(evaluationBudget) || evaluationBudget < 1 || evaluationBudget > 4096) {
    throw new HmdError({
      exit: 2,
      code: "OPTIMIZE_INVALID_BUDGET",
      stage: "optimizer",
      message: "Evaluation budget must be an integer in [1, 4096].",
      path: "/budgets/evaluations",
      span: null,
      profile: null,
      expected: "integer in [1, 4096]",
      observed: evaluationBudget,
      retryable: false,
    });
  }

  const signal = baseInputs.ctx.signal;
  checkAborted(signal);

  const baselineInputs = makeCandidateInputs(baseInputs, baseInputs.blueprint);
  const baselineBuild = await evaluateFn(baselineInputs, cache);
  const baselineScore = score(baselineBuild, policy);

  let bestBlueprint: Blueprint = baselineInputs.blueprint;
  let bestInputs: Inputs = baselineInputs;
  let bestBuild: Build = baselineBuild;
  let bestScore: Score = baselineScore;

  const seenDigests = new Set<string>([baselineInputs.source.raw]);
  const patchByCandidateSha = new Map<string, Patch>();
  const iterations: IterationTraceEntry[] = [];
  let evaluationsUsed = 0;
  let consecutiveSmallGains = 0;
  let stopReason: TraceDoc["stopReason"] = "exhausted-frontier";

  if (bestScore.errors.length === 0 && bestScore.hundredths === 10000) {
    return {
      baselineScore,
      bestScore,
      bestBlueprint,
      bestInputs,
      bestBuild,
      iterations,
      evaluationsUsed,
      stopReason: "perfect",
      patchByCandidateSha,
    };
  }

  for (let iterIdx = 0; iterIdx < iterationBudget; iterIdx++) {
    checkAborted(signal);

    const parentSha = bestInputs.source.raw;
    const candidateTrials = mutations(bestBuild, policy);
    const traceTrials: TrialTraceEntry[] = [];

    let selectedOrdinal: number | null = null;
    let selectedBlueprint: Blueprint | null = null;
    let selectedInputs: Inputs | null = null;
    let selectedBuild: Build | null = null;
    let selectedScore: Score | null = null;
    let selectedDistance2: readonly [bigint, bigint] | null = null;
    let selectedSha: Sha | null = null;
    let hitEvalLimit = false;

    for (let ordinal = 0; ordinal < candidateTrials.length; ordinal++) {
      checkAborted(signal);

      const trial = candidateTrials[ordinal]!;
      const witnessIds = trial.patch.patches.flatMap((pp) => [...pp.evidenceIds]);
      const recheckIds = trial.patch.patches.flatMap((pp) => [...pp.recheckIds]);

      const applied = applyPatchToBlueprint(bestBlueprint, trial.patch, policy);
      if (!applied.ok) {
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: parentSha,
          recheckIds,
          rejectionCode: applied.code,
          decision: "rejected",
        });
        continue;
      }

      const candidateInputs = makeCandidateInputs(baseInputs, applied.blueprint);
      const candidateSha = candidateInputs.source.raw;

      if (seenDigests.has(candidateSha)) {
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: candidateSha,
          recheckIds,
          decision: "duplicate",
        });
        continue;
      }

      if (evaluationsUsed >= evaluationBudget) {
        hitEvalLimit = true;
        break;
      }

      seenDigests.add(candidateSha);
      evaluationsUsed++;

      let candidateBuild: Build;
      try {
        candidateBuild = await evaluateFn(candidateInputs, cache);
      } catch (err) {
        checkAborted(signal);
        const code = err instanceof HmdError ? err.problem.code : "EVAL_FAILED";
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: candidateSha,
          recheckIds,
          rejectionCode: code.slice(0, 64),
          decision: "rejected",
        });
        continue;
      }

      const candidateScore = score(candidateBuild, policy);
      const scoreRec = toScoreRecord(candidateSha, candidateScore, policy);
      const regression = hasSafetyRegression(bestBuild, candidateBuild);
      if (regression !== null) {
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: candidateSha,
          recheckIds,
          score: scoreRec,
          rejectionCode: regression,
          decision: "rejected",
        });
        continue;
      }

      const cmpVsParent = compareScores(candidateScore, bestScore);
      if (cmpVsParent >= 0) {
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: candidateSha,
          recheckIds,
          score: scoreRec,
          rejectionCode: "NO_IMPROVEMENT",
          decision: "rejected",
        });
        continue;
      }

      // Check if better than the best improving candidate found in this iteration so far
      let takesLead = selectedScore === null;
      if (!takesLead && selectedScore !== null && selectedDistance2 !== null && selectedSha !== null) {
        const cmpVsSel = compareScores(candidateScore, selectedScore);
        if (cmpVsSel < 0) {
          takesLead = true;
        } else if (cmpVsSel === 0) {
          const dc = cmpQ(trial.distance2, selectedDistance2);
          if (dc < 0 || (dc === 0 && candidateSha < selectedSha)) {
            takesLead = true;
          }
        }
      }

      if (takesLead) {
        selectedOrdinal = ordinal;
        selectedBlueprint = applied.blueprint;
        selectedInputs = candidateInputs;
        selectedBuild = candidateBuild;
        selectedScore = candidateScore;
        selectedDistance2 = trial.distance2;
        selectedSha = candidateSha;
        patchByCandidateSha.set(candidateSha, trial.patch);
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: candidateSha,
          recheckIds,
          score: scoreRec,
          decision: "accepted",
        });
      } else {
        traceTrials.push({
          ordinal,
          operator: trial.operator,
          witnessIds,
          candidateSha256: candidateSha,
          recheckIds,
          score: scoreRec,
          rejectionCode: "SUPERSEDED",
          decision: "rejected",
        });
      }
    }

    // Ensure only the final winning ordinal in this iteration is marked "accepted".
    const finalizedTrials: TrialTraceEntry[] = traceTrials.map((t) => {
      if (t.decision === "accepted" && t.ordinal !== selectedOrdinal) {
        return {
          ...t,
          rejectionCode: "SUPERSEDED",
          decision: "rejected",
        };
      }
      return t;
    });

    iterations.push({
      index: iterIdx,
      parentSha256: parentSha,
      selectedOrdinal,
      trials: finalizedTrials,
    });

    if (
      selectedOrdinal !== null &&
      selectedBlueprint !== null &&
      selectedInputs !== null &&
      selectedBuild !== null &&
      selectedScore !== null
    ) {
      const gainHundredths = selectedScore.hundredths - bestScore.hundredths;
      if (sameSafetyRank(selectedScore, bestScore) && gainHundredths < 1) {
        consecutiveSmallGains++;
      } else {
        consecutiveSmallGains = 0;
      }

      bestBlueprint = selectedBlueprint;
      bestInputs = selectedInputs;
      bestBuild = selectedBuild;
      bestScore = selectedScore;

      if (bestScore.errors.length === 0 && bestScore.hundredths === 10000) {
        stopReason = "perfect";
        break;
      }
      if (consecutiveSmallGains >= 2) {
        stopReason = "plateau";
        break;
      }
      if (hitEvalLimit) {
        stopReason = "evaluation-limit";
        break;
      }
      if (iterIdx + 1 >= iterationBudget) {
        stopReason = "iteration-limit";
        break;
      }
    } else {
      if (hitEvalLimit) {
        stopReason = "evaluation-limit";
      } else {
        stopReason = "exhausted-frontier";
      }
      break;
    }
  }

  return {
    baselineScore,
    bestScore,
    bestBlueprint,
    bestInputs,
    bestBuild,
    iterations,
    evaluationsUsed,
    stopReason,
    patchByCandidateSha,
  };
}
