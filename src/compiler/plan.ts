import { canonical, sha256 } from "../core/hash.ts";
import type {
  ArtifactRoleV1,
  ArtifactRoleV2,
  BuildPlanV1Doc,
  BuildPlanV2Doc,
  InputRefV1,
  InputRefV2,
  Inputs,
  J,
  Plan,
  SubjectRef,
} from "../core/types.ts";

function subjectFromInputs(i: Inputs): SubjectRef {
  const profileSha =
    i.digests.get("profile") ??
    i.digests.get("target") ??
    sha256(canonical(i.ctx.target as unknown as J));
  return {
    projectId: i.blueprint.projectId,
    blueprintSha256: i.source.raw,
    targetProfileId: i.ctx.target.profileId,
    targetProfileSha256: profileSha,
    build: i.ctx.target.client.build,
    locale: i.ctx.target.client.locale,
  };
}

function collectBlockers(i: Inputs): Readonly<Record<string, J>>[] {
  const blockers: Readonly<Record<string, J>>[] = [];
  const bp = i.blueprint;

  if (bp.targetProfileId !== i.ctx.target.profileId) {
    blockers.push({
      code: "PROFILE_MISMATCH",
      message: `Blueprint targets "${bp.targetProfileId}", but loaded profile is "${i.ctx.target.profileId}".`,
      pointer: "/targetProfileId",
    });
  }

  if (bp.schemaVersion === 2 && bp.generation?.source === "global-wmo") {
    if (bp.tiles.length > 0) {
      blockers.push({
        code: "GLOBAL_WMO_NONEMPTY_TILES",
        message: "Global WMO mode requires empty tiles array.",
        pointer: "/tiles",
      });
    }
    if (!bp.generation.globalWmo) {
      blockers.push({
        code: "GLOBAL_WMO_MISSING_BINDING",
        message: "Global WMO mode requires generation.globalWmo binding.",
        pointer: "/generation/globalWmo",
      });
    }
  } else if (bp.tiles.length === 0) {
    blockers.push({
      code: "BLUEPRINT_NO_TILES",
      message: "Terrain mode requires at least one tile.",
      pointer: "/tiles",
    });
  }

  if (bp.artifactRoles.length === 0) {
    blockers.push({
      code: "BLUEPRINT_NO_ROLES",
      message: "Blueprint must request at least one artifact role.",
      pointer: "/artifactRoles",
    });
  }

  return blockers;
}

/**
 * Computes a read-only, uncached dry-run build plan matching v1/build-plan or v2 build-plan.
 */
export async function plan(i: Inputs): Promise<Plan> {
  const bp = i.blueprint;
  const subject = subjectFromInputs(i);
  const blockers = collectBlockers(i);
  const operation: "create-map" | "edit-area" = bp.operation ?? "create-map";
  const ready = blockers.length === 0;

  const baseDigests = [...i.base]
    .map((f) => ({ path: f.path, sha256: sha256(f.bytes), byteCount: f.bytes.byteLength }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const planSeed = {
    projectId: bp.projectId,
    blueprintSha256: i.source.raw,
    profileId: i.ctx.target.profileId,
    operation,
    roles: bp.artifactRoles,
    seed: i.pack.seed,
    base: baseDigests,
  };
  const planId = `plan-${sha256(canonical(planSeed)).slice(0, 16)}`;

  const changes: Readonly<Record<string, J>>[] = [];
  if (bp.schemaVersion === 2 && bp.generation?.source === "global-wmo") {
    changes.push({ kind: "global-wmo", rootAssetId: bp.generation.globalWmo?.rootAssetId ?? "" });
  } else {
    for (const t of bp.tiles) {
      const tx = t["tileX"] ?? t["x"] ?? 0;
      const ty = t["tileY"] ?? t["y"] ?? 0;
      changes.push({ kind: operation === "edit-area" ? "area-tile" : "new-tile", tileX: tx, tileY: ty });
    }
  }

  if (bp.schemaVersion === 1) {
    const inputsV1: InputRefV1[] = [
      {
        kind: "blueprint",
        id: bp.projectId,
        sha256: i.source.raw,
        sourceAlias: "blueprint",
      },
      {
        kind: "profile",
        id: i.ctx.target.profileId,
        sha256: subject.targetProfileSha256,
        sourceAlias: "target",
      },
      {
        kind: "catalog",
        id: i.catalog.document.catalogId,
        sha256: i.digests.get("catalog") ?? sha256(canonical(i.catalog.document as unknown as J)),
        sourceAlias: "catalog",
      },
      {
        kind: "allocation",
        id: i.ledger.allocationId,
        sha256: i.digests.get("ledger") ?? sha256(canonical(i.ledger as unknown as J)),
        sourceAlias: "ledger",
      },
    ];
    const docV1: BuildPlanV1Doc = {
      schemaVersion: 1,
      planId,
      subject,
      inputs: inputsV1,
      operation,
      requestedRoles: bp.artifactRoles as readonly ArtifactRoleV1[],
      steps: [
        { id: "allocate", phase: "plan", action: "allocate-ids" },
        { id: "lower", phase: "normalize", action: "lower-scene" },
        { id: "geometry", phase: "geometry", action: "review-geometry" },
        { id: "emit", phase: "emit", action: "emit-artifacts" },
        { id: "verify", phase: "verify", action: "independent-readback" },
      ],
      changes,
      blockers,
      ready,
    };
    return docV1;
  }

  const inputsV2: InputRefV2[] = [
    {
      kind: "blueprint",
      id: bp.projectId,
      sha256: i.source.raw,
      sourceAlias: "blueprint",
    },
    {
      kind: "profile",
      id: i.ctx.target.profileId,
      sha256: subject.targetProfileSha256,
      sourceAlias: "target",
    },
    {
      kind: "catalog",
      id: i.catalog.document.catalogId,
      sha256: i.digests.get("catalog") ?? sha256(canonical(i.catalog.document as unknown as J)),
      sourceAlias: "catalog",
    },
    {
      kind: "allocation",
      id: i.ledger.allocationId,
      sha256: i.digests.get("ledger") ?? sha256(canonical(i.ledger as unknown as J)),
      sourceAlias: "ledger",
    },
    ...(i.server
      ? [
          {
            kind: "server" as const,
            id: i.server.serverId,
            sha256:
              i.digests.get("server") ?? sha256(canonical(i.server as unknown as J)),
            sourceAlias: "server",
          },
        ]
      : []),
  ];

  const roles = bp.artifactRoles as readonly ArtifactRoleV2[];
  const hasRole = (r: ArtifactRoleV2): boolean => roles.includes(r);
  const pickRoles = (list: readonly ArtifactRoleV2[]): ArtifactRoleV2[] =>
    list.filter(hasRole);

  const docV2: BuildPlanV2Doc = {
    schemaVersion: 2,
    planId,
    subject,
    inputs: inputsV2,
    operation,
    requestedRoles: roles,
    steps: [
      {
        id: "allocate",
        phase: "plan",
        action: "allocate-ids",
        dependsOn: [],
        producesRoles: pickRoles(["id-allocation"]),
      },
      {
        id: "lower-terrain",
        phase: "normalize",
        action: "lower-scene-and-generate-terrain",
        dependsOn: ["allocate"],
        producesRoles: [],
      },
      {
        id: "geometry-review",
        phase: "geometry",
        action: "review-geometry",
        dependsOn: ["lower-terrain"],
        producesRoles: pickRoles(["diagnostics", "validation-report"]),
      },
      {
        id: "emit-client",
        phase: "emit",
        action: "emit-client-formats",
        dependsOn: ["geometry-review"],
        producesRoles: pickRoles([
          "client-adt",
          "client-wdt",
          "client-wdl",
          "client-dbc",
          "client-blp",
          "client-minimap-index",
          "client-mpq",
          "client-archive-index",
          "client-install-notes",
          "preview-png",
        ]),
      },
      {
        id: "emit-server",
        phase: "emit",
        action: "emit-server-and-playtest",
        dependsOn: ["geometry-review"],
        producesRoles: pickRoles([
          "server-ownership",
          "server-forward-sql",
          "server-rollback-sql",
          "server-instance-module",
          "server-extractor-script",
          "server-extractor-checklist",
          "turtle-agent-plan",
        ]),
      },
      {
        id: "verify-readback",
        phase: "verify",
        action: "independent-readback-verify",
        dependsOn: ["emit-client", "emit-server"],
        producesRoles: [],
      },
    ],
    changes,
    blockers,
    ready,
  };
  return docV2;
}
