# Golden & Determinism Tests (Placeholder)

> **Phase status:** **Future-only G4 placeholder.** No generated golden binaries, PNGs, or bundle outputs exist in G0–G2.

## Tier Scope

Verifies byte-level repeatability and geometric accuracy for identical pinned inputs and tool versions:
- **Reproducibility (`POC-05`):** Two separate-root runs produce identical canonical manifests, sorted artifact lists, byte counts, and SHA-256 digests (timestamps & approvals excluded from reproducible payloads).
- **Preview PNG (`POC-04`):** Decoded RGBA8 sRGB PNG dimensions, content rectangle, orientation, `COORD-05` pixel probes, pixel digest, and payload digest.
- **Coordinates & geometry (`COORD-01`–`06`, `POC-03`, `REC-06`):** Anchor/heading transform, internal & map edge bounds, transformed WMO AABB, signed support gap, corridor width (`1.20` pass / `1.19` fail), and out-of-bounds spawn refusal.
- **Playtest plan (`PT-01` G4 tier):** Deterministic `playtest/dungeons/<name>.json` output, finite float32 post-decode verification, and `plan-check` against exact `mmaps`.

## Fixture Policy

All future golden expectations must be synthetic or sanitized metadata derived from approved inputs. Never commit raw Blizzard/Turtle WoW assets or unredacted captures. See [fixture-policy.md](../../docs/qa/fixture-policy.md) and [poc-evidence.md](../../docs/qa/poc-evidence.md).
