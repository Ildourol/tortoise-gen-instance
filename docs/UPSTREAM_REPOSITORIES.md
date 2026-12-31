# Upstream Reference Repositories Manual

This document preserves the exact pinned identity of all **16 read-only upstream reference repositories** used during `hmd` research, clean-room design, and compatibility audits. The local `references/` checkouts are gitignored and can be re-cloned at any time using the URLs and commit SHAs below.

> **Source file:** `references/clone-manifest.json` (SHA-256 `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`).  
> **Licensing rule:** No GPL/AGPL or unlicensed upstream source is vendored into `hmd` core. All `hmd` implementations are clean-room TypeScript.

| # | Name | Category | Pinned Commit | Upstream URL |
|---:|---|---|---|---|
| 1 | `salmiak` | user-shared | `b5f61b0` | `https://github.com/ViggoL/salmiak.git` |
| 2 | `salmiak-celguar` | user-shared | `92e42a1` | `https://github.com/celguar/salmiak.git` |
| 3 | `noggit-cinder` | user-shared | `f0cbf27` | `https://github.com/pkuzic/noggit-cinder.git` |
| 4 | `MangosSuperUI` | user-shared | `c04f490` | `https://github.com/Yafrovon/MangosSuperUI.git` |
| 5 | `vale` | user-shared | `38550d5` | `https://github.com/adonikaner/vale.git` |
| 6 | `stonegiant` | user-shared | `2675c52` | `https://gitlab.com/stonegiant/stonegiant.git` |
| 7 | `warcraft-rs` | discovered | `476dd27` | `https://github.com/wowemulation-dev/warcraft-rs.git` |
| 8 | `Warcraft.NET` | discovered | `7789b2e` | `https://github.com/ModernWoWTools/Warcraft.NET.git` |
| 9 | `DBCD` | discovered | `7230c49` | `https://github.com/wowdev/DBCD.git` |
| 10 | `WoWDBDefs` | discovered | `f707151` | `https://github.com/wowdev/WoWDBDefs.git` |
| 11 | `wow_dbc` | discovered | `cb5279b` | `https://github.com/gtker/wow_dbc.git` |
| 12 | `turtle-agent` | user-shared | `b52ca58` | `https://gitlab.com/tortoisebots/turtle-agent.git` |
| 13 | `OathForge` | user-shared | `435dd89` | `https://github.com/ImJustABoredDad/OathForge.git` |
| 14 | `warcraft_cli` | discovered | `376f5ae` | `https://github.com/aurokin/warcraft_cli.git` |
| 15 | `wow-alchemy` | discovered | `cb470e9` | `https://github.com/davidrios/wow-alchemy.git` |
| 16 | `WoW-Map-Asset-Parser` | discovered | `f3b1736` | `https://github.com/stoneharry/WoW-Map-Asset-Parser.git` |

## Re-Cloning Locally (Optional)

```powershell
# Example: re-clone a single pinned reference
git clone https://github.com/pkuzic/noggit-cinder.git references/noggit-cinder
git -C references/noggit-cinder checkout f0cbf27
```

## Notes on `Yafrovon` Repositories
- `MangosSuperUI` (`https://github.com/Yafrovon/MangosSuperUI.git`, `c04f490`) is pinned above.
- Related public repositories by `Yafrovon` (not cloned): `SuperUI-Core` (VMaNGOS C++ fork) and `MSUIClient` (.NET/OpenGL client).
