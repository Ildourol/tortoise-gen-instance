/**
 * Clean-room MCVT 145-vertex chunk height grid transformations.
 *
 * Reference provenance (design-only, no code copied):
 * - `stonegiant` `2675c52` (`chunk_mover.hpp`)
 *
 * An `MCVT` chunk stores 145 heights interleaved across 17 rows:
 * - 9 outer rows (9 vertices each): index = `r * 17 + c`      (`r`, `c` in `0..8`)
 * - 8 inner rows (8 vertices each): index = `r * 17 + 9 + c`  (`r`, `c` in `0..7`)
 */

export const MCVT_VERTEX_COUNT = 145;

const OUTER_SIZE = 9;
const INNER_SIZE = 8;
const ROW_STRIDE = OUTER_SIZE + INNER_SIZE; // 17

function assertMcvtLength(heights145: Float32Array): void {
  if (heights145.length !== MCVT_VERTEX_COUNT) {
    throw new RangeError(
      `Expected MCVT height array of length ${MCVT_VERTEX_COUNT}, received ${heights145.length}`,
    );
  }
}

/**
 * Returns a new `Float32Array(145)` containing the input `MCVT` chunk heights
 * rotated 90 degrees clockwise, preserving the 9x9 outer + 8x8 inner interleave.
 */
export function rotateChunkHeights90(heights145: Float32Array): Float32Array {
  assertMcvtLength(heights145);
  const out = new Float32Array(MCVT_VERTEX_COUNT);

  for (let r = 0; r < OUTER_SIZE; r += 1) {
    for (let c = 0; c < OUTER_SIZE; c += 1) {
      const srcIdx = r * ROW_STRIDE + c;
      const dstIdx = c * ROW_STRIDE + (OUTER_SIZE - 1 - r);
      out[dstIdx] = heights145[srcIdx] ?? 0;
    }
  }

  for (let r = 0; r < INNER_SIZE; r += 1) {
    for (let c = 0; c < INNER_SIZE; c += 1) {
      const srcIdx = r * ROW_STRIDE + OUTER_SIZE + c;
      const dstIdx = c * ROW_STRIDE + OUTER_SIZE + (INNER_SIZE - 1 - r);
      out[dstIdx] = heights145[srcIdx] ?? 0;
    }
  }

  return out;
}

/**
 * Returns a new `Float32Array(145)` containing the input `MCVT` chunk heights
 * mirrored horizontally (along the X/column axis), preserving the 9x9 outer + 8x8 inner interleave.
 */
export function mirrorChunkHeightsX(heights145: Float32Array): Float32Array {
  assertMcvtLength(heights145);
  const out = new Float32Array(MCVT_VERTEX_COUNT);

  for (let r = 0; r < OUTER_SIZE; r += 1) {
    const rowBase = r * ROW_STRIDE;
    for (let c = 0; c < OUTER_SIZE; c += 1) {
      out[rowBase + (OUTER_SIZE - 1 - c)] = heights145[rowBase + c] ?? 0;
    }
  }

  for (let r = 0; r < INNER_SIZE; r += 1) {
    const rowBase = r * ROW_STRIDE + OUTER_SIZE;
    for (let c = 0; c < INNER_SIZE; c += 1) {
      out[rowBase + (INNER_SIZE - 1 - c)] = heights145[rowBase + c] ?? 0;
    }
  }

  return out;
}
