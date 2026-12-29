# hmd · Pass 5 of 5 · implementation contract

**Frozen dispatch specification, pending owner authorization.** This is a documentation-only extension of [Pass 4](app_build_v4.md), SHA-256 `c24ad3c88179908e4dc2a1d87ae1e18cdbb7578ec5dea1d559de14ed098822d2`. Read both together. Incorporate all four passes by that digest, including byte offsets, algorithms, tables, evidence citations, CLI grammar, limits, negative vectors and recovery rules. Replace only provisional staffing, unresolved interface choices and historical handoffs as specified here. Stop on digest drift. The frozen split does not amend [the current guards](../../AGENTS.md). No source, installation, agent dispatch, reservation, connection, build or deployment is authorized here. Require explicit future source scope and writable leaves first. G3–G6 retain their separate owners and stops.

## Dispatch and version lock

One worker per row. Only the literal leaves below may change in a future implementation checkout. No barrel outside the list, test snapshots, shared helpers, schema edits under v1, generated files in source, or opportunistic fixes. Dependencies list allowed direct production packages, never write rights. Tests import their owner and its dependencies. Test-only 15 exercises the complete public CLI as a black box. Only 01 changes the lockfile, shared declarations and schemas. Only 15 runs integrated builds after handoff. Separate disposable output roots per invocation, no shared cache during development. Dispatch all rows against this document, hold integration until 01's contract gate. Workers missing an import report it to its owner. No substitute declarations or circular imports.

| Package | Account | Imports | Exclusive leaves including tests |
|---|---|---|---|
| IMPL-01 | agy1 | – | `src/core/types.ts` `src/core/coords.ts` `src/core/hash.ts` `src/core/prng.ts` `src/core/fs-safe.ts` `src/core/errors.ts` `src/core/binary.ts` `src/core/json.ts` `src/core/registry.ts` `tests/foundation.test.ts` `package.json` `package-lock.json` `tsconfig.json` `contracts/pins.json` `contracts/pack.schema.json` `contracts/profile.schema.json` `contracts/server.schema.json` `contracts/receipt.schema.json` `contracts/blueprint.schema.json` `contracts/build-plan.schema.json` `contracts/bundle-manifest.schema.json` `contracts/ownership.schema.json` `contracts/agent.schema.json` `contracts/policy.schema.json` `contracts/trace.schema.json` `contracts/patches.schema.json` `tests/contracts.test.ts` |
| IMPL-02 | agy2 | 01 | `src/formats/adt/index.ts` `src/formats/adt/verify.ts` `tests/adt.test.ts` |
| IMPL-03 | agy3 | 01 | `src/formats/wdt/index.ts` `src/formats/wdt/verify.ts` `tests/maps.test.ts` `src/formats/wdl/index.ts` `src/formats/wdl/verify.ts` |
| IMPL-04 | agy1 | 01 | `src/formats/dbc/index.ts` `src/formats/dbc/verify.ts` `tests/dbc.test.ts` |
| IMPL-05 | agy2 | 01 | `src/formats/mpq/index.ts` `src/formats/mpq/verify.ts` `tests/mpq.test.ts` |
| IMPL-06 | agy3 | 01 | `src/formats/blp/index.ts` `src/formats/blp/verify.ts` `tests/images.test.ts` `src/formats/wmo/index.ts` `src/formats/m2/index.ts` |
| IMPL-07 | agy1 | 01 05 06 04 | `src/assets/index.ts` `src/assets/synthetic.ts` `tests/catalog.test.ts` |
| IMPL-08 | agy2 | 01 | `src/geometry/index.ts` `src/geometry/diagnostics.ts` `tests/geometry.test.ts` |
| IMPL-09 | agy3 | 01 | `src/preview/index.ts` `src/preview/png.ts` `tests/preview.test.ts` |
| IMPL-10 | agy1 | 01 02 03 04 05 06 07 08 09 11 12 13 | `src/compiler/index.ts` `src/compiler/lower.ts` `src/compiler/partition.ts` `src/compiler/terrain.ts` `src/compiler/scatter.ts` `src/compiler/instance.ts` `src/compiler/plan.ts` `src/compiler/cache.ts` `tests/compiler.test.ts` |
| IMPL-11 | agy2 | 01 | `src/server-export/index.ts` `src/server-export/id-allocator.ts` `src/server-export/sql-forward.ts` `src/server-export/sql-rollback.ts` `src/server-export/cpp-module.ts` `tests/server.test.ts` |
| IMPL-12 | agy3 | 01 02 03 04 05 06 09 11 13 | `src/packaging/index.ts` `src/packaging/layout.ts` `src/packaging/client.ts` `src/packaging/extractors.ts` `src/packaging/manifest.ts` `src/packaging/verify.ts` `src/packaging/publish.ts` `tests/publication.test.ts` |
| IMPL-13 | agy1 | 01 08 | `src/playtest/index.ts` `src/playtest/plan-emitter.ts` `src/playtest/feedback-analyzer.ts` `src/playtest/rpc-client.ts` `tests/playtest.test.ts` `operator/main.ts` `operator/slot.ts` `tests/mock-rpc.test.ts` |
| IMPL-14 | agy2 | 01 10 | `src/optimizer/index.ts` `src/optimizer/policy.ts` `src/optimizer/score.ts` `src/optimizer/mutations.ts` `src/optimizer/search.ts` `src/optimizer/trace.ts` `tests/optimizer.test.ts` |
| IMPL-15 | agy3 | 01 02 03 04 05 06 07 09 10 11 12 13 14 | `src/cli/main.ts` `src/cli/argv.ts` `src/cli/registry.ts` `src/cli/context.ts` `src/cli/envelope.ts` `src/cli/projection.ts` `src/cli/commands/index.ts` `tests/cli.test.ts` `tests/e2e.test.ts` `tests/negative.test.ts` |

**Runtime.** Adopt the two complete Pass 4 Execution contract JSON blocks verbatim with these deltas. Set noImplicitAny explicitly true, add operator/**/*.ts to include, add sole production dependency ajv exactly 8.17.1, and retain private ESM, Node 26.14.0, npm 11.21.3, TypeScript 5.9.3 and @types/node 24.0.0. Review license, transitive pins, advisories and declaration compatibility before locking. Block unsafe pins pending reviewed revision. Native `node src/cli/main.ts` uses erasable syntax, explicit relative .ts including index.ts, import type for types, no aliases, parameter properties, enums, decorators or runtime namespaces. No loader or bundler. Strict NodeNext tsc checks separately and rewrites relative extensions to .js for dist. Only the compiled bin carries installed execution, with Node shebang. Verify against [Node type stripping](https://nodejs.org/api/typescript.html) and [Ajv Draft 2020-12](https://ajv.js.org/json-schema.html). No assertion of local availability.

**Contract gate, owned by 01.** Hand-write a bounded recursive UTF-8 JSON parser with fatal decoding. Reject BOM, duplicate decoded keys, malformed surrogates, unsafe integer conversion, nonfinite values, trailing input or prototype access. Preserve decimal lexemes by escaped pointer before conversion. Disable YAML until equivalent parser evidence. Use Ajv2020 from ajv/dist/2020.js via Node createRequire(import.meta.url), strict mode, no coercion, defaults, removal, remote loads or unreviewed formats. Compile trusted schemas only, resolve all refs locally and run positive and negative vectors. Pin every schema ID, digest, toolchain, fixture revision and all 16 full reference HEADs in pins.json against clone manifest SHA-256 `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`. No moving branch inputs.

Keep [existing v1 contracts](../../schemas/README.md) closed and unchanged. New contract stems in the ledger use `urn:hmd:<stem>:1` except agent = urn:hmd:wire:agent:1 and blueprint/build-plan/bundle-manifest = `urn:hmd:<stem>:2`. The latter three activate together only after review. Retain v1 structure except for the exact Pass 3 inventory, roles, paths, pairs, new input and change targets, and Pass 2 generation extension. Add optional generation to blueprint v2, required for procedural and global modes. Discriminate flat, inherited, procedural and global-wmo by source. Global requires empty tiles, group/floor bindings and one root. Require revision, seed, ordered operations, scatter, budgets, rooms, edges, patrols and encounter state records per Pass 2, empty arrays where unused. No v1 independent path or teleport IDs. Define profile as the versioned feature/descriptor supplement to target-profile, server as the Pass 3 frozen descriptor with baselines, tool slots and grants. Pack follows Pass 4 Input binding. Ownership, policy, trace and patches follow their named Pass 3/4 preimages and records. Receipt is exactly the Receipt below. Reject missing physical mappings or unsupported roles before writing. Owners 10/11/12/13/14/15 supply domain vectors by message to 01. Freeze reviewed schema hashes and structural type equality before merging producer work. Breaking change requires a coordinated new revision and rerun of all consumers.

## Shared ABI

Declarations below are documentation. All names in this block are named type exports of src/core/types.ts. Use deep readonly views, copy bytes at trust boundaries, no mutation of borrowed buffers. Array order is significant. No implicit defaults for absent evidence. For each schema key K, Doc<K> denotes its exact structural TypeScript projection implemented once by 01 in Docs, including literal discriminants, required properties, tuples, unions and optional fields without explicit undefined. Keys are v1/<filename stem> for each existing schema and the bare stem for each new schema. No generic object escape hatch for documents. Validate refinements at runtime. J is confined to schema payloads, indexed codec metadata and transport values. All numbers finite, counts and offsets checked safe integers. All functions synchronous unless Promise is shown. Throw HmdError for failure, return expected blockers as findings. No partial success.

```ts
type J = null | boolean | number | string | readonly J[] | {readonly [k:string]:J}
type Doc<K extends keyof Docs> = Docs[K]
type Brand<T,K extends string> = T & {readonly __brand:K}
type Sha = Brand<string,"sha256">
type Path = Brand<string,"member">
type Id = Brand<string,"entity">
type ProfileId = Brand<string,"profile">
type Offset = Brand<number,"offset">
type Length = Brand<number,"length">
type Bytes = Uint8Array
type Q = readonly [bigint,bigint]
type V = readonly [Q,Q,Q]
type Frame = "P"|"W"|"D"|"L"
type Pose = {anchor:V;yaw:Q;scale:Q}
type Box = {min:V;max:V}
type Tile = readonly [number,number]
type Chunk = {tile:Tile;local:Tile}
type Face = {id:Id;floor:Id;vertices:readonly [V,V,V];support:boolean}
type Span = {tag:string;start:Offset;size:Length;parent:number|null}
type FileData = {path:Path;bytes:Bytes}
type Digest = {sha256:Sha;byteCount:number}
type Member = FileData & Digest & {role:string;logicalPath:string|null;pairId:string|null}
type Receipt = {bundleId:string;manifestSha256:Sha;manifestByteCount:number}
type Exit = 0|1|2|3|4|5|6
type Problem = {exit:Exclude<Exit,0>;code:string;stage:string;message:string;path:string|null;
  span:Span|null;profile:ProfileId|null;expected:J;observed:J;retryable:boolean}
type Limits = {jsonBytes:number;depth:number;tiles:number;entities:number;visits:number;
  states:number;files:number;memberBytes:number;expandedBytes:number;pixels:number;
  envelopeBytes:number;workers:number;cacheBytes:number}
type Ctx = {profile:Doc<"profile">;target:Doc<"v1/target-profile">;limits:Limits;signal:AbortSignal}
type Root = Brand<string,"resolvedRoot">
type Parsed = {value:J;decimal:ReadonlyMap<string,Q>;raw:Sha}
type Blueprint = Doc<"v1/blueprint">|Doc<"blueprint">
type Plan = Doc<"v1/build-plan">|Doc<"build-plan">
type Manifest = Doc<"v1/bundle-manifest">|Doc<"bundle-manifest">
type Ledger = Doc<"v1/id-allocation">
type Report = Doc<"v1/diagnostics">
type Finding = Report["findings"][number]
type Check = Doc<"v1/validation-report">
type Family = "adt"|"wdt"|"wdl"|"dbc"|"mpq"|"blp"|"wmo"|"m2"
type Spec = {ctx:Ctx;table:string|null;siblings:readonly FileData[]}
type RecordData = {tag:string;key:string;fields:Readonly<Record<string,J>>;payload:Bytes}
type Model = {family:Family;version:string;records:readonly RecordData[];spans:readonly Span[];
  dependencies:readonly Path[];bounds:Box|null;faces:readonly Face[];original:Bytes|null}
type Edit = {op:"insert"|"replace";record:RecordData}|{op:"remove";tag:string;key:string}
type Layout = {size:Length;spans:readonly Span[];model:Model}
type Inspection = Digest & {family:Family;version:string;spans:readonly Span[];
  counts:Readonly<Record<string,number>>;dependencies:readonly Path[];bounds:Box|null;
  findings:readonly Finding[];coverage:"complete"|"unverified";header:J;members:readonly (Digest & {path:Path})[];unnamedBlocks:readonly number[]}
type Catalog = {document:Doc<"v1/asset-catalog">;files:readonly FileData[];models:ReadonlyMap<string,Model>}
type Inputs = {ctx:Ctx;pack:Doc<"pack">;source:Parsed;blueprint:Blueprint;catalog:Catalog;
  ledger:Ledger;server:Doc<"server">|null;base:readonly FileData[];digests:ReadonlyMap<string,Sha>}
type Allocation = {ledger:Ledger;delta:ReadonlyArray<Ledger["entries"][number]>;ids:ReadonlyMap<string,number>}
type Entity = {id:Id;kind:string;floor:Id;pose:Pose;bounds:Box;faces:readonly Face[];
  pointer:string;entry:number|null;spawn:number|null;movable:boolean}
type Route = {id:Id;floor:Id;points:readonly V[];members:readonly Id[];radius:Q|null;requires:readonly Id[]}
type Scene = {terrain:readonly Terrain[];input:Inputs;allocation:Allocation;entities:readonly Entity[];faces:readonly Face[];
  routes:readonly Route[];tiles:readonly Model[];sources:ReadonlyMap<Id,string>;decoded:boolean}
type Witness = {finding:Finding;entity:Id;actual:Q;limit:Q;deficit:Q;shift:V|null}
type Review = {report:Report;check:Check;witnesses:readonly Witness[]}
type ImageData = {width:number;height:number;rgba:Bytes}
type Preview = {png:Bytes;pixelSha256:Sha;summary:NonNullable<Manifest["artifacts"][number]["preview"]>}
type Dungeon = {document:Doc<"v1/turtle-agent-plan">;member:Member;binding:NonNullable<Manifest["playtest"]>}
type ServerSet = {members:readonly Member[];pairs:Manifest["rollbackPairs"];ownership:Doc<"ownership">}
type Build = {scene:Scene;plan:Plan;review:Review;members:readonly Member[];
  preview:Preview|null;server:ServerSet|null;dungeon:Dungeon|null}
type Verified = {manifest:Manifest;receipt:Receipt;members:readonly Member[]}
type Patch = Doc<"patches">
type Run = Doc<"v1/playtest-run-manifest">
type Telemetry = Doc<"v1/playtest-telemetry">
type Edge = readonly [string,string,Sha,number]
type Atom = readonly ["hmd-cache-1",string,string,string,Sha,Sha,Sha,J,readonly Edge[]]
type Value = {members:readonly Member[];findings:readonly Finding[];sourceMapSha256:Sha}
type Cache = {root:Root;ctx:Ctx}
type Policy = Doc<"policy">
type Score = {terms:readonly (Q|null)[];errors:readonly string[];deficit:Q;exact:Q;hundredths:number}
type Trial = {operator:"snap"|"widen"|"split"|"smooth"|"adjust";patch:Patch;distance2:Q}
type Result = {trace:Doc<"trace">;candidate:Blueprint|null}
type Request = {verb:string;args:readonly string[];flags:ReadonlyMap<string,readonly string[]>;wire:"agent"|"scaffold"}
type Reply = {kind:string;data:Readonly<Record<string,J>>;warnings:readonly {code:string;message:string;instancePath?:string}[]}
type Output = {exit:Exit;stdout:string;stderr:string}
```

## Named exports and acceptance by owner

The following signature lists use TypeScript method notation for named functions, one list per indicated file. Unqualified entry = that row's index.ts. Helpers in other owned leaves are private to the package. Import listed names directly from the defining file, using relative paths computed from the caller, e.g. src/compiler/index.ts imports allocate from ../server-export/id-allocator.ts and type Scene from ../core/types.ts. No package-root resolution. Types always come from 01. Production built-ins are node:crypto, node:fs/promises, node:path, node:module and node:util in 01, node:zlib in 05/09, node:crypto in 06 for filename MD5 only, node:worker_threads in 10, node:process in 15, node:child_process only in the separate operator entry and its slot adapter. Use node:test and node:assert/strict in every test leaf, test-only node:http for 13 and node:child_process for CLI tests. Test roots are private and disposable. The following probes supplement all inherited acceptance matrices.

### IMPL-01 · foundation

```ts
hash.ts      sha256(b:Bytes):Sha; canonical(j:J):Bytes; inventory(m:readonly Member[]):Sha
json.ts      parse(b:Bytes,l:Limits):Parsed
registry.ts  validate<K extends keyof Docs>(k:K,p:Parsed):Doc<K>; schema(k:keyof Docs):{id:string;document:J;sha256:Sha}
coords.ts    rational(n:bigint,d:bigint):Q; locate(d:V):Chunk; transform(v:V,from:Frame,to:Frame,p:Pose,c:Ctx):V
prng.ts      stream(seed:number,mapId:number,stage:string,rule:string,x:number,y:number,ordinal:number,purpose:string):()=>number
             next(state:number):readonly [number,number]; bounded(draw:()=>number,n:number,cap:number):number
binary.ts    view(b:Bytes,start:number,size:number):DataView; checkedSize(count:number,stride:number,cap:number):Length
fs-safe.ts   member(s:string):Path; resolveRoot(path:string,allowed:readonly string[]):Promise<Root>
             read(root:Root,p:Path,max:number):Promise<Bytes>; scan(root:Root,l:Limits):Promise<readonly FileData[]>
             commit(root:Root,dest:Path,files:readonly FileData[],single:boolean,verify:(stage:Root)=>Promise<void>,signal:AbortSignal):Promise<void>
errors.ts    HmdError extends Error with constructor(problem:Problem) and readonly problem:Problem
             compare(a:Problem,b:Problem):number
```

Canonical document bytes end in one LF. PRNG preimage is compact array bytes **without** LF. next returns advanced state then word. W and D conversions require the profile transform. Check COORD-01…06, state 1 → 2693262067, overflow, interrupted flush, malicious paths and duplicate escaped keys. commit verifies a private stage before no-replace promotion. For single files verify a staging directory with exactly the destination basename. No authority from a user-supplied path. Test schema rejection and native/compiled registry parity.

### IMPL-02…06 · formats

Each writable family (adt, wdt, wdl, dbc, mpq, blp) exports exactly this common surface plus the additions below. Each read-only family (wmo, m2) exports read, validate and inspect only, all from index.ts. Inspectors depend on no writer code. Writable verify.ts owns inspect and verify, parses bytes independently and never imports index.ts. CLI inspection calls only inspect. All use 01 view, checkedSize, member, sha256 and HmdError as needed.

```ts
index.ts   read(b:Bytes,s:Spec):Model; validate(m:Model,s:Spec):readonly Finding[]
           planLayout(m:Model,s:Spec):Layout; write(l:Layout,s:Spec):Bytes
           rebuild(b:Bytes,e:readonly Edit[],s:Spec):Bytes
verify.ts  inspect(b:Bytes,s:Spec):Inspection; verify(b:Bytes,expected:Model,s:Spec):Inspection
adt        liquid(layers:readonly RecordData[],s:Spec):Bytes
wdl        sample(tiles:readonly Model[],s:Spec):Model
dbc        descriptor(table:string,s:Spec):readonly string[]
mpq        pack(files:readonly FileData[],s:Spec):Bytes; extract(b:Bytes,s:Spec):readonly FileData[]
blp        encode(image:ImageData,gloss:Bytes|null,s:Spec):Bytes; decode(b:Bytes,s:Spec):ImageData
           translate(base:Bytes,entries:readonly FileData[],s:Spec):Bytes
```

To remove layout coupling, add named index.ts exports `fromScene(scene:Scene,tile:Tile,s:Spec):Model` for ADT and `fromScene(scene:Scene,s:Spec):Model` for WDT and DBC. Scene.tiles contains baseline or decoded ADT models. For generated terrain 10 supplies final height, normal, hole, texture and liquid grids via the Terrain type below. Only family owners interpret records. Record key = slash-separated zero-based physical ordinal chain, tag in display order, payload exact bytes excluding header, fields keyed by pinned descriptor column names. Unknown data has empty fields. Replacement keeps key, insert appends at next ordinal. Spans include header, parent indexes preceding span, null for roots. Independent verify compares decoded quantized semantics, never trusts writer offsets.

* **02** rebuild 256 MCNKs with MCIN/MHDR pointer bases, pools, MCRF, packed/direct/RLE alpha, MCNR padding and all MCLQ variants. Test 804-byte full layer, zero size, flow tails, dry and multi-liquid cases, reject MH2O and unsafe opaque relocation.
* **03** terrain MAIN versus single global MODF, MAOF absolute addresses, 545 i16 MARE samples, asymmetric MAHO, overflow, absent-tile and global omission policy.
* **04** exact Pass 1 WDBC ordinal table including Map, AreaTable, LoadingScreens, Light, LightParams, LightIntBand. Test locale reuse, cycles, FK closure and unaffected bit patterns. Block unverified Light variants.
* **05** actual MPQ v1 format 0, Blizzard hash/block tables, probing, 4096-byte sectors, raw fallback, zlib 9 and CRLF (listfile). Test 0/1/4095/4096/4097, wrap, corrupt spans and expansion cap. Require independent extraction for sign-off.
* **06** BLP2 mip and alpha checks, BC1/2/3, indexed input, _s.blp and md5translate.trs. Test non-square edges, duplicate names, WMO 14/17 split groups and MD20 256/257 AABB and triangle bounds. Reject unknown descriptors.

### IMPL-07…10 · scene pipeline

Additional shared types in 01's types.ts. Use global lattice y/x order per tile, 256 row-major chunks, row-major samples within each chunk, canonical P positions, liquid cell masks in row-major order. Encoded attribute and flow bytes follow the selected MCLQ descriptor. No ambient catalog lookup.

```ts
type Fluid = {kind:"water"|"ocean"|"magma"|"slime";heights:readonly Q[];attributes:Bytes;cells:Bytes;flows:readonly Bytes[]}
type Ground = {area:number;holes:number;heights:readonly Q[];normals:readonly V[];
  textures:readonly Path[];alpha:readonly Bytes[];fluids:readonly Fluid[]}
type Terrain = {tile:Tile;chunks:readonly Ground[];owned:readonly number[]}
type View = {floor:Id;originE:Q;originN:Q;yardsPerPixel:Q;width:number;height:number;gutter:number}
07 index     index(files:readonly FileData[],c:Ctx):Catalog; resolve(a:Catalog,kind:string,id:string):Model
07 synthetic synthetic(c:Ctx):Catalog
08 index     snap(e:Entity,s:Scene):V|null; review(s:Scene):Review; clearance(s:Scene,p:V,floor:Id):Q|null
08 diagnostics diagnostics(i:Inputs,f:readonly Finding[]):Report
09 png       png(i:ImageData,l:Limits):Bytes; pixels(b:Bytes,l:Limits):ImageData
09 index     render(s:Scene,r:Review,v:View):Preview
10 index     load(p:Parsed,c:Ctx):Blueprint; starter(mode:"world"|"area"|"instance",slug:string,seed:number,i:Inputs):Blueprint
             evaluate(i:Inputs,cache:Cache|null):Promise<Build>; compile(i:Inputs,expected:Sha,cache:Cache|null):Promise<Build>
10 lower     lower(i:Inputs,a:Allocation):Scene
10 plan      plan(i:Inputs):Promise<Plan>
10 cache     lookup(c:Cache,k:Atom):Promise<Value|null>; computeOnce(c:Cache,k:Atom,fn:()=>Promise<Value>):Promise<Value>
             putVerified(c:Cache,k:Atom,v:Value):Promise<void>; invalidate(c:Cache,k:Atom):Promise<void>
```

* **07** calls 05 extract, 04/06 read. Key models by kind + "/" + id. Verify winner precedence, dependency closure and missing groups. Provide separate synthetic 5875 and fixture-turtle-7272 presets with original halls, props, terrain textures, creatures, objects and spells, valid and deliberately incomplete cases. Never fill observed gaps.
* **08** consumes decoded faces and transforms. snap returns feasible displacement or null. Test eight-corner AABB, signed gap, continuous AiPlayerbot sweeps, 1.20/1.19 widths, slopes, spawn containment, state gates, multiset pulls at 28/28.25 and diagnostic order. Supply clearance to 09 via review witnesses (sampled values for display only).
* **09** pure TS PNG, zlib and CRC32. Draw Pass 2's eight layers in order with synthetic label, 5×7 glyphs and scale. Assert pixel (5,7), IEND AE426082, independent inflate, blocked versus empty and parity with packaged preview.
* **10** orchestrates 07 resolution, 11 allocate, partition, globally seeded terrain/scatter, instance state search, 08 review, 02–04 fromScene, 03 sample, 06 encode/translate, family readback, 13 emit, 11 generate, 12 assemble and 09 render. Use 05 pack only via 12 for bundles. Reconstruct decoded terrain and repeat review before downstream use. Four-chunk edit changes only 66/67/82/83, locks diagonal exterior and preserves 252 spans. Test portal → pulls → boss → chest → exit, wipe/reset, seeded seam, cold/warm equality, corrupt cache, changed halo and move/delete. plan is read-only and uncached. evaluate allows repairable findings and private measurements. compile recomputes readiness and digest before cache use and returns verified bytes only. No publisher call. Pass 4 Atom tuple, trust partitions, key-specific coalescing, quota and invalidation table are mandatory.

### IMPL-11…15 · outputs and control

```ts
11 id-allocator allocate(i:Inputs):Allocation
11 index        generate(s:Scene):ServerSet; checkPairs(v:Verified,pair:string|null):readonly {id:string;inverseCount:number;markers:boolean;prerequisites:readonly string[]}[]
12 index        assemble(b:Build):readonly Member[]
12 manifest     manifest(b:Build,closed:readonly Member[]):Manifest
12 verify       verify(root:Root,receipt:Receipt,c:Ctx):Promise<Verified>
12 publish      publish(b:Build,parent:Root,dest:Path):Promise<Receipt>
                copy(v:Verified,parent:Root,dest:Path,c:Ctx):Promise<Receipt>
13 plan-emitter emit(s:Scene):Dungeon
13 index        check(v:Verified,c:Ctx):readonly Finding[]
                rehearse(v:Verified,r:Doc<"v1/attached-runner-config">,c:Ctx):Reply
13 feedback-analyzer analyze(v:Verified,i:Inputs,r:Run,t:Telemetry):{feedback:Doc<"v1/playtest-feedback">;patches:Patch}
13 rpc-client   call(method:string,params:J,deadline:number,signal:AbortSignal,send:(m:string,p:J,d:number,a:AbortSignal)=>Promise<J>):Promise<J>
13 operator/slot.ts attach(v:Verified,r:Doc<"v1/attached-runner-config">,approval:string,c:Ctx):Promise<Run>
14 score        score(b:Build,p:Policy):Score
14 mutations    mutations(b:Build,p:Policy):readonly Trial[]
14 index        optimize(i:Inputs,p:Policy,iterations:number,evaluations:number,cache:Cache|null):Promise<Result>
15 argv         parseArgs(argv:readonly string[]):Request
15 registry     describe(verb:string,dry:boolean):{kind:string;fields:readonly string[];writes:boolean}
15 context      inputs(q:Request,signal:AbortSignal):Promise<Inputs>
15 commands/index.ts dispatch(q:Request,signal:AbortSignal):Promise<Reply>
15 projection   project(q:Request,r:Reply):Reply
15 envelope     serialize(q:Request,r:Reply|Problem):Output
15 main         run(argv:readonly string[],signal:AbortSignal):Promise<Output>
```

* **11** key ids by namespace + "/" + symbol. Freeze grants, typed Kahn order, ownershipRef and pairId preimages, schema and server fingerprints. Emit Pass 3 full guarded forward and reverse SQL from one action graph, CMakeLists.txt, loader, header, InstanceData and ScriptedAI units. Test occupancy 61001, alternate keys, drift, insert/update inverse, journal replay, two instances, timer catch-up, wipe and claim race. No guessed dialect, ABI, journal or SQL execution.
* **12** assemble takes a Build containing loose members, review, preview, server set and dungeon separately, returns complete flat inventory exactly once. Use 05 pack/extract, all writable verify functions, 09 pixels, 11 checkPairs and 13 check on the reconstructed snapshot. Reject duplicate producers. Generate notes, four extractor scripts and checklist per Pass 3. Use 01 commit with complete on-disk verification, manifest last and external receipt. Test concurrent publishers, interrupted writes, stale receipts and tampered trees. Only 12 promotes bundles. No execution of payloads.
* **13** emit binds rounded W positions and exact pointers to the decoded scene. Use 08 review for census. Test the five exact Pass 4 feedback codes and ambiguous attribution, reject stale telemetry bytes before parsing. Mock-only HTTP on literal 127.0.0.1, ephemeral port, synthetic auth and bounded framing. Test ID, 65536/65537, timeout, lost response, foreign lease and cleanup. operator/main.ts is a separate executable with no exports, restricted to playtest attach and the full Pass 4 consent/identity checks. Only operator/slot.ts supplies upstream-slot-cli transport to call. No direct live HTTP, proxy, mock dependency or operator import in offline CLI. Exclude operator and rpc-client from offline distribution. G5 alone can enable authorized isolated attachment.
* **14** use 10 evaluate on private copies, cold compile before eligibility. Preserve exact weights 25/15/10/12/10/10/8/10, rational comparisons, 85.50 witness, ordered repairs, immutable safety rank, ordinal reduction and all five stop reasons. Test locked seams, unsafe repair rejection, replay, plateau, final evaluation and cancellation. Return trace even for ineligible completed searches. Only 15 writes review outputs.
* **15** use 01 registry/parse/commit, 07 synthetic/index, 10 starter/load/plan/evaluate/compile, 09 render, 05 pack/extract, family inspectors, 12 publish/verify/copy, 11 checkPairs, 13 emit/check/rehearse/analyze and 14 optimize. Resolve starter Inputs from the selected complete pinned template before slug substitution. No handler writes stdout. Main alone emits once when directly executed. Test both dialects, every verb, strict misses, secrets, zero-effect dry runs, invalid flags and exits 0–6. On offline attach reject missing consent with 3 and unavailable capability with 6, without loading live code.

**Response descriptor lock.** Apply the exact Pass 4 command registry, option positions, stream rules and agent/scaffold split. The following lines give verb, success kind and guaranteed top-level data keys. Strict nested selection follows required schema properties only. Dry-run replaces data with ready and effects. Arrays are leaves. No additions to scaffold wire. Unavailable optional context uses explicit null in agent summaries only.

```text
doctor                       capabilities       checks
schema                       schema             document id sha256
init                         pack               inventory packSha256
new world|area|instance       blueprint          templateRevision seed sha256 validation
plan                         build_plan         ready blockers plan planSha256
validate                     validation         diagnostics validationReport subject
compile                      bundle             bundleId manifestSha256 manifestByteCount roles receipt
preview                      preview            summary pixelSha256 sha256 byteCount
pack-mpq                     archive            sha256 byteCount inventory
inspect-mpq|inspect <family> inspection         family version sha256 byteCount spans counts dependencies bounds findings coverage header members unnamedBlocks
optimize                     optimization       baseline best stopReason traceSha256 eligible
export                       export             receipt
rollback check               rollback_review    pairs
playtest plan                playtest_review    document sha256 bindings
playtest validate            playtest_review    checks blockers
playtest dry-run             playtest_review    phases budgets missingApprovals cleanupOwner
playtest attach              playtest_run       run
playtest analyze             playtest_feedback  feedback patches
```

## Wave 2 · integration and evidence

01 freezes dependencies and contract vectors first. Wave 1 owners typecheck their imports against that revision, run individual test leaves and return exact changed leaves, commands, exits, fixture hashes and blockers. 15 reconciles the allowlist and test count, rejects any unowned path or missing export and routes fixes back to the row owner. Run these future commands in clean isolated roots only after authorization. No network resolution during tests. Pre-provision reviewed dependency cache. hmd below denotes the compiled bin, compare against native dev in a second root. Capture stdout JSON externally. Bracketed values below are substitutions by the harness, never literal arguments.

```text
npm ci --ignore-scripts --offline
npm run check
npm test
npm run build
node dist/src/cli/main.js --help
hmd doctor
hmd init vault-pack
cd vault-pack
hmd new instance vault --seed 0
hmd validate blueprints/vault.json --tier preflight
hmd --out review optimize blueprints/vault.json --iterations 20 --evaluations 256
hmd validate review/candidate.blueprint.json --tier preflight
hmd plan review/candidate.blueprint.json
hmd --out bundle --dry-run compile review/candidate.blueprint.json --plan-sha256 [planSha256]
hmd --out bundle compile review/candidate.blueprint.json --plan-sha256 [planSha256]
hmd --out view preview review/candidate.blueprint.json
hmd inspect mpq bundle/client/patch/patch-x.mpq
hmd rollback check bundle --receipt [trustedReceipt]
hmd playtest validate bundle --receipt [trustedReceipt]
```

1. **Control flow.** Require the complete approved v2 terrain fixture pack and validated baseline for the positive lane. Init selects that fixture only with activated v2 contracts, otherwise run the v1 rejection lane. Stop before candidate consumption unless eligible, cold-verified and reviewed. Rebind the candidate digest in a fresh pack if pinned. Require ready true and exact planSha256 from data. Dry-run leaves bundle absent. Deposit data.receipt independently under trusted custody before any bundle consumer. Never derive approval from local rehashing.
2. **Inventory.** Independently compare every size, SHA-256, logical name and extracted byte. Require loose ADT, WDT, WDL, DBC, minimap BLP/TRS, archive-index.txt, patch-x.mpq, client/install-notes.md, preview.png matching view, server/id-allocation.json, ownership document, `server/sql/<pairId>.forward.sql` and matching .rollback.sql, complete server/module tree, playtest/dungeons/vault.json, all four Pass 3 server/extractors scripts and verification.md, diagnostics.json, validation-report.json and bundle-manifest.json. Require review/optimization-trace.json and candidate.blueprint.json **outside** the immutable bundle. Replay the trace to the exact compiled subject. No real patch slot.
3. **Independent checks.** 15 compares independent vectors against producer outputs. Repeat native/compiled, workers 1/4, cache off/cold/warm, shuffled sets and clean roots. Corrupt one offset, guard, binding, blob, role and receipt separately. Assert exact refusal, no partial tree and no repeated ambiguous effect. Test world, bounded area and global interior separately. Require all test files discovered with positive test counts. Reviewers report by message only.
4. **Acceptance boundary.** A synthetic byte-complete bundle establishes offline consistency only. Missing v2 approval, verified descriptors, fixture guard semantics, independent reader, ABI or extractor evidence blocks the corresponding positive lane. Never fill gaps with dummy files. Real playability requires separately authorized captured inputs, G3 reservations and recovery scope, G4 independent extraction, exact core compile/link, navigation and loader proof, then G5 isolated client/server smoke and separate attached traversal, boss reset, reward and restoration evidence. Track REC-01…06 and PT-REC-01…06 independently. Only G6 can approve the exact digest for release. No current playability claim.
