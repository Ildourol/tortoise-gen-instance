/**
 * Bounded iterative design & repair loop for V6 workflow candidates.
 * Strictly typed and `exactOptionalPropertyTypes` safe.
 */

export type RepairIssueSeverity = "critical" | "high" | "medium" | "low" | "info";

export interface RepairIssue {
  readonly severity: RepairIssueSeverity;
  readonly confidence: number;
  readonly region: string;
  readonly repairCost: number;
  readonly description?: string | undefined;
}

export interface CandidateSnapshot {
  readonly candidateId: string;
  readonly round: number;
  readonly score: number;
  readonly technicalGatePassed: boolean;
  readonly lockedRegions: readonly string[];
  readonly changedRegion: string | undefined;
  readonly issues: readonly RepairIssue[];
  readonly accepted: boolean;
  readonly reason: string;
}

export interface CandidateProposal {
  readonly candidateId: string;
  readonly round: number;
  readonly score: number;
  readonly technicalGatePassed: boolean;
  readonly lockedRegions: readonly string[];
  readonly changedRegion?: string | undefined;
  readonly issues: readonly RepairIssue[];
}

export interface RepairRoundContext {
  readonly round: number;
  readonly currentBest: CandidateSnapshot;
  readonly history: readonly CandidateSnapshot[];
  readonly targetScore: number;
  readonly lockedRegions: readonly string[];
}

export interface IterativeRepairInput {
  readonly initialCandidate: CandidateProposal;
  readonly proposeCandidate: (
    context: RepairRoundContext,
  ) => CandidateProposal | null | undefined;
  readonly maxRounds?: number | undefined;
  readonly targetScore?: number | undefined;
}

export interface IterativeRepairResult {
  readonly acceptedCandidate: CandidateSnapshot;
  readonly history: readonly CandidateSnapshot[];
  readonly stoppedEarly: boolean;
  readonly totalRounds: number;
  readonly rejectedCount: number;
  readonly untouchedLockedRegions: readonly string[];
}

const DEFAULT_MAX_ROUNDS = 3;
const DEFAULT_TARGET_SCORE = 80;

function sameLockedRegions(
  expected: readonly string[],
  actual: readonly string[],
): boolean {
  if (expected.length !== actual.length) {
    return false;
  }
  for (let i = 0; i < expected.length; i += 1) {
    if (expected[i] !== actual[i]) {
      return false;
    }
  }
  return true;
}

function cloneIssues(issues: readonly RepairIssue[]): readonly RepairIssue[] {
  return issues.map((issue) => {
    if (issue.description !== undefined) {
      return {
        severity: issue.severity,
        confidence: issue.confidence,
        region: issue.region,
        repairCost: issue.repairCost,
        description: issue.description,
      };
    }
    return {
      severity: issue.severity,
      confidence: issue.confidence,
      region: issue.region,
      repairCost: issue.repairCost,
    };
  });
}

function toSnapshot(
  proposal: CandidateProposal,
  lockedRegions: readonly string[],
  accepted: boolean,
  reason: string,
): CandidateSnapshot {
  return {
    candidateId: proposal.candidateId,
    round: proposal.round,
    score: proposal.score,
    technicalGatePassed: proposal.technicalGatePassed,
    lockedRegions: [...lockedRegions],
    changedRegion: proposal.changedRegion,
    issues: cloneIssues(proposal.issues),
    accepted,
    reason,
  };
}

function meetsTarget(
  candidate: CandidateSnapshot,
  targetScore: number,
): boolean {
  return candidate.technicalGatePassed === true && candidate.score >= targetScore;
}

export function runIterativeRepairLoop(
  input: IterativeRepairInput,
): IterativeRepairResult {
  const maxRounds = input.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const targetScore = input.targetScore ?? DEFAULT_TARGET_SCORE;
  const preservedLockedRegions: readonly string[] = [
    ...input.initialCandidate.lockedRegions,
  ];
  const lockedRegionSet = new Set<string>(preservedLockedRegions);

  let currentBest: CandidateSnapshot = toSnapshot(
    input.initialCandidate,
    preservedLockedRegions,
    true,
    "Initial baseline candidate accepted.",
  );

  const history: CandidateSnapshot[] = [currentBest];
  let rejectedCount = 0;
  let totalRounds = 0;

  if (meetsTarget(currentBest, targetScore)) {
    return {
      acceptedCandidate: currentBest,
      history,
      stoppedEarly: true,
      totalRounds,
      rejectedCount,
      untouchedLockedRegions: [...preservedLockedRegions],
    };
  }

  for (let round = 1; round <= maxRounds; round += 1) {
    const proposal = input.proposeCandidate({
      round,
      currentBest,
      history: [...history],
      targetScore,
      lockedRegions: [...preservedLockedRegions],
    });

    if (proposal === null || proposal === undefined) {
      break;
    }

    totalRounds = round;

    let accepted = true;
    let reason = "Candidate improved or maintained baseline without regression.";

    if (
      proposal.changedRegion !== undefined &&
      lockedRegionSet.has(proposal.changedRegion)
    ) {
      accepted = false;
      reason = `Rejected: changedRegion "${proposal.changedRegion}" is locked.`;
    } else if (
      !sameLockedRegions(preservedLockedRegions, proposal.lockedRegions)
    ) {
      accepted = false;
      reason = "Rejected: lockedRegions were not preserved verbatim.";
    } else if (currentBest.technicalGatePassed && !proposal.technicalGatePassed) {
      accepted = false;
      reason = "Rejected: candidate broke technicalGatePassed.";
    } else if (proposal.score < currentBest.score) {
      accepted = false;
      reason = `Rejected: score regression (${proposal.score} < ${currentBest.score}).`;
    }

    const snapshot = toSnapshot(
      proposal,
      preservedLockedRegions,
      accepted,
      reason,
    );
    history.push(snapshot);

    if (accepted) {
      currentBest = snapshot;
      if (meetsTarget(currentBest, targetScore)) {
        return {
          acceptedCandidate: currentBest,
          history,
          stoppedEarly: true,
          totalRounds,
          rejectedCount,
          untouchedLockedRegions: [...preservedLockedRegions],
        };
      }
    } else {
      rejectedCount += 1;
    }
  }

  return {
    acceptedCandidate: currentBest,
    history,
    stoppedEarly: false,
    totalRounds,
    rejectedCount,
    untouchedLockedRegions: [...preservedLockedRegions],
  };
}
