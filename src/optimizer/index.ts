import { evaluate } from "../compiler/index.ts";
import { HmdError } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type { Cache, Inputs, J, Patch, Policy, Result } from "../core/types.ts";
import { policyDigest, validatePolicy } from "./policy.ts";
import { compareScores, score, toScoreRecord } from "./score.ts";
import { makeCandidateInputs, runSearch } from "./search.ts";
import { buildTrace } from "./trace.ts";

export type OptimizeResult = Result & {
  readonly patchByCandidateSha: ReadonlyMap<string, Patch>;
};

export {
  DEFAULT_WEIGHTS,
  TERM_ORDER,
  defaultPolicy,
  isPointerEditable,
  policyDigest,
  validatePolicy,
} from "./policy.ts";
export {
  bandFitQ,
  clampQ,
  compareScores,
  roundHalfToEvenHundredths,
  score,
  scoreFromTerms,
  toScoreRecord,
} from "./score.ts";
export {
  OPERATOR_RANK,
  applyPatchToBlueprint,
  classifyOperator,
  enumerateGridOffsets,
  mutations,
} from "./mutations.ts";
export { makeCandidateInputs, runSearch } from "./search.ts";
export { buildTrace, replayTrace, traceDigest, validateTrace } from "./trace.ts";

export async function optimize(
  i: Inputs,
  p: Policy,
  iterations: number,
  evaluations: number,
  cache: Cache | null,
): Promise<OptimizeResult> {
  const validatedPolicy = validatePolicy(p);

  if (i.ctx.signal.aborted) {
    throw new HmdError({
      exit: 4,
      code: "OPTIMIZE_ABORTED",
      stage: "optimizer",
      message: "Optimization cancelled via AbortSignal before start.",
      path: null,
      span: null,
      profile: null,
      expected: "active signal",
      observed: "aborted",
      retryable: false,
    });
  }

  const profileSha256 =
    i.digests.get("profile") ??
    i.digests.get("target") ??
    sha256(canonical(i.ctx.profile as unknown as J));
  const pSha = policyDigest(validatedPolicy);

  const dependencyDigests: Record<string, string> = {};
  for (const [k, v] of [...i.digests.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    dependencyDigests[k] = v;
  }

  const seed =
    i.blueprint.schemaVersion === 2 && i.blueprint.generation
      ? i.blueprint.generation.seed
      : i.pack.seed;

  const privateBaseInputs = makeCandidateInputs(i, i.blueprint);

  const searchOut = await runSearch(
    privateBaseInputs,
    validatedPolicy,
    iterations,
    evaluations,
    cache,
    evaluate,
  );

  // Cold-verify final candidate before marking eligible.
  let eligible = false;
  let finalScore = searchOut.bestScore;
  if (searchOut.bestScore.errors.length === 0) {
    try {
      const coldBuild = await evaluate(
        makeCandidateInputs(privateBaseInputs, searchOut.bestBlueprint),
        null,
      );
      const coldScore = score(coldBuild, validatedPolicy);
      if (
        coldScore.errors.length === 0 &&
        compareScores(coldScore, searchOut.bestScore) === 0
      ) {
        eligible = true;
        finalScore = coldScore;
      }
    } catch {
      eligible = false;
    }
  }

  const baselineRecord = toScoreRecord(
    privateBaseInputs.source.raw,
    searchOut.baselineScore,
    validatedPolicy,
  );
  const bestRecord = toScoreRecord(
    searchOut.bestInputs.source.raw,
    finalScore,
    validatedPolicy,
  );

  const trace = buildTrace({
    inputSha256: privateBaseInputs.source.raw,
    profileSha256,
    policySha256: pSha,
    dependencyDigests,
    seed,
    budgets: { iterations, evaluations },
    baseline: baselineRecord,
    best: bestRecord,
    iterations: searchOut.iterations,
    evaluationsUsed: searchOut.evaluationsUsed,
    eligible,
    stopReason: searchOut.stopReason,
  });

  return {
    trace,
    candidate: eligible ? searchOut.bestBlueprint : null,
    patchByCandidateSha: searchOut.patchByCandidateSha,
  };
}
