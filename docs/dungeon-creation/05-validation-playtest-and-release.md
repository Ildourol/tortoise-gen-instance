# 05 · Validation, Playtest & Release

## Automated Checks (Required Before Every Release)
1. **ADT structural check:** `validateAdt()` from `src/formats/adt/index.ts` → **`0` errors**.
2. **Asset pool check:** `extractAdtAssetPools()` + `verifyAdtAssetRefs()` → **`0` missing paths**.
3. **Terrain non-flat check:** `sampleHeightfieldStats()` → **`isFlat: false`** (`spanZ >= 6 yd` for dungeons).
4. **Multi-pass audit ledger:** `buildAuditLoopReport()` from `src/v42/audit-loop.ts` → **`latestOk: true`**, `regressions: []`.
5. **Headless visual map:** `renderHeightfieldSvg()` → inspect elevation contours, water basins, boss markers, and walk path.
6. **App test suite:** `npm run verify` → **`313/313` tests passing** (`tsc --noEmit` + `node --test` + `tsc` + CLI `--help`).

## Live Testing (`turtle-agent.exe` vs Real WoW Client)
- **`turtle-agent.exe` (headless protocol bot):**
  - Verifies login, `.tele <name>`, exact `(x, y, z)` coordinates, `falling: false`, `parse_errors: 0`, and live NPC spawn detection across rooms.
  - **Limitation:** Has **no 3D renderer** — it cannot see missing walls, `MCAL` stripes, or texture palettes.
- **Real WoW 1.12.1 Client Check:**
  - Always replace `Data/patch-b.mpq` and **delete `WDB/`** before launching.
  - Take at least one screenshot looking across the main courtyard toward a bridge/wall seam to verify `MCAL` blending, wall height/thickness, and lighting.

## Backup & Publishing Hygiene
- Always back up the previous `patch-b.mpq` to `artifacts/<slug>/deploy-backup/patch-b-v<N>.mpq` before overwriting.
- Never commit extracted game assets, `.mpq` files, or real credentials to Git source history.
- Publish compiled binaries (`patch-b.mpq`, `turtle-agent.exe`) only to **GitHub Releases** alongside an updated `SHA256SUMS.txt`.
- Log every internal `hmd` fix or new doc in [../project/self-optimization-history.md](../project/self-optimization-history.md).
