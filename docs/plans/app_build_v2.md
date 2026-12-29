# hmd application plan 2 of 5 — offline engine, generation and review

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
