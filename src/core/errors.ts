import type { Problem } from "./types.ts";

export class HmdError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.message);
    this.name = "HmdError";
    this.problem = Object.freeze({ ...problem });
  }
}

export function compare(a: Problem, b: Problem): number {
  if (a.stage !== b.stage) return a.stage < b.stage ? -1 : 1;
  const ap = a.path ?? "";
  const bp = b.path ?? "";
  if (ap !== bp) return ap < bp ? -1 : 1;
  const ao = a.span === null ? -1 : a.span.start;
  const bo = b.span === null ? -1 : b.span.start;
  if (ao !== bo) return ao < bo ? -1 : 1;
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  return 0;
}
