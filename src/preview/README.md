# Component: `src/preview`

**Status:** Implemented (CPU-only deterministic top-down PNG renderer).

## Responsibility
Renders a deterministic, CPU-only top-down PNG review preview (`preview-png` role) with fixed palette, bitmap legend glyphs, and fixed layer order (heightmap/unknown regions, liquid masks, clearance bands, WMO/M2/portal/chest/spawn/boss markers, patrol paths, pull radii, and gutter legend). No window, GPU, or OpenGL context is used.

## Modules
- `index.ts` — scene projection, layer rasterization, pixel SHA-256 computation, and `Preview` summary output.
- `png.ts` — deterministic PNG encoder/decoder helpers without timestamps or host metadata chunks.

## Permitted Dependencies
- Depends on: `src/core` (`coords`, `errors`, `hash`, `types`).
- Must NOT depend on: OpenGL, Vulkan, GPU drivers, windowing toolkits, or game clients.

## Governance
- **ADRs:** [ADR 0007](../../docs/adr/0007-deterministic-bundles-and-validation.md), [ADR 0004](../../docs/adr/0004-blueprint-and-coordinate-contract.md)
- **Checks:** `POC-04` (pixel digest verified separately from payload digest).
