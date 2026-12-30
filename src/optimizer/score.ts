import { addQ, cmpQ, divQ, mulQ, rational, subQ } from "../core/coords.ts";
import { canonical, sha256 } from "../core/hash.ts";
import type {
  Build,
  J,
  Policy,
  Q,
  Score,
  ScoreRecord,
  Sha,
} from "../core/types.ts";
import { TERM_ORDER } from "./policy.ts";

export { TERM_ORDER } from "./policy.ts";

const ZERO: Q = [0n, 1n];
const ONE: Q = [1n, 1n];
const CLEARANCE_SCALE: Q = rational(1n, 4n); // 0.25 yards
const PULL_MARGIN_SCALE: Q = rational(5n, 1n); // 5 yards
const HUNDRED: Q = rational(100n, 1n);

export function clampQ(x: Q): Q {
  if (cmpQ(x, ZERO) <= 0) return ZERO;
  if (cmpQ(x, ONE) >= 0) return ONE;
  return rational(x[0], x[1]);
}

export function bandFitQ(x: Q, lo: Q, hi: Q, tol: Q): Q {
  if (cmpQ(tol, ZERO) <= 0) return ZERO;
  let dist = ZERO;
  if (cmpQ(x, lo) < 0) {
    dist = subQ(lo, x);
  } else if (cmpQ(x, hi) > 0) {
    dist = subQ(x, hi);
  }
  return clampQ(subQ(ONE, divQ(dist, tol)));
}

/**
 * Round an exact rational score in [0, 100] to integer hundredths [0, 10000]
 * using round-half-to-even (banker's rounding) with exact BigInt arithmetic.
 */
export function roundHalfToEvenHundredths(exact: Q): number {
  const scaled = mulQ(exact, HUNDRED);
  const [n, d] = rational(scaled[0], scaled[1]);
  if (n <= 0n) return 0;
  const q = n / d;
  const r = n % d;
  const twoR = r * 2n;
  let rounded: bigint;
  if (twoR < d) {
    rounded = q;
  } else if (twoR > d) {
    rounded = q + 1n;
  } else {
    // Exact tie: round to even
    rounded = q % 2n === 0n ? q : q + 1n;
  }
  if (rounded < 0n) return 0;
  if (rounded > 10000n) return 10000;
  return Number(rounded);
}

export function scoreFromTerms(
  terms: readonly (Q | null)[],
  errors: readonly string[],
  deficit: Q,
  p: Policy,
): Score {
  const activeSet = new Set(p.activeTerms);
  let weightedSum = ZERO;
  let activeWeight = 0n;

  for (let i = 0; i < TERM_ORDER.length; i++) {
    const key = TERM_ORDER[i]!;
    if (!activeSet.has(key)) continue;
    const w = BigInt(p.weights[key]);
    if (w <= 0n) continue;
    activeWeight += w;
    const term = terms[i] ?? null;
    if (term !== null) {
      weightedSum = addQ(weightedSum, mulQ([w, 1n], clampQ(term)));
    }
  }

  const exact =
    activeWeight > 0n
      ? mulQ(HUNDRED, divQ(weightedSum, [activeWeight, 1n]))
      : ZERO;
  const hundredths = roundHalfToEvenHundredths(exact);

  return {
    terms,
    errors: [...errors].sort(),
    deficit: rational(deficit[0], deficit[1]),
    exact,
    hundredths,
  };
}

function minQ(a: Q, b: Q): Q {
  return cmpQ(a, b) <= 0 ? a : b;
}

function measureArchiveBytes(b: Build): bigint {
  const mpq = b.members.find((m) => m.role === "client-mpq");
  if (mpq) return BigInt(mpq.byteCount);
  let sum = 0n;
  for (const m of b.members) {
    sum += BigInt(m.byteCount);
  }
  return sum;
}

export function score(b: Build, p: Policy): Score {
  const witnesses = b.review.witnesses;
  const findings = b.review.report.findings;

  const errorIds: string[] = [];
  let totalDeficit = ZERO;
  for (const f of findings) {
    if (f.severity === "error") {
      const obj = f.objectId ?? "";
      errorIds.push(`${f.code}:${obj}`);
    }
  }
  errorIds.sort();

  // Compute normalized positive deficit across witnesses
  const coveredErrorIds = new Set<string>();
  for (const w of witnesses) {
    if (cmpQ(w.deficit, ZERO) <= 0) continue;
    const code = w.finding.code;
    coveredErrorIds.add(`${code}:${w.entity}`);
    if (code === "CORRIDOR_NARROW") {
      totalDeficit = addQ(totalDeficit, divQ(w.deficit, CLEARANCE_SCALE));
    } else if (code === "PULL_OVERLAP") {
      totalDeficit = addQ(totalDeficit, divQ(w.deficit, PULL_MARGIN_SCALE));
    } else if (code === "SLOPE_EXCEEDED") {
      const maxG = Math.max(0.01, b.scene.input.ctx.profile.movement.maxGrade);
      const maxGQ = rational(BigInt(Math.round(maxG * 1000)), 1000n);
      totalDeficit = addQ(totalDeficit, divQ(w.deficit, maxGQ));
    } else if (code === "PROP_FLOATING" || code === "PROP_PENETRATION") {
      totalDeficit = addQ(totalDeficit, divQ(w.deficit, ONE));
    } else {
      totalDeficit = addQ(totalDeficit, ONE);
    }
  }
  // Always count discrete errors without a positive-deficit witness as 1 each
  for (const errId of errorIds) {
    if (!coveredErrorIds.has(errId)) {
      totalDeficit = addQ(totalDeficit, ONE);
    }
  }

  // Term 0: validation (25)
  const validationTerm: Q = errorIds.length === 0 ? ONE : ZERO;

  // Term 1: clearance (15)
  let clearanceTerm: Q = ONE;
  for (const w of witnesses) {
    if (w.finding.code === "CORRIDOR_NARROW") {
      // Negative slack relative to limit
      const slack = subQ(w.actual, w.limit);
      const frac = clampQ(divQ(slack, CLEARANCE_SCALE));
      clearanceTerm = minQ(clearanceTerm, frac);
    }
  }

  // Term 2: contact (10)
  const propEntities = b.scene.entities.filter(
    (e) =>
      e.kind === "prop" ||
      e.kind === "doodad" ||
      e.kind === "m2" ||
      e.kind === "door" ||
      e.kind === "chest",
  );
  let contactTerm: Q = ONE;
  if (propEntities.length > 0) {
    const failingProps = new Set<string>();
    for (const w of witnesses) {
      if (
        w.finding.code === "PROP_FLOATING" ||
        w.finding.code === "PROP_PENETRATION" ||
        w.finding.code === "SUPPORT_UNRESOLVED"
      ) {
        failingProps.add(w.entity);
      }
    }
    let okCount = 0n;
    for (const prop of propEntities) {
      if (!failingProps.has(prop.id)) okCount += 1n;
    }
    contactTerm = rational(okCount, BigInt(propEntities.length));
  }

  // Term 3: pullMargin (12)
  let pullMarginTerm: Q = ONE;
  for (const w of witnesses) {
    if (w.finding.code === "PULL_OVERLAP") {
      const margin = subQ(w.actual, w.limit);
      const frac = clampQ(divQ(margin, PULL_MARGIN_SCALE));
      pullMarginTerm = minQ(pullMarginTerm, frac);
    }
  }

  // Term 4: grade (10)
  const maxGrade = Math.max(0.01, b.scene.input.ctx.profile.movement.maxGrade);
  const maxGradeQ = rational(BigInt(Math.round(maxGrade * 1000)), 1000n);
  const slopeWitnesses = witnesses.filter((w) => w.finding.code === "SLOPE_EXCEEDED");
  let gradeTerm: Q = ONE;
  if (slopeWitnesses.length > 0) {
    let sum = ZERO;
    for (const w of slopeWitnesses) {
      sum = addQ(sum, clampQ(subQ(ONE, divQ(w.actual, maxGradeQ))));
    }
    gradeTerm = divQ(sum, rational(BigInt(slopeWitnesses.length), 1n));
  }

  // Term 5: rewards (10)
  const bp = b.scene.input.blueprint;
  const lootIds = new Set<string>();
  for (const lt of bp.lootTables) {
    if (typeof lt["id"] === "string") lootIds.add(lt["id"]);
  }
  let rewardsTerm: Q = ONE;
  if (bp.chests.length > 0) {
    let linked = 0n;
    for (const chest of bp.chests) {
      const ltId = chest["lootTableId"];
      if (typeof ltId === "string" && lootIds.has(ltId)) {
        linked += 1n;
      }
    }
    rewardsTerm = rational(linked, BigInt(bp.chests.length));
  }

  // Term 6: archiveSize (8)
  const targetBytes = BigInt(p.targetMpqBytes);
  const actualBytes = measureArchiveBytes(b);
  const archiveSizeTerm: Q =
    b.members.length > 0 && targetBytes > 0n
      ? clampQ(rational(2n * targetBytes - actualBytes, targetBytes))
      : ZERO;

  // Term 7: pacing (10)
  let pacingTerm: Q = ONE;
  const isInstance =
    typeof bp.map["instanceType"] === "number" && bp.map["instanceType"] > 0;
  if (isInstance) {
    const hasEntrance = bp.portals.some((pt) => pt["role"] === "entrance");
    const hasBoss = bp.encounters.some(
      (en) => en["role"] === "boss" || en["isBoss"] === true,
    );
    const hasRouteIssue = witnesses.some((w) => w.finding.code === "ROUTE_LOCKED");
    if (!hasEntrance || !hasBoss) {
      pacingTerm = rational(1n, 2n);
    } else if (hasRouteIssue) {
      pacingTerm = rational(1n, 2n);
    }
  }

  const terms: readonly (Q | null)[] = [
    validationTerm,
    clearanceTerm,
    contactTerm,
    pullMarginTerm,
    gradeTerm,
    rewardsTerm,
    archiveSizeTerm,
    pacingTerm,
  ];

  return scoreFromTerms(terms, errorIds, totalDeficit, p);
}

/**
 * Compare two scores for ranking.
 * Returns < 0 if `a` is strictly better than `b`,
 * > 0 if `b` is strictly better than `a`,
 * 0 if tied on all three primary criteria (hard errors, deficit, exact score).
 */
export function compareScores(a: Score, b: Score): number {
  if (a.errors.length !== b.errors.length) {
    return a.errors.length - b.errors.length;
  }
  const defCmp = cmpQ(a.deficit, b.deficit);
  if (defCmp !== 0) {
    return defCmp;
  }
  return -cmpQ(a.exact, b.exact);
}

function qString(q: Q): string {
  const [n, d] = rational(q[0], q[1]);
  return d === 1n ? n.toString() : `${n.toString()}/${d.toString()}`;
}

export function toScoreRecord(
  subjectSha256: Sha,
  s: Score,
  p: Policy,
  measurementDigests?: Readonly<Record<string, string>>,
): ScoreRecord {
  const termNumerators: (string | null)[] = [];
  const termDenominators: (string | null)[] = [];
  const activeSet = new Set(p.activeTerms);
  const activeWeights: number[] = [];

  for (let i = 0; i < TERM_ORDER.length; i++) {
    const key = TERM_ORDER[i]!;
    const t = s.terms[i] ?? null;
    if (t === null) {
      termNumerators.push(null);
      termDenominators.push(null);
    } else {
      const [n, d] = rational(t[0], t[1]);
      termNumerators.push(n.toString());
      termDenominators.push(d.toString());
    }
    activeWeights.push(activeSet.has(key) ? p.weights[key] : 0);
  }

  const defaultDigests: Record<string, string> = {
    review: sha256(
      canonical({
        errors: s.errors,
        deficit: qString(s.deficit),
        hundredths: s.hundredths,
      } as unknown as J),
    ),
  };

  return {
    subjectSha256,
    termNumerators,
    termDenominators,
    activeWeights,
    errorIds: [...s.errors],
    normalizedDeficit: qString(s.deficit),
    roundedScoreHundredths: s.hundredths,
    measurementDigests: measurementDigests ?? defaultDigests,
  };
}
