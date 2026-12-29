import { HmdError } from "./errors.ts";
import { sha256 } from "./hash.ts";

const utf8Encoder = new TextEncoder();

export function next(state: number): readonly [number, number] {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
  t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
  const word = (t ^ (t >>> 14)) >>> 0;
  return [s, word];
}

export function stream(
  seed: number,
  mapId: number,
  stage: string,
  rule: string,
  x: number,
  y: number,
  ordinal: number,
  purpose: string,
): () => number {
  if (!Number.isFinite(seed)) {
    throw new HmdError({
      exit: 2,
      code: "PRNG_INVALID_SEED",
      stage: "prng",
      message: "PRNG seed must be a finite number.",
      path: null,
      span: null,
      profile: null,
      expected: "finite number",
      observed: String(seed),
      retryable: false,
    });
  }
  const payload = JSON.stringify([
    "hmd-rng-1",
    seed,
    mapId,
    stage,
    rule,
    x,
    y,
    ordinal,
    purpose,
  ]);
  const digestHex = sha256(utf8Encoder.encode(payload));
  const b0 = Number.parseInt(digestHex.slice(0, 2), 16);
  const b1 = Number.parseInt(digestHex.slice(2, 4), 16);
  const b2 = Number.parseInt(digestHex.slice(4, 6), 16);
  const b3 = Number.parseInt(digestHex.slice(6, 8), 16);
  let state = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
  return (): number => {
    const [nextState, word] = next(state);
    state = nextState;
    return word;
  };
}

export function bounded(draw: () => number, n: number, cap: number): number {
  if (!Number.isSafeInteger(n) || n < 1 || n > 0x100000000) {
    throw new HmdError({
      exit: 2,
      code: "PRNG_INVALID_BOUND",
      stage: "prng",
      message: "PRNG bound n must be an integer in 1..2^32.",
      path: null,
      span: null,
      profile: null,
      expected: "1..4294967296",
      observed: n,
      retryable: false,
    });
  }
  if (!Number.isSafeInteger(cap) || cap < 1) {
    throw new HmdError({
      exit: 2,
      code: "PRNG_INVALID_CAP",
      stage: "prng",
      message: "PRNG retry cap must be a positive integer.",
      path: null,
      span: null,
      profile: null,
      expected: ">= 1",
      observed: cap,
      retryable: false,
    });
  }
  const space = 0x100000000;
  const limit = Math.floor(space / n) * n;
  for (let i = 0; i < cap; i++) {
    const word = draw() >>> 0;
    if (word < limit) {
      return word % n;
    }
  }
  throw new HmdError({
    exit: 6,
    code: "PRNG_RETRY_EXHAUSTED",
    stage: "prng",
    message: "PRNG bounded rejection sampling exceeded retry cap.",
    path: null,
    span: null,
    profile: null,
    expected: { cap },
    observed: { n, attempts: cap },
    retryable: false,
  });
}
