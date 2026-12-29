export type J =
  | null
  | boolean
  | number
  | string
  | readonly J[]
  | { readonly [k: string]: J };

export type Brand<T, K extends string> = T & { readonly __brand: K };
export type Sha = Brand<string, "sha256">;
export type Path = Brand<string, "member">;
export type Id = Brand<string, "entity">;
export type ProfileId = Brand<string, "profile">;
export type Offset = Brand<number, "offset">;
export type Length = Brand<number, "length">;
export type Bytes = Uint8Array;
export type Q = readonly [bigint, bigint];
export type V = readonly [Q, Q, Q];
export type Frame = "P" | "W" | "D" | "L";
export type Pose = { readonly anchor: V; readonly yaw: Q; readonly scale: Q };
export type Box = { readonly min: V; readonly max: V };
export type Tile = readonly [number, number];
export type Chunk = { readonly tile: Tile; readonly local: Tile };
export type Face = {
  readonly id: Id;
  readonly floor: Id;
  readonly vertices: readonly [V, V, V];
  readonly support: boolean;
};
export type Span = {
  readonly tag: string;
  readonly start: Offset;
  readonly size: Length;
  readonly parent: number | null;
};
export type FileData = { readonly path: Path; readonly bytes: Bytes };
export type Digest = { readonly sha256: Sha; readonly byteCount: number };
export type Member = FileData &
  Digest & {
    readonly role: string;
    readonly logicalPath: string | null;
    readonly pairId: string | null;
  };
export type Receipt = {
  readonly bundleId: string;
  readonly manifestSha256: Sha;
  readonly manifestByteCount: number;
};
export type Exit = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type Problem = {
  readonly exit: Exclude<Exit, 0>;
  readonly code: string;
  readonly stage: string;
  readonly message: string;
  readonly path: string | null;
  readonly span: Span | null;
  readonly profile: ProfileId | null;
  readonly expected: J;
  readonly observed: J;
  readonly retryable: boolean;
};
export type Limits = {
  readonly jsonBytes: number;
  readonly depth: number;
  readonly tiles: number;
  readonly entities: number;
  readonly visits: number;
  readonly states: number;
  readonly files: number;
  readonly memberBytes: number;
  readonly expandedBytes: number;
  readonly pixels: number;
  readonly envelopeBytes: number;
  readonly workers: number;
  readonly cacheBytes: number;
};
export type Root = Brand<string, "resolvedRoot">;
export type Parsed = {
  readonly value: J;
  readonly decimal: ReadonlyMap<string, Q>;
  readonly raw: Sha;
};

export type Phase =
  | "input"
  | "structure"
  | "normalize"
  | "profile"
  | "assets"
  | "geometry"
  | "plan"
  | "emit"
  | "verify"
  | "publish";

export type EvidenceMode = "synthetic" | "observed";

export type ArtifactRoleV1 =
  | "client-adt"
  | "client-wdt"
  | "client-wdl"
  | "client-dbc"
  | "client-mpq"
  | "preview-png"
  | "server-forward-sql"
  | "server-rollback-sql"
  | "server-instance-module"
  | "diagnostics"
  | "validation-report"
  | "turtle-agent-plan";

export type ArtifactRoleV2 =
  | ArtifactRoleV1
  | "client-blp"
  | "client-minimap-index"
  | "client-archive-index"
  | "client-install-notes"
  | "id-allocation"
  | "server-ownership"
  | "server-extractor-script"
  | "server-extractor-checklist";

export type InputKindV1 =
  | "blueprint"
  | "profile"
  | "catalog"
  | "allocation"
  | "archive"
  | "definition"
  | "toolchain"
  | "playtest-capability";

export type InputKindV2 = InputKindV1 | "server" | "ownership" | "pack";

export type InputRefV1 = {
  readonly kind: InputKindV1;
  readonly id: string;
  readonly sha256: string;
  readonly sourceAlias: string;
  readonly evidenceId?: string;
};

export type InputRefV2 = {
  readonly kind: InputKindV2;
  readonly id: string;
  readonly sha256: string;
  readonly sourceAlias: string;
  readonly evidenceId?: string;
};

export type SubjectRef = {
  readonly projectId: string;
  readonly blueprintSha256: string;
  readonly targetProfileId: string;
  readonly targetProfileSha256: string;
  readonly build: number;
  readonly locale: string;
};

export type Finding = {
  readonly code: string;
  readonly severity: "error" | "warning" | "info";
  readonly phase: Phase;
  readonly message: string;
  readonly instancePath?: string;
  readonly objectId?: string;
  readonly relatedObjectIds?: readonly string[];
  readonly tile?: { readonly tileX: number; readonly tileY: number };
  readonly chunk?: { readonly chunkX: number; readonly chunkY: number };
  readonly location?: {
    readonly frame:
      | "blueprint-local"
      | "wow-world"
      | "map-canonical"
      | "wmo-local"
      | "m2-local";
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly contextRef?: string;
  };
  readonly evidenceId?: string;
  readonly checkId?: string;
  readonly measurements?: readonly {
    readonly metric: string;
    readonly unit: string;
    readonly actual: number;
    readonly threshold?: number;
    readonly comparison?: "lt" | "lte" | "gt" | "gte" | "eq";
  }[];
  readonly remediation?: {
    readonly suggestion: string;
    readonly targetPointer?: string;
    readonly actionId?: string;
    readonly recheckId?: string;
  };
};

export type DiagnosticsDoc = {
  readonly schemaVersion: 1;
  readonly reportId: string;
  readonly subject:
    | {
        readonly kind: "input";
        readonly rawSha256: string;
        readonly projectId?: string;
        readonly targetProfileId?: string;
        readonly bundleId?: string;
      }
    | {
        readonly kind: "normalized";
        readonly canonicalSha256: string;
        readonly projectId: string;
        readonly targetProfileId: string;
        readonly bundleId?: string;
      };
  readonly evidenceMode: EvidenceMode;
  readonly phase: Phase;
  readonly counts?: {
    readonly error: number;
    readonly warning: number;
    readonly info: number;
  };
  readonly findings: readonly Finding[];
};

export type ValidationReportDoc = {
  readonly schemaVersion: 1;
  readonly reportId: string;
  readonly subject: {
    readonly projectId: string;
    readonly targetProfileId: string;
    readonly subjectSha256: string;
    readonly bundleId?: string;
  };
  readonly tier:
    | "scaffold"
    | "structural"
    | "semantic"
    | "preflight"
    | "future-runtime";
  readonly evidenceMode: EvidenceMode;
  readonly validator: { readonly name: string; readonly version: string };
  readonly diagnosticsReportId?: string;
  readonly checks: readonly {
    readonly checkId: string;
    readonly status: "pass" | "fail" | "skipped" | "blocked";
    readonly expected: string;
    readonly observed: string;
    readonly reason?: string;
    readonly evidenceLocator?: string;
    readonly diagnosticCodes?: readonly string[];
  }[];
};

export type AllocationNamespace =
  | "map"
  | "area"
  | "trigger"
  | "creature-template"
  | "creature-spawn"
  | "gameobject"
  | "gameobject-spawn"
  | "loot"
  | "item"
  | "quest";

export type AllocationEntry = {
  readonly namespace: AllocationNamespace;
  readonly id: string;
  readonly numericId: number;
  readonly state:
    | "synthetic"
    | "proposed"
    | "reserved"
    | "committed"
    | "rolled-back"
    | "retired"
    | "existing-approved";
  readonly ownership: "bundle-owned" | "existing-approved" | "fixture-only";
  readonly scope?: {
    readonly targetTable?: string;
    readonly dbcTable?: string;
    readonly physicalDomain?: string;
  };
  readonly reservationRef?: string;
  readonly linkedIds?: readonly {
    readonly namespace: AllocationNamespace;
    readonly id: string;
    readonly relation: "equal" | "references" | "owned-by";
  }[];
  readonly provenance: {
    readonly evidenceId: string;
    readonly method: "synthetic" | "source-inspected" | "local-capture";
    readonly collisionCheckStatus?:
      | "pending"
      | "clear"
      | "conflict"
      | "not-applicable";
  };
};

export type IdAllocationDoc = {
  readonly schemaVersion: 1;
  readonly allocationId: string;
  readonly profileId: string;
  readonly dialectId: string;
  readonly evidenceMode: EvidenceMode;
  readonly entries: readonly AllocationEntry[];
};

export type TargetProfileDoc = {
  readonly schemaVersion: 1;
  readonly profileId: string;
  readonly evidenceMode: EvidenceMode;
  readonly client: {
    readonly family: "vanilla" | "turtle";
    readonly version: string;
    readonly build: number;
    readonly locale: string;
  };
  readonly evidenceSource: {
    readonly evidenceId: string;
    readonly method: "synthetic" | "source-inspected" | "local-capture";
    readonly notes?: string;
  };
  readonly capabilities: readonly Readonly<Record<string, J>>[];
  readonly archivePrecedence: {
    readonly status: "verified" | "unverified" | "unknown" | "synthetic";
    readonly evidenceId: string;
    readonly orderedSlotAliases?: readonly string[];
  };
  readonly dbcLayouts: readonly Readonly<Record<string, J>>[];
  readonly serverDialect: {
    readonly dialectId: string;
    readonly status: "verified" | "unverified" | "unknown" | "synthetic";
    readonly serverSchemaSha256?: string;
    readonly evidenceId: string;
  };
  readonly turtleAgent?: Readonly<Record<string, J>>;
  readonly limitations: readonly string[];
};

export type AssetCatalogDoc = {
  readonly schemaVersion: 1;
  readonly catalogId: string;
  readonly targetProfileId: string;
  readonly evidenceMode: EvidenceMode;
  readonly sources: readonly Readonly<Record<string, J>>[];
  readonly entries: readonly Readonly<Record<string, J>>[];
};

export type PreviewLayer = {
  readonly name:
    | "heightmap"
    | "water-mask"
    | "wmo-footprints"
    | "m2-markers"
    | "portal-chest-markers"
    | "spawns-patrols"
    | "corridor-diagnostics"
    | "legend";
  readonly status: "rendered" | "empty" | "blocked" | "not-requested";
};

export type PreviewSummary = {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly contentRect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly originE: number;
  readonly originN: number;
  readonly yardsPerPixel: number;
  readonly elevationMinYards?: number;
  readonly elevationMaxYards?: number;
  readonly frameId: string;
  readonly paletteVersion: string;
  readonly layers: readonly PreviewLayer[];
};

export type PlaytestBinding = {
  readonly planPointer: string;
  readonly blueprintPointer: string;
  readonly objectId: string;
  readonly relatedObjectIds?: readonly string[];
};

export type PlaytestSection = {
  readonly planPath: string;
  readonly planName: string;
  readonly planVersion: 1;
  readonly mapId: number;
  readonly agentRevision: string;
  readonly profileCapabilityId: string;
  readonly transformId: string;
  readonly bindings: readonly PlaytestBinding[];
};

export type BlueprintV1Doc = {
  readonly schemaVersion: 1;
  readonly projectId: string;
  readonly targetProfileId: string;
  readonly operation?: "create-map" | "edit-area";
  readonly base?: Readonly<Record<string, J>>;
  readonly map: Readonly<Record<string, J>>;
  readonly units: "yards";
  readonly tiles: readonly Readonly<Record<string, J>>[];
  readonly areas?: readonly Readonly<Record<string, J>>[];
  readonly placements: readonly Readonly<Record<string, J>>[];
  readonly portals: readonly Readonly<Record<string, J>>[];
  readonly encounters: readonly Readonly<Record<string, J>>[];
  readonly chests: readonly Readonly<Record<string, J>>[];
  readonly lootTables: readonly Readonly<Record<string, J>>[];
  readonly validation: Readonly<Record<string, J>>;
  readonly playtest?: Readonly<Record<string, J>>;
  readonly artifactRoles: readonly ArtifactRoleV1[];
};

export type GenerationRecord = {
  readonly revision: string;
  readonly seed: number;
  readonly source: "flat" | "inherited" | "procedural" | "global-wmo";
  readonly globalWmo?: {
    readonly rootAssetId: string;
    readonly groups: readonly number[];
    readonly floors: readonly string[];
  };
  readonly operations: readonly Readonly<Record<string, J>>[];
  readonly scatter: readonly Readonly<Record<string, J>>[];
  readonly budgets: Readonly<Record<string, J>>;
  readonly rooms: readonly Readonly<Record<string, J>>[];
  readonly edges: readonly Readonly<Record<string, J>>[];
  readonly patrols: readonly Readonly<Record<string, J>>[];
  readonly encounterStates: readonly Readonly<Record<string, J>>[];
};

export type BlueprintV2Doc = {
  readonly schemaVersion: 2;
  readonly projectId: string;
  readonly targetProfileId: string;
  readonly operation?: "create-map" | "edit-area";
  readonly base?: Readonly<Record<string, J>>;
  readonly map: Readonly<Record<string, J>>;
  readonly units: "yards";
  readonly tiles: readonly Readonly<Record<string, J>>[];
  readonly areas?: readonly Readonly<Record<string, J>>[];
  readonly placements: readonly Readonly<Record<string, J>>[];
  readonly portals: readonly Readonly<Record<string, J>>[];
  readonly encounters: readonly Readonly<Record<string, J>>[];
  readonly chests: readonly Readonly<Record<string, J>>[];
  readonly lootTables: readonly Readonly<Record<string, J>>[];
  readonly validation: Readonly<Record<string, J>>;
  readonly playtest?: Readonly<Record<string, J>>;
  readonly artifactRoles: readonly ArtifactRoleV2[];
  readonly generation?: GenerationRecord;
};

export type BuildPlanV1Doc = {
  readonly schemaVersion: 1;
  readonly planId: string;
  readonly subject: SubjectRef;
  readonly inputs: readonly InputRefV1[];
  readonly operation: "create-map" | "edit-area";
  readonly requestedRoles: readonly ArtifactRoleV1[];
  readonly steps: readonly Readonly<Record<string, J>>[];
  readonly changes: readonly Readonly<Record<string, J>>[];
  readonly blockers: readonly Readonly<Record<string, J>>[];
  readonly ready: boolean;
};

export type BuildPlanV2Doc = {
  readonly schemaVersion: 2;
  readonly planId: string;
  readonly subject: SubjectRef;
  readonly inputs: readonly InputRefV2[];
  readonly operation: "create-map" | "edit-area";
  readonly requestedRoles: readonly ArtifactRoleV2[];
  readonly steps: readonly {
    readonly id: string;
    readonly phase: Phase;
    readonly action: string;
    readonly dependsOn: readonly string[];
    readonly producesRoles: readonly ArtifactRoleV2[];
  }[];
  readonly changes: readonly Readonly<Record<string, J>>[];
  readonly blockers: readonly Readonly<Record<string, J>>[];
  readonly ready: boolean;
};

export type RollbackPairV1 = {
  readonly id: string;
  readonly forwardPath: string;
  readonly rollbackPath: string;
  readonly dialectId: string;
  readonly serverSchemaSha256?: string;
  readonly ownershipRef: string;
};

export type RollbackPairV2 = {
  readonly id: string;
  readonly forwardPath: string;
  readonly rollbackPath: string;
  readonly dialectId: string;
  readonly serverSchemaSha256: string;
  readonly serverFingerprintSha256: string;
  readonly ownershipRef: string;
  readonly ownershipPath: string;
};

export type BundleManifestV1Doc = {
  readonly schemaVersion: 1;
  readonly bundleId: string;
  readonly subject: SubjectRef;
  readonly generator: {
    readonly name: string;
    readonly version: string;
    readonly sourceRevision?: string;
  };
  readonly status: "complete" | "incomplete" | "failed";
  readonly evidenceMode: EvidenceMode;
  readonly requestedRoles: readonly ArtifactRoleV1[];
  readonly inputs: readonly InputRefV1[];
  readonly artifacts: readonly {
    readonly path: string;
    readonly role: ArtifactRoleV1;
    readonly byteCount: number;
    readonly sha256: string;
    readonly placeholder?: boolean;
    readonly pairId?: string;
    readonly archiveMembers?: readonly {
      readonly logicalPath: string;
      readonly loosePath: string;
      readonly sha256: string;
    }[];
    readonly preview?: PreviewSummary;
  }[];
  readonly rollbackPairs: readonly RollbackPairV1[];
  readonly playtest?: PlaytestSection;
  readonly reports: {
    readonly diagnosticsPath?: string;
    readonly validationReportPath?: string;
  };
};

export type BundleManifestV2Doc = {
  readonly schemaVersion: 2;
  readonly bundleId: string;
  readonly subject: SubjectRef;
  readonly generator: {
    readonly name: string;
    readonly version: string;
    readonly sourceRevision?: string;
  };
  readonly status: "complete" | "incomplete" | "failed";
  readonly evidenceMode: EvidenceMode;
  readonly requestedRoles: readonly ArtifactRoleV2[];
  readonly inputs: readonly InputRefV2[];
  readonly artifacts: readonly {
    readonly path: string;
    readonly role: ArtifactRoleV2;
    readonly byteCount: number;
    readonly sha256: string;
    readonly placeholder?: boolean;
    readonly pairId?: string;
    readonly archiveMembers?: readonly {
      readonly logicalPath: string;
      readonly loosePath: string;
      readonly sha256: string;
      readonly byteCount: number;
    }[];
    readonly preview?: PreviewSummary;
  }[];
  readonly rollbackPairs: readonly RollbackPairV2[];
  readonly playtest?: PlaytestSection;
  readonly reports: {
    readonly diagnosticsPath?: string;
    readonly validationReportPath?: string;
  };
};

export type PackDoc = {
  readonly schemaVersion: 1;
  readonly projectId: string;
  readonly targetProfileId: string;
  readonly seed: number;
  readonly templateRevision: string;
  readonly limits: Limits;
  readonly inputs: Readonly<
    Record<string, { readonly path: string; readonly sha256: string; readonly schemaId: string }>
  >;
};

export type ProfileDoc = {
  readonly schemaVersion: 1;
  readonly profileId: string;
  readonly targetProfileId: string;
  readonly evidenceMode: EvidenceMode;
  readonly transform: {
    readonly id: string;
    readonly originTileYards: string;
    readonly tileYards: string;
    readonly chunkYards: string;
    readonly yawConvention: "ccw-z-up" | "cw-z-up";
    readonly status: "synthetic" | "verified" | "unverified";
  };
  readonly movement: {
    readonly radiusYards: number;
    readonly sideMarginYards: number;
    readonly heightYards: number;
    readonly headMarginYards: number;
    readonly maxStepYards: number;
    readonly maxGrade: number;
  };
  readonly features: Readonly<
    Record<
      string,
      {
        readonly enabled: boolean;
        readonly status: "synthetic" | "verified" | "unverified" | "blocked";
        readonly evidenceId: string;
      }
    >
  >;
  readonly descriptors: Readonly<
    Record<string, { readonly revision: string; readonly sha256: string }>
  >;
};

export type ServerDoc = {
  readonly schemaVersion: 1;
  readonly serverId: string;
  readonly profileId: string;
  readonly dialectTag: "vmangos-1.12.1" | "turtle-1.18.1" | "vmangos-unverified";
  readonly dialectId: string;
  readonly evidenceMode: EvidenceMode;
  readonly serverSchemaSha256: string;
  readonly serverFingerprintSha256: string;
  readonly registryRevision: string;
  readonly guardPolicyId: string;
  readonly grants: readonly {
    readonly grantId: string;
    readonly physicalDomain: string;
    readonly minId: number;
    readonly maxId: number;
    readonly owner: string;
  }[];
  readonly toolSlots: readonly {
    readonly slot: "ad" | "vmap_extractor" | "vmap_assembler" | "mmap_generator";
    readonly descriptorRevision: string;
    readonly executableSha256: string;
    readonly status: "synthetic" | "verified" | "unverified" | "blocked";
  }[];
  readonly baselines: readonly {
    readonly table: string;
    readonly captureSha256: string;
    readonly rowCount: number;
  }[];
};

export type OwnershipDoc = {
  readonly schemaVersion: 1;
  readonly scope: string;
  readonly registryRevision: string;
  readonly allocationSha256: string;
  readonly baselineEvidenceId: string;
  readonly recoveryOwner: string;
  readonly actions: readonly {
    readonly ordinal: number;
    readonly table: string;
    readonly symbol: string;
    readonly ownershipClass: "bundle-owned-new" | "owned-update";
    readonly key: Readonly<Record<string, J>>;
    readonly before: Readonly<Record<string, J>> | null;
    readonly after: Readonly<Record<string, J>>;
    readonly dependencies: readonly string[];
    readonly originPointer: string;
  }[];
  readonly references: readonly {
    readonly table: string;
    readonly symbol: string;
    readonly key: Readonly<Record<string, J>>;
    readonly expected: Readonly<Record<string, J>>;
  }[];
  readonly inboundChecks: readonly {
    readonly table: string;
    readonly column: string;
    readonly expectedCount: number;
  }[];
};

export type AgentWireDoc = {
  readonly provider: "hmd";
  readonly schema_version: "1";
  readonly ok: boolean;
  readonly command: string;
  readonly data: Readonly<Record<string, J>>;
  readonly error: null | {
    readonly code: string;
    readonly message: string;
    readonly details?: Readonly<Record<string, J>>;
  };
  readonly warnings: readonly {
    readonly code: string;
    readonly message: string;
    readonly instancePath?: string;
  }[];
  readonly meta: {
    readonly dialect: "agent";
    readonly kind: string;
    readonly query: null | Readonly<Record<string, J>>;
    readonly provenance: {
      readonly fields_missing: readonly string[];
      readonly compacted_paths: readonly string[];
      readonly projected: boolean;
      readonly toolVersion?: string;
      readonly subjectSha256?: string;
      readonly evidenceMode?: EvidenceMode;
    };
    readonly dryRun: boolean;
  };
};

export type ScoreTermKey =
  | "validation"
  | "clearance"
  | "contact"
  | "pullMargin"
  | "grade"
  | "rewards"
  | "archiveSize"
  | "pacing";

export type PolicyDoc = {
  readonly schemaVersion: 1;
  readonly policyId: string;
  readonly objectiveRevision: 1;
  readonly weights: Readonly<Record<ScoreTermKey, number>>;
  readonly targetMpqBytes: number;
  readonly gridStepYards: number;
  readonly maxHorizontalOffsetYards: number;
  readonly maxVariantsPerWitness: number;
  readonly maxIterations: number;
  readonly maxEvaluations: number;
  readonly editablePointers: readonly string[];
  readonly protectedPointers: readonly string[];
  readonly activeTerms: readonly ScoreTermKey[];
};

export type ScoreRecord = {
  readonly subjectSha256: string;
  readonly termNumerators: readonly (string | null)[];
  readonly termDenominators: readonly (string | null)[];
  readonly activeWeights: readonly number[];
  readonly errorIds: readonly string[];
  readonly normalizedDeficit: string;
  readonly roundedScoreHundredths: number;
  readonly measurementDigests: Readonly<Record<string, string>>;
};

export type TraceDoc = {
  readonly schemaVersion: 1;
  readonly objectiveRevision: 1;
  readonly inputSha256: string;
  readonly profileSha256: string;
  readonly policySha256: string;
  readonly dependencyDigests: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly budgets: { readonly iterations: number; readonly evaluations: number };
  readonly baseline: ScoreRecord;
  readonly best: ScoreRecord;
  readonly iterations: readonly {
    readonly index: number;
    readonly parentSha256: string;
    readonly selectedOrdinal: number | null;
    readonly trials: readonly {
      readonly ordinal: number;
      readonly operator: "snap" | "widen" | "split" | "smooth" | "adjust";
      readonly witnessIds: readonly string[];
      readonly candidateSha256: string;
      readonly recheckIds: readonly string[];
      readonly score?: ScoreRecord;
      readonly rejectionCode?: string;
      readonly decision: "accepted" | "rejected" | "duplicate";
    }[];
  }[];
  readonly evaluationsUsed: number;
  readonly eligible: boolean;
  readonly stopReason:
    | "perfect"
    | "exhausted-frontier"
    | "plateau"
    | "iteration-limit"
    | "evaluation-limit";
};

export type PatchesDoc = {
  readonly schemaVersion: 1;
  readonly subjectSha256: string;
  readonly patches: readonly {
    readonly patchId: string;
    readonly feedbackId?: string;
    readonly findingIndex?: number;
    readonly objectId: string;
    readonly evidenceIds: readonly string[];
    readonly recheckIds: readonly string[];
    readonly operations: readonly {
      readonly op: "test" | "add" | "replace";
      readonly path: string;
      readonly value: J;
    }[];
  }[];
};

export type Docs = {
  readonly "v1/asset-catalog": AssetCatalogDoc;
  readonly "v1/attached-runner-config": Readonly<Record<string, J>>;
  readonly "v1/blueprint": BlueprintV1Doc;
  readonly "v1/build-plan": BuildPlanV1Doc;
  readonly "v1/bundle-manifest": BundleManifestV1Doc;
  readonly "v1/cli-envelope": Readonly<Record<string, J>>;
  readonly "v1/diagnostics": DiagnosticsDoc;
  readonly "v1/id-allocation": IdAllocationDoc;
  readonly "v1/playtest-feedback": Readonly<Record<string, J>>;
  readonly "v1/playtest-run-manifest": Readonly<Record<string, J>>;
  readonly "v1/playtest-telemetry": Readonly<Record<string, J>>;
  readonly "v1/reference-audit": Readonly<Record<string, J>>;
  readonly "v1/target-profile": TargetProfileDoc;
  readonly "v1/turtle-agent-plan": Readonly<Record<string, J>>;
  readonly "v1/validation-report": ValidationReportDoc;
  readonly pack: PackDoc;
  readonly profile: ProfileDoc;
  readonly server: ServerDoc;
  readonly receipt: Receipt;
  readonly blueprint: BlueprintV2Doc;
  readonly "build-plan": BuildPlanV2Doc;
  readonly "bundle-manifest": BundleManifestV2Doc;
  readonly ownership: OwnershipDoc;
  readonly agent: AgentWireDoc;
  readonly policy: PolicyDoc;
  readonly trace: TraceDoc;
  readonly patches: PatchesDoc;
};

export type Doc<K extends keyof Docs> = Docs[K];

export type Ctx = {
  readonly profile: Doc<"profile">;
  readonly target: Doc<"v1/target-profile">;
  readonly limits: Limits;
  readonly signal: AbortSignal;
};

export type Blueprint = Doc<"v1/blueprint"> | Doc<"blueprint">;
export type Plan = Doc<"v1/build-plan"> | Doc<"build-plan">;
export type Manifest = Doc<"v1/bundle-manifest"> | Doc<"bundle-manifest">;
export type Ledger = Doc<"v1/id-allocation">;
export type Report = Doc<"v1/diagnostics">;
export type Check = Doc<"v1/validation-report">;
export type Family = "adt" | "wdt" | "wdl" | "dbc" | "mpq" | "blp" | "wmo" | "m2";
export type Spec = {
  readonly ctx: Ctx;
  readonly table: string | null;
  readonly siblings: readonly FileData[];
};
export type RecordData = {
  readonly tag: string;
  readonly key: string;
  readonly fields: Readonly<Record<string, J>>;
  readonly payload: Bytes;
};
export type Model = {
  readonly family: Family;
  readonly version: string;
  readonly records: readonly RecordData[];
  readonly spans: readonly Span[];
  readonly dependencies: readonly Path[];
  readonly bounds: Box | null;
  readonly faces: readonly Face[];
  readonly original: Bytes | null;
};
export type Edit =
  | { readonly op: "insert" | "replace"; readonly record: RecordData }
  | { readonly op: "remove"; readonly tag: string; readonly key: string };
export type Layout = {
  readonly size: Length;
  readonly spans: readonly Span[];
  readonly model: Model;
};
export type Inspection = Digest & {
  readonly family: Family;
  readonly version: string;
  readonly spans: readonly Span[];
  readonly counts: Readonly<Record<string, number>>;
  readonly dependencies: readonly Path[];
  readonly bounds: Box | null;
  readonly findings: readonly Finding[];
  readonly coverage: "complete" | "unverified";
  readonly header: J;
  readonly members: readonly (Digest & { readonly path: Path })[];
  readonly unnamedBlocks: readonly number[];
};
export type Catalog = {
  readonly document: Doc<"v1/asset-catalog">;
  readonly files: readonly FileData[];
  readonly models: ReadonlyMap<string, Model>;
};
export type Inputs = {
  readonly ctx: Ctx;
  readonly pack: Doc<"pack">;
  readonly source: Parsed;
  readonly blueprint: Blueprint;
  readonly catalog: Catalog;
  readonly ledger: Ledger;
  readonly server: Doc<"server"> | null;
  readonly base: readonly FileData[];
  readonly digests: ReadonlyMap<string, Sha>;
};
export type Allocation = {
  readonly ledger: Ledger;
  readonly delta: readonly Ledger["entries"][number][];
  readonly ids: ReadonlyMap<string, number>;
};
export type Entity = {
  readonly id: Id;
  readonly kind: string;
  readonly floor: Id;
  readonly pose: Pose;
  readonly bounds: Box;
  readonly faces: readonly Face[];
  readonly pointer: string;
  readonly entry: number | null;
  readonly spawn: number | null;
  readonly movable: boolean;
};
export type Route = {
  readonly id: Id;
  readonly floor: Id;
  readonly points: readonly V[];
  readonly members: readonly Id[];
  readonly radius: Q | null;
  readonly requires: readonly Id[];
};
export type Fluid = {
  readonly kind: "water" | "ocean" | "magma" | "slime";
  readonly heights: readonly Q[];
  readonly attributes: Bytes;
  readonly cells: Bytes;
  readonly flows: readonly Bytes[];
};
export type Ground = {
  readonly area: number;
  readonly holes: number;
  readonly heights: readonly Q[];
  readonly normals: readonly V[];
  readonly textures: readonly Path[];
  readonly alpha: readonly Bytes[];
  readonly fluids: readonly Fluid[];
};
export type Terrain = {
  readonly tile: Tile;
  readonly chunks: readonly Ground[];
  readonly owned: readonly number[];
};
export type View = {
  readonly floor: Id;
  readonly originE: Q;
  readonly originN: Q;
  readonly yardsPerPixel: Q;
  readonly width: number;
  readonly height: number;
  readonly gutter: number;
};
export type Scene = {
  readonly terrain: readonly Terrain[];
  readonly input: Inputs;
  readonly allocation: Allocation;
  readonly entities: readonly Entity[];
  readonly faces: readonly Face[];
  readonly routes: readonly Route[];
  readonly tiles: readonly Model[];
  readonly sources: ReadonlyMap<Id, string>;
  readonly decoded: boolean;
};
export type Witness = {
  readonly finding: Finding;
  readonly entity: Id;
  readonly actual: Q;
  readonly limit: Q;
  readonly deficit: Q;
  readonly shift: V | null;
};
export type Review = {
  readonly report: Report;
  readonly check: Check;
  readonly witnesses: readonly Witness[];
};
export type ImageData = {
  readonly width: number;
  readonly height: number;
  readonly rgba: Bytes;
};
export type Preview = {
  readonly png: Bytes;
  readonly pixelSha256: Sha;
  readonly summary: NonNullable<Manifest["artifacts"][number]["preview"]>;
};
export type Dungeon = {
  readonly document: Doc<"v1/turtle-agent-plan">;
  readonly member: Member;
  readonly binding: NonNullable<Manifest["playtest"]>;
};
export type ServerSet = {
  readonly members: readonly Member[];
  readonly pairs: Manifest["rollbackPairs"];
  readonly ownership: Doc<"ownership">;
};
export type Build = {
  readonly scene: Scene;
  readonly plan: Plan;
  readonly review: Review;
  readonly members: readonly Member[];
  readonly preview: Preview | null;
  readonly server: ServerSet | null;
  readonly dungeon: Dungeon | null;
};
export type Verified = {
  readonly manifest: Manifest;
  readonly receipt: Receipt;
  readonly members: readonly Member[];
};
export type Patch = Doc<"patches">;
export type Run = Doc<"v1/playtest-run-manifest">;
export type Telemetry = Doc<"v1/playtest-telemetry">;
export type Edge = readonly [string, string, Sha, number];
export type Atom = readonly [
  "hmd-cache-1",
  string,
  string,
  string,
  Sha,
  Sha,
  Sha,
  J,
  readonly Edge[],
];
export type Value = {
  readonly members: readonly Member[];
  readonly findings: readonly Finding[];
  readonly sourceMapSha256: Sha;
};
export type Cache = { readonly root: Root; readonly ctx: Ctx };
export type Policy = Doc<"policy">;
export type Score = {
  readonly terms: readonly (Q | null)[];
  readonly errors: readonly string[];
  readonly deficit: Q;
  readonly exact: Q;
  readonly hundredths: number;
};
export type Trial = {
  readonly operator: "snap" | "widen" | "split" | "smooth" | "adjust";
  readonly patch: Patch;
  readonly distance2: Q;
};
export type Result = {
  readonly trace: Doc<"trace">;
  readonly candidate: Blueprint | null;
};
export type Request = {
  readonly verb: string;
  readonly args: readonly string[];
  readonly flags: ReadonlyMap<string, readonly string[]>;
  readonly wire: "agent" | "scaffold";
};
export type Reply = {
  readonly kind: string;
  readonly data: Readonly<Record<string, J>>;
  readonly warnings: readonly {
    readonly code: string;
    readonly message: string;
    readonly instancePath?: string;
  }[];
};
export type Output = {
  readonly exit: Exit;
  readonly stdout: string;
  readonly stderr: string;
};
