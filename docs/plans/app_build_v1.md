# hmd application plan 1 of 5 — core and offline binary engine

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
