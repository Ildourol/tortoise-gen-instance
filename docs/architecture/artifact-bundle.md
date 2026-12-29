# Artifact Bundle Layout, Staging, and Preview PNG Contract

> **Phase status:** Design scaffold only (G0–G2). No binary, MPQ, PNG, SQL, or C++ payload files are generated in this phase.

The future compiler produces a self-contained, content-addressed, immutable bundle directory whose root `bundle-manifest.json` (`schemaVersion: 1`) serves as the sole completion marker.

## 1. Proposed Bundle Directory Layout

```text
<bundle-root>/
├── bundle-manifest.json            # Root manifest & completion marker (never self-hashed)
├── client/
│   ├── loose/                      # client-adt, client-wdt, client-wdl, client-dbc
│   └── patch/                      # client-mpq (packaged patch-X.mpq for later review)
├── preview/                        # preview-png (deterministic headless top-down RGBA8 PNG)
├── server/
│   ├── sql/                        # server-forward-sql, server-rollback-sql (paired via pairId)
│   └── module/                     # server-instance-module (C++ boss/instance module)
├── reports/                        # diagnostics, validation-report
└── playtest/
    └── dungeons/<plan-name>.json   # turtle-agent-plan (loose JSON file, version: 1)
```

> **Out-of-bundle runtime state:** Live playtest run manifests, telemetry, feedback, local runner settings (`settings.json`), credentials, and operator approvals live **outside** the immutable bundle.

## 2. Artifact Roles and Manifest Bindings

The canonical 12-role vocabulary shared across `blueprint` and `bundle-manifest`:

`client-adt`, `client-wdt`, `client-wdl`, `client-dbc`, `client-mpq`, `preview-png`, `server-forward-sql`, `server-rollback-sql`, `server-instance-module`, `diagnostics`, `validation-report`, `turtle-agent-plan`.

- `status`: `complete | incomplete | failed`
- `evidenceMode`: `synthetic | observed` (the checked-in scaffold example is `incomplete` with `evidenceMode: synthetic`)
- `artifacts[]`: sorted by canonical portable lowercase slash `path`; each entry has `path`, `role`, `byteCount`, `sha256`, optional `archiveMembers[]` (canonical member path, loose path, content SHA-256), and optional `pairId` (SQL only).
- `rollbackPairs[]`: links exactly one forward SQL artifact and one rollback SQL artifact per `pairId`, plus `dialectId`, `serverSchemaSha256`, and `ownershipRef`. No many-to-one pairing.
- `playtest`: required when `turtle-agent-plan` is requested. Contains `planPath`, `planName`, `planVersion: 1`, numeric `mapId`, full `agentRevision`, `profileCapabilityId`, `transformId`, and sorted `bindings[]` (`planPointer`, `blueprintPointer`, `objectId`, optional `relatedObjectIds[]`). No run status or approval timestamps belong in the manifest.
- `reports`: holds `diagnosticsPath` and `validationReportPath` (required when `status: complete`).
- `inputs[]`: keyed by `(kind, id)` with `sha256`, bounded `sourceAlias` (no host paths, credentials, timestamps, or raw private captures).

## 3. Atomic Staging and Completion Marker Semantics

1. **Isolated stage:** Write all payloads inside an unpublished staging directory on the **same filesystem** as `--out`.
2. **Pre-promotion verification:** Verify path containment, unique normalized paths, requested role closure, byte counts, SHA-256 digests, independent readback, SQL forward/rollback pairing, and PNG pixel digest.
3. **Manifest last:** Write `bundle-manifest.json` last (it never includes itself in `artifacts[]` or its own digest list).
4. **Atomic promotion:** Atomically promote the staging directory to `--out`. Refuse any existing destination (`destination_exists`, exit `6`).
5. **Failure isolation (`REC-01`):** Interrupted or failed runs leave no discoverable bundle at `--out` and keep staging outside discovery paths. Publish a sanitized failure report separately if requested.

## 4. Worked Synthetic Instance Bindings (`fixture-turtle-7272`)

For the minimal-flat instance fixture (`vault-map` → `60001`, exterior `fixture-exterior` → `60002`, anchor `W = (100, -200, 20)`):

- **Portal:** `entry-trigger` → `trigger:65001` from exterior map `60002` at `W = (500, -700, 12)` radius `3` → instance `60001` local `(4, 2, 5)`, `W = (104, -198, 25)`.
- **Boss:** `vault-keeper` template `61001`, spawn `71001`, local `(30, 10, 5)` → `W = (130, -190, 25)`.
- **Chest:** `vault-chest` template `62001`, spawn `72001`, local `(36, 13, 5)` → `W = (136, -187, 25)`, stand local `(34, 13, 5)` → `W = (134, -187, 25)`, unlock `vault-encounter`.
- **Loot:** `vault-reward` owner `63001`, existing synthetic item `64001`, count `1`, `10000` bps.
- **Route & hazard:** `vault-route` `via` local `(6, 4, 5)`, `(16, 6, 5)` → `to` `(22, 8, 5)`; hazard local `(42, 15, 4)..(46, 19, 6)` → `W = (142, -185, 24)..(146, -181, 26)`.
- **Playtest plan artifact:** `playtest/dungeons/minimal-flat.json`, role `turtle-agent-plan`, `name: "minimal-flat"`, `version: 1`. Only the checked-in synthetic plan JSON has a real computed SHA-256 and byte count; unemitted payload artifacts use labeled placeholders.

## 5. Preview PNG Compositing and Verification Contract

The future preview is a single headless decoded **RGBA8 sRGB PNG** with an opaque canvas, **zero** external artwork or fonts, and deterministic encoder settings (fixed compression level, filter policy, chunk order, no timestamps or host metadata). A closed `preview` summary object on the `preview-png` manifest entry records canvas dimensions, content rectangle, `(Emin, Nmax)`, yards/pixel, elevation scale, projection/frame ID, ordered layer visibility/status (`rendered`, `empty`, `blocked`, `not-requested`), palette/legend version, and object IDs.

**Bottom-to-top layer stack:**

| Order | Layer | Deterministic Rendering Contract |
|---|---|---|
| 1 | Background, heightmap & tile edges | Neutral nodata pattern; sample pixel centers against terrain triangles and declared holes; map elevation using fixed integer palette (flat uses fixed middle swatch); outline occupied tile boundaries. |
| 2 | Water mask | Independent wet mask, kind, and extent; dry tiles/holes stay explicit. An unresolved MCLQ decode **cannot** render as an empty dry layer. |
| 3 | WMO footprints | Transformed collision geometry on declared floor; dashed bounds-only outline when informational. Never fill a conservative AABB as passable space. |
| 4 | M2 props, portal & chest markers | Distinct anchor symbols, optional measured footprints/facing; deterministic kind paint order, lexicographic ID tie-break. Annotate off-canvas portal destinations without clamping. |
| 5 | Spawns & patrols | Distinct boss/spawn symbols, heading arrows, ordered waypoint edges with direction markers. Report cross-floor or missing-evidence patrols via layer status. |
| 6 | Corridor widths & diagnostics | Perpendicular cross-sections and minimum-width point with distinct pass/fail/unavailable patterns linked to diagnostic codes. Never infer measurements from raster pixels. |
| 7 | Legend & labels | Reserved strip **outside** content rect with `+N` arrow, scale bar, height range/units, swatches, missing-evidence key, and projection origin. Deterministic primitives or legally cleared pinned glyphs only. |

**Compositing & QA:** Nearest/sample-center masks, pixel-center polygon fill with deterministic top/left boundary tie rule, deterministic source-over integer rounding, opaque markers preserve exact swatch. QA verifies decoded pixel digest **separately** from PNG payload byte digest, plus `COORD-05` pixel probes, overlap, nodata, and a separate wet synthetic case.

## 6. Cross-References

- Coordinate & pixel projection math: [coordinates.md](coordinates.md)
- Determinism & canonical encoding: [determinism.md](determinism.md)
- Bundle & validation ADR: [ADR 0007](../adr/0007-deterministic-bundles-and-validation.md)
- Recovery check `REC-01`: [validation-matrix.md](../qa/validation-matrix.md)
