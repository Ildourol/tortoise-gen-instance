# Telemetry and Feedback Contracts

This document specifies how observations from a future attached `turtle-agent` run are sanitized into [`playtest-telemetry.schema.json`](../../schemas/v1/playtest-telemetry.schema.json) and mapped back to immutable blueprint pointers in [`playtest-feedback.schema.json`](../../schemas/v1/playtest-feedback.schema.json).

## Redaction at Ingestion

- Allowlist typed fields using opaque scoped aliases (`actor.lead.synthetic`, `placeholder.slot.01`, etc.).
- **Never** ingest or store: passwords, RPC bearer tokens, account names, character names, raw chat logs, raw RPC stderr, raw agent dumps, unrelated player GUIDs, host filesystem paths, or real realm endpoints.
- Any redaction failure quarantines the capture and blocks publication.

## Telemetry Envelope & Closed Event Payloads

Each event carries `eventId`, `elapsedMs`, optional monotonic `seq`, `kind`, `source` (the originating RPC method or check), `evidenceId`, optional `mapId`, `actorAlias`, `legIndex`, `planPointer`, `floorId`, and a closed tagged `payload`:

| `kind` | Required Payload Fields |
|---|---|
| `position` | `point` (`x,y,z`), `zKnown`, `falling` |
| `navigation` | `goal`, `result` (`arrived\|partial\|no_path`), `remainingYards`, `replans` |
| `hazard` | `hazardBinding`, `witnessedPosition`, `durationMs` (nullable) |
| `combat` | `spawnAlias`, `templateEntry`, `pulls`, `kills`, `deaths`, `unexpected` |
| `object` | `objectEntry`, `spawnId`, `state` (`ready\|active\|active_alt\|unknown`), `locked` |
| `reward` | `itemEntry`, `beforeCount`, `afterCount` |
| `portal` | `fromMap`, `fromPoint`, `toMap`, `toPoint`, `transferObserved` |
| `control` | `status`, `reasonCode` (uppercase snake case) |

`coverage` records `pollIntervalMs`, `firstSeq`, `lastSeq`, `sequenceGaps`, `resets`, `stalePartyView`, `droppedObservations`, `mapsCovered`, `floorsCovered`, and `actorsCovered`. Observer position alone cannot prove party traversal; dropped critical sequences block dependent assertions.

## Five Feedback Diagnostic Mappings

| Code | Minimum Observation | Blueprint / Plan Review Anchor | Ambiguity / Blocker Rule |
|---|---|---|---|
| `PLAYTEST_NAVMESH_FAILURE` | `no_path`, `partial`, or offline `plan-check` failure with map/floor, start/goal, expected vs actual end, and navmesh digest. | Leg `to` or `via`, room/tile (`/legs/n/to`, `/playtest/route/n/to`). | Missing or mismatched `mmaps` is an environment blocker; only correct inputs route to geometry/navmesh review. |
| `PLAYTEST_HAZARD_BOX_HIT` | Same-map, `zKnown: true` movement points or swept segments intersecting an inclusive `avoid` box with documented uncertainty. | Hazard binding and active leg (`/avoid/k`, `/playtest/hazards/k`). | Proximity alone, `zKnown: false`, data gaps, or death without position evidence remain `inconclusive` / `unresolved`. |
| `PLAYTEST_UNPLANNED_AGGRO` | Combat during an ordered walk or pull with active leg, expected pack entries/positions, and scoped actor/spawn evidence. | Active leg and implicated pack or spawn. | Unknown creature identity stays `unresolved`. Repeated entries require spawn-level evidence. |
| `PLAYTEST_BOSS_UNREACHABLE` | Bound template, spawn, and encounter position plus visible/known boss and failed approach or blocked route. | Encounter boss position and approach leg (`/legs/n/boss/position`, `/encounters/k/boss`). | Absence, team skip, server mismatch, and path failure are distinct causes; do not jump to a geometry fix. |
| `PLAYTEST_DOOR_BLOCK` | Failed traversal/interaction with implicated entrance or scoped door identity, observed state, floor, and route segment. | Portal, room, or future explicit door directive and linked instance state. | Missing object data or no unique binding leaves the cause `unresolved`. |

## Attribution Rules

- `observed`: Direct sanitized evidence uniquely binds the symptom and location on the matching immutable subject digest.
- `inferred`: Derived or synthetic interpretation (used in [`examples/playtest/playtest-feedback.example.json`](../../examples/playtest/playtest-feedback.example.json)).
- `unresolved`: Missing data, ambiguous binding, or competing causes (populate `candidatePointers[]` when multiple pointers remain plausible).

## Re-compile Loop (No Silent In-Place Patching)

Feedback findings contain bounded, inert `suggestion` text only. Any proposed fix requires a reviewed blueprint edit, a new build plan, a new bundle manifest and digest, and a fresh playtest run. Compile-time diagnostics are never overwritten.
