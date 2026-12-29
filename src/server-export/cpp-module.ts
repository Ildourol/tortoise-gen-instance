import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import type { J, Member, Path, Scene } from "../core/types.ts";
import { scriptSlug } from "./sql-forward.ts";

const utf8Encoder = new TextEncoder();

function escapeCppString(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    switch (ch) {
      case "\\":
        out += "\\\\";
        break;
      case '"':
        out += '\\"';
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\t":
        out += "\\t";
        break;
      case "\0": {
        const next = s[i + 1];
        if (next !== undefined && /^[0-9a-fA-F]$/.test(next)) {
          out += '\\x00""';
        } else {
          out += "\\x00";
        }
        break;
      }
      default: {
        const code = ch.charCodeAt(0);
        if (code < 0x20 || code === 0x7f) {
          const next = s[i + 1];
          const hex = `\\x${code.toString(16).padStart(2, "0")}`;
          out += next !== undefined && /^[0-9a-fA-F]$/.test(next) ? `${hex}""` : hex;
        } else {
          out += ch;
        }
        break;
      }
    }
  }
  out += '"';
  return out;
}

function readNum(obj: Readonly<Record<string, J>>, key: string, fallback: number): number {
  const v = obj[key];
  return typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : fallback;
}

function readStr(obj: Readonly<Record<string, J>>, key: string, fallback: string): string {
  const v = obj[key];
  return typeof v === "string" ? v : fallback;
}

function makeMember(relPath: string, content: string): Member {
  const bytes = utf8Encoder.encode(content);
  return {
    path: relPath as Path,
    bytes,
    sha256: sha256(bytes),
    byteCount: bytes.byteLength,
    role: "server-instance-module",
    logicalPath: null,
    pairId: null,
  };
}

function lookupNumericId(
  ids: ReadonlyMap<string, number>,
  namespace: string,
  rawId: string,
  fallback: number,
): number {
  const norm = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const exact = ids.get(`${namespace}/${rawId}`);
  if (exact !== undefined) return exact;
  const normalized = ids.get(`${namespace}/${norm}`);
  if (normalized !== undefined) return normalized;
  const prefixed = /^[a-z]/.test(norm) ? null : `id-${norm || "item"}`;
  if (prefixed !== null) {
    const found = ids.get(`${namespace}/${prefixed}`);
    if (found !== undefined) return found;
  }
  return fallback;
}

type EncounterSpec = {
  readonly id: string;
  readonly slug: string;
  readonly typeEnum: string;
  readonly name: string;
  readonly entry: number;
  readonly isBoss: boolean;
  readonly spellId1: number;
  readonly spellId2: number;
  readonly addEntry: number;
  readonly yellAggro: string;
  readonly yellPhase2: string;
  readonly yellPhase3: string;
  readonly yellDeath: string;
};

type ChestSpec = {
  readonly id: string;
  readonly slug: string;
  readonly entry: number;
};

export function generateCppModule(s: Scene): readonly Member[] {
  const bp = s.input.blueprint;
  const ids = s.allocation.ids;
  const slug = scriptSlug(bp.projectId, "inst");
  const guard = `HMD_INSTANCE_${slug.toUpperCase()}_H`;

  const mapRawId = readStr(bp.map, "id", bp.projectId);
  const mapId = lookupNumericId(ids, "map", mapRawId, 60001);

  const encSlugs = new Set<string>();
  const encounters: EncounterSpec[] = [];
  for (let i = 0; i < bp.encounters.length; i++) {
    const enc = bp.encounters[i]!;
    const encId = readStr(enc, "id", `boss-${i}`);
    const bSlug = scriptSlug(encId, `b${i}`);
    if (encSlugs.has(bSlug)) {
      throw new HmdError({
        exit: 2,
        code: "CPP_SLUG_COLLISION",
        stage: "cpp-module",
        message: `Duplicate encounter slug "${bSlug}" derived from "${encId}".`,
        path: `/encounters/${i}`,
        span: null,
        profile: null,
        expected: "unique encounter slug",
        observed: bSlug,
        retryable: false,
      });
    }
    encSlugs.add(bSlug);
    const entry = lookupNumericId(ids, "creature-template", encId, 61001 + i);
    const name = readStr(enc, "name", encId);
    const role = readStr(enc, "role", "boss").toLowerCase();
    const isBoss = role === "boss";

    encounters.push({
      id: encId,
      slug: bSlug,
      typeEnum: `TYPE_${bSlug.toUpperCase()}`,
      name,
      entry,
      isBoss,
      spellId1: readNum(enc, "spellId1", 1001),
      spellId2: readNum(enc, "spellId2", 1002),
      addEntry: readNum(enc, "addEntry", 0),
      yellAggro: readStr(enc, "yellAggro", `${name} engages!`),
      yellPhase2: readStr(enc, "yellPhase2", `${name} enters phase two!`),
      yellPhase3: readStr(enc, "yellPhase3", `${name} enters final phase!`),
      yellDeath: readStr(enc, "yellDeath", `${name} has been defeated.`),
    });
  }

  const chestSlugs = new Set<string>();
  const chests: ChestSpec[] = [];
  for (let i = 0; i < bp.chests.length; i++) {
    const ch = bp.chests[i]!;
    const chId = readStr(ch, "id", `chest-${i}`);
    const chSlug = scriptSlug(chId, `c${i}`);
    if (chestSlugs.has(chSlug)) {
      throw new HmdError({
        exit: 2,
        code: "CPP_SLUG_COLLISION",
        stage: "cpp-module",
        message: `Duplicate chest slug "${chSlug}" derived from "${chId}".`,
        path: `/chests/${i}`,
        span: null,
        profile: null,
        expected: "unique chest slug",
        observed: chSlug,
        retryable: false,
      });
    }
    chestSlugs.add(chSlug);
    chests.push({
      id: chId,
      slug: chSlug,
      entry: lookupNumericId(ids, "gameobject", chId, 62001 + i),
    });
  }

  const primaryChestEntry = chests.length > 0 ? chests[0]!.entry : 0;
  const bossEncounters = encounters.filter((e) => e.isBoss);

  // 1. CMakeLists.txt
  const cmake = [
    "cmake_minimum_required(VERSION 3.16)",
    `project(hmd_${slug}_module LANGUAGES CXX)`,
    "",
    "set(CMAKE_CXX_STANDARD 17)",
    "set(CMAKE_CXX_STANDARD_REQUIRED ON)",
    "set(CMAKE_CXX_EXTENSIONS OFF)",
    "",
    `add_library(hmd_${slug} STATIC`,
    `    boss_${slug}.cpp`,
    `    instance_${slug}.cpp`,
    "    module_entry.cpp",
    ")",
    "",
    `target_include_directories(hmd_${slug} PUBLIC \${CMAKE_CURRENT_SOURCE_DIR})`,
    `target_compile_definitions(hmd_${slug} PRIVATE HMD_MAP_ID=${mapId})`,
    "",
  ].join("\n");

  // 2. instance_<slug>.h
  const npcConstants = encounters
    .map(
      (b, i) =>
        `constexpr uint32 NPC_${b.slug.toUpperCase()} = ${b.entry}; // encounter ${i} (${b.isBoss ? "boss" : "trash"})`,
    )
    .join("\n");
  const chestConstants = chests
    .map((c, i) => `constexpr uint32 GO_CHEST_${c.slug.toUpperCase()} = ${c.entry}; // chest ${i}`)
    .join("\n");
  const dataTypeEntries = [
    ...encounters.map((b, i) => `    ${b.typeEnum} = ${i},`),
    `    TYPE_REWARD_CLAIMED = ${encounters.length},`,
    `    MAX_ENCOUNTER = ${encounters.length + 1},`,
  ].join("\n");
  const standaloneFactoryDecls = encounters
    .map((b) => `struct boss_${b.slug}_AI;\nboss_${b.slug}_AI* CreateAI_boss_${b.slug}(Creature* creature);`)
    .join("\n");
  const vmangosFactoryDecls = encounters
    .map((b) => `CreatureAI* GetAI_boss_${b.slug}(Creature* creature);`)
    .join("\n");

  const header = [
    `#ifndef ${guard}`,
    `#define ${guard}`,
    "",
    "#include <cstddef>",
    "#include <cstdint>",
    "#include <string>",
    "#include <vector>",
    "",
    "#ifdef HMD_WITH_VMANGOS_HEADERS",
    '#include "scriptPCH.h"',
    "#else",
    "class Creature;",
    "class GameObject;",
    "class Map;",
    "#endif",
    "",
    `namespace hmd_${slug} {`,
    "",
    "using uint32 = std::uint32_t;",
    "using uint64 = std::uint64_t;",
    "",
    `constexpr uint32 MAP_ID = ${mapId};`,
    `constexpr uint32 PERSISTENCE_REVISION = 1;`,
    `constexpr uint32 GO_REWARD_CHEST = ${primaryChestEntry};`,
    `constexpr uint32 GO_ARENA_GATE = 0;`,
    ...(chestConstants ? [chestConstants] : []),
    ...(npcConstants ? [npcConstants] : []),
    "",
    "enum EncounterState : uint32 {",
    "    ENC_IDLE = 0,",
    "    ENC_ACTIVE = 1,",
    "    ENC_DEFEATED = 2,",
    "};",
    "",
    "enum DataTypes : uint32 {",
    dataTypeEntries,
    "};",
    "",
    "struct InstancePersistence {",
    "    uint32 version = PERSISTENCE_REVISION;",
    "    uint32 mapId = MAP_ID;",
    "    uint32 encounterStates[MAX_ENCOUNTER] = {};",
    "    bool rewardClaimed = false;",
    "};",
    "",
    "static inline bool AtOrBelowBps(uint64 health, uint64 maxHealth, uint32 thresholdBps) {",
    "    if (maxHealth == 0) return false;",
    "    if (health >= maxHealth) return thresholdBps >= 10000;",
    "    if (maxHealth >= 10000) {",
    "        const uint64 q = maxHealth / 10000;",
    "        const uint64 r = maxHealth % 10000;",
    "        const uint64 rhs = q * thresholdBps + (r * thresholdBps) / 10000;",
    "        return health <= rhs;",
    "    }",
    "    return health * 10000 <= maxHealth * thresholdBps;",
    "}",
    "",
    `class instance_${slug}_impl {`,
    "public:",
    `    explicit instance_${slug}_impl(Map* map);`,
    "    void Initialize();",
    "    void OnCreatureCreate(Creature* creature);",
    "    void OnCreatureRemove(Creature* creature);",
    "    void OnObjectCreate(GameObject* go);",
    "    void OnObjectRemove(GameObject* go);",
    "    void SetData(uint32 type, uint32 data);",
    "    uint32 GetData(uint32 type) const;",
    "    uint64 GetData64(uint32 data) const;",
    "    bool AreAllBossesDefeated() const;",
    "    void ResetEncounter(uint32 type);",
    "    std::string Save() const;",
    "    void Load(const char* in);",
    "",
    "private:",
    "    void UpdateDoorAndChestStates();",
    "    Map* map_ = nullptr;",
    "    uint32 states_[MAX_ENCOUNTER] = {};",
    "    uint64 encounterGuids_[MAX_ENCOUNTER] = {};",
    "    uint64 gateGuid_ = 0;",
    "    std::vector<uint64> chestGuids_;",
    "    bool rewardClaimed_ = false;",
    "};",
    "",
    "#ifdef HMD_WITH_VMANGOS_HEADERS",
    `class instance_${slug}_vmangos : public InstanceData {`,
    "public:",
    `    explicit instance_${slug}_vmangos(Map* map) : InstanceData(map), impl_(map) {}`,
    "    void Initialize() override { impl_.Initialize(); }",
    "    void OnCreatureCreate(Creature* creature) override { impl_.OnCreatureCreate(creature); }",
    "    void OnCreatureRemove(Creature* creature) override { impl_.OnCreatureRemove(creature); }",
    "    void OnObjectCreate(GameObject* go) override { impl_.OnObjectCreate(go); }",
    "    void OnObjectRemove(GameObject* go) override { impl_.OnObjectRemove(go); }",
    "    void SetData(uint32 type, uint32 data) override { impl_.SetData(type, data); }",
    "    uint32 GetData(uint32 type) const override { return impl_.GetData(type); }",
    "    uint64 GetData64(uint32 data) const override { return impl_.GetData64(data); }",
    "    const char* Save() override { saveBuffer_ = impl_.Save(); return saveBuffer_.c_str(); }",
    "    void Load(const char* in) override { impl_.Load(in); }",
    `    instance_${slug}_impl* Impl() { return &impl_; }`,
    "",
    "private:",
    `    instance_${slug}_impl impl_;`,
    "    std::string saveBuffer_;",
    "};",
    "",
    `InstanceData* GetInstanceData_instance_${slug}(Map* map);`,
    ...(vmangosFactoryDecls ? [vmangosFactoryDecls] : []),
    "#else",
    "struct ScriptDescriptor {",
    "    const char* name;",
    "    const char* kind;",
    `    instance_${slug}_impl* (*createInstance)(Map*);`,
    "    void* (*createAI)(Creature*);",
    "};",
    "",
    "void RegisterScript(const ScriptDescriptor& descriptor);",
    "const std::vector<ScriptDescriptor>& GetRegisteredScripts();",
    `instance_${slug}_impl* CreateInstanceData_instance_${slug}(Map* map);`,
    ...(standaloneFactoryDecls ? [standaloneFactoryDecls] : []),
    "#endif",
    "",
    `} // namespace hmd_${slug}`,
    "",
    `#endif // ${guard}`,
    "",
  ].join("\n");

  // 3. instance_<slug>.cpp
  const allBossesCheckLines =
    bossEncounters.length > 0
      ? bossEncounters.map((b) => `    if (states_[${b.typeEnum}] != ENC_DEFEATED) return false;`)
      : ["    // No boss encounters configured for this instance."];

  const guidSwitchCases = encounters
    .map((b) => `        case ${b.typeEnum}: return encounterGuids_[${b.typeEnum}];`)
    .join("\n");

  const instanceCpp = [
    `#include "instance_${slug}.h"`,
    "",
    "#include <sstream>",
    "",
    `namespace hmd_${slug} {`,
    "",
    `instance_${slug}_impl::instance_${slug}_impl(Map* map) : map_(map) {`,
    "    Initialize();",
    "}",
    "",
    `void instance_${slug}_impl::Initialize() {`,
    "    for (uint32 i = 0; i < MAX_ENCOUNTER; ++i) {",
    "        states_[i] = ENC_IDLE;",
    "        encounterGuids_[i] = 0;",
    "    }",
    "    gateGuid_ = 0;",
    "    chestGuids_.clear();",
    "    rewardClaimed_ = false;",
    "}",
    "",
    `void instance_${slug}_impl::OnCreatureCreate(Creature* creature) {`,
    "    if (!creature) return;",
    "    // Bind encounter GUID by spawn entry when core adapter exposes GetEntry/GetGUID.",
    "    (void)creature;",
    "}",
    "",
    `void instance_${slug}_impl::OnCreatureRemove(Creature* creature) {`,
    "    if (!creature) return;",
    "    (void)creature;",
    "}",
    "",
    `void instance_${slug}_impl::OnObjectCreate(GameObject* go) {`,
    "    if (!go) return;",
    "    UpdateDoorAndChestStates();",
    "}",
    "",
    `void instance_${slug}_impl::OnObjectRemove(GameObject* go) {`,
    "    if (!go) return;",
    "    (void)go;",
    "}",
    "",
    `void instance_${slug}_impl::UpdateDoorAndChestStates() {`,
    "    // Arena gate: closed (GO_STATE_READY) while any boss is ENC_ACTIVE, open otherwise.",
    "    // Reward chests: locked until AreAllBossesDefeated() and !rewardClaimed_.",
    "    (void)gateGuid_;",
    "    (void)chestGuids_;",
    "}",
    "",
    `bool instance_${slug}_impl::AreAllBossesDefeated() const {`,
    ...allBossesCheckLines,
    "    return true;",
    "}",
    "",
    `void instance_${slug}_impl::ResetEncounter(uint32 type) {`,
    "    if (type >= TYPE_REWARD_CLAIMED) return;",
    "    if (states_[type] != ENC_DEFEATED) {",
    "        states_[type] = ENC_IDLE;",
    "    }",
    "    UpdateDoorAndChestStates();",
    "}",
    "",
    `void instance_${slug}_impl::SetData(uint32 type, uint32 data) {`,
    "    if (type >= MAX_ENCOUNTER) return;",
    "    if (type == TYPE_REWARD_CLAIMED) {",
    "        if (AreAllBossesDefeated() && data == 1) {",
    "            rewardClaimed_ = true;",
    "            states_[TYPE_REWARD_CLAIMED] = 1;",
    "        }",
    "    } else {",
    "        // Victory is terminal per encounter; duplicate death or stale evade cannot undo it.",
    "        if (states_[type] == ENC_DEFEATED) return;",
    "        states_[type] = data;",
    "    }",
    "    UpdateDoorAndChestStates();",
    "}",
    "",
    `uint32 instance_${slug}_impl::GetData(uint32 type) const {`,
    "    if (type >= MAX_ENCOUNTER) return 0;",
    "    return states_[type];",
    "}",
    "",
    `uint64 instance_${slug}_impl::GetData64(uint32 data) const {`,
    "    switch (data) {",
    ...(guidSwitchCases ? [guidSwitchCases] : []),
    "        default: return 0;",
    "    }",
    "}",
    "",
    `std::string instance_${slug}_impl::Save() const {`,
    "    std::ostringstream out;",
    `    out << PERSISTENCE_REVISION << ' ' << MAP_ID << ' ' << MAX_ENCOUNTER;`,
    "    for (uint32 i = 0; i < TYPE_REWARD_CLAIMED; ++i) {",
    "        out << ' ' << states_[i];",
    "    }",
    "    out << ' ' << (rewardClaimed_ ? 1 : 0);",
    "    return out.str();",
    "}",
    "",
    `void instance_${slug}_impl::Load(const char* in) {`,
    "    if (!in || !*in) return;",
    "    std::istringstream iss(in);",
    "    uint32 rev = 0, mapId = 0, count = 0;",
    "    if (!(iss >> rev >> mapId >> count)) return;",
    "    if (rev != PERSISTENCE_REVISION || mapId != MAP_ID || count != MAX_ENCOUNTER) return;",
    "    for (uint32 i = 0; i < TYPE_REWARD_CLAIMED; ++i) {",
    "        uint32 encState = ENC_IDLE;",
    "        if (!(iss >> encState)) return;",
    "        // Interrupted combat recovers to ENC_IDLE on load.",
    "        states_[i] = (encState == ENC_DEFEATED) ? ENC_DEFEATED : ENC_IDLE;",
    "    }",
    "    uint32 claimed = 0;",
    "    if (!(iss >> claimed)) return;",
    "    rewardClaimed_ = AreAllBossesDefeated() && (claimed == 1);",
    "    states_[TYPE_REWARD_CLAIMED] = rewardClaimed_ ? 1 : 0;",
    "    UpdateDoorAndChestStates();",
    "}",
    "",
    "#ifdef HMD_WITH_VMANGOS_HEADERS",
    `InstanceData* GetInstanceData_instance_${slug}(Map* map) {`,
    `    return new instance_${slug}_vmangos(map);`,
    "}",
    "#else",
    "static std::vector<ScriptDescriptor>& MutableRegistry() {",
    "    static std::vector<ScriptDescriptor> registry;",
    "    return registry;",
    "}",
    "",
    "void RegisterScript(const ScriptDescriptor& descriptor) {",
    "    MutableRegistry().push_back(descriptor);",
    "}",
    "",
    "const std::vector<ScriptDescriptor>& GetRegisteredScripts() {",
    "    return MutableRegistry();",
    "}",
    "",
    `instance_${slug}_impl* CreateInstanceData_instance_${slug}(Map* map) {`,
    `    return new instance_${slug}_impl(map);`,
    "}",
    "#endif",
    "",
    `} // namespace hmd_${slug}`,
    "",
  ].join("\n");

  // 4. boss_<slug>.cpp
  const bossUnits = encounters.map((b) => [
    `struct boss_${b.slug}_AI {`,
    "    Creature* self = nullptr;",
    `    instance_${slug}_impl* instance = nullptr;`,
    `    static constexpr uint32 ENCOUNTER_TYPE = ${b.typeEnum};`,
    `    static constexpr bool IS_BOSS = ${b.isBoss ? "true" : "false"};`,
    "    uint32 attempt = 0;",
    "    uint32 phase = 1;",
    "    uint64 combatClockMs = 0;",
    "    uint32 primarySpellTimerMs = 3000;",
    "    uint32 secondarySpellTimerMs = 8000;",
    "    uint32 summonTimerMs = 15000;",
    "    bool defeated = false;",
    "    bool yelledPhase2 = false;",
    "    bool yelledPhase3 = false;",
    "    std::vector<uint64> summonedAdds;",
    "",
    `    static constexpr uint32 PRIMARY_SPELL = ${b.spellId1};`,
    `    static constexpr uint32 SECONDARY_SPELL = ${b.spellId2};`,
    `    static constexpr uint32 ADD_ENTRY = ${b.addEntry};`,
    "    static constexpr uint32 PHASE2_THRESHOLD_BPS = 7000;",
    "    static constexpr uint32 PHASE3_THRESHOLD_BPS = 4000;",
    "    static constexpr uint32 PRIMARY_REPEAT_MS = 5000;",
    "    static constexpr uint32 SECONDARY_REPEAT_MS = 10000;",
    "    static constexpr uint32 SUMMON_REPEAT_MS = 20000;",
    "    static constexpr std::size_t MAX_SUMMONS = 4;",
    "",
    `    void Yell(const char* text) { (void)text; }`,
    "",
    "    void ResetTimers() {",
    "        combatClockMs = 0;",
    "        primarySpellTimerMs = 3000;",
    "        secondarySpellTimerMs = 8000;",
    "        summonTimerMs = 15000;",
    "    }",
    "",
    "    void DespawnAdds() {",
    "        summonedAdds.clear();",
    "    }",
    "",
    "    void EnterCombat() {",
    "        if (defeated) return;",
    "        ++attempt;",
    "        phase = 1;",
    "        yelledPhase2 = false;",
    "        yelledPhase3 = false;",
    "        ResetTimers();",
    "        if (instance) instance->SetData(ENCOUNTER_TYPE, ENC_ACTIVE);",
    `        Yell(${escapeCppString(b.yellAggro)});`,
    "    }",
    "",
    "    void CheckPhaseThresholds(uint64 health, uint64 maxHealth) {",
    "        if (maxHealth == 0) return;",
    "        if (phase < 2 && AtOrBelowBps(health, maxHealth, PHASE2_THRESHOLD_BPS)) {",
    "            phase = 2;",
    "            if (!yelledPhase2) {",
    "                yelledPhase2 = true;",
    `                Yell(${escapeCppString(b.yellPhase2)});`,
    "            }",
    "        }",
    "        if (phase < 3 && AtOrBelowBps(health, maxHealth, PHASE3_THRESHOLD_BPS)) {",
    "            phase = 3;",
    "            if (!yelledPhase3) {",
    "                yelledPhase3 = true;",
    `                Yell(${escapeCppString(b.yellPhase3)});`,
    "            }",
    "        }",
    "    }",
    "",
    "    void UpdateAI(uint32 diffMs, uint64 health, uint64 maxHealth) {",
    "        if (defeated) return;",
    "        combatClockMs += diffMs;",
    "        CheckPhaseThresholds(health, maxHealth);",
    "",
    "        if (primarySpellTimerMs <= diffMs) {",
    "            // Cast PRIMARY_SPELL and rearm coalescing missed periods.",
    "            primarySpellTimerMs = PRIMARY_REPEAT_MS;",
    "        } else {",
    "            primarySpellTimerMs -= diffMs;",
    "        }",
    "",
    "        if (phase >= 2) {",
    "            if (secondarySpellTimerMs <= diffMs) {",
    "                // Cast SECONDARY_SPELL.",
    "                secondarySpellTimerMs = SECONDARY_REPEAT_MS;",
    "            } else {",
    "                secondarySpellTimerMs -= diffMs;",
    "            }",
    "        }",
    "",
    "        if (ADD_ENTRY > 0 && phase >= 2 && summonedAdds.size() < MAX_SUMMONS) {",
    "            if (summonTimerMs <= diffMs) {",
    "                summonTimerMs = SUMMON_REPEAT_MS;",
    "            } else {",
    "                summonTimerMs -= diffMs;",
    "            }",
    "        }",
    "    }",
    "",
    "    void JustSummoned(uint64 addGuid) {",
    "        if (defeated) return;",
    "        if (summonedAdds.size() < MAX_SUMMONS) {",
    "            summonedAdds.push_back(addGuid);",
    "        }",
    "    }",
    "",
    "    void EnterEvadeMode() {",
    "        if (defeated) return;",
    "        DespawnAdds();",
    "        phase = 1;",
    "        ResetTimers();",
    "        if (instance) instance->ResetEncounter(ENCOUNTER_TYPE);",
    "    }",
    "",
    "    void JustDied() {",
    "        if (defeated) return;",
    "        defeated = true;",
    "        DespawnAdds();",
    `        Yell(${escapeCppString(b.yellDeath)});`,
    "        if (instance) instance->SetData(ENCOUNTER_TYPE, ENC_DEFEATED);",
    "    }",
    "};",
    "",
    "#ifdef HMD_WITH_VMANGOS_HEADERS",
    `class boss_${b.slug}_vmangos : public ScriptedAI {`,
    "public:",
    `    explicit boss_${b.slug}_vmangos(Creature* creature) : ScriptedAI(creature) {`,
    "        ai_.self = creature;",
    "    }",
    "    void Aggro(Unit*) override { ai_.EnterCombat(); }",
    "    void EnterEvadeMode() override { ai_.EnterEvadeMode(); ScriptedAI::EnterEvadeMode(); }",
    "    void JustDied(Unit*) override { ai_.JustDied(); }",
    "    void UpdateAI(const uint32 diff) override {",
    "        ai_.UpdateAI(diff, m_creature->GetHealth(), m_creature->GetMaxHealth());",
    "    }",
    `    boss_${b.slug}_AI ai_;`,
    "};",
    "",
    `CreatureAI* GetAI_boss_${b.slug}(Creature* creature) {`,
    `    auto* wrapper = new boss_${b.slug}_vmangos(creature);`,
    "    if (creature) {",
    `        if (auto* vm = dynamic_cast<instance_${slug}_vmangos*>(creature->GetInstanceData())) {`,
    "            wrapper->ai_.instance = vm->Impl();",
    "        }",
    "    }",
    "    return wrapper;",
    "}",
    "#else",
    `boss_${b.slug}_AI* CreateAI_boss_${b.slug}(Creature* creature) {`,
    `    auto* ai = new boss_${b.slug}_AI();`,
    "    ai->self = creature;",
    "    return ai;",
    "}",
    "#endif",
  ].join("\n"));

  const bossCpp = [
    `#include "instance_${slug}.h"`,
    "",
    `namespace hmd_${slug} {`,
    "",
    ...(bossUnits.length > 0
      ? bossUnits
      : ["// No encounters defined in blueprint; instance script only."]),
    "",
    `} // namespace hmd_${slug}`,
    "",
  ].join("\n");

  // 5. module_entry.cpp
  const vmangosRegisterBosses = encounters
    .map(
      (b) => [
        "    {",
        "        Script* s = new Script;",
        `        s->Name = "boss_${b.slug}";`,
        `        s->GetAI = &hmd_${slug}::GetAI_boss_${b.slug};`,
        "        s->RegisterSelf();",
        "    }",
      ].join("\n"),
    )
    .join("\n");

  const standaloneRegisterBosses = encounters
    .map(
      (b) =>
        `    hmd_${slug}::RegisterScript({ "boss_${b.slug}", "creature", nullptr, +[](Creature* c) -> void* { return hmd_${slug}::CreateAI_boss_${b.slug}(c); } });`,
    )
    .join("\n");

  const entryCpp = [
    `#include "instance_${slug}.h"`,
    "",
    `extern "C" void AddSC_hmd_${slug}() {`,
    "#ifdef HMD_WITH_VMANGOS_HEADERS",
    "    {",
    "        Script* s = new Script;",
    `        s->Name = "instance_${slug}";`,
    `        s->GetInstanceData = &hmd_${slug}::GetInstanceData_instance_${slug};`,
    "        s->RegisterSelf();",
    "    }",
    ...(vmangosRegisterBosses ? [vmangosRegisterBosses] : []),
    "#else",
    `    hmd_${slug}::RegisterScript({ "instance_${slug}", "instance", &hmd_${slug}::CreateInstanceData_instance_${slug}, nullptr });`,
    ...(standaloneRegisterBosses ? [standaloneRegisterBosses] : []),
    "#endif",
    "}",
    "",
  ].join("\n");

  const files: Member[] = [
    makeMember("server/module/CMakeLists.txt", cmake),
    makeMember(`server/module/boss_${slug}.cpp`, bossCpp),
    makeMember(`server/module/instance_${slug}.cpp`, instanceCpp),
    makeMember(`server/module/instance_${slug}.h`, header),
    makeMember("server/module/module_entry.cpp", entryCpp),
  ];

  return files;
}
