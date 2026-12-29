import { HmdError } from "./errors.ts";
import type { Chunk, Ctx, Frame, Pose, ProfileId, Q, V } from "./types.ts";

const MAX_DECIMAL_SHIFT = 1024n;

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function rational(n: bigint, d: bigint): Q {
  if (d === 0n) {
    throw new HmdError({
      exit: 2,
      code: "COORD_DIV_ZERO",
      stage: "coords",
      message: "Rational denominator must be nonzero.",
      path: null,
      span: null,
      profile: null,
      expected: "d != 0",
      observed: [n.toString(), d.toString()],
      retryable: false,
    });
  }
  if (n === 0n) return [0n, 1n];
  const sign = d < 0n ? -1n : 1n;
  const sn = n * sign;
  const sd = d * sign;
  const g = gcd(sn, sd);
  return [sn / g, sd / g];
}

export function addQ(a: Q, b: Q): Q {
  return rational(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
}

export function subQ(a: Q, b: Q): Q {
  return rational(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
}

export function mulQ(a: Q, b: Q): Q {
  return rational(a[0] * b[0], a[1] * b[1]);
}

export function divQ(a: Q, b: Q): Q {
  if (b[0] === 0n) {
    throw new HmdError({
      exit: 2,
      code: "COORD_DIV_ZERO",
      stage: "coords",
      message: "Division by zero rational.",
      path: null,
      span: null,
      profile: null,
      expected: "nonzero divisor",
      observed: [b[0].toString(), b[1].toString()],
      retryable: false,
    });
  }
  return rational(a[0] * b[1], a[1] * b[0]);
}

export function cmpQ(a: Q, b: Q): number {
  if (a[1] === 0n || b[1] === 0n) {
    throw new HmdError({
      exit: 2,
      code: "COORD_DIV_ZERO",
      stage: "coords",
      message: "Rational denominator must be nonzero.",
      path: null,
      span: null,
      profile: null,
      expected: "d != 0",
      observed: [a[1].toString(), b[1].toString()],
      retryable: false,
    });
  }
  const an = a[1] < 0n ? -a[0] : a[0];
  const ad = a[1] < 0n ? -a[1] : a[1];
  const bn = b[1] < 0n ? -b[0] : b[0];
  const bd = b[1] < 0n ? -b[1] : b[1];
  const lhs = an * bd;
  const rhs = bn * ad;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

export function floorQ(a: Q): bigint {
  const [n, d] = rational(a[0], a[1]);
  const q = n / d;
  const r = n % d;
  return r < 0n ? q - 1n : q;
}

export function parseDecimalQ(lexeme: string): Q {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(lexeme);
  if (!m) {
    throw new HmdError({
      exit: 2,
      code: "COORD_INVALID_DECIMAL",
      stage: "coords",
      message: "Invalid decimal lexeme.",
      path: null,
      span: null,
      profile: null,
      expected: "decimal string",
      observed: lexeme,
      retryable: false,
    });
  }
  const neg = m[1] === "-";
  const intPart = m[2]!;
  const fracPart = m[3] ?? "";
  const expPart = m[4] ? BigInt(m[4]) : 0n;
  let num = BigInt(intPart + fracPart);
  if (neg) num = -num;
  if (num === 0n) return [0n, 1n];
  const shift = expPart - BigInt(fracPart.length);
  if (shift > MAX_DECIMAL_SHIFT || shift < -MAX_DECIMAL_SHIFT) {
    throw new HmdError({
      exit: 2,
      code: "COORD_DECIMAL_EXPONENT_LIMIT",
      stage: "coords",
      message: `Decimal exponent shift ${shift.toString()} exceeds bound +/-${MAX_DECIMAL_SHIFT.toString()}.`,
      path: null,
      span: null,
      profile: null,
      expected: "abs(shift) <= 1024",
      observed: shift.toString(),
      retryable: false,
    });
  }
  if (shift >= 0n) {
    return rational(num * 10n ** shift, 1n);
  }
  return rational(num, 10n ** -shift);
}

const ORIGIN_YARDS: Q = rational(51200n, 3n);
const ZERO: Q = [0n, 1n];

function locateAxis(d: Q, axis: "x" | "y"): readonly [number, number] {
  const [p, q] = rational(d[0], d[1]);
  if (3n * p < 0n || 3n * p >= 102400n * q) {
    throw new HmdError({
      exit: 2,
      code: "COORD_OUT_OF_RANGE",
      stage: "coords",
      message: `Coordinate ${axis} is outside the half-open map range [0, 64*T).`,
      path: null,
      span: null,
      profile: null,
      expected: "0 <= 3*p < 102400*q",
      observed: { axis, p: p.toString(), q: q.toString() },
      retryable: false,
    });
  }
  const g = floorQ(rational(3n * p, 100n * q));
  const tile = Number(g / 16n);
  const local = Number(g % 16n);
  return [tile, local];
}

export function locate(d: V): Chunk {
  const [tx, cx] = locateAxis(d[0], "x");
  const [ty, cy] = locateAxis(d[1], "y");
  return { tile: [tx, ty], local: [cx, cy] };
}

function normalizeQuarterTurn(yawDeg: Q): 0 | 90 | 180 | 270 {
  const rem = floorQ(divQ(yawDeg, [360n, 1n]));
  const norm = subQ(yawDeg, mulQ([rem, 1n], [360n, 1n]));
  if (cmpQ(norm, ZERO) === 0) return 0;
  if (cmpQ(norm, [90n, 1n]) === 0) return 90;
  if (cmpQ(norm, [180n, 1n]) === 0) return 180;
  if (cmpQ(norm, [270n, 1n]) === 0) return 270;
  throw new HmdError({
    exit: 6,
    code: "COORD_UNSUPPORTED_ROTATION",
    stage: "coords",
    message: "Only exact quarter-turn yaw angles (0, 90, 180, 270 deg) are supported in exact rational mode.",
    path: null,
    span: null,
    profile: null,
    expected: [0, 90, 180, 270],
    observed: [norm[0].toString(), norm[1].toString()],
    retryable: false,
  });
}

function rotateZ(v: V, yawDeg: Q, inverse: boolean): V {
  const q = normalizeQuarterTurn(yawDeg);
  const eff = inverse ? (((360 - q) % 360) as 0 | 90 | 180 | 270) : q;
  const [x, y, z] = v;
  switch (eff) {
    case 0:
      return [x, y, z];
    case 90:
      return [rational(-y[0], y[1]), x, z];
    case 180:
      return [rational(-x[0], x[1]), rational(-y[0], y[1]), z];
    case 270:
      return [y, rational(-x[0], x[1]), z];
  }
}

export function transform(v: V, from: Frame, to: Frame, p: Pose, c: Ctx): V {
  const yawConv = c.profile.transform.yawConvention;
  if (yawConv !== "ccw-z-up") {
    throw new HmdError({
      exit: 6,
      code: "COORD_UNSUPPORTED_YAW_CONVENTION",
      stage: "coords",
      message: `Unsupported yawConvention "${String(yawConv)}".`,
      path: null,
      span: null,
      profile: c.profile.profileId as ProfileId,
      expected: "ccw-z-up",
      observed: String(yawConv),
      retryable: false,
    });
  }
  if (from === to) return v;
  if (from === "L" || to === "L") {
    const [sn] = rational(p.scale[0], p.scale[1]);
    if (sn === 0n) {
      throw new HmdError({
        exit: 2,
        code: "COORD_INVALID_SCALE",
        stage: "coords",
        message: "Pose scale must be nonzero.",
        path: null,
        span: null,
        profile: c.profile.profileId as ProfileId,
        expected: "scale != 0",
        observed: [p.scale[0].toString(), p.scale[1].toString()],
        retryable: false,
      });
    }
  }

  // Convert source frame to canonical P = (E, N, Z)
  let canonicalP: V;
  switch (from) {
    case "P":
      canonicalP = v;
      break;
    case "W":
      // P = (-Wy, Wx, Wz)
      canonicalP = [rational(-v[1][0], v[1][1]), v[0], v[2]];
      break;
    case "D":
      // D = (O + E, O - N, Z) => E = Dx - O, N = O - Dy
      canonicalP = [subQ(v[0], ORIGIN_YARDS), subQ(ORIGIN_YARDS, v[1]), v[2]];
      break;
    case "L": {
      const scaled: V = [
        mulQ(v[0], p.scale),
        mulQ(v[1], p.scale),
        mulQ(v[2], p.scale),
      ];
      const rot = rotateZ(scaled, p.yaw, false);
      canonicalP = [
        addQ(p.anchor[0], rot[0]),
        addQ(p.anchor[1], rot[1]),
        addQ(p.anchor[2], rot[2]),
      ];
      break;
    }
  }

  // Convert canonical P = (E, N, Z) to target frame
  switch (to) {
    case "P":
      return canonicalP;
    case "W":
      // W = (N, -E, Z)
      return [canonicalP[1], rational(-canonicalP[0][0], canonicalP[0][1]), canonicalP[2]];
    case "D":
      // D = (O + E, O - N, Z)
      return [addQ(ORIGIN_YARDS, canonicalP[0]), subQ(ORIGIN_YARDS, canonicalP[1]), canonicalP[2]];
    case "L": {
      const diff: V = [
        subQ(canonicalP[0], p.anchor[0]),
        subQ(canonicalP[1], p.anchor[1]),
        subQ(canonicalP[2], p.anchor[2]),
      ];
      const unrot = rotateZ(diff, p.yaw, true);
      return [
        divQ(unrot[0], p.scale),
        divQ(unrot[1], p.scale),
        divQ(unrot[2], p.scale),
      ];
    }
  }
}
