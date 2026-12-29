import { HmdError } from "./errors.ts";
import type { Bytes, Length, Offset } from "./types.ts";

export function checkedSize(count: number, stride: number, cap: number): Length {
  if (
    !Number.isSafeInteger(count) ||
    !Number.isSafeInteger(stride) ||
    !Number.isSafeInteger(cap) ||
    count < 0 ||
    stride < 0 ||
    cap < 0
  ) {
    throw new HmdError({
      exit: 2,
      code: "BINARY_INVALID_SIZE",
      stage: "binary",
      message: "Size arguments must be nonnegative safe integers.",
      path: null,
      span: null,
      profile: null,
      expected: "nonnegative safe integers",
      observed: [count, stride, cap],
      retryable: false,
    });
  }
  const big = BigInt(count) * BigInt(stride);
  if (big > BigInt(cap) || big > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new HmdError({
      exit: 6,
      code: "BINARY_SIZE_LIMIT",
      stage: "binary",
      message: "Checked byte size exceeds cap.",
      path: null,
      span: null,
      profile: null,
      expected: { max: cap },
      observed: { count, stride, product: big.toString() },
      retryable: false,
    });
  }
  return Number(big) as Length;
}

export function view(b: Bytes, start: number, size: number): DataView {
  if ((b.buffer as { readonly detached?: boolean }).detached === true) {
    throw new HmdError({
      exit: 2,
      code: "BINARY_DETACHED_BUFFER",
      stage: "binary",
      message: "Backing ArrayBuffer is detached.",
      path: null,
      span: null,
      profile: null,
      expected: "attached ArrayBuffer",
      observed: "detached",
      retryable: false,
    });
  }
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(size) ||
    start < 0 ||
    size < 0
  ) {
    throw new HmdError({
      exit: 2,
      code: "BINARY_INVALID_SPAN",
      stage: "binary",
      message: "View start and size must be nonnegative safe integers.",
      path: null,
      span: null,
      profile: null,
      expected: "nonnegative safe integers",
      observed: [start, size],
      retryable: false,
    });
  }
  if (BigInt(start) + BigInt(size) > BigInt(b.byteLength)) {
    throw new HmdError({
      exit: 2,
      code: "BINARY_OUT_OF_BOUNDS",
      stage: "binary",
      message: "Requested byte span exceeds buffer length.",
      path: null,
      span: { tag: "view", start: start as Offset, size: size as Length, parent: null },
      profile: null,
      expected: { maxEnd: b.byteLength },
      observed: { start, size },
      retryable: false,
    });
  }
  return new DataView(b.buffer, b.byteOffset + start, size);
}
