# Agent-First Generation Workflow

> **Phase status:** Design scaffold only (G0–G2). No compiler, CLI, or runtime command exists in this phase.
> **Target profiles:** `vanilla-5875` (stock WoW `1.12.1.5875` baseline), `turtle-7272` (Turtle WoW `1.18.1.7272` acceptance target), and `fixture-turtle-7272` (synthetic fixture profile with zero verified write capabilities).

This document defines the future end-to-end, headless, script- and agent-driven workflow from declarative intent to reviewed bundle. A human or agent can author the entire design without a viewport, interactive prompt, live database, screenshot, or game process. Every input is an explicit immutable snapshot; the compiler never infers a missing target, occupied ID, or asset from ambient state.

## 1. Three Generation Modes (Standalone Blueprint Shapes)

All three standalone example blueprints share the same synthetic catalog, ID allocation ledger, and profile (`fixture-turtle-7272`). See [blueprints/README.md](../../blueprints/README.md) and [area-ownership.md](area-ownership.md) for concrete paths and ownership rules.

| Mode / Example | `map.kind` | `operation` | Required Context | Optional Content | Synthetic Allocations |
|---|---|---|---|---|---|
| **World creation** (`blueprints/world.example.json`) | `world` | `create-map` (default) | Target profile, `map.anchor`, two adjoining tiles `(32,31)` and `(33,31)` at equal local height | Empty arrays permitted for placements, portals, encounters, chests, loot tables; no boss, chest, module, or playtest plan required | `field-map` → `60003` |
| **Bounded area edit** (`blueprints/area.example.json`) | `world` | `edit-area` | Same baseline world plus `base: { mapIdRef, manifestSha256, profileId }` and `areas[]` with bounded chunk regions | Terrain declarations act as baseline assertions; untouched chunks inherit exact baseline bytes | `field-zone` → `66001` (with parent map `field-map` → `60003`) |
| **Instance creation** (`blueprints/instance.example.json`) | `instance` | `create-map` (default) | Structurally equal to `examples/blueprints/minimal-flat.json`: one flat tile `(32,31)`, one WMO, one exterior inbound portal, one boss, one chest, loot table, and `playtest` block | Required `turtle-agent-plan` role links to the instance route and exterior portal | `vault-map` → `60001`, `fixture-exterior` → `60002` |

### World vs. Area vs. Instance Rules

- **`create-map` (default):** Creates a fresh map ID from the scoped allocation ledger. For flat creation, the compiler derives the tile lattice, vertex normals, texture layer, holes, area assignment, WDT occupancy, and WDL samples from one terrain snapshot.
- **`edit-area`:** Requires `base: { mapIdRef, manifestSha256, profileId }`. Assigns a named area to a bounded subset of chunks on occupied tiles of the parent map. **No fresh map ID, terrain reset, or implicit expansion of the edit footprint** is permitted. See [area-ownership.md](area-ownership.md).
- **Instance mode:** Additionally binds spawns, encounter state transitions, chest unlock and reward ownership, instance registration, and navigation/playtest requirements.

## 2. Five-Stage Offline-to-Review Flow

```text
[1. Explicit Inputs]
  blueprint (JSON/YAML) + target-profile + asset-catalog + id-allocation (+ base manifest for edit-area)
        │
        ▼
[2. Parse, Validate, Normalize]
  strict syntax → Draft 2020-12 structural schema → semantic checks → canonical keyed ordering
  (preserve route order & original RFC 6901 source pointers)
        │
        ▼
[3. Resolve & Analyze]
  scoped ID resolution → effective asset dependency closure → anchor/placement/portal transforms
  → support, collision, corridor, and seam witnesses
        │
        ▼
[4. Materialize Build Plan (`build-plan` v1)]
  acyclic step graph + explicit change ledger (create/preserve/replace) + blockers + ready flag
  → canonical plan bytes hashed externally (`planSha256`)
        │
        ▼
[5. Explicit Future Compile / Export / Review]
  recheck all input digests & `planSha256` → isolated staged emit → verify → atomic promote
  → export copies intact → offline rollback review → optional separately approved G5 playtest
```

### Stage-by-Stage Obligations

1. **Select target and versioned blueprint:** Load explicit snapshots only. Reject ambient discovery, missing target profiles, or implicit default IDs.
2. **Parse, validate, normalize:** Enforce the strict JSON/YAML subset (no duplicate keys, custom tags, aliases, or merge keys; finite numbers only). Normalize keyed sets deterministically while preserving explicitly ordered sequences (such as `playtest.route[]` and `legs[]`) and retaining original RFC 6901 source pointers for diagnostics.
3. **Resolve and analyze:**
   - Resolve every symbolic ID reference against its exact scoped namespace in `id-allocation`.
   - Resolve effective asset dependency closure (WMO roots/groups, M2 models, textures, creature/gameobject/spell lookups) with zero network fallback.
   - Partition placements by anchor and touched chunks.
   - Map portal sources and destinations through distinct frame adapters (`exterior` vs. `compiled-instance`).
   - Evaluate ground support, solid collision, corridor clearance, and tile/chunk seam witnesses.
   - For `edit-area`, compute the minimal dependency closure, enumerate affected seam neighbors, and refuse any unowned seam change.
4. **Materialize deterministic offline `build-plan` contract (`schemaVersion: 1`):**
   - Required fields: `schemaVersion`, `planId`, `subject`, `inputs`, `operation`, `requestedRoles`, `steps`, `changes`, `blockers`, `ready`.
   - Reuses the bundle manifest's `subject` and `inputs` shapes.
   - Each step has `id`, `phase`, `dependsOn`, `roles`, `checkIds`.
   - Each change has `id`, `stepId`, `kind`, `ownerRef`, `sourcePointer`, `action` (`create`, `preserve`, or `replace`), typed tile/chunk/artifact/logical-row identity, and a `before` digest for `replace`.
   - Each blocker has `code`, `instancePath`, `checkId`.
   - Invariants: acyclic `dependsOn`, stable ID tie-breaks, unique producer per output, matching role closure, and zero unresolved blockers when `ready: true`.
   - Hash canonical plan bytes externally as `planSha256`. A synthetic plan example carries `ready: false` because of an unverified profile blocker.
   - **Distinction:** `build-plan` is the compiler's internal offline execution graph. It is completely distinct from `turtle-agent-plan` (`version: 1`, `playtest/dungeons/<plan-name>.json`), which is an external playtest dungeon plan artifact.
5. **Explicit future compile, export, rollback review, and attached playtest:**
   - `compile` rechecks every input digest and `--plan-sha256`, writes payloads in an isolated staging root on the same filesystem, verifies completeness and independent readback, and promotes only complete bundles.
   - `export` rechecks the manifest digest and copies an already reviewed bundle intact without rewriting bindings or target metadata.
   - `rollback` performs an offline read-only review matching the reverse dependency ledger and preconditions.
   - A separately authorized G5 operator may attach `turtle-agent` to that exact published instance bundle, record telemetry, and propose pointer-specific edits. Human review produces a **new** blueprint, plan, bundle, and run; prior subjects are preserved for comparison.

## 3. Structural Cases Covered in `fixtures/generation.cases.json`

The declarative case catalog tracks three positive structural subjects and eight description-only fault cases (future-runtime/semantic, not executed in this phase):

- **Positive structural subjects:** `world.example.json` (two adjoining flat tiles), `area.example.json` (bounded area override on tile `(32,31)`), and `instance.example.json` (minimal-flat instance with exterior portal, boss, chest, loot, and playtest plan).
- **Description-only fault cases:**
  1. Stale baseline manifest digest in `edit-area`
  2. Overlapping area regions claiming the same chunk
  3. Area parent cycle (`parentAreaIdRef`)
  4. Swapped tile/world axes
  5. Missing WMO group in dependency closure
  6. Unowned neighbor seam change
  7. Absent portal binding
  8. Changed `planSha256` between `plan` and `compile`

## 4. Cross-References

- Area ownership and chunk arithmetic: [area-ownership.md](area-ownership.md)
- Pipeline stages and side effects: [pipeline.md](pipeline.md)
- CLI protocol and flags: [cli-contract.md](cli-contract.md)
- Determinism and hashing rules: [determinism.md](determinism.md)
- Coordinate and frame adapters: [coordinates.md](coordinates.md)
- Blueprint and coordinate decision: [ADR 0004](../adr/0004-blueprint-and-coordinate-contract.md)
- External playtest decision: [ADR 0008](../adr/0008-external-turtle-agent-playtest.md)
