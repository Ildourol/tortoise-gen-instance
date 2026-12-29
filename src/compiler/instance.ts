import type { Blueprint, Finding, J } from "../core/types.ts";

export type EncounterEdge = {
  readonly from: string;
  readonly to: string;
  readonly kind: string;
};

export type WipeResetMetadata = {
  readonly respawnAtPortal: string | null;
  readonly resetEncounterIds: readonly string[];
  readonly doorResetIds: readonly string[];
  readonly chestLockedUntilBossDefeated: boolean;
};

export type InstanceGraphResult = {
  readonly startId: string | null;
  readonly reachable: boolean;
  readonly orderedSteps: readonly string[];
  readonly unreachable: readonly string[];
  readonly missingStages: readonly string[];
  readonly wipeReset: WipeResetMetadata;
  readonly findings: readonly Finding[];
};

function asStr(v: J | undefined): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/**
 * Verifies dungeon encounter graph reachability:
 *   portal -> pulls -> boss -> chest -> exit
 * and computes deterministic wipe/reset metadata.
 */
export function analyzeInstanceGraph(bp: Blueprint): InstanceGraphResult {
  const findings: Finding[] = [];
  const portals = bp.portals ?? [];
  const encounters = bp.encounters ?? [];
  const chests = bp.chests ?? [];
  const gen = bp.schemaVersion === 2 ? bp.generation : undefined;
  const rooms = gen?.rooms ?? [];
  const rawEdges = gen?.edges ?? [];
  const states = gen?.encounterStates ?? [];

  const nodes = new Set<string>();
  const adj = new Map<string, string[]>();
  const addNode = (id: string): void => {
    nodes.add(id);
    if (!adj.has(id)) adj.set(id, []);
  };
  const addEdge = (from: string, to: string): void => {
    addNode(from);
    addNode(to);
    const list = adj.get(from)!;
    if (!list.includes(to)) list.push(to);
  };

  let entryPortalId: string | null = null;
  let exitPortalId: string | null = null;
  const pullIds: string[] = [];
  const bossIds: string[] = [];
  const chestIds: string[] = [];
  const doorResetIds: string[] = [];

  for (const r of rooms) {
    const id = asStr(r["id"]);
    if (id) {
      addNode(id);
      if (r["role"] === "door" || r["kind"] === "door") {
        doorResetIds.push(id);
      }
    }
  }

  for (const p of portals) {
    const id = asStr(p["id"]);
    if (!id) continue;
    addNode(id);
    const role = asStr(p["role"]) ?? asStr(p["kind"]);
    if (role === "exit") {
      exitPortalId ??= id;
    } else {
      entryPortalId ??= id;
    }
  }
  if (entryPortalId !== null && exitPortalId === null) {
    exitPortalId = entryPortalId;
  }

  for (const enc of encounters) {
    const id = asStr(enc["id"]);
    if (!id) continue;
    addNode(id);
    const isBoss =
      enc["isBoss"] === true || enc["role"] === "boss" || enc["kind"] === "boss";
    if (isBoss) {
      bossIds.push(id);
    } else {
      pullIds.push(id);
    }
  }

  for (const ch of chests) {
    const id = asStr(ch["id"]);
    if (!id) continue;
    addNode(id);
    chestIds.push(id);
  }

  for (const edge of rawEdges) {
    const from = asStr(edge["from"]);
    const to = asStr(edge["to"]);
    if (from && to) {
      addEdge(from, to);
    }
  }

  // Incorporate explicit encounterState transitions when declared.
  for (const st of states) {
    const from = asStr(st["from"]) ?? asStr(st["id"]);
    const to = asStr(st["to"]) ?? asStr(st["next"]);
    if (from && to) {
      addEdge(from, to);
    }
  }

  // If no explicit edges were supplied, derive linear progression from blueprint order.
  if (rawEdges.length === 0 && states.length === 0 && entryPortalId !== null) {
    const chain: string[] = [
      entryPortalId,
      ...pullIds,
      ...bossIds,
      ...chestIds,
      ...(exitPortalId && exitPortalId !== entryPortalId ? [exitPortalId] : []),
    ];
    for (let i = 0; i < chain.length - 1; i++) {
      addEdge(chain[i]!, chain[i + 1]!);
    }
  }

  const missingStages: string[] = [];
  if (entryPortalId === null) missingStages.push("portal");
  if (pullIds.length === 0) missingStages.push("pulls");
  if (bossIds.length === 0) missingStages.push("boss");
  if (chestIds.length === 0) missingStages.push("chest");
  if (exitPortalId === null) missingStages.push("exit");

  // BFS from entry portal tracking shortest-path depth for progression order check
  const visited = new Set<string>();
  const depth = new Map<string, number>();
  const orderedSteps: string[] = [];
  if (entryPortalId !== null) {
    const queue: string[] = [entryPortalId];
    visited.add(entryPortalId);
    depth.set(entryPortalId, 0);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curDepth = depth.get(cur) ?? 0;
      orderedSteps.push(cur);
      const neighbors = adj.get(cur) ?? [];
      for (const nxt of neighbors) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          depth.set(nxt, curDepth + 1);
          queue.push(nxt);
        }
      }
    }
  }

  // Verify progression order: entrance -> pulls -> boss -> chest -> exit
  const orderViolations: string[] = [];
  const pullDepths = pullIds.filter((id) => depth.has(id)).map((id) => depth.get(id)!);
  const bossDepths = bossIds.filter((id) => depth.has(id)).map((id) => depth.get(id)!);
  const chestDepths = chestIds.filter((id) => depth.has(id)).map((id) => depth.get(id)!);
  if (pullDepths.length > 0 && bossDepths.length > 0) {
    if (Math.max(...pullDepths) >= Math.min(...bossDepths)) {
      orderViolations.push("pulls-before-boss");
    }
  }
  if (bossDepths.length > 0 && chestDepths.length > 0) {
    if (Math.max(...bossDepths) >= Math.min(...chestDepths)) {
      orderViolations.push("boss-before-chest");
    }
  }
  if (
    exitPortalId !== null &&
    exitPortalId !== entryPortalId &&
    depth.has(exitPortalId) &&
    chestDepths.length > 0
  ) {
    if (Math.max(...chestDepths) >= depth.get(exitPortalId)!) {
      orderViolations.push("chest-before-exit");
    }
  }

  const unreachable = [...nodes].filter((n) => !visited.has(n)).sort();
  const requiredReached =
    entryPortalId !== null &&
    bossIds.every((id) => visited.has(id)) &&
    chestIds.every((id) => visited.has(id)) &&
    (exitPortalId === null || visited.has(exitPortalId));

  const reachable =
    missingStages.length === 0 &&
    requiredReached &&
    unreachable.length === 0 &&
    orderViolations.length === 0;

  if (!reachable && (encounters.length > 0 || unreachable.length > 0)) {
    findings.push({
      code: orderViolations.length > 0 && unreachable.length === 0 && missingStages.length === 0
        ? "INSTANCE_GRAPH_ORDER_INVALID"
        : "INSTANCE_GRAPH_UNREACHABLE",
      severity: "warning",
      phase: "geometry",
      message: `Instance encounter graph incomplete (missing: [${missingStages.join(", ")}], unreachable: [${unreachable.join(", ")}], orderViolations: [${orderViolations.join(", ")}]).`,
      remediation: {
        suggestion: "Connect portal -> pulls -> boss -> chest -> exit via generation.edges or encounterStates and include all rooms.",
        targetPointer: "/generation/edges",
      },
    });
  }

  return {
    startId: entryPortalId,
    reachable,
    orderedSteps,
    unreachable,
    missingStages,
    wipeReset: {
      respawnAtPortal: entryPortalId,
      resetEncounterIds: [...pullIds, ...bossIds],
      doorResetIds,
      chestLockedUntilBossDefeated: bossIds.length > 0 && chestIds.length > 0,
    },
    findings,
  };
}
