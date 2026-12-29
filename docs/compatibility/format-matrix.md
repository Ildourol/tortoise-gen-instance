# Format Matrix, Specimen Register, and Preservation Rules

> **Phase status:** Design scaffold only (G0–G2). All `5875` and `7272` capture records start **`pending`**. No local client data has been inspected. Source references cite pinned read-only upstream checkouts and never substitute for local capture.

## 1. Operation Matrix (`vanilla-5875` vs. `turtle-7272`)

| ID / Operation | Pinned Source / Documentation Lead | `5875` Capture | `7272` Capture | Acceptance Discriminator & Refusal Rule | Owner / Gate |
|---|---|---|---|---|---|
| **`ADT-01`** new/read/edit | Salmiak `AdtWriter.BuildTemplate/Build`, Vale `blank_tile`/`AdtFile::write`, Noggit `MapTile::save` | `pending` | `pending` | Verify chunk order, FourCC, MHDR/MCIN pointer bases, MCNK indexing, heights, normals, alpha, seams; refuse out-of-enclosing-record offsets. | Format/Client · G4/G5 |
| **`ADT-02`** placement / MCSH / MCCV | Salmiak `MMDX/MMID/MDDF`, `MWMO/MWID/MODF/MCRF`, celguar MCSH-only path; Noggit notes vs. `MapChunk::save` (~1497) diverge on MCCV | `pending` | `pending` | Compare shadow-only and placement edits including absent MCSH; dry POC emits optional shading only with exact profile evidence. | Format/Client · G4/G5 |
| **`WATER-01`** MCLQ read/edit | Noggit `ChunkWater::save_mclq` (flow count + two slots), celguar kind-specific depth vs. UV bytes | `pending` | `pending` | Capture dry + water/ocean/magma/slime; verify 9×9 vertices, 8×8 mask, flow tail, MH2O/MFBO absence. **Water writing blocked** until dedicated acceptance. | Format/Client · Deferred |
| **`WDT-01`** new/edit | Salmiak `WdtFile.BuildNew/PatchMain`, Vale `wdt.rs`, Noggit `map_index.cpp` (64×64 × 8B) | `pending` | `pending` | Check one-tile + asymmetric witness; agree across WDT `MAIN`, ADT filename, and WDL `MAOF`. Never copy WotLK `0x6` MPHD default. Global-WMO is distinct. | Format/Client · G4/G5 |
| **`WDL-01`** generate/read | `warcraft-rs` `wow-wdl`, `Warcraft.NET` `Wotlk.WorldDataLod.Serialize` (later-format contrast) | `pending` | `pending` | Verify offset base, signed 17×17 outer / 16×16 inner MARE samples, ancillary chunks/MAHO policy; block emission if quantization/ancillary rules unresolved. | Format/Client · G4/G5 |
| **`WMO-01`** input/pass-through | Noggit (root v17), Salmiak `WmoRootWriter`/`WmoGroupWriter`, `warcraft-rs` `wow-wmo` | `pending` | `pending` | Verify root/group linkage, version, local bounds, dependencies, and collision evidence. Read/place authorized assets only. | Format/Client · G4 |
| **`M2-01` / `M2-02`** input/read | Noggit `ModelHeaders.h`/`Model.cpp` (embedded views for 256/257, flipbook pair, 32B geosets), `warcraft-rs` `wow-m2/src/version.rs` | `pending` | `pending` | Capture v256 and v257 separately; confirm static bounds & dependencies. Static read grants no animation or write support. | Format/Client · G4 |
| **`BLP-01`** input/read | Salmiak `IO/BlpWriter.cs`, `warcraft-rs` `wow-blp` | `pending` | `pending` | Record variant, compression, palette/alpha, mip dims. POC PNG needs no BLP decode. | Format/Client · G4 |
| **`DBC-01`** read/preserve/add | DBCD WDBC transport, Salmiak `DbcFile`, `wow_dbc` Vanilla generated constants, WoWDBDefs | `pending` | `pending` | Independently capture effective layout, counts, widths, locale slots, string offsets, and client/server ID agreement per table. | Format/Client · G4/G5 |
| **`MPQ-01`** effective lookup | Salmiak `MpqManager.OpenWoWDirectory/PatchPriority`, Noggit templates, `warcraft-rs` `PatchChain` | `pending` | `pending` | Record ordered base/patch/locale inventory and overlap winners via harmless disposable-client witnesses. No real slot assigned in scaffold. | Format/Client · G3/G5 |
| **`MPQ-02`** output/readback | Salmiak `MpqArchiveWriter.Write`, `warcraft-rs` `ArchiveBuilder` | `pending` | `pending` | Verify version/flags, compression, listfile, case/slash handling, exact member digests, and actual client mount. | Format/Client · G4/G5 |

## 2. Two-Profile Local Specimen Capture Register (Pending)

Every specimen selector below expands into **two separate pending capture records**: `<SPEC-ID>-5875` (`vanilla-5875`) and `<SPEC-ID>-7272` (`turtle-7272`). A `5875` capture **never** substitutes for a missing `7272` capture. Label each pair `common-path` (same effective logical path) or `profile-specific` (target-added/changed companion).

| Specimen Base ID | Op | `5875` Record | `7272` Record | Selection Witness | Proposed Independent Reader Pair |
|---|---|---|---|---|---|
| `SPEC-ADT-DRY` | `ADT-01` | `SPEC-ADT-DRY-5875` (`pending`) | `SPEC-ADT-DRY-7272` (`pending`) | Occupied dry tile, no models, + east/south neighbor & WDT | `warcraft-rs` `wow-adt` vs. Salmiak core + bounded byte check |
| `SPEC-ADT-PLACED` | `ADT-02` | `SPEC-ADT-PLACED-5875` (`pending`) | `SPEC-ADT-PLACED-7272` (`pending`) | Noncentral WMO & M2 placements; tile lacking MCSH; MCCV presence inventory | Salmiak core vs. `warcraft-rs` `wow-adt` + Noggit flags cross-check |
| `SPEC-MCLQ-DRY` | `WATER-01` | `SPEC-MCLQ-DRY-5875` (`pending`) | `SPEC-MCLQ-DRY-7272` (`pending`) | Dry chunk next to wet chunk; inventory MH2O/MFBO | Noggit + both Salmiak pins + bounded structural check |
| `SPEC-MCLQ-WATER` | `WATER-01` | `SPEC-MCLQ-WATER-5875` (`pending`) | `SPEC-MCLQ-WATER-7272` (`pending`) | Verified water MCLQ, partially wet 8×8 mask | Noggit + Salmiak vs. raw declared ranges |
| `SPEC-MCLQ-OCEAN` | `WATER-01` | `SPEC-MCLQ-OCEAN-5875` (`pending`) | `SPEC-MCLQ-OCEAN-7272` (`pending`) | Verified ocean MCLQ (kind identified independently) | Noggit + Salmiak vs. raw declared ranges |
| `SPEC-MCLQ-MAGMA` | `WATER-01` | `SPEC-MCLQ-MAGMA-5875` (`pending`) | `SPEC-MCLQ-MAGMA-7272` (`pending`) | Verified magma MCLQ (UV byte channel witness) | Noggit + Salmiak vs. raw declared ranges |
| `SPEC-MCLQ-SLIME` | `WATER-01` | `SPEC-MCLQ-SLIME-5875` (`pending`) | `SPEC-MCLQ-SLIME-7272` (`pending`) | Verified slime MCLQ (UV byte channel witness) | Noggit + Salmiak vs. raw declared ranges |
| `SPEC-MCLQ-LAYERS` | `WATER-01` | `SPEC-MCLQ-LAYERS-5875` (`pending`) | `SPEC-MCLQ-LAYERS-7272` (`pending`) | Multi-layer / active flow vs. no-flow chunk | Independent structural range/overlap check + pinned readers |
| `SPEC-WDT-TERRAIN` | `WDT-01` | `SPEC-WDT-TERRAIN-5875` (`pending`) | `SPEC-WDT-TERRAIN-7272` (`pending`) | Sparse WDT with off-diagonal `(i,j)` vs. `(j,i)` + empty cell | Salmiak core vs. `warcraft-rs` `wow-wdt` |
| `SPEC-WDT-GLOBAL` | `WDT-01` | `SPEC-WDT-GLOBAL-5875` (`pending`) | `SPEC-WDT-GLOBAL-7272` (`pending`) | Global-WMO WDT with MWMO/MODF | Same readers + direct MWMO/MODF range check |
| `SPEC-WDL-SPARSE` | `WDL-01` | `SPEC-WDL-SPARSE-5875` (`pending`) | `SPEC-WDL-SPARSE-7272` (`pending`) | Sparse MAOF cells (+ map without WDL absence witness) | `warcraft-rs` `wow-wdl` + independent range check vs. ADT |
| `SPEC-WDL-CONTIGUOUS` | `WDL-01` | `SPEC-WDL-CONTIGUOUS-5875` (`pending`) | `SPEC-WDL-CONTIGUOUS-7272` (`pending`) | Adjoining tiles, nonconstant/negative heights, unequal outer/inner | `warcraft-rs` `wow-wdl` + independent range check vs. ADT |
| `SPEC-WMO-SIMPLE` | `WMO-01` | `SPEC-WMO-SIMPLE-5875` (`pending`) | `SPEC-WMO-SIMPLE-7272` (`pending`) | POC candidate root + all groups, non-square bound, offset origin | `warcraft-rs` `wow-wmo` vs. Salmiak / Noggit |
| `SPEC-WMO-GROUPS` | `WMO-01` | `SPEC-WMO-GROUPS-5875` (`pending`) | `SPEC-WMO-GROUPS-7272` (`pending`) | Multi-group interior/exterior + render vs. collision witness | `warcraft-rs` `wow-wmo` vs. Salmiak / Noggit |
| `SPEC-M2-V256` | `M2-01` | `SPEC-M2-V256-5875` (`pending`) | `SPEC-M2-V256-7272` (`pending`) | Actual MD20 version `256`, asymmetric bounds, embedded views | `warcraft-rs` `wow-m2` vs. Noggit + structural bounds witness |
| `SPEC-M2-V257` | `M2-02` | `SPEC-M2-V257-5875` (`pending`) | `SPEC-M2-V257-7272` (`pending`) | Actual MD20 version `257`, asymmetric bounds, embedded views | `warcraft-rs` `wow-m2` vs. Noggit + structural bounds witness |
| `SPEC-DBC-CORE` | `DBC-01` | `SPEC-DBC-CORE-5875` (`pending`) | `SPEC-DBC-CORE-7272` (`pending`) | Effective `Map`, `AreaTable`, `AreaTrigger` + ref/locale/offset witnesses | DBCD (pinned local DBD) vs. `wow_dbc` / `wow-cdbc` / Salmiak |
| `SPEC-DBC-LOOKUP` | `DBC-01`, `BLP-01` | `SPEC-DBC-LOOKUP-5875` (`pending`) | `SPEC-DBC-LOOKUP-7272` (`pending`) | `LiquidType`, `WMOAreaTable`, `CreatureDisplayInfo`, `CreatureModelData`, `Spell`, + 1 BLP texture | DBCD vs. `wow_dbc` / independent structural check + `wow-blp` |
| `SPEC-MPQ-ORDER` | `MPQ-01` | `SPEC-MPQ-ORDER-5875` (`pending`) | `SPEC-MPQ-ORDER-7272` (`pending`) | Ordered base/patch/locale inventory + digest-distinct overlap groups | Salmiak `MpqManager` vs. `warcraft-rs` `PatchChain` + disposable client |
| `SPEC-MPQ-PAYLOAD` | `MPQ-02` | `SPEC-MPQ-PAYLOAD-5875` (`pending`) | `SPEC-MPQ-PAYLOAD-7272` (`pending`) | Archive version/flags, listfile status, member digests, wrong-slot negative | `warcraft-rs` `wow-mpq` vs. Salmiak archive reader |

## 3. Per-Format Preservation & Permitted Byte Deltas

| Format / Operation | Invariant & Permitted Byte Delta |
|---|---|
| **ADT dry/create, placement edit, shadow edit** | No-op/pass-through requires **whole-member byte identity**. Placement edits permit owned MDDF/MODF transforms/IDs, name/index/ref tables, and dependent sizes/offsets only. Shadow-only edits permit MCSH and proven MCNK shadow flags/lengths/offsets only. Untouched terrain, normals, holes, textures/alpha, water, placements, unknown chunks, and seams stay unchanged. |
| **ADT / MCLQ** | Preserve dry omission and untouched/unsupported liquid bytes verbatim (masks, depth/UV, layers, flow tail). Never substitute modern `MH2O` for legacy `MCLQ`. |
| **WDT** | Preserve `MVER`, unrelated `MPHD` flags, reserved `MAIN` bytes, and unknown payloads. Permit intended `MAIN` occupancy transitions and proven metadata only. |
| **WDL** | Sparse `MAOF` occupancy + independent `MARE` readback; authorized edit permits owned signed heights and proven relocations. Preserve opaque ancillary chunks. Block emission if ancillary/quantization rules remain unresolved. |
| **DBC / WDBC** | Conservative add preserves header magic/layout, untouched row bytes, locale slots, string content, and existing string offsets; permits only approved rows/fields, updated counts, and appended strings. Repacking untouched offsets requires a separately approved semantic tier. |
| **MPQ** | Preserve input archives. New overlay may choose documented layout/compression; independently enumerate members, normalized paths, decompressed member digests, and effective winner. Repeat builds on pinned inputs must match final bytes. |
| **WMO / M2 / BLP** | Read-only pass-through for POC; require original effective member digest for any authorized copy. |
| **Preview PNG & playtest JSON** | Deterministic new artifacts for identical pinned inputs. Verify PNG pixel digest separately from payload digest. Verify playtest JSON version, `name`, float32 precision, keyed order, route order, and manifest binding independently of navmesh acceptance. |

## 4. Independence & Disagreement Rule

Two wrappers around the same reader or shared generated layout do **not** qualify as independent verification. When two independent readers disagree, preserve both outputs against the identical input digest, delimit the disputed offset/field, mark the capability **`inconclusive`**, assign an owner, and block dependent claims.

## 5. Cross-References

- Client profile matrix: [client-matrix.md](client-matrix.md)
- DBC layouts: [dbc-layouts.md](dbc-layouts.md)
- Coordinate transforms & probes: [coordinates.md](../architecture/coordinates.md)
- Local input preflight runbook: `docs/runbooks/local-input-preflight.md`
