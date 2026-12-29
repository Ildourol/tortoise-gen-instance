# ADR 0009: Scoped ID Allocation Registry and Serialization Authority

- **Status:** `proposed`
- **Owner:** Server/SQL/Script Specialist
- **Required Gate:** G1 (design), G3 (real ID reservation authority)
- **Supersedes:** None

## Context

Compiled maps and instances allocate numeric IDs across both client DBCs (`Map`, `AreaTable`, `AreaTrigger`) and server DB tables (`creature_template`, `creature`, `gameobject`, `creature_loot_template`, `item_template`, `quest_template`, `instance_template`). Some logical namespaces share a single physical uniqueness domain on a given core, and others must stay equal across client/server boundaries (e.g., `Map.dbc` ID == `instance_template` map ID == `turtle-agent-plan.map`). Treating a numeric gap alone as safe risks silent collisions across projects or environments.

## Evidence

- `docs/architecture/server-export.md`
- `docs/compatibility/server-cores.md` (Allocation ledger section)
- `templates/planning/id-allocation-registry.md`
- `schemas/v1/id-allocation.schema.json`

## Proposed Decision

1. **Scoped namespace ledger:** Track allocations by `(scope, core/dialect/schema fingerprint, profile, namespace, symbolic id)`. Maintain minimum namespaces: `map`, `area`, `trigger`, `creature-template`, `creature-spawn`, `gameobject-template`, `gameobject-spawn`, `creature-loot`, `chest-loot`, `item`, `quest`, and `instance-map`.
2. **Physical key-domain mapping:** Map each logical namespace to its actual physical uniqueness domain (type, signedness, width, inclusive interval bounds). Reject overlapping ranges across concurrent projects or aliases.
3. **Explicit equality & independence edges:** Declare required cross-system equalities (e.g., `map:60001` across DBC, server, and playtest plan) separately from independent IDs (e.g., `CreatureDisplayInfo` ≠ `creature_template` entry ≠ `creature` spawn GUID).
4. **Owner-controlled lifecycle:** `proposed → reserved → committed → rolled-back → retired`, plus read-only `existing-approved` and fixture-only `synthetic`. Never recycle IDs before verifying scoped DB/client/runtime state.
5. **Serialized reservation authority (G3+):** Real reservations must serialize through a compare-and-set registry revision or transactional lock with exact pre-state recheck. On retry, return the existing reservation only when owner, intent digest, and scope match.
6. **Synthetic fixture isolation:** Scaffold IDs (`60001–72001`, `60003`, `66001`) are strictly inert fixture values and reserve nothing.

## Alternatives Considered

- *Hash-based random IDs:* Rejected — non-auditable, collision-prone against existing Turtle/Vanilla content, and hard to roll back.
- *Manual spreadsheet without range/domain locking:* Rejected — fails under concurrent edits and misses shared physical domains.

## Consequences

- Prevents silent ID collisions across client DBC, server SQL, C++ modules, and playtest plans.
- Requires explicit G3 owner approval and occupied-range capture before any real map/instance ID is reserved.

## Verification

- `semantic/dangling-ref.json`, `semantic/profile-mismatch.json`, linked map/trigger consistency check, and synthetic occupied-range conflict review in `id-allocation-registry.md`.

## Reopening Trigger

Discovery of a shared physical key domain on the target core, range exhaustion/collision, or introduction of a concurrent allocator.
