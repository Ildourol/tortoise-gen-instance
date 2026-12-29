# Client Profile Compatibility Matrix

> **Phase status:** Design scaffold only (G0–G2). **Zero local client data has been inspected.** Both real client profiles remain **pending capture**. Source-inspected notes refer only to pinned upstream repositories under `references/` (read-only).

## 1. Profile Registry

| Profile Key | Client Family & Build | Role | Verified Write Capabilities | Evidence Status |
|---|---|---|---|---|
| `vanilla-5875` | Stock WoW `1.12.1.5875` | **Comparison baseline** (never satisfies Turtle acceptance) | None verified in scaffold | `pending` capture |
| `turtle-7272` | Turtle WoW `1.18.1.7272` | **Acceptance target** (client smoke & POC target) | None verified in scaffold | `pending` capture |
| `fixture-turtle-7272` | Synthetic fixture profile (nominally targets build `7272`) | Structural & schema fixture validation only | **Zero** (synthetic only; cannot authorize emission or deployment) | `synthetic` |

> **Important distinction:** A build number alone does not select a profile. Always bind `targetProfileId`, exact `locale`, archive precedence inventory, DBC layout IDs, and server dialect/schema fingerprints separately. For `turtle-agent`, also track its own protocol builds independently (`loginBuild: 7272`, `worldBuild: 5875` at the pinned agent revision).

## 2. High-Level Capability Status (`vanilla-5875` vs. `turtle-7272`)

| Format / Area | Project Need | `vanilla-5875` Status | `turtle-7272` Status | Key Unknowns / Blockers | Owner / Gate |
|---|---|---|---|---|---|
| **ADT terrain & headers** (`ADT-01`) | Read / new / edit | `pending` | `pending` | Chunk order, FourCC, MHDR/MCIN pointer bases, MCNK indexing, seams | Format/Client Specialist · G4/G5 |
| **ADT placement / MCSH / MCCV** (`ADT-02`) | Read / edit / shadow | `pending` | `pending` | MCCV suppression vs. preservation, MPHD shading flags, MCSH presence | Format/Client Specialist · G4/G5 |
| **Legacy MCLQ water** (`WATER-01`) | Read / future edit | `pending` (blocked for POC) | `pending` (blocked for POC) | Depth vs. UV bytes, masks, multi-layer, flow tail, MH2O/MFBO absence | Format/Client Specialist · Deferred |
| **WDT tile flags** (`WDT-01`) | Read / new / edit | `pending` | `pending` | MPHD flags (never copy WotLK `0x6` default), MAIN row/col order, global-WMO | Format/Client Specialist · G4/G5 |
| **WDL low-detail heights** (`WDL-01`) | Read / generate | `pending` | `pending` | MAOF occupancy, MARE signed rounding, ancillary chunks / MAHO policy | Format/Client Specialist · G4/G5 |
| **WMO root & groups** (`WMO-01`) | Input / pass-through | `pending` | `pending` | Version 17 structure, group links, local bounds, collision availability | Format/Client Specialist · G4 |
| **M2 models (`v256`/`v257`)** (`M2-01/02`) | Input / read | `pending` | `pending` | Embedded views vs. external SKIN, flipbook pair, geoset stride, bounds | Format/Client Specialist · G4 |
| **BLP textures** (`BLP-01`) | Input / read | `pending` | `pending` | Compression, alpha/palette, mip dims (POC PNG needs no BLP decode) | Format/Client Specialist · G4 |
| **DBC / WDBC layouts** (`DBC-01`) | Read / preserve / add | `pending` | `pending` | Column counts, locale slots, string offsets, custom Turtle rows/fields | Format/Client Specialist · G4/G5 |
| **MPQ archive precedence** (`MPQ-01`) | Effective lookup | `pending` | `pending` | Base/numeric/letter/locale ordering on actual client; no slot assigned yet | Format/Client Specialist · G3/G5 |
| **MPQ archive output** (`MPQ-02`) | Output / readback | `pending` | `pending` | Version, flags, compression, listfile, case/slash behavior, mount proof | Format/Client Specialist · G4/G5 |
| **External `turtle-agent` RPC** | Offline plan / G5 attach | Not targeted | `pending` (`loginBuild: 7272`, `worldBuild: 5875`) | Core/party adapter, navmesh ABI (mmap v6 / Detour v7 / 64-bit polyrefs), portal/loot | Playtest Runner · G4/G5 |

## 3. Capture Status Vocabulary

Use capture states independently from check status and compatibility verdicts:

- `pending`: Not yet captured locally.
- `observed-present`: Confirmed in authorized local archives with recorded digest, bounds, and reader pair.
- `observed-absent`: Absent within explicitly documented search bounds.
- `inconclusive`: Readers disagreed or specimen was ambiguous; blocks dependent write claims.

## 4. Cross-References

- Specimen register & per-format preservation deltas: [format-matrix.md](format-matrix.md)
- DBC table layouts: [dbc-layouts.md](dbc-layouts.md)
- Server dialect & fingerprint worksheet: [server-cores.md](server-cores.md)
- Profile & format ADR: [ADR 0003](../adr/0003-client-profiles-and-formats.md)
