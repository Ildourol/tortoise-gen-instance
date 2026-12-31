# 03 · Walls, WMOs & Theme Decoration

## Strict Pre-Pack Asset Verification
- WoW 1.12.1 **silently skips** any missing `.m2`, `.wmo`, or `.blp` — zero error popup, just invisible walls!
- Before packing any MPQ, always run `extractAdtAssetPools()` and `verifyAdtAssetRefs()` from [../../src/assets/verify-mpq.ts](../../src/assets/verify-mpq.ts) against the real client archives (`texture.MPQ`, `model.MPQ`, `wmo.MPQ`).
- Common trap caught in V6: `QuirajWall01/02`, `QuirajLWall01`, `QuirajPillar`, and `QuirajPillarBroken` live under **`QuirajRuins\`**, NOT `QuirajWall\` or `QuirajPillar\`.

## WMO Selection Rules
- **Check real `MOHD` bounding boxes** and **`MOGP` outdoor flags** before placing any WMO.
- Never place zone-scale walls (`Ahn_Qirajwall01..03.wmo` are `436–1,012 yd` wide!) or indoor-flagged ruins (`ZulGurubRuins02.wmo`, flag `0x2005`) in open courtyards.
- **Clear `MODF` offset `0x3E` to `0`** (never WotLK scale `1024`).
- Good verified outdoor desert/ruin WMOs: `QuirajTowerBase.wmo`, `QuirajTower01/02/03.wmo`, `TrollTentDesert01.wmo`, `TrollTentSand01.wmo`, `1000NeedlesBridge.wmo`.

## Wall & Decoration Recipe

- Read each wall kit's extracted collision bounds before laying out a perimeter. Align the longest collision axis with the wall line, and place the last panels on each side of a gate from their measured span. Verify sampled collision across the perimeter and clearance through the intended gate centers, then rerun the navmesh route check.
- At final collision readback, pass the blocked perimeter and clear gate counts to `auditDungeonCompleteness({ wallCollision })`. Supply both groups of probes from the same extracted tile. Placement counts and chunk references validate serialization. Use collision probes to verify actual gaps and obstructed gates.
- **Enclosed perimeter walls:** Scale `QuirajWall01/02.m2` to **`1.5–1.6×` (`scale = 1536–1638`)** and space at `20 yd` pitch so adjacent segments overlap cleanly. Anchor corners and mid-spans with `QuirajTowerBase.wmo` / `QuirajTower03.wmo` bastion towers.
- **Colonnades & sightlines:** Pair `QuirajPillar.m2` rows (`14–16 yd` spacing) with `UldamanBrazier01.m2` (warm orange fire) and `UldamanLamp.m2` (cool doorway accents).
- **Boss landmarks:** Flanking `ObsidianStatue.m2` (`scale 1.5–2.3×`) + `SilithusRuinsObelisk03.m2` skyline spires.
- **District clutter:**
  - *Bazaar:* `TrollTentDesert01/Sand01.wmo`, `KarazahnCrate01.m2`, `KarazahnBarrel01.m2`, `TrollDungeonPottery01..03.m2`, `G_BrazierTroll.m2`.
  - *Oasis:* Double-ring of `DurotarPalm01..03.m2` + `StrangleThornFern01.m2` / `FeralasFerns01.m2` + broken pillars (`QuirajPillarBroken.m2`).
  - *Courtyard:* Corner ferns tucked against wall bases and `TrollDungeonFountain.m2` centerpieces.

## V7 Geometry Audit & Auto-Dressing Tooling
- **World-pack geometry checker (`src/geometry/map-check.ts`, citing `noggit-cinder` `f0cbf27` & `MangosSuperUI` `c04f490`):**
  - `auditObjectGrounding` — flags floating or deeply buried `MDDF`/`MODF` placements relative to terrain `MCVT` height.
  - `detectWmoOverlaps` — catches intersecting WMO bounding boxes that cause z-fighting or blocked corridors.
  - `detectDuplicateWmos` — identifies redundant overlapping WMO placements at matching coordinates/assets.
  - `fixObjectGrounding` — snaps drifted objects back onto the terrain surface within configured tolerance.
  - `auditWorldPackGeometry` — runs the full **G2–G14** geometry verification sweep across a compiled world pack before MPQ packing.
- **Multi-theme decoration (`src/compiler/decorate.ts`):**
  - Supports **all 15 theme packs** rather than locking output to `dwarven-industrial`.
  - **Organic yaw option (`{ snapQuarterTurns: false }`):** Preserves full `float32` yaw angles for natural prop scatter while keeping the quarter-turn snapping default for backward compatibility.
- **Prop scatter safety (`src/compiler/scatter.ts`):**
  - Defaults scattered entries to **`kind: "m2"`**, preventing silent drops inside `adtFromScene()`.
  - Uses **bilinear corner height interpolation** across ADT terrain cells so scattered props sit flush on sloped terrain instead of snapping to a single corner elevation.
