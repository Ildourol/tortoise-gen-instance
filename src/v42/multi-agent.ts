import { canonical, sha256 } from "../core/hash.ts";
import type { J } from "../core/types.ts";

export type AgentRole =
  | "multimodal-analyst"
  | "layout-designer"
  | "atmosphere-artist"
  | "encounter-designer"
  | "patrol-designer"
  | "compiler-steward"
  | "qa-reviewer"
  | "playtest-runner";

export type CreativityLevel = "conservative" | "balanced" | "imaginative";

export type T3DelegatePayload = {
  readonly role: "research" | "implementation" | "review" | "test";
  readonly title: string;
  readonly mode: "async";
  readonly task: string;
  readonly suggestedProvider?: string;
};

export type WorkPacket = {
  readonly packetId: string;
  readonly wave: number;
  readonly role: AgentRole;
  readonly dependsOn: readonly string[];
  readonly exclusiveWritePaths: readonly string[];
  readonly readOnlyPaths: readonly string[];
  readonly expectedOutputs: readonly string[];
  readonly verificationCommand: string;
  readonly status: "pending" | "blocked";
  readonly blockers: readonly string[];
  readonly t3DelegatePayload: T3DelegatePayload;
};

export type MultiAgentSource = {
  readonly id: string;
  readonly kind: "video" | "image" | "description" | "transcript" | "existing-map";
  readonly ref: string;
};

export type MultiAgentWorkflowInput = {
  readonly projectId: string;
  readonly title: string;
  readonly themeId: string;
  readonly mode: string;
  readonly creativityLevel?: CreativityLevel;
  readonly sources: readonly MultiAgentSource[];
  readonly includePlaytest?: boolean;
  readonly liveRealmApproved?: boolean;
  readonly preferredProviders?: readonly string[];
  readonly outDir?: string;
};

export type OwnershipConflict = {
  readonly wave: number;
  readonly path: string;
  readonly packetIds: readonly [string, string];
};

export type MultiAgentWorkflowPlan = {
  readonly version: 1;
  readonly planId: string;
  readonly projectId: string;
  readonly title: string;
  readonly mode: string;
  readonly creativityLevel: CreativityLevel | null;
  readonly totalWaves: number;
  readonly maxParallelism: number;
  readonly packets: readonly WorkPacket[];
  readonly ownershipConflicts: readonly OwnershipConflict[];
  readonly deterministicDigest: string;
};

const READ_ONLY_BOUNDARIES: readonly string[] = Object.freeze([
  "references/",
  "docs/prompts/",
  "C:\\Users\\Admin\\AntigravityProfiles\\Projects Twow",
]);

const PROTECTED_WRITE_ERROR =
  "outDir must be a safe workspace-relative path without traversal ('..') or absolute prefixes.";

function normalizeProjectSlug(projectId: string): string {
  const cleaned = projectId
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/g, "-")
    .replaceAll(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned.length > 0 ? cleaned : "dungeon";
}

function normalizeSafeOutDir(rawOutDir: string | undefined, projectId: string): string {
  if (rawOutDir === undefined) {
    return `artifacts/multi-agent/${normalizeProjectSlug(projectId)}`;
  }

  const trimmed = rawOutDir.trim();
  if (trimmed.length === 0) {
    throw new Error(`${PROTECTED_WRITE_ERROR} Received empty outDir.`);
  }
  if (trimmed.includes("\0")) {
    throw new Error(`${PROTECTED_WRITE_ERROR} Received null byte in "${rawOutDir}".`);
  }

  const posix = trimmed.replaceAll("\\", "/");
  // Reject POSIX absolute (/foo), UNC (//server/share), and Windows drive absolute (C:/foo, C:foo).
  if (posix.startsWith("/") || /^[A-Za-z]:/.test(posix)) {
    throw new Error(`${PROTECTED_WRITE_ERROR} Received absolute path "${rawOutDir}".`);
  }

  const rawSegments = posix.split("/");
  const cleanSegments: string[] = [];
  for (const segment of rawSegments) {
    if (segment.length === 0 || segment === ".") {
      continue;
    }
    if (segment === "..") {
      throw new Error(`${PROTECTED_WRITE_ERROR} Path traversal detected in "${rawOutDir}".`);
    }
    cleanSegments.push(segment);
  }

  if (cleanSegments.length === 0) {
    throw new Error(`${PROTECTED_WRITE_ERROR} outDir resolves to repository root: "${rawOutDir}".`);
  }

  return cleanSegments.join("/");
}

function normalizeOwnershipPath(rawPath: string): string {
  const posix = rawPath.trim().replaceAll("\\", "/").replaceAll(/\/+/g, "/");
  const strippedLeading = posix.replace(/^(?:\.\/)+/, "");
  const strippedTrailing = strippedLeading.replace(/\/+$/, "");
  return strippedTrailing.toLowerCase();
}

function findOverlapPath(pathA: string, pathB: string): string | null {
  const a = normalizeOwnershipPath(pathA);
  const b = normalizeOwnershipPath(pathB);
  if (a.length === 0 || b.length === 0) {
    return null;
  }
  if (a === b) {
    return rawOrNormalized(pathA, a);
  }
  if (b.startsWith(`${a}/`)) {
    return rawOrNormalized(pathA, a);
  }
  if (a.startsWith(`${b}/`)) {
    return rawOrNormalized(pathB, b);
  }
  return null;
}

function rawOrNormalized(raw: string, normalized: string): string {
  const cleaned = raw.trim().replaceAll("\\", "/").replaceAll(/\/+/g, "/").replace(/^(?:\.\/)+/, "");
  return cleaned.length > 0 ? cleaned : normalized;
}

export function validateWorkPacketOwnership(
  packets: readonly WorkPacket[],
): readonly OwnershipConflict[] {
  const byWave = new Map<number, WorkPacket[]>();
  for (const packet of packets) {
    const bucket = byWave.get(packet.wave);
    if (bucket !== undefined) {
      bucket.push(packet);
    } else {
      byWave.set(packet.wave, [packet]);
    }
  }

  const conflicts: OwnershipConflict[] = [];
  const seenKeys = new Set<string>();
  const waves = [...byWave.keys()].sort((a, b) => a - b);

  for (const wave of waves) {
    const wavePackets = [...(byWave.get(wave) ?? [])].sort((a, b) =>
      a.packetId.localeCompare(b.packetId),
    );
    for (let i = 0; i < wavePackets.length; i++) {
      const left = wavePackets[i]!;
      for (let j = i + 1; j < wavePackets.length; j++) {
        const right = wavePackets[j]!;
        for (const leftPath of left.exclusiveWritePaths) {
          for (const rightPath of right.exclusiveWritePaths) {
            const overlap = findOverlapPath(leftPath, rightPath);
            if (overlap !== null) {
              const dedupeKey = `${wave}\0${normalizeOwnershipPath(overlap)}\0${left.packetId}\0${right.packetId}`;
              if (!seenKeys.has(dedupeKey)) {
                seenKeys.add(dedupeKey);
                conflicts.push({
                  wave,
                  path: overlap,
                  packetIds: [left.packetId, right.packetId],
                });
              }
            }
          }
        }
      }
    }
  }

  return conflicts;
}

function compareSources(a: MultiAgentSource, b: MultiAgentSource): number {
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
  if (a.ref !== b.ref) return a.ref < b.ref ? -1 : 1;
  return 0;
}

function buildDelegateTask(params: {
  readonly packetId: string;
  readonly wave: number;
  readonly role: AgentRole;
  readonly projectId: string;
  readonly themeId: string;
  readonly mode: string;
  readonly objective: string;
  readonly extraInstructions: readonly string[];
  readonly exclusiveWritePaths: readonly string[];
  readonly readOnlyPaths: readonly string[];
  readonly expectedOutputs: readonly string[];
  readonly verificationCommand: string;
  readonly blockers: readonly string[];
}): string {
  const writeList =
    params.exclusiveWritePaths.length > 0
      ? params.exclusiveWritePaths.map((p) => `- ${p}`).join("\n")
      : "- (none — read-only packet)";
  const readOnlyList = params.readOnlyPaths.map((p) => `- ${p}`).join("\n");
  const outputList = params.expectedOutputs.map((p) => `- ${p}`).join("\n");
  const extraBlock =
    params.extraInstructions.length > 0
      ? `\nMode & quality instructions:\n${params.extraInstructions.map((l) => `- ${l}`).join("\n")}\n`
      : "";
  const blockerBlock =
    params.blockers.length > 0
      ? `\nBlockers:\n${params.blockers.map((b) => `- ${b}`).join("\n")}\n`
      : "";

  return [
    `Packet: ${params.packetId} (Wave ${params.wave}, role: ${params.role})`,
    `Project: ${params.projectId} | Theme: ${params.themeId} | Mode: ${params.mode}`,
    `Objective: ${params.objective}`,
    extraBlock.trimEnd(),
    `Exclusive write allowlist:\n${writeList}`,
    `Strict read-only boundaries (do NOT modify or access outside policy):\n${readOnlyList}`,
    `Expected outputs:\n${outputList}`,
    `Verification: ${params.verificationCommand}`,
    blockerBlock.trimEnd(),
  ]
    .filter((section) => section.length > 0)
    .join("\n\n");
}

function packetToJson(packet: WorkPacket): J {
  const payload: Record<string, J> = {
    role: packet.t3DelegatePayload.role,
    title: packet.t3DelegatePayload.title,
    mode: packet.t3DelegatePayload.mode,
    task: packet.t3DelegatePayload.task,
  };
  if (packet.t3DelegatePayload.suggestedProvider !== undefined) {
    payload["suggestedProvider"] = packet.t3DelegatePayload.suggestedProvider;
  }

  return {
    packetId: packet.packetId,
    wave: packet.wave,
    role: packet.role,
    dependsOn: [...packet.dependsOn],
    exclusiveWritePaths: [...packet.exclusiveWritePaths],
    readOnlyPaths: [...packet.readOnlyPaths],
    expectedOutputs: [...packet.expectedOutputs],
    verificationCommand: packet.verificationCommand,
    status: packet.status,
    blockers: [...packet.blockers],
    t3DelegatePayload: payload,
  };
}

function conflictToJson(conflict: OwnershipConflict): J {
  return {
    wave: conflict.wave,
    path: conflict.path,
    packetIds: [conflict.packetIds[0], conflict.packetIds[1]],
  };
}

export function planMultiAgentDungeonWorkflow(
  input: MultiAgentWorkflowInput,
): MultiAgentWorkflowPlan {
  const projectId = input.projectId.trim();
  const title = input.title.trim();
  const themeId = input.themeId.trim();
  const mode = input.mode.trim();
  if (projectId.length === 0) {
    throw new Error("projectId must be a non-empty string.");
  }
  if (themeId.length === 0) {
    throw new Error("themeId must be a non-empty string.");
  }
  if (mode.length === 0) {
    throw new Error("mode must be a non-empty string.");
  }

  const outDir = normalizeSafeOutDir(input.outDir, projectId);
  const isCreative = mode.toLowerCase() === "creative";
  const creativityLevel: CreativityLevel | null =
    input.creativityLevel ?? (isCreative ? "balanced" : null);
  const sortedSources = [...input.sources].sort(compareSources);
  const providers = (input.preferredProviders ?? [])
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const includePlaytest = input.includePlaytest !== false;

  const isLiveMode = mode.toLowerCase().includes("live");
  const liveRealmBlocked =
    input.liveRealmApproved === false || (isLiveMode && input.liveRealmApproved !== true);

  let providerCursor = 0;
  const nextProvider = (): string | undefined => {
    if (providers.length === 0) return undefined;
    const picked = providers[providerCursor % providers.length]!;
    providerCursor += 1;
    return picked;
  };

  const makePayload = (params: {
    readonly delegateRole: T3DelegatePayload["role"];
    readonly title: string;
    readonly task: string;
  }): T3DelegatePayload => {
    const suggestedProvider = nextProvider();
    if (suggestedProvider !== undefined) {
      return {
        role: params.delegateRole,
        title: params.title,
        mode: "async",
        task: params.task,
        suggestedProvider,
      };
    }
    return {
      role: params.delegateRole,
      title: params.title,
      mode: "async",
      task: params.task,
    };
  };

  const packets: WorkPacket[] = [];

  // Wave 1: optional multimodal ingest (only when sources.length > 0)
  const hasWave1 = sortedSources.length > 0;
  if (hasWave1) {
    const packetId = "multimodal-ingest";
    const exclusiveWritePaths = [`${outDir}/observations/`];
    const readOnlyPaths = [...READ_ONLY_BOUNDARIES];
    const expectedOutputs = [
      `${outDir}/observations/observations.json`,
      `${outDir}/observations/video-coverage.json`,
    ];
    const verificationCommand = `npm run check`;
    const sourceSummary = sortedSources
      .map((s) => `${s.id} (${s.kind}): ${s.ref}`)
      .join("; ");
    const task = buildDelegateTask({
      packetId,
      wave: 1,
      role: "multimodal-analyst",
      projectId,
      themeId,
      mode,
      objective: `Ingest ${sortedSources.length} source(s) into grounded observation records with explicit fact/inferred/invented tags.`,
      extraInstructions: [
        `Sources: ${sourceSummary}`,
        "Never fabricate visual, audio, or transcript evidence; mark uncertain claims explicitly.",
      ],
      exclusiveWritePaths,
      readOnlyPaths,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 1,
      role: "multimodal-analyst",
      dependsOn: [],
      exclusiveWritePaths,
      readOnlyPaths,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "research",
        title: `Wave 1: Multimodal ingest for ${title}`,
        task,
      }),
    });
  }

  const wave2DependsOn: readonly string[] = hasWave1 ? ["multimodal-ingest"] : [];
  const wave2ReadOnly = hasWave1
    ? [...READ_ONLY_BOUNDARIES, `${outDir}/observations/`]
    : [...READ_ONLY_BOUNDARIES];

  // Wave 2: 4 parallel specialist packets with strictly disjoint write roots
  {
    const packetId = "layout-creative";
    const exclusiveWritePaths = [`${outDir}/layout/`];
    const expectedOutputs = [
      `${outDir}/layout/spatial-graph.json`,
      `${outDir}/layout/reconstruction-spec.json`,
    ];
    const verificationCommand = `npm run check`;
    const extraInstructions: string[] = isCreative
      ? [
          `creativityLevel: ${creativityLevel}`,
          "Apply pluggable creative layout passes (macro-rooms, elevation rhythm, sightline loops, shortcut gates) deterministically.",
          "Tag invented spatial features separately from observed facts and inferences.",
        ]
      : [
          "Construct deterministic spatial graph and room/corridor topology respecting theme bounds.",
          creativityLevel !== null
            ? `creativityLevel: ${creativityLevel}`
            : "Preserve observed proportions without unrequested embellishments.",
        ];
    const task = buildDelegateTask({
      packetId,
      wave: 2,
      role: "layout-designer",
      projectId,
      themeId,
      mode,
      objective: isCreative
        ? `Design a creative dungeon spatial graph and reconstruction spec at creativityLevel="${creativityLevel}" for theme "${themeId}".`
        : `Design the deterministic dungeon spatial graph and reconstruction spec for theme "${themeId}".`,
      extraInstructions,
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 2,
      role: "layout-designer",
      dependsOn: wave2DependsOn,
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "implementation",
        title: `Wave 2: Layout design for ${title}`,
        task,
      }),
    });
  }

  {
    const packetId = "visual-atmosphere";
    const exclusiveWritePaths = [`${outDir}/atmosphere/`];
    const expectedOutputs = [
      `${outDir}/atmosphere/palette.json`,
      `${outDir}/atmosphere/lighting-and-fog.json`,
    ];
    const verificationCommand = `npm run check`;
    const task = buildDelegateTask({
      packetId,
      wave: 2,
      role: "atmosphere-artist",
      projectId,
      themeId,
      mode,
      objective: `Author lighting, fog, ambient color palette, and prop mood presets for theme "${themeId}".`,
      extraInstructions: [
        "Use deterministic palette values and cite source observations when grounded in media.",
      ],
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 2,
      role: "atmosphere-artist",
      dependsOn: wave2DependsOn,
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "implementation",
        title: `Wave 2: Atmosphere design for ${title}`,
        task,
      }),
    });
  }

  {
    const packetId = "encounter-fsm";
    const exclusiveWritePaths = [`${outDir}/encounters/`];
    const expectedOutputs = [`${outDir}/encounters/encounter-fsm.json`];
    const verificationCommand = `npm run check`;
    const task = buildDelegateTask({
      packetId,
      wave: 2,
      role: "encounter-designer",
      projectId,
      themeId,
      mode,
      objective: `Design deterministic boss/trash encounter FSM definitions with explicit states, transitions, and reset invariants for theme "${themeId}".`,
      extraInstructions: [
        "Ensure every state transition is deterministic and reachable from the initial state.",
      ],
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 2,
      role: "encounter-designer",
      dependsOn: wave2DependsOn,
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "implementation",
        title: `Wave 2: Encounter FSM for ${title}`,
        task,
      }),
    });
  }

  {
    const packetId = "patrol-graph";
    const exclusiveWritePaths = [`${outDir}/patrols/`];
    const expectedOutputs = [`${outDir}/patrols/patrol-graph.json`];
    const verificationCommand = `npm run check`;
    const task = buildDelegateTask({
      packetId,
      wave: 2,
      role: "patrol-designer",
      projectId,
      themeId,
      mode,
      objective: `Author waypoint patrol graphs, leash bounds, and idle dwell timings for theme "${themeId}".`,
      extraInstructions: [
        "Keep patrol routes deterministic and free of unreachable disconnected nodes.",
      ],
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 2,
      role: "patrol-designer",
      dependsOn: wave2DependsOn,
      exclusiveWritePaths,
      readOnlyPaths: wave2ReadOnly,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "implementation",
        title: `Wave 2: Patrol graph for ${title}`,
        task,
      }),
    });
  }

  // Wave 3: compile & preview
  const wave3DependsOn = [
    "layout-creative",
    "visual-atmosphere",
    "encounter-fsm",
    "patrol-graph",
  ];
  const wave3ReadOnly = [
    ...wave2ReadOnly,
    `${outDir}/layout/`,
    `${outDir}/atmosphere/`,
    `${outDir}/encounters/`,
    `${outDir}/patrols/`,
  ];
  {
    const packetId = "compile-and-preview";
    const exclusiveWritePaths = [`${outDir}/bundle/`, `${outDir}/preview/`];
    const expectedOutputs = [
      `${outDir}/bundle/manifest.json`,
      `${outDir}/preview/overview.json`,
    ];
    const verificationCommand = `npm run verify`;
    const task = buildDelegateTask({
      packetId,
      wave: 3,
      role: "compiler-steward",
      projectId,
      themeId,
      mode,
      objective:
        "Compile Wave 2 outputs into a deterministic bundle manifest and generate offline preview artifacts.",
      extraInstructions: [
        "Verify SHA-256 digests and canonical JSON output across repeated runs.",
      ],
      exclusiveWritePaths,
      readOnlyPaths: wave3ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 3,
      role: "compiler-steward",
      dependsOn: wave3DependsOn,
      exclusiveWritePaths,
      readOnlyPaths: wave3ReadOnly,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "implementation",
        title: `Wave 3: Compile and preview for ${title}`,
        task,
      }),
    });
  }

  // Wave 4: independent read-only review
  const wave4ReadOnly = [...wave3ReadOnly, `${outDir}/bundle/`, `${outDir}/preview/`];
  {
    const packetId = "independent-review";
    const exclusiveWritePaths: readonly string[] = [];
    const expectedOutputs = ["review report via message (no file edits)"];
    const verificationCommand = `npm run check && npm test`;
    const task = buildDelegateTask({
      packetId,
      wave: 4,
      role: "qa-reviewer",
      projectId,
      themeId,
      mode,
      objective:
        "Perform an independent read-only audit of all generated artifacts for fact/inferred/invented honesty, determinism, security, and license compliance.",
      extraInstructions: [
        "Confirm no files in references/, docs/prompts/, or Projects Twow were modified.",
        "Confirm every invented feature is clearly labeled and never presented as observed fact.",
        "Verify no copyleft code or unapproved license assignments entered hmd core.",
      ],
      exclusiveWritePaths,
      readOnlyPaths: wave4ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers: [],
    });

    packets.push({
      packetId,
      wave: 4,
      role: "qa-reviewer",
      dependsOn: ["compile-and-preview"],
      exclusiveWritePaths,
      readOnlyPaths: wave4ReadOnly,
      expectedOutputs,
      verificationCommand,
      status: "pending",
      blockers: [],
      t3DelegatePayload: makePayload({
        delegateRole: "review",
        title: `Wave 4: Independent review for ${title}`,
        task,
      }),
    });
  }

  // Wave 5: optional playtest rehearsal
  if (includePlaytest) {
    const packetId = "playtest-rehearse";
    const exclusiveWritePaths = [`${outDir}/playtest/`];
    const expectedOutputs = [
      `${outDir}/playtest/playtest-run-manifest.json`,
      `${outDir}/playtest/playtest-feedback.json`,
    ];
    const verificationCommand = `npm test`;
    const blockers: readonly string[] = liveRealmBlocked
      ? ["AUTH-05: live realm playtest requires explicit project owner approval"]
      : [];
    const status: WorkPacket["status"] = liveRealmBlocked ? "blocked" : "pending";
    const backendLabel = liveRealmBlocked || isLiveMode ? "live-realm (gated by AUTH-05)" : "offline-mock";

    const task = buildDelegateTask({
      packetId,
      wave: 5,
      role: "playtest-runner",
      projectId,
      themeId,
      mode,
      objective: `Execute playtest rehearsal using backend "${backendLabel}" and emit structured telemetry/feedback.`,
      extraInstructions: [
        "Default to offline-mock backend; never connect to public or production realms.",
        "If live realm playtest is requested without AUTH-05 approval, remain blocked and report the gate stop.",
      ],
      exclusiveWritePaths,
      readOnlyPaths: wave4ReadOnly,
      expectedOutputs,
      verificationCommand,
      blockers,
    });

    packets.push({
      packetId,
      wave: 5,
      role: "playtest-runner",
      dependsOn: ["independent-review"],
      exclusiveWritePaths,
      readOnlyPaths: wave4ReadOnly,
      expectedOutputs,
      verificationCommand,
      status,
      blockers,
      t3DelegatePayload: makePayload({
        delegateRole: "test",
        title: `Wave 5: Playtest rehearsal for ${title}`,
        task,
      }),
    });
  }

  const ownershipConflicts = validateWorkPacketOwnership(packets);

  const waveCounts = new Map<number, number>();
  for (const packet of packets) {
    waveCounts.set(packet.wave, (waveCounts.get(packet.wave) ?? 0) + 1);
  }
  const totalWaves = waveCounts.size;
  let maxParallelism = 0;
  for (const count of waveCounts.values()) {
    if (count > maxParallelism) maxParallelism = count;
  }

  const planId = `map-${sha256(
    canonical({
      version: 1,
      projectId,
      title,
      themeId,
      mode,
      creativityLevel,
      outDir,
      includePlaytest,
      liveRealmApproved: input.liveRealmApproved ?? null,
      preferredProviders: providers,
      sources: sortedSources.map((s) => ({ id: s.id, kind: s.kind, ref: s.ref })),
    }),
  ).slice(0, 16)}`;

  const deterministicDigest = sha256(
    canonical({
      version: 1,
      planId,
      projectId,
      title,
      mode,
      creativityLevel,
      totalWaves,
      maxParallelism,
      packets: packets.map(packetToJson),
      ownershipConflicts: ownershipConflicts.map(conflictToJson),
    }),
  );

  return {
    version: 1,
    planId,
    projectId,
    title,
    mode,
    creativityLevel,
    totalWaves,
    maxParallelism,
    packets,
    ownershipConflicts,
    deterministicDigest,
  };
}
