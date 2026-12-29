# hmd application plan 4 of 5 — engine, generation, packaging, CLI, playtest and optimization

**Decision proposed for implementation.** Build a headless, deterministic Node library with a thin CLI. This document assigns no edit, installation, server, test-client or release authority. All examples describe synthetic work. Keep [profile status](../compatibility/client-matrix.md) separate for stock 1.12.1.5875 and Turtle 1.18.1.7272. The latter is the acceptance target. Neither has captured compatibility evidence here.

## Execution contract

A request names an immutable profile, blueprint digest, catalog snapshot, input hashes, seed, resource limits and output root. Validate before planning. Resolve assets and references once, lower to an immutable world model, partition by tile plus a one-chunk terrain halo, encode members, reopen and verify, pack, reopen and verify again, then publish a content-addressed directory. Sort by logical member key before every reduction. Workers return bytes and diagnostics to a single publisher. Worker count, timestamps, host paths and timing stay outside the content digest. An unsupported feature stops the affected build with machine-readable evidence. No implicit profile substitutions, live fallback, patch slot selection or manual editing.

Proposed package.json, complete for the engine phase. The future CLI entry is src/cli/main.ts. All tests under tests/ use the .test.ts suffix. Use relative .ts specifiers, explicit type imports and erasable syntax only. Native execution skips type checking, so CI must run both commands.

```json
{
  "name": "hmd",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": "26.14.0", "npm": "11.21.3" },
  "packageManager": "npm@11.21.3",
  "bin": { "hmd": "./dist/src/cli/main.js" },
  "scripts": {
    "dev": "node src/cli/main.ts",
    "check": "tsc -p tsconfig.json --noEmit",
    "build": "tsc -p tsconfig.json",
    "test": "node --test \"tests/**/*.test.ts\"",
    "verify": "npm run check && npm test && npm run build && node dist/src/cli/main.js --help"
  },
  "devDependencies": { "@types/node": "24.0.0", "typescript": "5.9.3" }
}
```

Proposed tsconfig.json checks and emits source and tests together. Only dist/src belongs in the runtime package.

```json
{
  "compilerOptions": {
    "target": "ES2023", "lib": ["ES2023"], "types": ["node"],
    "module": "NodeNext", "moduleResolution": "NodeNext",
    "rootDir": ".", "outDir": "dist",
    "strict": true, "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true, "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true, "noImplicitReturns": true,
    "forceConsistentCasingInFileNames": true, "noEmitOnError": true,
    "verbatimModuleSyntax": true, "isolatedModules": true,
    "erasableSyntaxOnly": true, "rewriteRelativeImportExtensions": true,
    "allowImportingTsExtensions": true, "skipLibCheck": false
  },
  "include": ["src/**/*.ts", "tests/**/*.ts"]
}
```

Require a clean isolated output directory, CLI Node shebang, reviewed package-lock.json and npm ci --ignore-scripts followed by npm run verify. Compare a native and compiled synthetic build. Pin actual Node, npm, TypeScript, declaration, OS and zlib versions in the build attestation. The proposed conservative Node typings limit use to APIs common to the installed runtime and declarations. Confirm installation, glob discovery including nested tests, and nonzero test count before accepting these pins. No Electron, native addon, database dependency or runtime transpiler.

## Module boundaries

| Path | Owned decisions |
|---|---|
| src/core/types.ts | Branded profile, member, SHA-256, entity, tile, chunk, frame, length and offset types. Discriminated terrain/global-WMO maps, read-only source slices, typed edits, dependency edges and artifact records. No file handles in the model. |
| src/core/coords.ts | Exact rational arithmetic, signed bases and inverse transforms below. Require explicit frame and profile at every conversion. |
| src/core/hash.ts | SHA-256 over exact bytes. Canonical UTF-8 metadata with sorted keys, explicit array order, no BOM, no nonfinite numbers, normalized zero and reduced decimal-string numerator/denominator pairs. Reject duplicate keys. Hash ordered member path, size and digest records with unambiguous length boundaries. |
| src/core/fs-safe.ts | Separate virtual archive names from host paths. Require allowlisted roots and existing resolved parent chains. Reject absolute members, traversal, ADS, devices, case aliases, trailing dots/spaces, links, junctions and untrusted writable ancestors. Recheck identity before exclusive creation and publish. Fail closed where races cannot be excluded. Stage on the same volume, flush and close, then rename under an exclusive publication lock. Existing digest requires full equality. Never overwrite inputs. |
| src/core/errors.ts | Typed stage, stable code, profile, logical path, byte span, expected/observed and recovery disposition. Sort diagnostics by stage/path/offset/code. Map to [CLI contract](../architecture/cli-contract.md). Reconcile partial publication before retrying. |

Each src/formats/<family>/ exposes read, validate, and where writable, planLayout, write and rebuild operations. A separate verifier consumes only bytes, public expectations and profile data. Little-endian bounded views check every addition, multiplication, count, nesting and decompression budget before allocation. World chunks use reversed four-byte tags and u32 payload lengths. Other file signatures are literal. Track absolute, parent-header-relative and payload-relative offsets separately. Reject truncation, overlapping extents, ambiguous duplicates and unexplained tails. Preserve opaque data only when its placement and dependencies are demonstrably safe. No-op rebuild returns the original bytes after validation.

## Coordinates and geometry

Use [the six project witnesses](../architecture/coordinates.md) as executable future vectors. Parse decimal tokens before conversion to Number. Reduce bigint fractions with positive denominator. For each axis d=p/q in D, first require 0 ≤ 3p < 102400q. Global chunk g=floor(3p/(100q)), tile=floor(g/16), chunk=g mod 16. Use mathematical floor for signed inputs. Never truncate negatives, clamp exterior points or bias boundaries with an epsilon. T=1600/3, C=100/3, O=51200/3. Shared vertices use global integer lattice keys at C/16 intervals. Quantize once at encoding and recheck decoded ownership and seam tolerances. For rotations other than exact quarter turns use a pinned high-precision interval method and reject unresolved boundary decisions.

1. COORD-01. P=(-Wy,Wx,Wz), W=(N,-E,Z), Pfinal=Panchor+Rz(yaw)L, D=(O+E,O−N). Rotate headings as vectors. Anchor W=(100,−200,20), yaw 90°, L=(30,10,5) gives P=(190,130,25), W=(130,−190,25), tile (32,31), chunk (5,12).
2. COORD-02. At y=75, x=T−0.001 and T yield (0,0)/(15,2) and (1,0)/(0,2). At x=75 cross y=C from chunk (2,0) to (2,1). Row indices are 64y+x and 16cy+cx.
3. COORD-03. Both axes zero pass. Both at 64T−0.001 give (63,63)/(15,15). Either at −0.001 or 64T fails.
4. COORD-04. Transform all eight box corners. At the first placement [0,8]×[−2,3]×[−1,4] becomes [187,192]×[130,138]×[24,29]. Signed gap 24−23.8=0.2 exceeds 0.125.
5. COORD-05. Floor ((E−180)/2,(144−N)/2) in a 16² raster. (190,130) gives (5,7), center (191,129). Include west/north, exclude east/south.
6. COORD-06. Compare support minus surface against signed penetration and gap limits. Width ≥ 2(radius+margin) gives 1.20 pass and 1.19 fail at 0.4 and 0.2. Missing collision evidence blocks snapping.

These transforms are synthetic candidates. Require separate off-axis witnesses for client, extractor and vMaNGOS coordinates.

## World formats

All byte layouts below are implementation candidates for synthetic tests. A profile enables writing per feature only after a captured specimen, digest, independent decode and expected semantic values agree. Record exceptions explicitly in the [format matrix](../compatibility/format-matrix.md).

### src/formats/adt/

Build the full layout in two passes. First compute sizes from the final string pools, placements and all 256 chunks. Then allocate once, emit in stable order and patch checked offsets. Re-read by following pointers and independently by walking physical spans.

* MVER has u32 18. MHDR has 64 bytes. Fields at +4 through +32 in steps of four address MCIN, MTEX, MMDX, MMID, MWMO, MWID, MDDF and MODF headers relative to MHDR payload start. Preserve verified flags and reserved fields. MCIN has 256 × 16 bytes with absolute MCNK header offset, inclusive length, flags and async ID. Every coordinate occurs once.
* MTEX is a NUL path list. MMDX and MWMO hold names, MMID and MWID are u32 byte offsets to string starts. Reindex all dependents on rebuild. MDDF has 36-byte records with name index, unique ID, position and rotation triples, u16 scale in 1/1024 units and flags. MODF has 64 bytes with name index, ID, transform, min/max triples and four u16 fields for flags, doodad set, name set and profile-specific tail. Reject unproven scale semantics. Derive intersections from transformed bounds, preserve a common placement identity across tiles and validate every referenced asset.
* MCNK payload starts with 128 bytes. Track flags, x/y, layer and doodad counts at +0..16, relative subchunk offsets at +0x14/18/1c/20/24/2c, alpha and shadow sizes at +0x28/30, area, WMO count and holes at +0x34/38/3c, sound offset/count at +0x58/5c, liquid offset/size at +0x60/64 and origin at +0x68/6c/70. Offset zero means absent only where the profile permits. Pointers start at the outer MCNK tag. Verify all declared sizes against adjacent spans, including exceptional padding.
* MCVT stores 145 finite f32 heights relative to base Z in alternating 9/8 rows ending with 9. MCNR stores 145 signed triples, 435 bytes plus a separately accounted candidate 13-byte pad. Match declared versus physical length by profile. Derive normalized normals using adjacent terrain before quantization. Compare shared world heights and normals across all seams.
* MCLY contains 1–4 records of 16 bytes each for texture index, flags, MCAL-relative offset and effect word. Base has no alpha. For each other layer bound the slice by the next offset or end. Decode 2048 bytes low nibble first expanded by 17, or 4096 direct bytes. For compressed alpha, bit 7 selects repeat versus literal and lower seven bits give a nonzero run. Require exactly 4096 samples and exact input consumption. Encode maximal runs capped at 127 with repeat threshold three. Use nearest nibble for packed output. Test legacy last-row/column replication versus native 64² separately. Default synthetic Vanilla to packed mode. Gate big and compressed output independently.
* MCSH uses 512 bytes for 64² shadow bits. MCRF holds u32 MDDF indices followed by MODF indices with counts matching the header. Recompute references after every placement edit. MCSE sound emitters require count times profile stride (candidate 28 bytes), finite coordinates and valid IDs. Preserve unknown sound variants only on no-op. Update flags, counts, extents and offsets for every resized section.
* **MCLQ only for legacy output.** Reject MH2O. Test dry absent and empty forms independently. For wet data test MCNK flags water 0x04, ocean 0x08, magma 0x10 and slime 0x20 in flag order. Candidate full layer is 804 bytes. Two f32 height bounds precede 81 vertices of four attribute bytes and f32 height, 64 cell bytes, u32 flow count and two fixed 40-byte flow records. Water uses depth/flow attributes, magma uses two texture coordinates. Verify ocean and slime union interpretation per capture. Preserve cell type, hidden mask, fishable and fatigue independently. Check visible heights, shared edges, count ≤2, finite flow and zero unused slots for new records. Test zero inner size with MCNK total 8+804n as a distinct variant. Never blindly advance by zero or treat a 720-byte prefix as complete. Reject ambiguous layer ordering, overlapping unsupported layers and unknown tails.

Rebuild tests grow and shrink pools, toggle shadows, add a second liquid and move a WMO across a seam. Require stable untouched payload digests, including unrelated tiles. Refuse changes that invalidate opaque offsets.

### src/formats/wdt/ and src/formats/wdl/

WDT MVER 18, MPHD 32 bytes and MAIN 4096 × (u32 flags, u32 auxiliary). Synthetic terrain starts with MPHD flags zero and MAIN bit 0 for each authored ADT. Global WMO mode uses MPHD bit 0, empty MAIN, one NUL MWMO path and one 64-byte MODF with direct name byte offset zero and transformed bounds. Reject mixed modes. Do not inherit OathForge's 0x2 vertex-color or 0x4 big-alpha defaults. Profile-check unused words, empty MWMO policy, optional chunks and actual Vanilla flags.

WDL MVER 18, profile-dependent MWMO/MWID/MODF name and placement tables, then MAOF with 4096 absolute u32 offsets, zero for absent tiles. Each nonzero entry targets a unique MARE tag. Sample final decoded ADT corners (17×17) then centers (16×16) row-major into 545 little-endian i16 values (1090 bytes) using nearest integer, ties to even, rejecting overflow. MAHO is 16 u16 row masks when supported. Derive bits from the profile's hole reduction rule and verify with a single asymmetric hole. Compare coverage with MAIN and ADT inventory. No fabricated terrain for global WMO. Require explicit evidence for WDL omission or empty layout.

### src/formats/dbc/

WDBC followed by four u32 values for row count, fields, stride and string bytes. Require exact length 20+count×stride+strings. Synthetic schemas below use four-byte fields, u32 unless marked i32, f32 or string offset. Loc means eight string offsets followed by a flags word. Ordinals start at zero. These are wow_dbc Vanilla hypotheses, not Turtle captures.

| Table | Fields / bytes | Ordered columns |
|---|---|---|
| Map | 42 / 168 | 0 ID, 1 directory string, 2 instance type, 3 battleground bool, 4–12 name Loc, 13–15 min/max level and max players i32, 16–18 unknown i32, 19 area, 20–28 Horde description Loc, 29–37 Alliance description Loc, 38 loading screen, 39 raid offset i32, 40–41 unknown i32 |
| AreaTable | 25 / 100 | 0 ID, 1 map, 2 parent, 3 area bit i32, 4 flags, 5–9 normal/underwater sound preferences, ambience, music and intro, 10 exploration level i32, 11–19 name Loc, 20 faction group, 21 liquid, 22 min elevation i32, 23 ambient multiplier f32, 24 light |
| LoadingScreens | 3 / 12 | ID, name string, file string |
| Light | 12 / 48 | ID, map, xyz and falloff start/end f32, five parameter IDs |
| LightParams | 9 / 36 | ID, highlight bool, skybox, glow and shallow/deep water and ocean alpha f32, flags |
| LightIntBand | 34 / 136 | ID, count i32, 16 times i32, 16 packed values preserved as i32 bits |

Fingerprint layout and locale encoding before edits. Validate bounded NUL strings, empty offset zero, unique keys, parent cycles, foreign keys including cyclic Map/AreaTable links after staging, and ascending active band times with count 0..16. Preserve existing rows, locale flags, string offsets and unknown bits. Append new rows by ID and intern new strings by encoded byte order. Unknown required values need a verified template. Never infer band-ID mapping from a matching stride. Compare all unaffected fields bitwise.

### src/formats/mpq/

For a classic MPQ v1 file use literal MPQ followed by 0x1a, 32-byte header, u32 archive length, u16 format **0**, u16 sector shift 3 (4096 bytes), u32 hash and block table positions and entry counts. All positions are archive-relative. Reject any u32 overflow before emission. No user-data prefix, patch deltas, encrypted members or single-unit shortcuts in generated archives.

1. Normalize virtual separators to backslash, restrict new names to proven ASCII, compare by uppercase bytes and reject duplicates including reserved names. Add (listfile) listing all members including itself in stable spelling, sorted with CRLF and final newline. Use neutral locale/platform. Emit member data in the same order, then tables.
2. Use standard Blizzard MPQ name hashing with table-offset, name-A and name-B selectors. Choose the smallest power of two ≥ max(8,2×entries). Initialize all 16-byte slots to ff. Probe linearly with wrap and bounded attempts. Store A, B, locale/platform/reserved and block index. Reader skips deleted 0xfffffffe and stops at empty 0xffffffff. Check both name hashes, locale and index. Use standard MPQ table encoding keyed by the literal (hash table) and (block table) names through a tested interoperability module.
3. Block entries are offset, stored size, original size and flags, all u32. Raw files use EXISTS 0x80000000 and no offset table. For COMPRESS 0x200, start with n+1 relative u32 offsets for n sectors. First offset is 4(n+1), last is stored size. For each sector use mask 0x02 plus pinned zlib level 9 only when strictly smaller than raw. Equal-length sectors are raw. Fall back to the whole raw file if total savings disappear. Empty files are raw. Validate monotonic spans, exact inflation and aggregate budgets. Fail explicitly on unavailable input codecs.
4. Reopen by hash lookup for every expected path, verify listfile and extracted SHA-256 independently, compare block spans against tables and header. Test zero, 1, 4095, 4096, 4097, mixed raw/compressed sectors, collisions including wrap, corrupt tables and inflation limits. Require another independently maintained MPQ reader to enumerate and extract synthetic archives before interoperability sign-off. Game readability needs separate authorized smoke evidence.

### src/formats/blp/

Parse BLP2 literal, u32 type, encoding/alpha-depth/alpha-encoding/mip bytes, u32 dimensions, 16 offsets and 16 sizes. Reserve the 1024-byte palette area after the 148-byte header in the synthetic DXT profile. Reject overlapping levels, invalid dimensions, skipped mips and mismatched block counts. Candidate minimap output uses type 1, encoding 2, opaque BC1 (DXT1), one level. Encode each 4×4 block with deterministic RGB565 endpoint ordering and nearest palette indices with fixed tie breaking. BC1 uses 8 bytes per block, BC2/BC3 use 16. Decode independently including alpha and cropped edge blocks. Preserve level dimensions down to 1×1 when requested. Support indexed input with bounded palette and packed alpha planes.

For terrain companions derive a single _s.blp suffix. Preserve base color and mip coverage, use explicit gloss alpha, default zero, and select an alpha-capable verified encoding. Never silently discard opacity. For synthetic minimaps hash final BLP bytes with MD5 only for the candidate filename, retain SHA-256 for identity, and reject conflicting names. Merge textures\Minimap\md5translate.trs by directory and mapXX_YY.blp key, x first, two digits, tab then digest.blp. Preserve unrelated lines and detect duplicate keys. Resolve every mapping back to bytes. Verify the naming convention, dimensions, compression and axis orientation separately for each client. PNG interchange uses bounded noninterlaced grayscale 8/16-bit fixtures, chunk CRCs, row filters and big-endian samples. Compare decoded samples, never PNG container bytes alone.

### src/formats/wmo/ and src/formats/m2/ — read only

Dispatch WMO by MVER 14 or 17 into separate layout descriptors. Verify MOHD counts and root bounds, MOGI group bounds, group MOGP ranges, names, doodad sets, material dependencies and available collision metadata. For a split layout resolve each numbered group against the same archive snapshot. For a legacy embedded layout use only proven group spans. Refuse missing group geometry for contact tests. Validate vertex/index ranges and collision triangle flags before considering any support surface.

Dispatch MD20 by little-endian version 256 or 257. Each descriptor must pin minimum header size, name span, vertex and texture arrays, render and collision boxes/radii, collision vertices, indices and normals. Validate count × stride and offsets before access, finite ordered boxes, nonnegative radius, triangular index count and in-range indices. Never reinterpret a later header on mismatch. Transform the eight corners for broad-phase placement, then intersect a vertical ray with verified support triangles, order ties by stable asset/group/face ID and check slope, footprint and clearance. Ambiguous floors or metadata-only models produce an unresolved support diagnostic. Require independent asymmetric fixtures for each of the four versions before enabling a descriptor.

## Evidence and acceptance

| Pinned read-only reference | Evidence and limits |
|---|---|
| OathForge 435dd8942ed856c0bbea674b44bf5d78f81db719 | package.json lines 1–22 and LICENSE identify a 3.3.5 desktop project and MIT notice. Under src/main, world/new-map.ts:44–184,199–295, world/adt-rebuild.ts:12–32, world/adt-write.ts:14–34, world/adt-water.ts:6–11, world/wdt.ts:6–43 and world/chunks.ts:9–22 inform layout and relocation. Replace size clamping, later flags and MH2O. |
| Same OathForge revision | src/main/client/mpq.ts:1–85 is a reader. client/blp-write.ts:1–32, client/blp-specular.ts:1–15, client/minimap-trs.ts:1–28, client/png.ts:1–77, client/wmo.ts:1–12, client/m2.ts and dbc/codec.ts:17–216 inform interfaces. Avoid UI imports and later schema assumptions. Carry the full MIT notice and copyright for any adapted portions, record source spans and modifications, and review dependencies separately. |
| wow_dbc cb5279bb6277d892dd64d66bdb81304a9f6abbb1 | wow_dbc/src/vanilla_tables/{map,area_table,loading_screens,light,light_params,light_int_band}.rs, FIELD_COUNT and row structs. Independently author descriptors and check against [DBC evidence requirements](../compatibility/dbc-layouts.md). |
| warcraft-rs 476dd2786cb414e1e4e603ec5ca291d7917ad44c | file-formats/archives/wow-mpq/src/header.rs:24–47 and file-formats/world-data/{wow-wdt/src/chunks/mphd.rs:12–30,wow-adt/src/chunks/mcnk/mclq.rs:1–28}. Cross-version flags and minimum liquid prefix only. |
| noggit-cinder f0cbf2764773a9458e8fe44b94b93fb4adbfd83b | src/noggit/MapHeaders.h:300–340 and src/noggit/ChunkWater.cpp:255–302 support the full flow-bearing variant and exceptional size handling. Independent implementation only. |

Use [upstream review](../references/audits/OathForge.md) and [reuse policy](../references/licensing-and-reuse.md) before any port. No upstream code or definitions are incorporated here.

1. Begin with hand-calculated byte vectors independent of encoder constants. Include asymmetric terrain, two adjacent tiles, WMO-only dungeon, all alpha modes, all liquids, localized shared strings, colliding archive slots and a known-color image. Test readers against those vectors first.
2. Write, close, reopen in a fresh verifier, reconstruct the physical span inventory without writer offsets, and compare tag order, header bases, declared and actual sizes, flags, counts, bounds, checksums and relationships. Compare lossless fields exactly. For lossy output specify quantized expectations, maximum errors and per-profile tolerances before testing. Compare terrain seams, area references, global placement bounds, tile coverage, minimap orientation and all dependencies across files.
3. Rebuild unchanged bytes identically. Change one dependency at a time and compare the affected set. Mutate lengths, offsets, masks, string terminators, table indices, numeric ranges and compression runs. Each invalid case must fail with a stable location and leave no published output.
4. Repeat with shuffled inputs, cold cache and worker counts 1 and N. Require identical member and archive hashes under the pinned environment. Compare independent extraction against the pre-pack inventory. Record fixture revision, profile, source and tool digests, expected and actual values and pass/fail/blocked per feature. Self-read success alone never promotes a client profile.
5. Keep synthetic success, captured offline compatibility, isolated client smoke and release evidence distinct. No current client, database, server or deployment validation is claimed.

**Pass 2 handoff.** Define blueprint lowering and deterministic terrain/placement generation including halo dependencies. Specify profile capture records and independent reader fixtures for unresolved variants. Design vMaNGOS ID reconciliation and paired forward/rollback exports without executing them. Define CLI orchestration, incremental invalidation, recovery and evidence bundle schemas.

## Pass 2 — compiler and geometry design

The earlier handoff remains the backlog. This pass specifies generation, catalog resolution, spatial review, PNG and diagnostics. All decisions below are proposed offline behavior. The version of this document does not change any schema. No client dump is needed for a synthetic design review.

### Input boundary and intermediate records

Follow the [generation contract](../architecture/generation.md). Reject duplicate keys, aliases, merges, tags, nonfinite values, unsafe paths and unsupported schema versions before expansion. Preserve original RFC 6901 pointers in a source map. Normalize keyed sets by ASCII ID, tiles by y then x, and retain ordered control points, waypoints, route legs, actions and loot priorities. Bind profile, catalog, allocation ledger, baseline and generator revision by digest. Verify every symbolic reference by namespace. No generated integer becomes a reserved ID.

| Design mode | Existing v1 dispatch | Future extension boundary |
|---|---|---|
| world | world + create-map, flat tiles and explicit placements | Seeded terrain recipe, biome fields, line features and scatter |
| area | edit-area on an existing parent, asserted terrain and chunk area overrides | Explicit owned deltas with stitch policy |
| instance | instance + create-map, terrain and explicit content | Outdoor recipe or global WMO, graph, patrol and lock state |

Missing operation defaults to create-map. Keep the current [blueprint](../../schemas/v1/blueprint.schema.json) closed. For a future version propose a generation record with revision, seed (unsigned 32-bit integer including zero), mode-specific terrain source, ordered operations, scatter rules and bounded budgets. Each operation has a unique ID, kind, frame, spatial extent including falloff, parameters and asset refs. Terrain sources are flat, procedural, inherited or global WMO, mutually exclusive. Global WMO requires an alternative to mandatory terrain tiles and tile-bound content, with explicit floor/group references. Require approved input, plan and manifest revisions before accepting unrepresentable fields or roles. V1 flat inputs consume no random draws. Never strip unknown fields to make an input validate.

| Future owner | Immutable output and handoff |
|---|---|
| src/compiler/lower.ts | Intent with normalized entity IDs, resolved assets, origin pointers, local and canonical transforms, operation order and evidence dependencies. Explicit placements reserve their footprints first. |
| src/compiler/partition.ts | Work units keyed by map, tile and chunk with separate read set, write mask, baseline digests and required neighboring features. |
| src/compiler/terrain.ts and scatter.ts | Global vertex samples, cell material/liquid fields, placement candidates and acceptance reasons. Emit each entity once and list every intersected chunk separately. |
| src/compiler/instance.ts | Rooms, floor links, traversal states, entity bindings, encounter transitions, ordered route and symbolic server changes. |
| src/geometry/ | Spatial index, support triangles, clearance witnesses, seam ledger, pull census and post-encoding checks. Consumers share one immutable scene revision. |
| src/compiler/plan.ts | Topological steps, role closure, changes, blockers and readiness per [build-plan](../../schemas/v1/build-plan.schema.json). Preserve, replace with before digest, or create. One producer per output. |

Resolve global features and hydrology before chunk jobs. Expand the one-chunk terrain halo for larger kernels, intersecting footprints, route sweeps and pull distances. Query the full extent from the same snapshot. Halos confer no writes. Dirty keys cover generator revision, effective parameters, relevant asset and neighbor digests, transform and profile. Recompute downstream normals, references, WDL, preview and checks on dependency change. Compare incremental and cold results. Enforce caps on tiles, vertices, candidate count, graph states, dependency depth, bytes and pixels before allocation. Budget exhaustion blocks the step without truncation.

### Randomness and numeric contract

Choose Mulberry32 revision 1. Derive a stream from SHA-256 of the UTF-8 bytes of the compact JSON array [“hmd-rng-1”, seed, mapId, stage, ruleId, x, y, ordinal, purpose] using ordinary ASCII JSON quotes, no spaces or newline, decimal integers and ASCII tokens. Use signed global cell or noise lattice indices, zero for irrelevant indices. Read digest bytes 0–3 as unsigned little endian. Keep blueprint digest in build identity but outside the stream so an unrelated label edit leaves terrain stable. Never seed by worker, invocation order or clock.

1. Advance state by 0x6D2B79F5 modulo 2³². Copy to t. All products retain the low 32 bits, additions wrap, shifts are logical right shifts.
2. Replace t by (t XOR (t >> 15)) multiplied by (t OR 1). Then replace t by t XOR (t + ((t XOR (t >> 7)) multiplied by (t OR 61))), evaluating the right side from the same t.
3. Return unsigned t XOR (t >> 14). Only the advanced state persists. Raw initial state 1 gives first word 2693262067. Use word/2³² for a fraction. For a bound n in 1..2³² reject words ≥ floor(2³²/n)·n before reducing modulo n. Bound retries and fail explicitly. Isolate jitter, yaw, scale, selection and acceptance by purpose.
4. Evaluate noise and masks as reduced fractions with a fixed rounding boundary after each ordered terrain operation at 1/4096 yard, nearest ties even. Use integer square root with exact midpoint comparison for rounded distances. Preserve exact horizontal lattice keys. Quantize to profile bytes once, decode and repeat comparisons. No host transcendental noise functions or locale-dependent sorting.

### World synthesis

* Generate only declared occupied tiles. Evaluate a single map field in canonical yards. For fBm specify base wavelength L > 0, integer octaves 1..12, persistence p in [0,1], amplitude A and datum H. At octave i sample P·2ⁱ/L. Assign each lattice corner a signed value 2u−1 from its own octave stream. Interpolate east then north with s(t)=t²(3−2t) on fractional coordinates. Height is H + A·sum(pⁱ·valueᵢ)/sum(pⁱ). Ridge mode substitutes 1−2|valueᵢ|. Flat mode bypasses noise. Sample the even/even corners and odd/odd centers of each 16-step chunk lattice. Split each cell into four center triangles for later support.
* For islands and continents use simple nonintersecting coast rings with explicit holes. Compute signed nearest-edge distance positive inland. Blend offshore bed to upland with s clamped over the declared beach width on either side. Constrain beach height to a declared shore ramp crossing sea level at distance zero. For a crater with normalized radius r subtract depth·(1−r²)² inside r≤1 and add a triangular rim of peak height at r=1 falling to zero at the specified half-width. Reject zero widths. Apply authored features in order.
* Fit roads to ordered nonzero polyline segments. Project onto the nearest segment, breaking ties by index. Interpolate target grade from endpoint elevations, flatten within half-width and blend back across the shoulder with s. Check longitudinal grade and crossfall. Resolve river crossings by explicit ford or supported bridge, else block. Reserve roads and shore setbacks against scatter.
* Solve water on a global 8×8-per-chunk cell grid. Flood connected low cells from declared ocean or basin seeds using four neighbors and a fixed level. Reject leaking closed basins at forbidden outlets. Carve river beds below a downstream nonincreasing surface interpolated between station heights, taper banks with the same shoulder rule and require matching confluence heights. Recompute wet masks after cuts. Use shared 9×9 surface vertices, visible cell masks and typed MCLQ layers. Reject conflicting fluids and unsupported flows. Test a dry hole and a channel crossing a tile edge.
* At each 64² texel center evaluate product weights from clamped trapezoidal ranges for elevation, slope, moisture noise and shore distance. Merge by texture, require a declared base at zero total. Select base plus up to three overlays by descending chunk-integrated weight then ID. Reject discarded mass above an explicit limit or inconsistent edge palettes. Normalize retained weights. For ordered source-over layers with base 0 encode overlay i as wᵢ/sum(w₀…wᵢ), zero for zero denominator. Decode packed alpha, reconstruct final contributions and test border samples against profile tolerances.
* Scatter by global square cells of declared side and fixed candidate slots. Jitter inside each cell, filter by biome probability, choose by integer cumulative weights in ID order, then transform and snap. Sort globally by priority, stream rank, rule ID, cell y/x and slot. Reject conflicts with authored objects, forbidden masks, slopes, liquid depth and accepted footprint setbacks using a spatial index. A candidate's ID derives from its key, never its surviving rank. Assign anchor ownership once and duplicate only required references. Fail unmet minimum density. Report rejection counts per rule.

### Area editing and stitching

Verify parent allocation, base manifest digest, profile, member digests, occupancy and asserted terrain before any edit. Expand inclusive ordered rectangles row-major, reject duplicate ownership even within one area, and validate parent links for cycles. For the [four-chunk example](../../blueprints/area.example.json) only 66, 67, 82 and 83 on (32,31) are eligible. V1 patches only the verified area field in those MCNK records plus authorized table changes. Keep 252 other chunks and the entire adjoining tile byte-identical.

For future sculpt operations take the union of owned cells. At any vertex shared with an unowned chunk, including a diagonal corner, lock the original decoded value. Freeze the outer sample ring needed by the normal stencil. For inward distance d beyond the lock ring multiply the proposed height delta by s(clamp(d/blendWidth,0,1)). Solve owned-to-owned seams once by global key. Freeze exterior normal, texture, hole and fluid boundaries too. Reject incompatible base seams, insufficient blend room for required edits or quantization drift. Never average into a neighbor.

Preserve pool indices and placement order for untouched references, append only where safe. Block a change requiring unowned MCRF updates or opaque relocations. Copy unowned MCNK spans including headers and padding directly. Rebuild only necessary container pointers and inventory those changes separately. Reopen by coordinate, compare raw spans byte for byte and by SHA-256, verify dependency meanings, compare all exterior edges and check every unrelated member. Any unexplained difference cancels publication.

### Instance compilation

1. Outdoor instances reuse world terrain, roads and liquid support. A global interior binds one existing root WMO, its transform, selected groups, doodad set and collision floors. Emit the global WDT form only, with no ADT occupancy. Gate WDL policy separately. No procedural construction of new WMO geometry. In either mode resolve an inbound portal against a distinct exterior map/frame/trigger and radius. Transform landing and facing into the destination, require safe stand space and a specified return or exit path.
2. Represent each room by ID, floor, bounded volume, walkable polygon, purpose and socket list. Each directed edge binds source and destination sockets, ordered path, width, vertical clearance, allowed movement and optional door or prerequisite. Explicit graphs take precedence. For generated outdoor layouts start at entry, expand a stable breadth-first frontier using seeded permutations of compatible room templates and quarter-turn socket fits. Reject occupancy collisions, reserve corridor strips, backtrack within budget and place the boss chamber at the farthest reachable eligible node by hop count then ID. For interiors fit roles to existing connected floor regions only. Reject fabricated connections through walls or between stacked floors.
3. Place trash packs at room anchors with unique spawn refs, repeated template entries and per-member offsets. Patrols specify ordered points, dwell ticks and loop or reverse traversal. Validate every leg including the return. Reserve boss arena, leash/reset volume, approach stand and escape lane. Bind spells and hazards to activation state, floor volume, duration and safe bypass or timing window. Unknown timing blocks a required traversal proof.
4. Model state as room, key set, defeated encounters, door bits and claimed chests. Search reachable states in stable edge order with a visited set. A locked edge requires its key or encounter flag. Check that the key is reachable before its own gate. Prove a single legal trace from landing through every required encounter and reward to exit. Validate authored routes against the same transitions. Test wipe/reset from each active encounter. Reject trapped required states, circular unlocks, duplicate rewards and inaccessible chest stands.
5. Encounter progression is idle → active → defeated, with a failure transition back to idle under the declared reset policy. Only defeat unlocks the associated reward. Bind chest template, spawn, loot table, item, count range and chance basis points separately. Check exclusive groups against their probability budget. Enforce one claim per declared scope and preserve that state across retries. Lower to symbolic vMaNGOS obligations with recovery ownership. Block unsupported persistence, scripting or lock behavior.
6. Project supported routes into the [external plan subset](../../schemas/v1/turtle-agent-plan.schema.json) with ordered via/to, pull_groups, boss and after_boss loot_object bindings. Keep the compiler graph separate. Reject required actions without a faithful representation. No process attachment or runtime success follows from a valid route.

### Spatial predicates and witnesses

Build a per-map and floor index of transformed collision triangles, solids and hazard volumes. Broad-phase boxes include all eight rotated, scaled corners and the pivot offset. Keep render and collision bounds distinct. Cull by projected box and height interval, then use exact oriented triangle predicates on decoded coordinates. Skip holes and non-support faces. Require an explicit floor and allowed vertical search band at stacked surfaces. Resolve coincident hits by stable face key and reject distinct ambiguous floors.

**Contact.** For a verified flat base the support ordinate is transformed box minimum Z. For irregular bases use verified contact patches and the lower collision envelope. Intersect the footprint with floor triangles and test clipped vertices and edge crossings as well as authored feet. Require complete support under required patches. At each witness let g = object support Z − floor Z. A vertical shift h must lie in [−penetrationLimit−g, gapLimit−g] at every witness. Intersect these intervals with the permitted snap range. For snap-to-contact choose −min(g) if feasible, otherwise report infeasibility for that policy. Explicit fixed placements use h=0. Recheck full solid intersection, headroom and decoded coordinates. Bounds-only evidence can suggest an outline but cannot certify contact. With g=1/5 and tolerance 1/8 the excess is 3/40 yard. A downward shift of 1/5 gives contact on a level plane.

**Slope and containment.** For upward normal n require nZ > 0 and nE²+nN² ≤ maxGrade²·nZ². Test each supporting face and step discontinuity. Check spawns, patrol sweeps, chest stands, footprints and destination points against half-open map bounds, occupied coverage, room and floor, ownership and legal liquid depth. Global interiors use group containment and floor coverage without a terrain lookup. Missing surfaces, excessive floating gaps, penetration, steep slopes and exterior spawns have distinct findings.

**AiPlayerbot design envelope.** Pin radius r, side margin m, height, head margin, maximum step and grade per movement profile. Required width is max(declared minimum, 2(r+m)). Erode walkable boundaries and inflate relevant blockers by half that width. Sweep the entire centerline including turn disks and door thresholds against solids overlapping the vertical body interval. Split at triangle boundaries, ceiling changes and nearest obstacle transitions. Test segment-to-edge minima, endpoint caps, headroom and step changes continuously. Accept exact equality. Check connectivity in each required door state and test the ordered route itself. Report worst segment, nearest obstacle, distance and signed slack. A sampled heatmap is illustrative. Actual bot navigation remains pending isolated evidence.

**Pull census.** Behavioral reference only, turtle-agent b52ca58c297e00ecfc3ca741b9412360f5195e7d, tools/dungeongen/overlap.go lines 11–79, overlap_test.go lines 75–101 and internal/dungeon/plan.go lines 45–49. Independently implement this offline test against the complete same-map spawn snapshot. Keep the AGPL tool external. Its hand-authored dungeon test uses creature exports and ignores faction 35.

* For each leg and pull group count listed entries as a multiset. Radius defaults to 25 yards when omitted. Upstream zero also defaults, while the local schema rejects explicit zero and permits 1..60. Add 3 yards. Exclude skipped entries, ignored factions, nonzero NPC flags and maximum level ≤1. Require these fields or mark the census unresolved.
* Count each remaining spawn once if its 3D distance to **any** group position is ≤ radius+3, including bosses and forgotten spawns. For parity round coordinates and radius to float32, subtract coordinates in float32, widen deltas and compute Euclidean length in binary64. Compare per-entry totals with listed multiplicity. Emit excess findings by leg, group and ascending entry with first stable offending witness. Two nearby centers do not double count a spawn. At default radius an unlisted mob 28 yards vertically above counts, one at 28.25 does not.
* The pinned upstream patrol allowance adds 100 per patrol entry occurrence. Neither patrol metadata nor leg skip lists fit the local v1 projection. Do not silently add those fields or apply hidden exemptions. Check the actual projected plan with its available data. Separately flag patrol paths sweeping through another pull and distinguish this conservative check from upstream parity. Never import known-failure allowances.

## Reusable asset index

The future src/assets/ pipeline consumes either an explicit synthetic preset or authorized offline snapshots for exactly one build and locale. Keep vanilla-5875 and turtle-7272 stores separate. Use [asset-catalog v1](../../schemas/v1/asset-catalog.schema.json) for exchange and a disposable private reverse index for lookup.

1. **Inventory.** Record alias, kind, evidence ID, snapshot digest, build, locale, descriptor revision and verified precedence. Enumerate listfiles plus approved name inventories and required dependency lookups. Report incomplete coverage when names are unavailable. Bound decompression and parse headers lazily. Never infer archive completeness from a listfile.
2. **Resolve.** Preserve submitted spelling, compare ASCII lowercase slash paths under the path guards. Reject same-source collisions. Across sources require one profile-proven winner, retaining shadowed provenance. Unknown order yields TARGET_ARCHIVE_PRECEDENCE_UNKNOWN. Numeric keys include table and ID. Lookup by symbolic ID also checks requested kind and profile.
3. **Describe.** WMO records enumerate group indices, bounds, materials, doodad sets, models and collision evidence. M2 records carry version, view storage, texture references and distinct render/collision evidence. Texture records carry BLP variant, dimensions, mips, alpha and codec status. Join CreatureDisplayInfo through model data to M2, GameObjectDisplayInfo to its model, and Spell to its verified row layout. Bind server templates only through an independent fingerprint. Never substitute display ID for entry or spawn.
4. **Close and cache.** Traverse required edges in stable order, detecting cycles, missing groups, ambiguous locators and digest drift. Track resolution and geometry status independently. Sort sources and entries by ID. Key parsed records by content digest and descriptor revision, effective lookup by snapshot order, profile and locale. Invalidate reverse dependents on any winner change. Recheck bytes before reuse. Publish canonical metadata only. Query by kind, ID, normalized prefix or numeric key with stable pagination bound to catalog digest.
5. **No-dump path.** A named built-in fixture preset selects fixture-turtle-7272, synthetic allocations and six original stand-ins covering a rectangular hall with floor triangles, a box prop, checker ground, training creature, chest and harmless spell. Compute real hashes over synthetic descriptions. Include flat field, bounded edit and vault review inputs. Permit in-memory generation, spatial checks, PNG and diagnostics with a SYNTHETIC legend. Keep the existing example catalog's bounds-only and unverified cases as negative controls. Never fill gaps in an observed catalog from fixtures. Synthetic readiness for real client or server output stays false.

## Top-down review renderer

Future src/preview/ consumes the final decoded scene where available, otherwise a labeled design scene. Use one map and floor slice per view. A separate exterior inset or view needs its own transform. No desktop, font service, native addon or game artwork is required. Pin palette, glyph and raster revisions.

* Reserve a legend gutter outside contentRect. For pixel scale q > 0 yards, map east and north to floor((E−originE)/q), floor((originN−N)/q) plus content offset. Invert at half-pixel centers. Clip to the content rectangle before drawing. Cap each dimension at 16384 and enforce a smaller request-specific byte budget. Use integer line stepping, top-left triangle coverage and ascending object ID ties. Composite onto opaque RGBA8 using floor((a·src+(255−a)·dst+127)/255) per channel.
* Record widthPx, heightPx, contentRect, originE, originN, yardsPerPixel, frameId, paletteVersion, optional elevation bounds and layers in the [manifest preview summary](../../schemas/v1/bundle-manifest.schema.json). Each layer is rendered, empty, blocked or not-requested. Missing required evidence blocks acceptance. Empty means verified absence.

| Paint order and layer name | Drawing contract |
|---|---|
| heightmap | Sample center triangle elevation, normalize to declared range with midpoint for flat spans. Shade a brown-to-green ramp by clamped dot product with normalized northwest light (−1,1,2), ambient 35%. Hatch unknowns. Use floor geometry in interiors. |
| water-mask | Visible cells only. Blue water, orange lava and green slime with distinct stripe patterns. |
| corridor-diagnostics | Color signed clearance slack red below zero, amber from zero to 1/4 yard and teal above. Crosshatch unresolved regions. Outline hazards. |
| wmo-footprints | Stroke projected floor polygons, dashed transformed bounds for approximate data. Mark door gaps. |
| m2-markers | Draw oriented prop crosses and optional footprint outlines. |
| spawns-patrols | Draw patrol arrows beneath circles for trash and stars for bosses. Dotted pull rings distinguish nominal and extended radius. |
| portal-chest-markers | Diamonds for landings and squares for chests. Label IDs with deterministic offset choices, then numbered gutter keys if crowded. |
| legend | Original 5×7 uppercase bitmap glyphs with one blank column, integer scale and no smoothing. Show north, floor, evidence mode, units, color and shape keys. Choose the largest 1, 2 or 5 times a power of ten yards fitting a quarter of view width, label actual distance and round bar pixels ties even. |

**PNG writer.** Extend the grayscale design in OathForge 435dd8942ed856c0bbea674b44bf5d78f81db719, src/main/client/png.ts lines 1–77, under the reuse gate above. Implement framing and CRC in TypeScript with only built-in node:zlib for compression. Write signature 89 50 4E 47 0D 0A 1A 0A, IHDR length 13 with big-endian width and height, depth 8, type 6, compression/filter/interlace zero. Each row begins with filter byte zero followed by exactly 4·width straight RGBA bytes. Use one zlib-wrapped deflate stream at level 9, windowBits 15, memLevel 8, default strategy, no dictionary, one IDAT and empty IEND. Each chunk has big-endian u32 payload length and big-endian CRC32 of type plus payload using reflected polynomial 0xEDB88320, initial and final XOR 0xFFFFFFFF. No ancillary metadata. Check all size products before allocating. Independently verify chunk order, CRCs, exact bounded inflation, dimensions and decoded pixels. Hash row-major RGBA without filters and final PNG bytes separately. IEND CRC must equal AE426082.

## Bundle diagnostics and suggested repairs

Use [diagnostics v1](../../schemas/v1/diagnostics.schema.json) unchanged. Internal ruleId maps to code, coords to location, suggestedFix to remediation. Never serialize those three aliases as extra keys. Each report identifies the highest attempted phase. Use input plus rawSha256 before normalization and normalized plus canonicalSha256, projectId and targetProfileId afterward. Use synthetic or observed evidence consistently. Omit unknown optional fields. Report large exterior values through measurements when location would exceed schema bounds.

| Code | Finding and inert repair |
|---|---|
| ASSET_PATH_COLLISION / ASSET_GROUP_MISSING | Error. Identify conflicting aliases or absent group. Request corrected snapshot and rerun closure. |
| AREA_UNOWNED_CHANGE | Error. Identify the first differing span and owner. Reduce the edit or submit new ownership for review. |
| SUPPORT_UNRESOLVED / PROP_FLOATING / PROP_PENETRATION | Error for required support. Request collision evidence or suggest the feasible vertical shift in the source frame. |
| SLOPE_EXCEEDED / SPAWN_OUT_OF_BOUNDS | Error. Propose the nearest legal same-floor candidate inside the authorized region. |
| CORRIDOR_NARROW / HEADROOM_LOW | Error. Show worst witness and required extra space. Propose relocating a movable blocker or adding a safe waypoint. |
| PULL_OVERLAP / ROUTE_LOCKED | Error. Identify excess entries or blocking prerequisite. Review pack membership, stand location or unlock order. |
| PREVIEW_APPROXIMATE / SCATTER_REJECTED | Warning for optional approximate outlines, info for expected scatter rejection. Neither can waive required evidence. |

Example synthetic report with illustrative digest and a gap measured in yards.

```json
{
  "schemaVersion": 1,
  "reportId": "contact-review",
  "subject": {
    "kind": "normalized",
    "canonicalSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "projectId": "fixture-vault",
    "targetProfileId": "fixture-turtle-7272"
  },
  "evidenceMode": "synthetic",
  "phase": "geometry",
  "counts": { "error": 1, "warning": 0, "info": 0 },
  "findings": [
    {
      "code": "PROP_FLOATING",
      "severity": "error",
      "phase": "geometry",
      "message": "Base is 0.2 yards above the floor.",
      "instancePath": "/placements/0/position/z",
      "objectId": "vault-hall",
      "location": { "frame": "map-canonical", "x": 190, "y": 130, "z": 24 },
      "measurements": [
        { "metric": "gap", "unit": "yards", "actual": 0.2, "threshold": 0.125, "comparison": "lte" }
      ],
      "remediation": {
        "suggestion": "Lower the placement by 0.2 yards and recheck all contacts.",
        "targetPointer": "/placements/0/position/z",
        "actionId": "lower-to-floor",
        "recheckId": "contact-and-clearance"
      }
    }
  ]
}
```

Generate candidate fixes against the immutable subject digest. Try exact contact correction first, then bounded legal offsets on the declared grid ordered by squared displacement and signed coordinates. Invert transforms to source coordinates. Recompute affected ownership, collisions, route, pulls and post-encode witnesses in memory. Suppress numeric advice if it introduces a blocker, crosses ownership, targets generated output without a source parameter or depends on missing evidence. Emit review text only. Never edit inputs, narrow safety thresholds or execute suggested actions. Accepted changes require a fresh subject and plan.

Keep internal byte-error sorting for tracing. For public findings sort by schema phase order, code, instancePath, objectId, tileY, tileX and canonical finding bytes, absent first. Fold only byte-identical duplicates, then calculate counts. Map blocking errors to plan blockers and prevent publication. Return failed review diagnostics outside any released bundle. Bind successful reports by path, size and digest without a manifest self-reference.

## Pass 2 verification targets and Pass 3 handoff

| Future synthetic test | Required result |
|---|---|
| Seed 0, raw state 1, shuffled set order, workers 1 and N, native and compiled | Same stream vectors and content bytes for equivalent inputs. Change seed to vary seeded features only. |
| Two tiles with coast, ridge, crater, road, river, cliff and crossing WMO | Shared decoded vertices, normals, liquid and material edges agree. One placement identity with complete references. |
| Four-chunk override, stale digest, diagonal stitch, forced pool reindex | Only authorized spans differ. Stale, unowned and indirect changes fail. |
| Outdoor and stacked global interiors | Correct occupancy, landing, lock progression, boss reset and chest access. Missing group, key behind own door and obstructed patrol fail. |
| Gap ±1/8, width 1.20 versus 1.19, thin mid-segment wall, extra identical mob at 28 yards | Inclusive thresholds pass. Narrow path, wall and excess multiplicity fail. |
| No-dump catalog, source collision, changed texture, missing spell | Synthetic review works offline. Ambiguity and missing dependencies block affected outputs. Cold and incremental results agree. |
| 16² orientation witness, flat span, all liquid colors, corrupted IDAT, missing floor | Correct pixel (5,7), legible keys, independent pixel and PNG hashes, CRC rejection and explicit blocked layer. |
| Schema validation, duplicate findings, invalid pointer, conflicting repair | Exact counts after folding, invalid report rejected, unsafe suggestion withheld, immutable original. |

Pass 3 should specify four remaining contracts.

1. Versioned recipe, floor, patrol and global-WMO schema migration with independent profile capture fixtures.
2. vMaNGOS ID reconciliation, encounter persistence, forward and reverse dependency pairs, ownership and recovery.
3. CLI orchestration, incremental cache invalidation, resource limits and interrupted publication recovery.
4. Evidence bundle bindings, independent decoder goldens and acceptance criteria per profile and artifact role.

All tests above are future targets. This document grants no runtime, installation, build, server or release authority.

## Pass 3 — offline server export and install bundles

This section specifies future TypeScript ESM producers under the Node.js v26.14.0 proposal above. It supersedes earlier handoff items where addressed. The [server worksheet](../compatibility/server-cores.md) records no verified target DDL, core hooks or extractor switches. All physical mappings below are design requirements. An unsupported adapter returns a blocker with a source pointer and missing evidence. It must never emit a guessed migration, stub module or best-effort installer. This pass creates no such outputs.

### Inputs, profiles and orchestration

Freeze one export context per build. It contains the normalized intent and pointers, decoded geometry, profile and transform, allocation request and ledger revision, catalog, immutable database baseline projection, server descriptor, encounter graph, tool descriptors, role closure and limits. Each external input has an opaque ID, revision and digest. No producer connects to a DB, queries a running core or launches a tool. Producers return byte streams, logical dependencies and findings to the sole publisher. An error in either SQL direction invalidates both and all dependent outputs.

1. Select the adapter explicitly. Human-readable SQL tags **vmangos-1.12.1** and **turtle-1.18.1** map one-to-one to schema-safe dialectId values **vmangos-1-12-1** and **turtle-1-18-1**. Keep the fixture's vmangos-unverified identity separate. Reject cross-profile, unknown and mismatched tags. Client build alone proves no dialect.
2. Compute serverSchemaSha256 over the canonical versioned descriptor of DB family/version, distribution and migration baseline, SQL mode, charset/collations, engines, isolation, tables, ordered columns with types, widths, precision, null/default/generated behavior, ordered key parts, checks, triggers, cascades and implicit references. Sort named sets by exact identifier bytes. Bind a separate serverFingerprintSha256 to this digest, core commit, local changes, binary and build options, loader ABI, extractor set, navigation and profile. Preserve order where meaningful. Keep actual endpoint, credentials and run observations external.
3. Require a reviewed mapping per used table with exact identifiers, codecs both ways, mandatory values, identity and alternate keys, dependency lookups, lock strategy and comparison rules. Require complete captured occupancy and inbound-reference coverage at one revision. Separate capture digest from schema digest. Reject unexplained auto-values, side effects, lossy conversions or weak keys.
4. Allocate before encoding client or server consumers. Reconcile decoded DBC, portal, spawn, loot, script and route identities against one frozen result. Derive a single typed row graph and module binding list. Plan both SQL directions from that graph, then package verified outputs. Changing a reservation, transform, schema or hook invalidates all consuming steps. Never regenerate just one side of a pair.

### src/server-export/id-allocator.ts

The allocator consumes typed requests (kind, stable symbolic id, owner, scope, optional exact value, links and origin pointer), inclusive range grants, exclusions, prior bindings, observed occupied keys and a registry revision. Return an immutable lookup by kind and symbol, a proposed registry delta and canonical **id-allocation.json** validated against [ID allocation v1](../../schemas/v1/id-allocation.schema.json). A proposal grants no authority.

| Request kind | v1 namespace | Physical consumers | Synthetic inclusive range |
|---|---|---|---|
| mapId | map | Map and instance_template share one identity | 60001–60999 |
| areaId | area | AreaTable and chunk area references | 66001–66999 |
| creatureEntry | creature-template | creature_template | 61001–61999 |
| creatureGuid | creature-spawn | creature, addon and spawn-keyed movement | 71001–71999 |
| gameobjectEntry | gameobject | gameobject_template | 62001–62999 |
| gameobjectGuid | gameobject-spawn | gameobject | 72001–72999 |
| itemEntry | item | item_template | 64001–64999 |
| questEntry | quest | quest_template | 67001–67999 |
| areatriggerId | trigger | AreaTrigger and areatrigger_teleport | 65001–65999 |
| lootId | loot | creature, object and reference loot partitioned by targetTable | 63001–63999 |
| waypointPathId | creature-spawn only for a proven GUID alias | creature_movement path key | same GUID for alias, 68001–68999 for independent paths |

These are explicit fixture-policy intervals only. Start from the [pinned fixture bindings](../../examples/contracts/id-allocation.example.json) when selected. Keep exterior 60002, chest template 62001 and item 64001 read-only. Independent paths use the same allocation algorithm internally. V1 can represent a GUID-keyed patrol by one spawn entry and ordered point ordinals. If a distinct path ID is required, require a reviewed ledger revision adding waypoint-path before serialization. Likewise game_tele needs an approved unique natural key, a proven existing domain alias or a new teleport namespace and grant for an independent numeric key. Never overload trigger or loot. Block unsupported v1 exports before writing any file.

**Conflict algorithm**

1. Resolve physical domains across every profile sharing a DB, core key space or DBC store. Use the registry authority and canonical storage domain as collision key, even across different logical namespaces. Unknown sharing blocks allocation. For real mode require an explicit owner, registry revision, grant ID, environment alias and allowed intervals per domain. Intersect consumer type bounds with 1..4294967295. Reject missing, reversed, out-of-bounds, duplicate and overlapping grants including shared endpoints. Resolve domain aliases before this check. A shared grant is declared once. Never fall back to fixture values.
2. Reject duplicate symbolic keys, unresolved links, contradictory owners and dangling baselines. Collapse only evidenced equal identities. Intersect their legal sets and reconcile every fixed value. References and ownership edges do not imply equality. Mark unavailable every exclusion, occupied key, foreign reservation, historical tombstone and unrelated prior binding. A matching existing-approved identity requires exact baseline proof and confers no write rights. Permit reuse of a reservation only by the identical authorized binding at its verified revision.
3. Place fixed bindings first, rejecting collisions explicitly. Sort remaining equivalence classes by canonical domain tuple, namespace and symbol in ASCII order. Choose the smallest common free number using sorted interval gaps and mark it in every participating domain immediately. If constraints differ, backtrack in that order to find the lexicographically first feasible assignment. Bound candidate visits independently of interval width. Distinguish search budget from proven exhaustion. Return no partial ledger. Recheck all alternate keys including folded names and composite point keys after lowering.
4. For observed work submit the **whole** proposed delta to the future G3 owner for compare-and-set against the captured registry revision and fresh conflict snapshot. Concurrent change requires a fresh plan. Only owner evidence can advance proposed → reserved → committed → rolled-back → retired. Never recycle automatically. Require reserved + reservationRef + clear collision evidence for new real rows, or matching committed evidence for replay. Recheck immediately before G5 under isolation. A local scan cannot promise global exclusivity.
5. Emit schemaVersion 1, allocationId, profileId, dialectId, evidenceMode and nonempty entries sorted by namespace then id. Each entry has namespace, id, numericId, state, ownership, scope with physicalDomain and applicable targetTable/dbcTable, provenance with evidenceId, method and collisionCheckStatus, plus applicable reservationRef and linkedIds sorted by relation, namespace, id. Use synthetic/fixture-only or synthetic/existing-approved for fixtures, observed local-capture evidence with bundle-owned or existing-approved for real bindings. Validate token lengths, unique pairs, scopes and links beyond schema. Bind exact ledger bytes as an allocation input. No timestamps, range configuration or extra fields in v1.

### src/server-export/sql-forward.ts — row plan and encoding

A row records target mapping ID, typed full key in index order, all unique projections, ownership class, canonical before and after images (explicit absence allowed), dependency IDs, origin pointer and expected cardinality. Include every persisted column needed to distinguish drift, preserving NULL, binary values, precision and case. A reference records the expected image but has no mutation. Default to bundle-owned-new. An owned-update requires separate exact key authority, captured before image and proven reversible column set. Reject key changes. Coalesce identical references only. Never merge competing writes.

| Logical table | Identity and required lowering | Dependencies and checks |
|---|---|---|
| instance_template | mapId, instance rules, parent/reset policy, instance script name | Decoded Map row, supported instance type and registered factory |
| areatrigger_teleport | trigger ID, restrictions, destination map, W position and facing | Exterior trigger shape and map, safe landing, instance and any required quest/item |
| game_tele | Full teleport key, unique name, map, W position and facing | Explicitly requested convenience destination, name uniqueness under target collation |
| creature_template | Entry, name, model, levels, faction, health/damage, flags, movement, loot binding, AI/script | Display and faction evidence, one AI authority, validated level/stat ranges |
| creature | GUID, entry, map, W pose, respawn, radius and movement mode | Template, map/instance and legal floor, one row per spawn |
| creature_addon | Exact spawn key, mount, bytes, emote, aura list and optional path binding | Spawn, verified spells, path mode and encoded list grammar |
| creature_movement / waypoints | Spawn or path plus point and any branch key, W pose, dwell, action | Ordered points with profile index base and time units, path owner, validated loop or return |
| gameobject_template | Entry, type, display, name, flags, type-specific slots, script | Type descriptor for chest loot, locks or door behavior, no guessed data slots |
| gameobject | GUID, entry, map, W pose, rotation, spawn state and respawn | Template and instance, normalized orientation and verified rotation convention |
| item_template | Entry, class, subclass, name, display, quality, inventory, stack and use rules | Approved item remains reference-only in the POC |
| reference_loot_template | Loot ID and complete row discriminator, item or nested reference, group, chance, count | Leaf items first, acyclic nested references, bounded expansion |
| creature_loot_template | Loot ID plus all row key parts, group, chance, count, item/reference | Owner binding and resolved items/reference groups |
| gameobject_loot_template | Same complete identity scoped to object loot | Chest slot and exclusive use proved, reject effects on unrelated spawns |
| quest_template | Entry, level, prerequisites, texts, objectives, counts and rewards | Verified quest chain, creature/object/item targets, signed encodings and slot limits |

New items and quests are optional extensions beyond the fixture. Reject unsupported start/end relations, alternate spawn tables or path layouts until mapped. Verify an existing template's binding already points to the intended loot. A new loot row affecting unrelated consumers requires separate scope and must otherwise fail. Transient scripted adds use approved entries without static GUID rows. Use the verified heading transform, normalize to the target period, quantize once and recheck decoded stands. Convert 125 basis points to 1.25 only for a percent codec. Distinguish guaranteed, grouped, quest-only and reference conventions. Reject rounding that changes group semantics.

**Order and identity.** Draw prerequisite → dependent edges for every enforced or logical write dependency, including nested loot, quests and paths. Distinguish an owner label from a required insertion edge. Validate deferred logical links against the final graph. Stable Kahn ordering chooses the lowest ready rank below, then table name, typed key (numeric order for numbers, byte order for strings) and symbol. Reject cycles without a separately proven two-stage mapping with inverse actions. The following is the concrete fixture-extension order when edges permit. Omit unused rows.

1. item_template → creature_template → gameobject_template
2. reference_loot_template (leaves first) → creature_loot_template → gameobject_loot_template
3. instance_template → areatrigger_teleport → game_tele
4. creature → creature_movement (ascending point) → creature_addon → gameobject → quest_template

Hash the canonical ownership document containing the scope, registry revision, ledger digest, baseline evidence, ordered actions, images, read-only references, inbound checks and recovery owner. Exclude derived IDs from its preimage. Use owner- plus the first 56 hex digits as ownershipRef. Hash the canonical array of pair format revision, subject digest, dialectId, both server digests, full ownership digest and emitter revision. Use pair- plus 56 hex digits as pairId. Check full hashes on lookup and refuse token collisions. Never derive either ID from SQL bytes or the finished manifest.

**Rendering.** Emit server/sql/&lt;pairId&gt;.forward.sql and its .rollback.sql counterpart in UTF-8 LF with final LF. Start both with fixed-order single-line comments for format revision, direction, pairId, dialect tag, dialectId, serverSchemaSha256, serverFingerprintSha256, ownershipRef, full ownership and allocation digests, isolation requirements and evidence mode. Add a numbered purpose comment per action with safe table token, symbol and key digest. Permit only validated ASCII tokens in comments. Never interpolate user prose. Use a typed statement tree, explicit column lists in descriptor order, qualified allowlisted quoted identifiers and one statement per action. No raw expressions from inputs, client directives, implicit replacement, ignore, upsert, unconstrained mutation or DDL.

Emit integers as bounded decimal and fixed-scale values with exact representability checks. Require finite round-tripping float literals under the target parser. Encode text as validated target bytes in hex with an explicit approved charset conversion and binary as hex bytes, handling empty values separately. Require exact decode under the pinned SQL mode. Reject malformed Unicode, forbidden controls, truncation and lossy charset conversion. Keep SQL NULL distinct from empty and literal text. Compare full images using null-safe typed equality and byte-exact text checks independent of case folding. Independently parse the rendered subset and compare decoded actions and guards to the plan.

### src/server-export/sql-rollback.ts — guarded inverse

Reverse the **actual frozen action list**, including point order, nested references and any approved split operations. For the order above the inverse visits quest_template → gameobject → creature_addon → creature_movement (descending point) → creature → game_tele → areatrigger_teleport → instance_template → gameobject_loot_template → creature_loot_template → reference_loot_template (parents first) → gameobject_template → creature_template → item_template. If a teleport depends on a quest, forward moves the prerequisite earlier and rollback removes the teleport first. Never independently sort deletes. Require one inverse per owned action and none for existing-approved references.

**Execution contract for the future isolated operator.** SQL is usable only with a verified fail-closed dialect guard mechanism. Require a pre-existing, approved transaction-bound ownership journal with unique application generation, full pair and scope digests, row keys and images, and exclusive writer control covering the entire ownership interval or equivalent trusted row-version evidence. Identical bytes alone cannot identify a deleted and recreated row. No such mechanism means no executable pair. Provisioning it is outside this generator.

1. Before mutation verify bundle, exact target, schema, generation, approvals, restore snapshot, journal and both headers. Quiesce competing writers and runtime side effects. Open one proven atomic transaction, lock journal, rows, absent key ranges, alternate keys and inbound dependents in canonical order independent of direction. Re-read all preconditions inside isolation. Reject uncovered phantom inserts, implicit commits, nontransactional tables, untracked cascades or triggers. A separate checkpointed compensation design would need its own review.
2. Classify the **whole pair** under lock. Before means every owned insert absent and every update at its captured before-image. After means every owned row at its exact after-image with continuous matching ownership. References must match in both states. Forward from untouched before applies once. Forward from proven applied after is a no-op. Rollback from applied after executes the inverse. Rollback from proven never-applied or already-reversed before is a no-op. A reversed generation cannot be reapplied by replay. Mixed images, missing journal evidence, unexpected multiplicity or inconsistent state abort before any write.
3. For each insert assert exact absence including alternate keys. For updates require the complete expected prior image. In reverse, delete only one row matching **all** key parts, after-image and active ownership proof, with zero remaining dependents outside the authorized inverse. Restore updates to the complete before-image under the same guards. Never delete by map, interval, template, loot owner or name alone. Require one affected row per planned change. A guard mismatch must raise a fatal error and roll back the entire group, even if the client attempts to continue. Only support dialects with a tested guarded unit and exception rollback. A comment or diagnostic query alone is insufficient.
4. Verify exact final images, preserved references and unrelated sentinel rows, then transition journal state in the same commit. Record the external receipt separately. Lost acknowledgment stops all stages pending read-only reconciliation of receipt, journal and observed images. Never infer DB recovery from module unload, file restore or playtest teardown. Follow [future rollback](../runbooks/future-rollback.md).

### src/server-export/cpp-module.ts — C++17 instance output

Generate a complete source set from the same immutable encounter machine used in spatial review. Require a versioned core adapter with pinned include paths, base classes, callback prototypes, return conventions, ownership/lifetime rules, factory types, registry API, loader call site, script columns, persistence semantics, build target and linkage. Check exact source and binary fingerprints. Emit only supported callbacks with checked overrides. A missing required hook blocks the whole module and its SQL bindings.

Restrict slug to lowercase ASCII letters and digits beginning with a letter, length 1–40. Reject collisions after case normalization, target truncation or symbol generation. Produce one instance slug and distinct boss slugs. Keep filenames, identifiers, localized strings and numeric constants in separate encoders. Render dialogue from approved localized IDs or validated UTF-8 byte literals with explicit lengths and bounded escaping. Never splice blueprint text into includes, build directives, comments or code.

| File under server/module/ | Complete generated responsibility |
|---|---|
| CMakeLists.txt | Explicit sorted translation units, C++17 required without extensions, verified core target, include scope, definitions and linkage. Fail configuration on ABI mismatch. No downloads, globs or automatic installation. |
| module_entry.cpp | One externally visible adapter-approved loader entry, candidate AddSC_hmd_&lt;slug&gt;, registering the instance factory and each boss AI factory exactly once by stable script name. Verify the core loader calls the entry and reject duplicate names. |
| instance_&lt;slug&gt;.h | Include guard, typed encounter keys, immutable IDs, event/state declarations, factory declarations and persistence revision shared by translation units. |
| instance_&lt;slug&gt;.cpp | InstanceData implementation and factory, initialization, creation/removal hooks, keyed GUID lookup, state transitions, door/chest reconciliation, save/load and reset. |
| boss_&lt;slug&gt;.cpp | One ScriptedAI implementation and factory per boss, combat entry, update, summon tracking, evade, death and cleanup callbacks. |

Use instance_&lt;slug&gt; and boss_&lt;slug&gt; as candidate registry names. Bind the exact emitted strings to instance_template and creature_template through the approved mapping. Match by instance plus spawn identity, never nearest entry. Resolve current objects by GUID at use time, invalidate on removal and tolerate callbacks in either load order. No mutable process-global encounter state. Use the core's ownership model for factory results and summons. Disable conflicting DB AI, automatic chest respawn and duplicate reward mechanisms or fail. If static linkage needs an external loader edit, record the exact integration prerequisite and block readiness until independently verified.

**Machine and timers**

* Compile ordered phases with strictly decreasing health thresholds in basis points, unique event IDs, positive repeat delays, first delay, phase mask, target selector, cast policy, retry delay and limit, summon cap, text key and explicit transition actions. Validate every spell, model, faction, target, floor and summon point. Use integer milliseconds, checked wide arithmetic and an instance-local attempt counter. Reject zero-period loops and unsatisfied required targets at design time.
* On pull from idle increment attempt, close the arena gate, lock rewards, announce once and arm phase one. On update handle terminal death first, then evade/leash or wipe, then threshold crossings, due actions and melee. Compare current and maximum health by checked cross multiplication. Process all crossed thresholds once in declared order. Cancel old phase timers unless explicitly carried. Apply entry effects once. Suppress stale events by attempt and phase generation.
* Advance a monotonic combat clock by validated elapsed time. Order due events by deadline then event ID. Permit at most one ordinary cast per tick and a bounded number of other actions. Defer blocked actions to the next tick or positive retry deadline, never spin. On success rearm from actual completion time, coalescing missed periods. On retry exhaustion use the declared skip or fail-and-reset policy. Select eligible targets by stable threat then GUID with explicit ties. Track only this attempt's successful summons and remove dead/despawned handles. Emit yells on transitions or approved events with once-only flags.
* Instance state is authoritative. Wipe or evade cancels all attempt work, despawns owned adds, removes owned hazards and effects, restores home/health/threat via verified hooks, reopens ingress and relocks the undefeated reward. Death cancels timers and adds, records defeat once, unlocks onward doors and enables the matching unclaimed chest only after durable success. Set desired states explicitly on every object creation and reload. Duplicate death, stale evade and delayed summons cannot undo victory.
* Persist version, map, instance reset scope, graph digest, defeated bits and reward claim keys. Load with strict length, identity and consistency checks. Recover interrupted combat to idle, preserve defeat and claims, quarantine unknown versions and keep rewards closed on persistence failure. Require an atomic claim plus grant or core-backed idempotent reward transaction keyed by instance, encounter, chest and beneficiary scope. A crash between grant and save must not duplicate loot. Reject unsupported claim semantics.

Synthetic trace for G4 tests: pull at 0 ms, first cast at 3000 ms, repeat 5000 ms later, one queue stall, health drop from 80% to 35% across 70% and 40%, capped wave and two ordered phase announcements. Wipe with pending casts, repull, defeat twice, unload and recreate the chest, race two claims, reload. Assert no stale cast, one defeat and one grant per scope. Compile and link against the exact approved core with warnings treated as errors, inspect loader symbols and resolve all SQL names. Runtime callback and persistence proof requires separate G5 evidence.

### src/packaging/ — inventory and version boundary

| Producer | Output contract |
|---|---|
| layout.ts | Close requested roles over required dependencies, assign one producer per normalized path and reject collisions before opening a file. |
| client.ts | Verified loose members, MPQ and client/install-notes.md. |
| extractors.ts | Four operator scripts and server/extractors/verification.md, with no tool binaries or extracted data. |
| manifest.ts | Canonical bundle-manifest.json constructed from a fresh scan of closed payload files and the frozen input set. |
| verify.ts | Independent readback, graph and digest checks against an externally supplied identity. No repair mode. |
| publish.ts | Exclusive same-volume stage, promotion, receipt and interrupted-run reconciliation. |

**Two explicitly versioned outputs.** Preserve [bundle v1](../../schemas/v1/bundle-manifest.schema.json) unchanged for representable subsets. V1 can bind an external allocation as an input. It cannot index install notes, scripts, an embedded ledger, loose BLP/TRS, or the capitalized CMakeLists.txt filename. Never hide files, relabel them as reports or emit an invalid v1 manifest. For v1-only module transport use a reviewed reversible lowercase cmakelists.txt staging alias with exact case restoration in a separate build tree, otherwise refuse. The complete install layout requires the following proposed **manifest v2** and matching blueprint, plan, CLI and verifier role revisions before activation. A request for this layout on v1 fails with BUNDLE_FORMAT_UNSUPPORTED.

* Retain v1 required fields and closed records, set schemaVersion to 2, add roles id-allocation, server-ownership, client-blp, client-minimap-index, client-archive-index, client-install-notes, server-extractor-script and server-extractor-checklist. Permit exactly server/module/CMakeLists.txt as a case exception with the same case-insensitive uniqueness rule. Keep all other paths portable lowercase. Require both SQL roles together, server/id-allocation.json, server/ownership/&lt;ownershipRef&gt;.json and all bound module files where applicable. Hash ownership document bytes exactly as used for ownershipRef. Add required ownershipPath and serverFingerprintSha256 to each v2 pair and require serverSchemaSha256 in every pair. Keep the **ledger** at v1 for representable identities.
* Every artifact has path, role, byteCount and sha256 over exact final bytes. SQL alone carries pairId matching rollbackPairs[].id. Require one forwardPath and one rollbackPath per pair, identical dialectId, ownershipRef and server digests across files, manifest and approved inputs. MPQ archiveMembers carry logicalPath, loosePath, sha256 and in v2 byteCount, including the generated listfile backed by client/loose/archive-index.txt. Reconcile loose and independently extracted bytes. Bind preview summary, both report paths and any playtest bindings as above. Reject placeholders, extra files, ambiguous links and missing required roles.
* Populate subject with projectId, blueprintSha256, targetProfileId, targetProfileSha256, build and locale. Include generator name, version and sourceRevision, evidenceMode and status. Sort unique requestedRoles lexically, inputs by kind and id, artifacts by path, pairs by id, archive members by normalized logical name and playtest bindings by planPointer. Inputs record kind, id, sourceAlias and sha256, including mapping definitions and toolchain. Compute bundleId as bundle- plus 56 hex digits of the canonical manifest body digest with bundleId omitted. Use full final digest for trust.
* Canonical JSON uses compact sorted keys by UTF-8 bytes, minimal JSON escapes, canonical decimal integers and shortest round-tripping finite JSON numbers, no BOM and one final LF. Text payloads use LF except specified binary-format member conventions. The manifest is the sole completion marker and excludes itself. Bind its own byteCount and full SHA-256 **outside** the tree in the caller's trusted publication receipt. No recursively hashed sidecar. Reports inside the bundle bind payload observations, never their own or the final manifest digest. Final verification evidence lives outside.

### Client and extractor handoff

**Client package.** Stage client/patch/patch-x.mpq as the portable spelling of the **patch-X.mpq** placeholder. X represents an unassigned slot. Supply a complete archive requiring no repacking. Require the exact approved client build, locale, baseline winners, complete dependency closure, permitted distribution scope and independent member readback. Record archive size, SHA-256, affected logical paths, previous winner digests and expected replacements in client/install-notes.md. Exclude unrelated baseline assets. Keep fixture archives marked synthetic and ineligible for installation.

The notes direct a future authorized operator to verify the external bundle digest, isolate and stop the test client, inventory effective archive precedence, obtain a separately approved free slot and exact filename case, capture the pre-install inventory and restore point, and copy verified bytes through a private same-volume temporary file to the approved isolated Data location without replacement. Reopen through the effective archive chain, check every intended winner and unrelated sentinels, and record installed digest and path externally. Unknown priority or occupied slot stops installation. Restore only the recorded matching installation and recheck baseline winners. G4 readback cannot authorize G5 client launch.

**Extractor kit.** Generate independent operator-invoked Node ESM scripts under server/extractors/ named 01-ad.mjs, 02-vmap-extractor.mjs, 03-vmap-assembler.mjs and 04-mmap-generator.mjs. Each accepts only external approved run-record and workspace aliases resolved by a trusted operator environment. Embed the tool slot, expected executable digest, descriptor revision, allowed input/output aliases, fixed argument vector template, predecessor requirements and expected output layout. Require external verification of the kit before launch. Never embed a self-referential bundle digest, credentials or absolute machine paths. No automatic chaining or execution during packaging.

| G4 offline step | Isolated inputs | Required result before next step |
|---|---|---|
| ad | Verified staged client archive winners and selected locale | Terrain maps and required DBC projection with matching map IDs, headers and terrain tile inventory |
| vmap_extractor | Same archive fingerprint and profile, clean scratch | Raw collision groups and placement inventory including referenced WMO groups |
| vmap_assembler | Verified raw collision tree | Assembled VMAP trees and tile references resolving to complete collision geometry |
| mmap_generator | Verified maps, assembled VMAPs and pinned navigation settings | MMAP map headers and tile meshes with expected parameters, coordinate mapping and connectivity |

Resolve exact executable case and flags only from a reviewed per-binary descriptor. The descriptor lists ordered literal arguments and typed substitutions for input root, output root, locale, map selection and thread count where supported. For fixed-working-directory tools use a clean isolated layout with verified inputs. Reject unrecognized placeholders, unsupported selection, stale intermediates and extra arguments. Verify identities immediately before direct process launch with shell disabled, minimal environment, bounded logs, timeout and process-tree cleanup. On failure, signal, timeout, unexpected writes or mismatched output, quarantine the run and block successors. Record exit status, tool and input hashes, normalized options, output paths, sizes and digests externally. Never include these run results in the published bundle.

**verification.md** separates G4 from G5. At G4 compare each predecessor receipt, magic, version, nonempty expected files, decoded map and asymmetric tile axes, floor heights, collision probes, reachable and blocked paths, and omissions against profile-specific coverage. Global interiors require a proven terrain exception. Verify repeatability and mark unsupported capabilities blocked. At G5 only, an authorized isolated server operator checks backups, deploys the exact reviewed set, proves actual core consumption, checks spawn/portal/door behavior and navigation, then restores and verifies each prior inventory independently. No extractor script installs data, runs SQL, starts the core or attaches a client.

### Atomic publication and immutable verification

1. Resolve output and ancestor identities under the allowlist. Reject redirects, traversal, reserved names, alternate streams, case aliases, hard-linked payloads and file/directory prefix conflicts. Require a trusted private same-filesystem staging parent outside discovery and a lock keyed by final destination. Refuse an existing --out with destination_exists, exit 6, even if identical. Equality is a verification result only.
2. Create a fresh exclusive stage. Stream each payload once within byte/file limits, flush and close, reopen and hash actual bytes. Independently enumerate the complete tree and reconcile the plan. Validate schemas, pair inverses, ownership, archive contents, module inventory, PNG, diagnostic counts and role closure. Fail closed on missing evidence. Generate the complete manifest last, flush and close it, then repeat verification from disk. Flush directories where required for durable publication.
3. Compute the external receipt from the final manifest. Recheck parent identities and destination absence under lock. Promote the entire directory in one atomic no-replace rename. Require proven filesystem semantics or exclusive control of all destination writers with equivalent guarantees. Refuse unsupported platforms, cross-volume moves and copy fallbacks. Flush the destination parent and verify the published identity before returning success. No subsequent file additions or in-place fixes.
4. Before rename a crash leaves only undiscoverable staging. After rename a lost acknowledgment may leave a complete bundle. Reconcile under lock against the expected manifest length and digest and an exact recursive inventory. A match recovers the receipt, a mismatch blocks use and requires owner review. Never erase an unknown destination, steal a lock on age alone or blindly retry. Quarantine only proven owned abandoned stages.
5. Every consumer first compares the exact manifest bytes against an independently trusted digest and size, then validates canonical encoding, schema, complete status, profile, role closure and all file hashes and counts. Reject missing, extra, linked, mutated or swapped files. Pin verified handles or immutable snapshots through consumption. A locally recomputed digest alone cannot establish approval. Corrections require a new subject revision, plan, bundle and review.

### Pass 3 acceptance matrix and Pass 4 handoff

| Future test | Required observation |
|---|---|
| Empty fixture registry, two creature symbols b then a, occupied 61001 | a receives 61002 and b receives 61003 regardless of input order. Shared endpoints, duplicate pins, stale revisions and exhausted ranges fail without partial output. |
| GUID alias versus independent path, dotted tag versus token | Alias consumes one spawn ID. Independent path fails v1. Both dialect labels round-trip to distinct valid tokens. |
| Both dialect fixtures, full table graph, nested loot and quest-gated portal | Decode exact keys and values. Reverse action IDs equal the reversed forward list. Missing column, cyclic loot, invalid point or conflicting script fails. |
| Apostrophe, backslash, newline, comment delimiter, multibyte text, NULL and empty | Exact text round-trip or explicit rejection. No added statement or changed comment boundary. |
| Forward twice, rollback twice, same-key replacement, unrelated dependent, ambiguous commit | Second clean application in each direction changes zero rows. Reused key, mixed ownership or unresolved commit blocks mutation. Baseline and unrelated sentinels survive. |
| Two simultaneous instances, late door creation, wipe, threshold skip and claim race | Separate state, deterministic transitions, correct locks and one durable reward. Unsupported ABI blocks generation. |
| Changed MPQ winner, tool hash, missing VMAP group or stale navigation tile | Stop before the affected consumer and record failed evidence. No automatic deployment. |
| Failure at every write, flush and rename boundary, concurrent publishers, modified manifest plus recomputed local hashes | Only absent or complete final trees, one winner, independent receipt rejects substitution. Two clean roots produce identical payload and manifest bytes. |

These are proposed tests. No SQL, application, module, archive or invocation script was created or executed for this pass. G3–G6 remain separate future approvals.

1. **Schema migration** — version recipes, floors, global interiors, patrols, independent path and teleport keys, ownership documents and expanded bundle roles together. Add rejection and round-trip fixtures.
2. **Profile evidence** — specify independent DBC/MPQ and server descriptor captures, loader ABI probes, guarded transaction capability tests and extractor goldens per target.
3. **CLI and caching** — define request routing, dry-run output, exit codes, resource budgets, incremental invalidation and cancellation across all producers.
4. **Recovery and acceptance** — define trusted receipt custody, publisher crash tests, isolated operator handoffs and separate client, DB, module and navigation restore evidence.

## Pass 4 — agent interface, playtest, incremental builds and optimization

The preceding three passes remain in force. Their handoffs are historical where resolved below. This is a proposed TypeScript ESM design for Node.js v26.14.0. All paths below describe future work. G0–G2 authorize documentation only for this assignment. Keep stock 5875, Turtle 7272, and synthetic inputs in separate trust domains. No implementation approval, tool installation, live connection, ID reservation or slot assignment follows from this plan.

### Compatibility decisions and evidence

* **CLI.** The shared envelope and pre-command options follow the design direction of warcraft_cli at 376f5aec0aad29b4cf4e290b2879ec3e91870fde, README.md lines 3 and 47 and docs/foundation/ERROR_CONTRACT.md. Independently define the following hmd transport. Its additional fields cannot pass the closed [scaffold envelope](../../schemas/v1/cli-envelope.schema.json). Give the new dialect its own schema ID urn:hmd:wire:agent:1 and golden cases. Retain the [scaffold CLI](../architecture/cli-contract.md) as an explicit compatibility dialect. Never select by guessing from schema_version.
* **Playtest.** Behavioral evidence at turtle-agent b52ca58c297e00ecfc3ca741b9412360f5195e7d includes internal/dungeon/plan.go lines 79–112, 180–222, 331–351, 483–505, 1535–1539, 1763–1797 and 1999–2007, internal/dungeon/avoid.go, dungeons/ragefire_chasm.json lines 1–26, docs/okf/getting-started/drive-rpc.md lines 23–56 and docs/okf/agent/rpc-dungeon-reference.md. Follow the [audit](../references/audits/turtle-agent.md) and [lifecycle](../playtest/rpc-lifecycle.md). The intersection with the local schema is smaller than the upstream format. No copied plans, implementation, embedded binary, library linkage or redistribution. AGPL-3.0-or-later review and separate installation remain required.
* **Versions.** Wire dialect, blueprint, build plan, manifest, ledger and agent plan are independent. Pin each schema digest, validation engine and local reference registry. Disable remote schema fetch, coercion, automatic defaults and removal of unknown fields. Require Draft 2020-12 positive and negative vectors. The proposed development dependencies above do not supply a validator. Pass 5 must choose and review a validator and strict input parser before coding. JSON is the canonical interchange. Gate YAML on lossless scalar parity and duplicate-key rejection.
* **Activation.** Keep v1 for representable roles. A full install build requires approved v2 contracts together, including plan role and change-target coverage of every Pass 3 addition, schema-safe paths and full input bindings. Use a distinct v2 plan schema with schemaVersion 2 and the same dependency, blocker and readiness rules. Reject unrepresentable v1 requests before emission. No automatic downgrade. Hold live attachment in a separately authorized operator distribution. The offline distribution recognizes the verb but cannot import or instantiate the live transport.

### src/cli/ — process and wire contract

main.ts owns signal handling, one final emission and exit status. argv.ts consumes tokens without a shell. registry.ts declares verb paths, option types, effect class, required capabilities and guaranteed success fields. context.ts resolves frozen inputs and limits. commands/ contains thin handlers. envelope.ts maps results and errors. projection.ts is pure. No prompts, color, progress on either stream, stack traces, telemetry uploads or shell expansion. Native and compiled entry points must agree byte for byte.

Default agent success, shown compactly with a synthetic partial projection for illustration.

```json
{"provider":"hmd","schema_version":"1","ok":true,"command":"plan","data":{"ready":false},"error":null,"warnings":[],"meta":{"dialect":"agent","kind":"build_plan","query":null,"provenance":{"fields_missing":[],"compacted_paths":[],"projected":true},"dryRun":false}}
```

All eight top-level members are required and closed. Success emits one UTF-8 object with LF to stdout and empty stderr. Failure emits one compact object with LF to stderr and empty stdout, ok false, data {}, meta.kind error and error containing code, safe message and optional details. Command is the longest recognized verb path joined with spaces or empty before dispatch. Warnings are ordered records of code, message and optional instancePath. Meta always has the illustrated keys. Query is null before safe normalization or an allowlist of aliases, IDs, tier and digests. Provenance includes the illustrated arrays and flag plus known tool version, subject digests and evidence mode. Sort missing paths and warnings deterministically and deduplicate exact records. Never echo arbitrary argv, private paths, endpoints, secrets, child logs or raw exception text. Explicit --help alone or after a recognized command is the plain text exception.

Use leading --wire scaffold as the opt-in legacy switch. In that mode implement the original command table, placement of options, offline-only playtest and exact old serializer, promoting kind, query and provenance, omitting success error and retaining warnings in the command's allowed result where representable. Reject incompatible requests. Never mix shapes. The remaining grammar describes the new default.

| Before the command | Parsing and effect |
|---|---|
| --profile agent or human | Default agent. Human selects readable whitespace and explanatory prose while preserving JSON. --target ID selects a content profile independently. |
| --pretty, --compact, --compact-max-chars N | Pretty uses two spaces. Compact shortens allowlisted display prose only to 280 Unicode scalars including ellipsis, configurable 40–10000. Both can coexist. Never alter exact documents, digests, diagnostics, IDs or units. |
| --fields LIST, --fields-strict | Repeat or comma-join nonempty dot paths relative to data, optional data. prefix. Select own object keys only, arrays as whole leaves. Reject empty segments, prototype keys, wildcards and indices. Parent selection subsumes children after resolution. Loose misses populate fields_missing. Strict requires selectors and fails on any miss before effects using guaranteed response descriptors. Project successes before shortening prose. |
| --out PATH | Fresh destination only. Required for preview, compile, export and optimize. Optional report directory for analyze. New defaults under the pack. Init and pack-mpq take positional destinations instead. Reject conflicts and use on other verbs. |
| --cache-dir DIR | Optional private cache only on compile and optimize. Default disabled. Separate from inputs, staging, outputs and reference paths. |
| --dry-run | Only init, new, preview, compile, export, pack-mpq, optimize and writing analyze. Validate the same arguments, destination and prerequisites, return data.effects with ordered role, logical path and action records and data.ready. No output, lock, temp, cache access, subprocess or socket. No speculative hash for unbuilt bytes. Use playtest dry-run for operator rehearsal. |

Consume exact long options with separate values. Reject repeated singletons, missing values, unknown flags, surplus arguments, leading signs on budgets and globals after the verb (details.globalFlag). Match longest registered verb. Never accept scope flags through environment, pack settings or response files. Resolve strict selectors against the dry-run shape when applicable. Reject invalid requests before opening writers. Select the earliest failed stage, then stable diagnostic order. Preserve diagnosticCode, checkId, instancePath, missingFields and retryable when safe. Ambiguous mutations are never retryable.

| Exit | Deterministic disposition |
|---|---|
| 0 | Success, help, or a valid inspectable plan with ready false. |
| 1 | internal_error, io_failed, verification_failed, publish_failed. Includes failed independent readback or corrupt published bytes. |
| 2 | invalid_argument, invalid_blueprint, missing_fields, validation_failed. Includes strict projection error, invalid schema, malformed inspected file or failed design constraint. |
| 3 | scope_refused or auth_failed. Includes forbidden paths, missing explicit attach consent, wrong endpoint or expired authority. |
| 4 | not_found for an absent named input or resource. |
| 5 | timeout or upstream_error for external failure. Map controlled cancellation to timeout with reason cancelled and preserve the separate run outcome. |
| 6 | capability_blocked, fingerprint_mismatch, ownership_conflict, destination_exists. Includes unsupported layouts, stale plans, ID conflicts and hard resource caps. |

**Input binding.** For blueprint verbs accept one positional file plus optional --pack FILE, --target-file FILE, --catalog FILE, --allocation FILE, --base FILE and --server FILE. Resolve from explicit files then the selected pack's hmd.json in the current directory. Each explicit replacement must match any pinned ID and digest or require an updated pack. Never search ancestors. Paths in a pack are relative to its root. Freeze a closed pack record with schemaVersion 1, projectId, targetProfileId, seed, templateRevision, limits and inputs keyed by purpose with relative path, sha256 and schema ID. Bind fixture template defaults explicitly. A server descriptor references its immutable occupancy, mappings, tool and ownership evidence. Require base for edits and reject it for creation. Missing required files fail. Missing evidence in otherwise valid inputs becomes a plan blocker. No remote or live resolution.

Default synthetic ceilings are 16 MiB per JSON input, depth 128, 64 tiles, 100000 entities, 1000000 candidate visits, 100000 graph states, 4096 payload files, 256 MiB per decoded member, 1 GiB cumulative expanded bytes, 16777216 preview pixels, 16 MiB final envelope and four workers. Enforce the lesser of operator and request limits, including on cache hits, before allocation or irreversible effects. Preflight bounded receipts before publication. Use bounded streams and cancellation at chunk, graph frontier, file and candidate boundaries. Stop dispatch, drain workers, close handles and reconcile publication per Pass 3. A missed acknowledgment is never authorization to overwrite.

### Command registry and build sequence

| Invocation after globals | Success kind and exact responsibilities |
|---|---|
| doctor | capabilities. Return checks ordered by ID with required, status, expected, observed and remediation. Compare Node exactly, compiled/runtime identity, registered schema closure and trusted pin manifest with all 16 full HEADs in development. In packaged mode verify shipped attestations and label absent checkouts unobserved. Inspect optional approved local client inventories, server tools and extractor descriptors by metadata/digest only. Optional absences warn. Required drift fails with check details. |
| schema --name NAME | schema. Return registered document, ID and digest. Reject names outside the local registry. |
| init &lt;dir&gt; | pack. Atomically initialize hmd.json, blueprints/, inputs/ with synthetic profile, catalog, ledger and area base, and README.md. Return inventory and pack digest. No downloads, hidden credentials or real allocations. |
| new world, new area or new instance followed by &lt;slug&gt; [--seed N] | blueprint. Resolve a pinned template, seed in 0..4294967295 defaulting to pack seed, and slug matching [a-z][a-z0-9]{0,39}. Write one fresh blueprints/&lt;slug&gt;.json or --out file. Return template revision, seed, digest and validation summary. |
| plan &lt;blueprint&gt; | build_plan. Read-only, no caches or writes. Return ready, blockers, plan and planSha256 over exact canonical plan bytes. Invalid intent fails. Missing capability can yield ready false. |
| validate &lt;blueprint&gt; [--tier structural, semantic or preflight] | validation. Default preflight. Return diagnostics, validationReport and subject digests on success. Structural checks schema. Semantic adds normalization, references, ownership and graph. Preflight adds profile, geometry/contact, corridors, patrol and pull census, IDs, role closure and simulation of required layout checks. Failure includes bounded finding summary. |
| compile &lt;blueprint&gt; --plan-sha256 HEX | bundle. Require recomputed ready plan with exact digest and frozen inputs. Return bundleId, manifestSha256, manifestByteCount, role inventory and external receipt. Never execute generated payloads. |
| preview &lt;blueprint&gt; | preview. Publish only preview.png in the fresh directory. Return measurements, layer states, pixel and file hashes in data. Use the same decoded scene and settings as compile for parity. Design-only fallback is visibly marked. |
| pack-mpq &lt;staging-dir&gt; &lt;out.mpq&gt; | archive. Walk a frozen regular-file tree, use relative virtual names and the v1 algorithm above. Reject reserved listfile input and output inside the tree. Reopen, extract independently and compare every member before atomic no-replace file publication. Return digest, byteCount and inventory. |
| inspect-mpq &lt;file.mpq&gt; or inspect mpq &lt;file&gt; | inspection. Identical read-only verifier, distinct command echo. Return header, table spans, named members, extraction hashes, unnamed blocks, coverage and findings. An incomplete listfile cannot prove completeness. |
| inspect adt, wdt, wdl, dbc, blp, wmo or m2 followed by &lt;file&gt; | inspection. Require explicit family and pinned descriptor, --table NAME for DBC and approved sibling snapshot for split WMO. Return family, version, digest, byteCount, ordered spans, counts, dependencies, bounds where applicable and findings. No encoder imports. Check chunk pointers and seams where neighbors supplied, occupancy, MARE offsets, row/string references, mip spans, groups and collision indices respectively. Mark missing context unverified. |
| optimize &lt;blueprint&gt; [--iterations N] [--evaluations N] [--policy FILE] | optimization. Return baseline, best, stopReason, traceSha256 and eligible. Publish review outputs only under the optimizer contract below. |
| export --bundle DIR | export. Copy intact verified tree to a fresh root and verify against the original external receipt. |
| rollback check &lt;bundle&gt; [--pair ID] | rollback_review. Check all pairs by default. Return pair IDs, inverse counts, marker checks and recovery prerequisites. No SQL execution. |
| playtest plan, validate, dry-run, attach or analyze followed by &lt;bundle&gt; | playtest_review for offline planning and validation, playtest_run for attach, playtest_feedback for analysis. Exact modes below. |

**Starter acceptance.** Start from complete closed blueprint records including units, tiles, placements, portals, encounters, chests, lootTables, validation and artifactRoles. World uses two adjacent flat tiles, shared ground and supported landmarks. Area asserts the fixture parent and four owned chunks with unchanged border. Instance uses a safe landing, exterior portal, two separated pulls, boss, defeat-gated chest and existing item. Supply matching synthetic references, routes and IDs for supported fields. Use seed to choose among prevalidated template variants by ascending variant ID indexed by seed modulo count before v1 lowering. Keep seed in the receipt, never inject a recipe into v1. Run structural and semantic checks plus synthetic spatial checks before promotion. Reject a missing binding. Valid starter content can still lack real emission evidence.

**Plan and compile.** Construct [build-plan.schema.json](../../schemas/v1/build-plan.schema.json) v1 with schemaVersion, planId, subject, inputs, operation, requestedRoles, steps, changes, blockers and ready. Derive planId from the canonical body excluding itself using plan- and 56 hex digits. Sort sets, preserve topological step order with ID ties, bind each change to owner, source pointer, action, step and typed target. Check unique producers, acyclic dependencies, before hashes and required checks. Ready iff no blockers and complete closure. Plan never probes a server, creates a directory or reserves an ID. Bind versions and limits affecting content independently of presentation and worker count.

For a full terrain instance, compile closes the authorized v2 graph in this order.

1. Rehash inputs and plan, freeze allocations, lower and partition, solve terrain and encounters, verify geometry and server references.
2. Emit loose ADT tiles, WDT, WDL, DBC, minimap BLP and translation index, then check decoded scene and seams. Rebuild the MPQ v1 and index, verify every member and stage client/patch/patch-x.mpq (patch-X.mpq placeholder only). Render all eight preview.png layers including legend.
3. Produce ledger, ownership, forward SQL and rollback SQL together, C++17 ScriptedAI and InstanceData module set, dungeon plan JSON, four server extractor scripts, verification checklist and client notes. Resolve plan bindings to the same IDs and decoded scene.
4. Emit diagnostics.json and validation-report.json after payload checks, then bundle-manifest.json last and the separate trusted receipt. Require Pass 3 verification and atomic promotion. Any missing required artifact fails the whole build. For world, edit or global WMO use explicit role closure and documented omissions. Never invent irrelevant bosses, terrain or server outputs.

**Rollback inspection.** Every bundle verb requires --receipt FILE from an independent trusted store binding manifest digest and size. Validate the complete tree even for one selected pair. Recompute ownershipRef and pairId from Pass 3 preimages, compare both directions' hashes, markers, dialect, serverSchemaSha256, server fingerprint and ledger. Require versioned action markers with ordinal, key digest and direction plus a guard-policy ID bound to the reviewed descriptor. Independently parse guards and journal transitions, compare exact reversed actions and simulate before → after → after → before → before with the latter application of each direction a no-op. Reject mixed state, extra actions or comment-only claims. This proves static consistency only. Live ownership, rollback and restore evidence remain external.

### src/playtest/ — external adapter

**plan-emitter.ts** takes the frozen instance graph, ledger, source map, decoded W-frame witnesses, profile capability and transform ID. Return canonical UTF-8 bytes with one LF, sha256, byteCount and manifest playtest section. Use playtest/dungeons/&lt;name&gt;.json with the exact lowercase basename. Stage the identical bytes as the only plan in the private dungeon directory during an approved run.

1. Emit version 1, name matching [a-z0-9_-]{1,40}, kind dungeon, status draft, map as positive uint32, entrance as the inner landing and nonempty legs. Bind exterior portal.map and xyz to the distinct outer map and entrance_trigger to the verified row. Validate ordered level_band within 1..60 and any 2–5 hire tokens with explicit tank and healer. Omit unsupported optional metadata. Fail on any lost required action.
2. Transform positions to W, round once to float32, serialize finite round-tripping decimal values within ±1000000, then parse again. For each avoid box transform all corners, take conservative bounds and round outward. Require strict ordered axes, span ≤400 yards per axis and ≤32 boxes. Check inclusive point contact, floor, straight hops and swept body clearance after quantization. No cross-floor shortcuts.
3. Preserve leg order, optional via sequence and mandatory to. Each leg needs pulls, boss or after_boss. For pull_groups retain duplicate entries and one position per member in stable spawn order, radius 1..60 or omitted for 25. Recompute the Pass 2 census. Boss uses entry, position and optional first entries. For after_boss emit ordered loot_object records with entry, spawn, near, optional stand and expect_item.entry. Require the prerequisite defeat in the route. Validate stands and chest identity against SQL. No invented skip or patrol fields.
4. Validate [generated subset](../../schemas/v1/turtle-agent-plan.schema.json), then independent loader semantics and manifest references. Bind planPath, planName, planVersion, mapId, agentRevision, profileCapabilityId, transformId and sorted bindings of planPointer, blueprintPointer and objectId. Resolve both RFC 6901 pointers against exact frozen documents. Keep digests in artifact records and project metadata out of the plan. Require separate G4 upstream plan-check evidence against exact plan and MMAP digests with proven cgo/Detour compatibility before live eligibility. Local schema success alone is insufficient.

**Commands.** All consume the trusted bundle and receipt. Plan returns the exact parsed artifact, digest and bindings after regeneration comparison using --pack and its frozen inputs. Validate checks artifact, schema, semantic graph and any supplied offline evidence and returns checks and eligibility blockers. Dry-run requires --runner FILE, verifies the [runner config](../../schemas/v1/attached-runner-config.schema.json) and returns ordered proposed phases, budgets, missing approvals and cleanup owner. Neither dry-run nor validate acquires a lease, stages bytes, calls the helper or opens a socket. Analyze requires --run FILE, --telemetry FILE and --pack FILE. Return feedback and candidate patches, optionally publishing only a separate review directory. None of these four commands requires an installed agent.

**attach** is disabled by default. Require the G5 operator build, --runner FILE with enabled true and observed evidence, explicit command-local --allow-loopback-test-server, --approval-ref ALIAS, a matching unexpired owner record and a fresh run ID. Require isolated-test, exact approved realm, account/party scope, explicit login and world allowlists, independent endpoint enforcement, slot, binary, core, navigation, plan, bundle and restore receipts. Refuse shared or production realms and synthetic bundles even on loopback. Disable redirects, tunnels, proxies and automatic discovery. A local RPC listener cannot establish realm identity. Fail closed if enforcement cannot be proven. No permission propagates to a subsequent run.

**rpc-client.ts** owns an allowlisted method/parameter/result codec and cancellation deadlines. Its live transport is exclusively upstream-slot-cli. The separately installed pinned helper performs HTTP and authentication. Verify the raw config and actual slot listener agree on the exact literal 127.0.0.1 and approved integer port 1..65535 before each call. Reject localhost, IPv6, alternate IPv4 encodings, URL input, userinfo, proxy environment and port mismatch before spawn. Require rpc_auth on. Use shell-free argument arrays for turtle-agent rpc --raw &lt;slot-dir&gt; &lt;method&gt; [json], minimal environment and private working directory. Resolve opaque secretRefs only in operator custody. Never read token files, log credentials or place secrets in arguments, reports or cache. Bound stdout and stderr independently to 1 MiB and discard raw logs after safe classification.

The wire boundary is POST /rpc at http://127.0.0.1:&lt;port&gt;, application/json, one JSON-RPC 2.0 object, no batches, ≤65536 UTF-8 body bytes including framing. Require method-specific closed params. Verify the pinned helper's framing, request ID matching, result/error exclusivity and raw output format with contract fixtures. Parse only the documented helper result on success. Never synthesize a second RPC wrapper. Block an unproven helper version. Map HTTP 401/403 to exit 3, helper unreachable 15 or RPC error 16 to 5 unless a proven narrower authentication refusal applies. Distinguish invalid params, not-in-world, disconnect, refusal and timeout in sanitized details. No retry of an ambiguous action.

| Controller transition | Evidence and stop rule |
|---|---|
| Verified → leased → staged | Verify G4 offline receipt before G5. Acquire exclusive dedicated slot and lease through upstream CLI. Verify PID/start time, lease renewal deadline and plan bytes. Refuse foreign runs. Keep a private external checkpoint per completed transition. |
| Ready → navigation | Poll status at 500 ms intervals within deadline. Check expected map and party, then plan_check, path_to and authorized walk_path. Correlate exterior position, trigger, teleport sequence and inner landing. GM shortcuts cannot satisfy portal evidence. |
| Navigation → running | Recheck authority before each action. Send dungeon_run once with name, unique run_id, leader mode, gm false, no_shortcuts true, teleport false and recover_wipe false. Draft needs separately approved allow_draft and the G4 digest. Reject commander, raid, observe and unapproved parameters. |
| Running → terminal | Poll dungeon_status and events using since/next, oldest, more and dropped. Bound pages, detect resets, duplicate conflicts and gaps. Capture unknown Z and stale party evidence. Preserve refused → blocked, failed → failed and stopped → cancelled. Done requires all mandatory assertions and cleanup for passed. Incomplete evidence yields inconclusive. |
| Any acquired state → cleanup | Stop new work on signal, expiry, lost lease, timeout or error. Reconcile ownership with read-only checks. Only while exclusively owned and authorized send dungeon_stop for an active run. It has no run-ID parameter. Never stop an unknown run. Use upstream teardown for the owned slot, verify terminal state, cleared hires/bindings, logout, PID gone, closed port and lease release. Teardown 14/15 or uncertainty preserves recovery ownership and blocks reuse. |

Use monotonic absolute deadlines, taking the earliest remaining RPC, navigation, combat, run and approval limit. Proposed budgets in ms are 5000, 60000, 180000 and 900000 with maxEventPages 128, subject to schema and stricter owner limits. Propagate one abort signal, close pipes and reap only owned helper children. Reserve a separately approved 30000 ms cleanup window. After ambiguous mutation reconcile first, never repeat on timeout. On process loss recover from external checkpoints under owner review. Preserve both primary failure and cleanup failure. A failed or inconclusive run never yields acceptance. Record [run manifest](../../schemas/v1/playtest-run-manifest.schema.json) and [telemetry](../../schemas/v1/playtest-telemetry.schema.json) outside the bundle. Keep DB, module, navigation and client recovery independent.

**Offline tests.** A test-only transport speaks HTTP directly to a disposable mock bound exclusively to literal 127.0.0.1 on an OS-assigned port, with an in-memory synthetic auth sentinel. No agent, settings, game server or external route. Inject fake helper, lease, clock and process adapters separately. Test wrong ID, malformed JSON, batch, 65536/65537 bytes, unauthorized, redirect, delayed body, disconnect after acceptance, dropped page, foreign PID and teardown failure. Assert zero connections on refused inputs, zero duplicate mutations, bounded cleanup, no open handles or sensitive output and no mock import in either shipping entry point.

### feedback-analyzer.ts — evidence to review patches

Validate run, telemetry and [feedback](../../schemas/v1/playtest-feedback.schema.json) contracts. Verify telemetry SHA-256 against the receipt and match runId, evidence mode, bundle ID and manifest hash, blueprint and profile digests, plan path/name/version/hash. Require unique event IDs, monotonic elapsed time and coverage for the affected map, floor, actors and interval. Join event evidence through the run's approved alias and goal mapping to the manifest bindings. Never infer a unique spawn from entry alone. Gaps, stale views, unknown floors, resets or competing bindings yield unresolved attribution, candidatePointers and no executable edits.

| Feedback code | Minimum witness and proposed source change |
|---|---|
| PLAYTEST_NAVMESH_FAILURE | Navigation no_path or terminal partial with positive remaining distance on a bound leg. Confirm matching MMAP revision. Insert a verified same-floor via point around the failed segment, otherwise request navigation review. |
| PLAYTEST_HAZARD_BOX_HIT | Hazard binding and witnessedPosition inside the active inclusive box. Reroute the adjacent waypoint outside the inflated volume and recheck both hops. Never shrink hazard coverage. |
| PLAYTEST_UNPLANNED_AGGRO | Combat unexpected true, positive pulls and a uniquely bound excess spawn after census. Separate the movable pack or change the approach stand and repeat patrol sweeps. |
| PLAYTEST_BOSS_UNREACHABLE | Failed navigation to the identified boss approach after prerequisites, with boss present and door state verified. Move the approach stand to the nearest supported arena point in range and check leash and exit. |
| PLAYTEST_DOOR_BLOCK | Object entry and spawn remain locked or proven closed after the required transition and crossing fails. Propose correcting the bound prerequisite edge to the intended encounter, then replay defeat, wipe and reset. Unknown state never implies a locked door. |

Prefer the specific door or boss diagnosis over a generic navigation finding for the same witness. Group by code, planPointer and object identity, union sorted eventIds and evidenceIds, and sort by pointer then code then identity. Emit severity error for proved required failures, warning for uncertain evidence, status open or unresolved, attribution observed, inferred or unresolved, reviewOwner and a bounded suggestion. Preserve all v1 required IDs. Write playtest-feedback.json and a separate proposed-patches.json when requested. Each candidate binds subject digest, feedbackId, finding index, object ID, evidence IDs, ordered RFC 6902 test operations then add/replace operations and recheck IDs. Test prior values or the complete parent container before insertion. Apply to a private copy only after pointer, schema and ownership checks. Reject overlapping writes, shifted indices and stale preconditions. Withhold unrepresentable v1 edits. Require fresh validation, plan and review before any use.

### src/compiler/cache.ts — incremental execution

Expose lookup, computeOnce, putVerified and invalidate for immutable step results. The compiler owns the dependency graph. Producers declare all reads before lookup and cannot consult ambient state. Partition by trust domain and compiler/cache format revision. Disable reuse if the complete read set cannot be declared.

**Two identities.** Compute stepKey as SHA-256 of canonical JSON bytes for the ordered tuple [hmd-cache-1, producerId, producerRevision, logicalAtomId, relevantProfileDigest, transformDigest, toolchainDigest, options, inputRecords]. Each input record is [edgeKind, logicalKey, sha256, byteCount] sorted by edge kind and key with explicit ordinals for ordered sequences. Use explicit null for absent optional inputs and bind negative lookups to inventory revisions. Include applicable precision, codec, schema, policy, seed stream keys and evidence status. Hash each blob over exact bytes independently. Keep the whole subject digest for subject-bound outputs only. Exclude host paths, job number, wall time, hits and presentation. A key collision with different bytes is a verification failure.

| Atom | Required dependency and propagation |
|---|---|
| Asset descriptor, collision group, texture mip | Source bytes, parser, winner and precedence proof, group membership and codec. Invalidate placement, support or image consumers on relevant changes. |
| Field chunk, seam, placement set, ADT tile | Read mask including halo, hydrology component, ordered feature slices, neighbor samples, ownership, base spans, intersecting bounds and spatial query result including empty cells. Dirty both old and new extents on moves or removals. Recompute normals, pools and affected tiles only. |
| WDT, WDL tile, DBC table, BLP, TRS | Occupancy and global placement, decoded height/hole samples, table baseline and row closure, raster slice and mapping inventory respectively. Reassemble aggregate offsets after size changes. |
| SQL graph and paired rendering | Ledger, schema, occupancy, ownership, action DAG, dialect, guard revision and subject-derived pairId. Cache both directions as one verified set. A label-only change may reuse row lowering but must refresh subject-bound headers. |
| Module header, boss unit, instance unit, registration and build file | Resolved IDs, hooks, shared header digest, phase machine, template, ABI and ordered factory list as consumed. A boss timer edit need not rebuild unrelated boss units. |
| Agent plan, preview layer, MPQ sector/member, archive | Route and bindings, scene slice and raster options, member bytes and compression settings, then complete ordered name, size and digest inventory. Recompute archive offsets and tables on layout changes. |
| Reports and publication | Regenerate subject-bound reports, manifest and receipt. Always repeat independent final readback, ownership and permission checks. Cached success never grants authority. |

Use private blobs/&lt;first-two-hex&gt;/&lt;digest&gt; and entries/&lt;first-two-hex&gt;/<stepKey>. Each closed entry records version, full input tuple, ordered outputs with logical name, media type, byteCount and sha256, plus deterministic diagnostics and source-map dependency. Rebind source locations or recompute when pointers change. Enforce all path guards. On read recompute key, verify lengths, blob hashes and bounded decode before returning immutable bytes. Never hard-link cache into a bundle. Missing or corrupt records become warned misses under exclusive quarantine. Scope violations or conflicting valid content fail closed. No caching credentials, live telemetry, failures, partial stages or approvals.

Coalesce concurrent identical work by key. Stream blobs to exclusive same-volume staging, verify and flush, publish by no-replace then commit the entry last. A losing writer verifies equality. Release locks in finally and abandon uncommitted entries on cancellation. Enforce a configurable quota (synthetic default 2 GiB), pin active readers and evict unpinned entries by oldest access then key under a maintenance lock. Sweep only proven unreachable owned blobs. Cache unavailable for space may bypass writes with a warning. Keep hit statistics outside content and optimizer decisions. Test cold/warm, disabled cache, shuffled workers, corrupt blobs, interrupted entry commit, changed halo and move/delete cases against fresh complete builds.

### src/optimizer/ — deterministic review loop

policy.ts freezes score revision, target bands, party model, movement profile, editable source masks and budgets. score.ts consumes measured witnesses only. mutations.ts generates finite candidate patches. search.ts manages the frontier and trace.ts serializes replay data. Reuse compiler and verifier APIs without invoking the CLI or publishing intermediate bundles. No agent, DB or server calls. Operate on isolated copies, never the input, bundle or approved ledger.

**Objective revision 1.** Each term is an exact fraction in [0,1]. Clamp means min(1,max(0,x)). Band fit for measured x, inclusive [lo,hi] and positive tolerance t is clamp(1−max(lo−x,0,x−hi)/t). Use exact rational accumulation and round only the final 100×weighted sum divided by active weight to 0.01 points, ties even. Compare exact scores. Freeze applicable terms and sample populations at baseline. Exclude genuinely absent features by declared mode only. A missing required measurement gives zero for that term and a blocker, never a smaller denominator.

| Weight | Fraction and measurement |
|---:|---|
| 25 | One when the complete validation set has zero blocking errors, otherwise zero. |
| 15 | Minimum clamp(signed horizontal clearance slack / 0.25 yard) across required swept segments. Vertical clearance and step remain hard checks. |
| 10 | Number of required props with verified contact within both gap and penetration limits divided by all required supported props. |
| 12 | Minimum clamp((nearest unintended eligible spawn distance − effective radius − 3 yards) / 5 yards) across pulls. A proven empty unintended set gives one. Any excess multiplicity remains an error. |
| 10 | Mean clamp(1−grade/maxGrade) over fixed walkable terrain face samples with positive grade limit. Preserve designated cliff masks. |
| 10 | Mean band fit for cumulative expected loot value and XP at each required checkpoint. Compute expected counts from validated chance, count distributions and exclusive groups, with pinned value and XP tables. |
| 8 | For verified MPQ bytes B and fixed positive target T use clamp((2T−B)/T). Required inventory and codec are frozen. No gain from dropping files. |
| 10 | Worst band fit across bosses for modeled time to kill and peak damage/healing ratio. Use health divided by positive effective party DPS plus mandatory immune time and maximum rolling five-second incoming damage divided by five seconds of positive party healing. Simulate pinned phase timelines and worst legal target choices. Missing timing or unbounded summons block this estimate. |

Synthetic arithmetic witness with all terms active and fractions 1, 1/2, 1, 1, 1/2, 1, 3/4, 1 gives **85.50**. These metrics estimate design quality only. Safety, ownership, progression, accessibility, evidence and artifact verification are hard gates regardless of score. A clean but tight corridor may earn zero margin points. A valid route must never be sacrificed to gain points elsewhere.

**Mutation order.** Sort witnesses by operator rank below, diagnostic code, source pointer and stable object ID. Default horizontal grid is 1/4 yard up to two yards, at most 32 variants per witness. Enumerate legal offsets by squared displacement then signed east and north. Quantize using Pass 2 rules. Invert transforms and require round-trip to an editable parameter.

1. Snap floating props by the feasible vertical contact correction, bounded by the policy and all support witnesses. Refuse ambiguous floors or fixed placements.
2. Widen a corridor by moving an owned movable blocker along the outward clearance normal by the deficit plus target margin, rounded outward to the grid. Alternatively expand an editable corridor strip equally about its centerline within its reserved polygon. Never lower the minimum width.
3. Split an overlapping pull using the farthest pair of spawn anchors, ties by ID. Assign members to the nearer anchor with ID ties, retain multiplicity and original stable order within each group. Separate movable subgroups on the grid until both censuses clear. Change grouping and offsets atomically. Reject required simultaneous encounters or changed reward semantics.
4. Smooth extreme grades on owned unlocked terrain only. For each offending vertex propose the midpoint of its old height and mean one-ring neighbor height from the same immutable iteration. Clamp change to 1/4 yard per iteration and the total edit budget. Preserve coastline, liquids, locked seams and authored cliffs. Reject unsupported recipe edits.
5. Adjust an invalid spawn or approach offset to the nearest supported same-floor candidate. Recheck home, patrol, aggro, arena, door and reward relationships. Never alter IDs, encounter gates, loot, XP, safety policies or evidence to raise the score.

**Search and convergence.** Validate schema, ownership, immutable references and measurement prerequisites first. Refuse malformed inputs or unrepairable missing evidence. Permit a baseline with explicitly repairable geometric findings. Measure candidate payloads privately where safe, treating unavailable required metrics as blocked. No invalid public compile. Use default 20 iterations, 256 candidate evaluations, maximum 100 and 4096 respectively. Require positive integers. Count every unique attempted candidate including rejected checks. Bound enumeration separately by the Pass 4 visit cap.

1. Freeze current best and generate single-operator candidates in deterministic order, deduplicating by canonical blueprint digest across the run. Reserve evaluation ordinals before parallel dispatch. Stop assigning at budget, reduce only in ordinal order. Cache hits cost the same evaluation as misses.
2. Test preimages, apply privately and re-run schema, reference/ID resolution, ownership, generation, contacts, seams, route state, pulls, pacing, decoded bytes and affected packaging checks. Reject any new blocking witness keyed by code and stable entity, lost required feature, changed protected span or worsened existing safety deficit. Use a full cold verification before declaring a best candidate eligible.
3. Rank by fewer hard errors, then lower sum of normalized positive deficits, then greater exact weighted score, then smaller cumulative squared displacement and canonical digest. Normalize each failed distance or grade by its positive policy scale and count discrete failures as one. Require strict improvement in the first three criteria. Tie-breakers never cause a move. Once valid, remain valid.
4. Commit the best improving candidate to the private working copy. Stop at valid score 100, no improvement over a complete frontier, two consecutive accepted score gains below 0.01 points with unchanged safety rank, or either budget. Report budget exhaustion separately from convergence. Cancellation aborts publication. If no valid candidate survives, return eligible false, findings and trace for review. Do not generate an install bundle.

**Trace contract.** Publish optimization-trace.json and, only for a verified eligible result, candidate.blueprint.json under a fresh review root. Use a closed revision-1 report with schemaVersion, objectiveRevision, inputSha256, profileSha256, policySha256, dependencyDigests, seed, budgets, baseline, iterations, evaluationsUsed, best, eligible and stopReason (perfect, exhausted-frontier, plateau, iteration-limit or evaluation-limit). Baseline and best record subject digest, raw term numerators and denominators, active weights, error IDs, normalized deficit, rounded score and measurement digests. Each iteration records index, parent digest, ordered trials and selected ordinal or null. Trials record ordinal, operator, witness IDs, test-and-edit patch, candidate digest, recheck IDs, score record or explicit rejection code, and decision. Keep timing, machine paths and cache counters external. Replay from the original through selected patches must reproduce every parent and best digest. Adoption requires a new plan and owner review.

### Pass 4 acceptance and Pass 5 priorities

| Independent future fixture | Required observation |
|---|---|
| Two wire dialects, every verb, misplaced globals, strict miss and dry-run | Exact stream, shape and exit goldens 0–6. Instrument filesystem, process and network adapters to prove zero forbidden effects. |
| Three starters at seed 0 and maximum, stale plan, complete terrain instance | Valid deterministic inputs. V1 rejects unsupported full roles. V2 inventory, pair, PNG, archive and receipt all independently reconcile. |
| Eight inspector families, standalone MPQ alias and tampered rollback guard | Same MPQ observations, bounded failure on hostile lengths and static rejection even if guard comments look valid. |
| Duplicate entries, boundary float32 rounding, unsupported action and staged digest drift | Both schema and loader checks required. No fabricated bindings or automatic status promotion. |
| Five telemetry cases plus missing evidence, replayed run ID and dropped events | Correct source pointers and patches for proven cases. Ambiguity yields review only. Synthetic evidence never authorizes attachment. |
| Cache repair, concurrent writers, actor moved across seam and unchanged repeat | Cold and incremental bytes agree. Unrelated tiles/assets/module units reused. Both SQL directions refreshed together when bound identity changes. |
| Score vector, locked cliff, stuck pull, tie, last evaluation and cancellation | 85.50 witness, immutable protected values, deterministic trace across worker counts and cache states, honest stop reason and no partial bundle. |

**Pass 5 planning order.** First freeze the version matrix, schema owners, parser and validator decision, fixture profiles, common types, command response descriptors, cache edges and receipt custody. Resolve the scaffold-versus-operator CLI boundary explicitly. Second publish a disjoint leaf-path ledger and dependency graph for 12–16 future agy1/agy2/agy3 workers. Third specify integration checkpoints, resource limits, independent test ownership, failure routing and a single final publisher. The following 15 lanes are sizing guidance, pending exact leaf assignment.

| Pool | Suggested exclusive lanes |
|---|---|
| agy1 | 01 contracts and fixtures, 02 core and safe filesystem, 03 assets and collision readers, 04 terrain and area generation, 05 instance graph and geometry |
| agy2 | 06 ADT/WDT/WDL, 07 DBC/BLP and preview, 08 MPQ and archive verification, 09 allocation and paired SQL, 10 C++ module and extractor kit |
| agy3 | 11 compiler DAG and cache, 12 CLI and atomic packaging, 13 playtest and offline mock, 14 optimizer and trace, 15 independent integration QA |

Require interface and golden-vector agreement before parallel producers, then synthetic vertical slices before full packaging, then cold/warm, native/compiled, interruption and negative-case matrices. Assign each shared registry, schema, lockfile, test path and integration change exactly once. Keep independent QA separate from producer sign-off. Identify which claims remain blocked by missing client captures, core ABI, transaction guards, external loader evidence and G3–G6 approvals. Pass 5 is a planning task. No worker launch, implementation, installation, live testing or release is authorized here.
