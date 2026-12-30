export type ScenarioCategory =
  | "entrance-exit"
  | "room-coverage"
  | "route-traversal"
  | "vertical-links"
  | "collision"
  | "navmesh-gaps"
  | "stuck-recovery"
  | "line-of-sight"
  | "doors"
  | "elevators"
  | "liquids"
  | "hazards"
  | "creature-spawns"
  | "patrol-loops"
  | "waypoint-timing"
  | "aggro-radius"
  | "linked-packs"
  | "leash-evade"
  | "respawns"
  | "boss-phases"
  | "ability-triggers"
  | "interrupts"
  | "adds"
  | "target-selection"
  | "threat"
  | "healing"
  | "tank-positioning"
  | "wipes"
  | "reset"
  | "persistence"
  | "loot"
  | "quests"
  | "completion"
  | "recovery"
  | "stress";

export type AssertionSupport = "observable" | "partial" | "unsupported";

export type ScenarioAssertion = {
  readonly assertionId: string;
  readonly description: string;
  readonly support: AssertionSupport;
  readonly requiredSignal: string;
  readonly unsupportedReason: string | null;
};

export type ScenarioTemplate = {
  readonly id: string;
  readonly category: ScenarioCategory;
  readonly title: string;
  readonly objective: string;
  readonly assisted: boolean;
  readonly countsAsUnassistedCompletion: boolean;
  readonly requiredMethods: readonly string[];
  readonly assertions: readonly ScenarioAssertion[];
  readonly tags: readonly string[];
};

export const ALL_SCENARIO_CATEGORIES: readonly ScenarioCategory[] = [
  "entrance-exit",
  "room-coverage",
  "route-traversal",
  "vertical-links",
  "collision",
  "navmesh-gaps",
  "stuck-recovery",
  "line-of-sight",
  "doors",
  "elevators",
  "liquids",
  "hazards",
  "creature-spawns",
  "patrol-loops",
  "waypoint-timing",
  "aggro-radius",
  "linked-packs",
  "leash-evade",
  "respawns",
  "boss-phases",
  "ability-triggers",
  "interrupts",
  "adds",
  "target-selection",
  "threat",
  "healing",
  "tank-positioning",
  "wipes",
  "reset",
  "persistence",
  "loot",
  "quests",
  "completion",
  "recovery",
  "stress",
];

function mkTemplate(
  category: ScenarioCategory,
  title: string,
  objective: string,
  requiredMethods: readonly string[],
  assertions: readonly ScenarioAssertion[],
  assisted = false,
): ScenarioTemplate {
  return {
    id: `scenario-${category}`,
    category,
    title,
    objective,
    assisted,
    countsAsUnassistedCompletion: !assisted,
    requiredMethods,
    assertions,
    tags: [category, assisted ? "assisted" : "unassisted"],
  };
}

export const SCENARIO_TEMPLATE_LIBRARY: readonly ScenarioTemplate[] = [
  mkTemplate(
    "entrance-exit",
    "Entrance and exit portal round-trip",
    "Verify exterior entrance trigger enters instance map and exit returns cleanly.",
    ["status", "walk_path", "map_snapshot"],
    [{ assertionId: "A-ENT-01", description: "Map ID matches instance map after entry.", support: "observable", requiredSignal: "status.map", unsupportedReason: null }],
  ),
  mkTemplate(
    "room-coverage",
    "Full room coverage sweep",
    "Verify bot visits every reachable room/floor node declared in spatial graph.",
    ["walk_path", "events", "map_snapshot"],
    [{ assertionId: "A-COV-01", description: "All spatial graph rooms visited.", support: "observable", requiredSignal: "events.position", unsupportedReason: null }],
  ),
  mkTemplate(
    "route-traversal",
    "Primary route traversal",
    "Traverse primary route legs in order without skipping mandatory segments.",
    ["path_to", "walk_path", "dungeon_run"],
    [{ assertionId: "A-RTE-01", description: "All legs reach goal within tolerance.", support: "observable", requiredSignal: "events.navigation", unsupportedReason: null }],
  ),
  mkTemplate(
    "vertical-links",
    "Stairs, ramps, and vertical links",
    "Confirm stairs and ramps connect floor levels with valid step heights.",
    ["path_to", "walk_path"],
    [{ assertionId: "A-VRT-01", description: "Z-elevation transitions match floor delta.", support: "observable", requiredSignal: "events.position", unsupportedReason: null }],
  ),
  mkTemplate(
    "collision",
    "Wall and prop collision checks",
    "Ensure actors cannot clip through solid geometry or become trapped in props.",
    ["walk_path", "events"],
    [{ assertionId: "A-COL-01", description: "No penetration through solid faces.", support: "partial", requiredSignal: "events.navigation", unsupportedReason: "Requires client/server collision mesh alignment." }],
  ),
  mkTemplate(
    "navmesh-gaps",
    "Navmesh gap and island detection",
    "Detect disconnected navmesh polygons causing no_path or partial results.",
    ["path_to", "walk_path"],
    [{ assertionId: "A-NAV-01", description: "Zero no_path failures on primary route.", support: "observable", requiredSignal: "events.navigation", unsupportedReason: null }],
  ),
  mkTemplate(
    "stuck-recovery",
    "Stuck detection and recovery",
    "Verify actors recover within bounded time when wedged against corners.",
    ["walk_path", "events"],
    [{ assertionId: "A-STK-01", description: "Stuck duration stays under threshold.", support: "observable", requiredSignal: "events.stuck", unsupportedReason: null }],
  ),
  mkTemplate(
    "line-of-sight",
    "Line-of-sight blocking",
    "Verify pillars and walls properly block hostile casts and ranged pulls.",
    ["units", "cast", "events"],
    [{ assertionId: "A-LOS-01", description: "Blocked casts report LoS failure.", support: "partial", requiredSignal: "events.combat", unsupportedReason: "Requires server vmap LoS telemetry." }],
  ),
  mkTemplate(
    "doors",
    "Doors and gated progression",
    "Confirm doors unlock on required triggers and do not permanently block.",
    ["gameobjects", "open_object", "events"],
    [{ assertionId: "A-DOR-01", description: "Door transitions from locked to open.", support: "observable", requiredSignal: "events.object", unsupportedReason: null }],
  ),
  mkTemplate(
    "elevators",
    "Elevators and moving transports",
    "Check boarding, ride timing, and disembark safety on elevators.",
    ["gameobjects", "walk_path", "events"],
    [{ assertionId: "A-ELV-01", description: "Actor arrives on target elevation.", support: "partial", requiredSignal: "events.position", unsupportedReason: "Transport phase timestamps may be coarse." }],
  ),
  mkTemplate(
    "liquids",
    "Water and liquid traversal",
    "Confirm swimming transitions, depth, and breathing limits behave properly.",
    ["walk_path", "events"],
    [{ assertionId: "A-LIQ-01", description: "No drowning during nominal route.", support: "partial", requiredSignal: "events.hazard", unsupportedReason: "Breath meter signal not always emitted." }],
  ),
  mkTemplate(
    "hazards",
    "Environmental hazards and avoid boxes",
    "Verify actors avoid declared lava, fire, and trap bounding boxes.",
    ["walk_path", "events"],
    [{ assertionId: "A-HAZ-01", description: "Zero hazard box intersections.", support: "observable", requiredSignal: "events.hazard", unsupportedReason: null }],
  ),
  mkTemplate(
    "creature-spawns",
    "Creature spawn presence",
    "Verify expected creatures spawn at planned positions and entries.",
    ["units", "map_snapshot"],
    [{ assertionId: "A-SPN-01", description: "Expected entries present in world view.", support: "observable", requiredSignal: "units.entry", unsupportedReason: null }],
  ),
  mkTemplate(
    "patrol-loops",
    "Patrol loop continuity",
    "Confirm patrolling mobs follow closed loops without teleporting.",
    ["units", "events"],
    [{ assertionId: "A-PAT-01", description: "Patrol returns to start waypoint.", support: "partial", requiredSignal: "units.position", unsupportedReason: "Requires multi-sample polling interval." }],
  ),
  mkTemplate(
    "waypoint-timing",
    "Patrol waypoint wait timing",
    "Check pause durations at patrol waypoints against patrol graph.",
    ["units", "events"],
    [{ assertionId: "A-WPT-01", description: "Dwell time within tolerance.", support: "partial", requiredSignal: "units.position", unsupportedReason: "Depends on RPC poll interval." }],
  ),
  mkTemplate(
    "aggro-radius",
    "Aggro radius boundaries",
    "Verify planned safe routes do not trigger unexpected creature aggro.",
    ["units", "events", "dungeon_run"],
    [{ assertionId: "A-AGG-01", description: "Zero unexpected pulls along route.", support: "observable", requiredSignal: "events.combat", unsupportedReason: null }],
  ),
  mkTemplate(
    "linked-packs",
    "Linked pull pack behavior",
    "Ensure pulling one member of a linked pack engages all siblings.",
    ["units", "target", "attack", "events"],
    [{ assertionId: "A-LNK-01", description: "All linked entries enter combat.", support: "observable", requiredSignal: "events.combat", unsupportedReason: null }],
  ),
  mkTemplate(
    "leash-evade",
    "Leash and evade reset",
    "Verify mobs pulled past leash radius evade and reset health cleanly.",
    ["walk_path", "units", "events"],
    [{ assertionId: "A-LSH-01", description: "Mob returns to spawn and resets.", support: "observable", requiredSignal: "units.health", unsupportedReason: null }],
  ),
  mkTemplate(
    "respawns",
    "Respawn timers and rules",
    "Verify respawn intervals match dungeon design and boss-kill suppression.",
    ["units", "events"],
    [{ assertionId: "A-RSP-01", description: "No premature respawn during run.", support: "partial", requiredSignal: "units.guid", unsupportedReason: "Long timers exceed short smoke budgets." }],
  ),
  mkTemplate(
    "boss-phases",
    "Boss phase progression",
    "Confirm boss transitions through all scripted HP/timer phases.",
    ["units", "events", "dungeon_run"],
    [{ assertionId: "A-BPH-01", description: "All declared boss phases observed.", support: "observable", requiredSignal: "events.encounter", unsupportedReason: null }],
  ),
  mkTemplate(
    "ability-triggers",
    "Boss and mob ability triggers",
    "Verify scripted abilities fire on expected phase or timer.",
    ["events", "units"],
    [{ assertionId: "A-ABL-01", description: "Ability cast events observed.", support: "observable", requiredSignal: "events.combat", unsupportedReason: null }],
  ),
  mkTemplate(
    "interrupts",
    "Interruptible cast handling",
    "Verify bots attempt interrupts on designated dangerous spells.",
    ["cast", "events"],
    [{ assertionId: "A-INT-01", description: "Interrupt stops target cast.", support: "observable", requiredSignal: "events.combat", unsupportedReason: null }],
  ),
  mkTemplate(
    "adds",
    "Encounter add spawns",
    "Confirm adds spawn during scripted phases and are picked up properly.",
    ["units", "events"],
    [{ assertionId: "A-ADD-01", description: "Add entries spawn and die cleanly.", support: "observable", requiredSignal: "units.entry", unsupportedReason: null }],
  ),
  mkTemplate(
    "target-selection",
    "Bot target selection priority",
    "Verify party prioritizes marked or high-threat targets accurately.",
    ["target", "party", "events"],
    [{ assertionId: "A-TGT-01", description: "Primary target matches priority rule.", support: "observable", requiredSignal: "bot_view.target", unsupportedReason: null }],
  ),
  mkTemplate(
    "threat",
    "Threat table and tank hold",
    "Verify tank maintains primary threat during sustained DPS.",
    ["party", "units", "events"],
    [{ assertionId: "A-THR-01", description: "Tank holds boss target majority of fight.", support: "partial", requiredSignal: "units.target", unsupportedReason: "Exact numeric threat table unavailable." }],
  ),
  mkTemplate(
    "healing",
    "Party healing throughput",
    "Confirm healer responds to tank and party damage without OOM wipe.",
    ["party", "cast", "events"],
    [{ assertionId: "A-HEL-01", description: "Zero preventable healing deaths.", support: "observable", requiredSignal: "party.health", unsupportedReason: null }],
  ),
  mkTemplate(
    "tank-positioning",
    "Tank positioning and facing",
    "Confirm tank positions boss away from hazards and party frontal cleave.",
    ["walk_path", "units", "events"],
    [{ assertionId: "A-TNK-01", description: "Tank remains outside hazard bounds.", support: "observable", requiredSignal: "events.position", unsupportedReason: null }],
  ),
  mkTemplate(
    "wipes",
    "Party wipe detection and recovery",
    "Verify wipe triggers death_status detection and clean corpse/reset flow.",
    ["death_status", "party", "events"],
    [{ assertionId: "A-WIP-01", description: "Wipe cleanly transitions to recovery.", support: "observable", requiredSignal: "death_status", unsupportedReason: null }],
  ),
  mkTemplate(
    "reset",
    "Instance reset state check",
    "Confirm instance resets encounters, doors, and spawns cleanly.",
    ["dungeon_stop", "status", "units"],
    [{ assertionId: "A-RST-01", description: "Boss returns alive after reset.", support: "observable", requiredSignal: "units.entry", unsupportedReason: null }],
  ),
  mkTemplate(
    "persistence",
    "Lockout and state persistence",
    "Verify defeated bosses remain defeated across logout/login.",
    ["logout", "status", "units"],
    [{ assertionId: "A-PER-01", description: "Saved state matches pre-logout.", support: "unsupported", requiredSignal: "server.instance_save", unsupportedReason: "Requires isolated server DB snapshot readback." }],
  ),
  mkTemplate(
    "loot",
    "Loot container and drop verification",
    "Confirm boss corpses and chests open and contain valid loot.",
    ["open_object", "loot", "inventory"],
    [{ assertionId: "A-LOT-01", description: "Loot window returns expected entries.", support: "observable", requiredSignal: "loot.items", unsupportedReason: null }],
  ),
  mkTemplate(
    "quests",
    "Dungeon quest objective progression",
    "Confirm quest kills and interactive objects advance quest state.",
    ["open_object", "events"],
    [{ assertionId: "A-QST-01", description: "Quest objective increments.", support: "unsupported", requiredSignal: "player.quest_log", unsupportedReason: "No quest_log RPC method in current allowlist." }],
  ),
  mkTemplate(
    "completion",
    "End-to-end unassisted completion",
    "Complete entire dungeon run from entrance to final boss and loot unassisted.",
    ["dungeon_run", "dungeon_status", "events", "loot"],
    [{ assertionId: "A-CMP-01", description: "Terminal status reached without GM assist.", support: "observable", requiredSignal: "dungeon_status.state", unsupportedReason: null }],
    false,
  ),
  mkTemplate(
    "recovery",
    "Pause, resume, skip, and stop controls",
    "Verify dungeon_pause, dungeon_resume, dungeon_skip, and dungeon_stop.",
    ["dungeon_pause", "dungeon_resume", "dungeon_skip", "dungeon_stop"],
    [{ assertionId: "A-RCV-01", description: "Each control returns expected state transition.", support: "observable", requiredSignal: "dungeon_status.state", unsupportedReason: null }],
  ),
  mkTemplate(
    "stress",
    "Sustained polling and stress run",
    "Verify RPC stability, memory bounds, and event paging under load.",
    ["status", "events", "party", "units"],
    [{ assertionId: "A-STR-01", description: "Zero dropped event pages under stress.", support: "observable", requiredSignal: "events.seq", unsupportedReason: null }],
  ),
];

export type BlueprintScenarioInput = {
  readonly projectId?: string;
  readonly portals?: readonly { readonly id?: string }[];
  readonly encounters?: readonly { readonly id?: string; readonly isBoss?: boolean; readonly phases?: readonly unknown[] }[];
  readonly chests?: readonly { readonly id?: string }[];
  readonly patrols?: readonly { readonly id?: string }[];
  readonly hazards?: readonly { readonly id?: string }[];
  readonly doors?: readonly { readonly id?: string }[];
  readonly assisted?: boolean;
};

/**
 * Generates an explicit scenario suite from a blueprint summary.
 * Assisted runs (GM/teleport/invulnerable) are strictly tagged `assisted: true`
 * and `countsAsUnassistedCompletion: false`.
 */
export function generateScenariosFromBlueprint(
  input: BlueprintScenarioInput,
  options: { readonly includeAllCategories?: boolean } = {},
): readonly ScenarioTemplate[] {
  const assisted = input.assisted === true;
  const includeAll = options.includeAllCategories ?? false;
  const selected = new Set<ScenarioCategory>([
    "entrance-exit",
    "room-coverage",
    "route-traversal",
    "navmesh-gaps",
    "stuck-recovery",
    "completion",
    "recovery",
  ]);

  if ((input.portals?.length ?? 0) > 0) selected.add("entrance-exit");
  if ((input.encounters?.length ?? 0) > 0) {
    selected.add("creature-spawns");
    selected.add("aggro-radius");
    selected.add("linked-packs");
    selected.add("leash-evade");
    selected.add("healing");
    selected.add("tank-positioning");
  }
  if (input.encounters?.some((e) => e.isBoss)) {
    selected.add("boss-phases");
    selected.add("ability-triggers");
    selected.add("interrupts");
    selected.add("adds");
    selected.add("threat");
    selected.add("wipes");
    selected.add("reset");
  }
  if ((input.chests?.length ?? 0) > 0) selected.add("loot");
  if ((input.patrols?.length ?? 0) > 0) {
    selected.add("patrol-loops");
    selected.add("waypoint-timing");
  }
  if ((input.hazards?.length ?? 0) > 0) selected.add("hazards");
  if ((input.doors?.length ?? 0) > 0) selected.add("doors");

  const base = includeAll
    ? SCENARIO_TEMPLATE_LIBRARY
    : SCENARIO_TEMPLATE_LIBRARY.filter((t) => selected.has(t.category));

  return base.map((tpl) => {
    const isAssisted = assisted || tpl.assisted;
    return {
      ...tpl,
      assisted: isAssisted,
      countsAsUnassistedCompletion: !isAssisted,
      tags: isAssisted
        ? [...tpl.tags.filter((t) => t !== "unassisted"), "assisted"]
        : tpl.tags,
    };
  });
}

export function canCountAsUnassistedCompletion(
  scenario: ScenarioTemplate,
  runtimeFlags: { readonly usedGm?: boolean; readonly usedTeleport?: boolean; readonly usedInvulnerable?: boolean } = {},
): boolean {
  if (scenario.assisted) return false;
  if (runtimeFlags.usedGm || runtimeFlags.usedTeleport || runtimeFlags.usedInvulnerable) {
    return false;
  }
  return scenario.countsAsUnassistedCompletion;
}
