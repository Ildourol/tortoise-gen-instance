# ADR 0002: Runtime Toolchain and Headless Writer Adapters

- **Status:** `proposed`
- **Owner:** Architect / Build Steward
- **Required Gate:** G1 (design & provenance), G4 (future build authorization)
- **Supersedes:** None

## Context

The future compiler must run completely headlessly (no GUI, window, OpenGL/GPU context, or editor session) to read/write legacy WoW formats (ADT, WDT, WDL, WDBC, MPQ), inspect WMO/M2/BLP assets, render a deterministic CPU review PNG, and emit offline SQL/module deliverables. Sixteen read-only reference repositories offer overlapping partial capabilities with very different licenses and target builds.

## Evidence

- `docs/references/headless-writers.md` and `docs/references/capability-matrix.md` (WP2 synthesis).
- `docs/references/licensing-and-reuse.md` (copyleft vs. permissive vs. missing-license findings).
- Key inspected repos: `warcraft-rs` (`MIT OR Apache-2.0`), `wow_dbc` (`MIT OR Apache-2.0`), `DBCD` (`MIT`), `OathForge` (`MIT`, TypeScript/Electron), `salmiak`/`salmiak-celguar` (`NOASSERTION`, `net9.0`), `vale` (`GPL-3.0-or-later`), `stonegiant` (`GPL v3`), `Warcraft.NET` (`GPL v3`).

## Proposed Decision (Options Compared — Selection Deferred to G4)

Keep the compiler core decoupled behind explicit format/adapter boundaries until `vanilla-5875` and `turtle-7272` local captures settle format unknowns. Compare three candidate architectures:

| Option | Headless Feasibility | Format Coverage (Vanilla/Turtle) | Target Uncertainty & Risks | Portability | License Posture | Verification Effort |
|---|---|---|---|---|---|---|
| **A. Rust core + libraries** (`warcraft-rs`, `wow_dbc`, `wow-alchemy` audited parts) | High — pure library crates, no GL/GUI required | Strong ADT/WDT/WDL/MPQ/WMO/M2/BLP/CDBC coverage; verify legacy `v256`/`v257` & `MCLQ` | Shared ancestry between `warcraft-rs` and `wow-alchemy` disqualifies cross-checking shared logic | Excellent single static binary (Windows/Linux) | Permissive candidate (`MIT OR Apache-2.0` / `Apache-2.0`), subject to crate/data review | Medium — needs legacy fixture round-trips |
| **B. C# / .NET core** (`DBCD`, clean-room ADT/WDT/WDL/MPQ or separately permitted code) | High for data-only primitives (`DBCD` targets `net10.0;net11.0`); `Salmiak` app layer is UI/GL-bound | `DBCD` covers WDBC transport; no WDL writer found in `Salmiak` | `Salmiak` lacks license (`NOASSERTION`); `Warcraft.NET` is GPL v3 and targets 3.3.5+ | Good (.NET runtime) | `DBCD` MIT candidate; `Salmiak` reference-only | High — must build WDL/MPQ/legacy writers clean-room |
| **C. Mixed-tool / adapter orchestration** (thin CLI orchestrating pinned single-purpose writers) | Moderate — requires careful subprocess/contract isolation | Best short-term differential verification (independent readers) | Higher packaging, determinism, and cross-runtime maintenance cost | Moderate | Per-adapter licensing review required | High for orchestration; strong for cross-verification |

**Recommended direction:** Favor **Option A** (Rust core) or **clean-room Option A/B** using permissive-only dependencies, while keeping a **second independent reader** (e.g., `DBCD` or clean-room bounded structural checker) for G4 differential verification.

## Alternatives Considered

- *Embed Electron/Noggit/Salmiak UI layers:* Rejected — violates headless core guarantee and mixes rendering state with serialization.
- *Adopt GPL/AGPL libraries directly inside the compiler core:* Rejected pending explicit copyleft review gate.

## Consequences

- `eng/toolchain.md` pins scaffold validators only; runtime toolchain stays `null` in `eng/*.placeholder.json`.
- Zero upstream code is copied or linked during G0–G2.

## Verification

- Headless acceptance experiment per candidate (synthetic inputs, no GL/GUI/DB/network, independent readback) executed only at G4.

## Reopening Trigger

New local `5875`/`7272` capture gaps, upstream commit changes, license grant updates, or missing WDL/MCLQ write fidelity in the preferred candidate.
