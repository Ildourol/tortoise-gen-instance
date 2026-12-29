import { HmdError } from "../core/errors.ts";
import type { J, Reply, Request } from "../core/types.ts";

export type ProjectionMeta = {
  readonly fields_missing: readonly string[];
  readonly compacted_paths: readonly string[];
  readonly projected: boolean;
};

const PROJECTION_META = new WeakMap<Reply, ProjectionMeta>();

export function getProjectionMeta(r: Reply): ProjectionMeta {
  return (
    PROJECTION_META.get(r) ?? {
      fields_missing: [],
      compacted_paths: [],
      projected: false,
    }
  );
}

function getByPath(root: Readonly<Record<string, J>>, dotPath: string): { found: true; value: J } | { found: false } {
  const parts = dotPath.split(".");
  let cur: J = root;
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i]!;
    if (cur === null || typeof cur !== "object" || Array.isArray(cur)) {
      return { found: false };
    }
    const rec = cur as Readonly<Record<string, J>>;
    if (!Object.prototype.hasOwnProperty.call(rec, seg)) {
      return { found: false };
    }
    cur = rec[seg]!;
  }
  return { found: true, value: cur };
}

function setByPath(target: Record<string, J>, dotPath: string, value: J): void {
  const parts = dotPath.split(".");
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i]!;
    const existing = cur[seg];
    if (existing !== undefined && existing !== null && typeof existing === "object" && !Array.isArray(existing)) {
      cur = existing as Record<string, J>;
    } else {
      const next: Record<string, J> = {};
      cur[seg] = next;
      cur = next;
    }
  }
  cur[parts[parts.length - 1]!] = value;
}

export function project(q: Request, r: Reply): Reply {
  const rawFields = q.flags.get("fields");
  if (!rawFields || rawFields.length === 0) {
    return r;
  }

  const strict = q.flags.get("fields-strict")?.at(-1) === "true";
  const requested: string[] = [];
  for (const entry of rawFields) {
    for (const part of entry.split(",")) {
      const trimmed = part.trim();
      if (trimmed.length > 0 && !requested.includes(trimmed)) {
        requested.push(trimmed);
      }
    }
  }

  if (requested.length === 0) {
    return r;
  }

  const outData: Record<string, J> = {};
  const missing: string[] = [];

  for (const field of requested) {
    const lookup = getByPath(r.data, field);
    if (!lookup.found) {
      if (strict) {
        throw new HmdError({
          exit: 2,
          code: "FIELD_NOT_FOUND",
          stage: "projection",
          message: `Strict field projection missed path "${field}".`,
          path: field,
          span: null,
          profile: null,
          expected: "present property path",
          observed: field,
          retryable: false,
        });
      }
      missing.push(field);
    } else {
      setByPath(outData, field, lookup.value);
    }
  }

  const projected: Reply = {
    kind: r.kind,
    data: outData,
    warnings: r.warnings,
  };
  PROJECTION_META.set(projected, {
    fields_missing: missing,
    compacted_paths: [],
    projected: true,
  });
  return projected;
}
