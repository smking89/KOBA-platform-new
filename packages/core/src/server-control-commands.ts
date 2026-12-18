/**
 * Every console command the Server controls page sends, in one place, so they can be checked on the beta
 * server in one go.
 *
 * Source: the RCE community-servers docs (rust-console-edition.gitbook.io/community-servers), pages
 * Commands > World > Resources / Events, Commands > Gameplay > Cook and smelt / Building, Commands > Utility >
 * Events, Commands > Server > Tools / Settings, Feature guides > Modifiers / Item management.
 *
 * `checked`:
 *  - "docs": the name, inputs and limits are on the docs page. The docs list names only, not a typed example,
 *    so the "name value" shape for settings is the usual Rust console shape, still to try on beta.
 *  - "unverified": not on the docs at all (env.time), or the docs entry looks wrong. Try these first on beta.
 *
 * Settings marked `afterRestart` carry the docs' 🌌 mark: the host's settings page may put them back after a
 * restart, which is why Server controls can re-apply everything on a timer and after a wipe.
 */

export type Checked = "docs" | "unverified";

export type ControlGroup = "rates" | "time" | "world" | "teams";

export interface ControlSetting {
  /** The console variable. */
  id: string;
  group: ControlGroup;
  label: string;
  hint?: string;
  kind: "scale" | "number" | "toggle";
  min: number;
  max: number;
  /** The game's default, sent by "Reset". */
  def: number;
  step?: number;
  unit?: string;
  checked: Checked;
  afterRestart?: boolean;
}

export const CONTROL_SETTINGS: readonly ControlSetting[] = [
  // Rates. Most are capped at 3 by the game.
  { id: "server.d11gatherscale", group: "rates", label: "Gather rate", hint: "Trees, ore and other nodes. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs", afterRestart: true },
  { id: "server.d11lootscale", group: "rates", label: "Loot rate", hint: "Crates, barrels and scientists.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs", afterRestart: true },
  { id: "craft.itemcookspeedmultiplier", group: "rates", label: "Smelt speed", hint: "How fast furnaces cook. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "craft.furnaceoutputmultiplier", group: "rates", label: "Smelt output", hint: "How much furnaces give back. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "craft.furnaceusagemultiplier", group: "rates", label: "Furnace fuel use", hint: "Low grade fuel furnaces burn. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "modifiers.charcoalratescale", group: "rates", label: "Charcoal", hint: "Charcoal from furnaces. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "modifiers.quarryprocessratescale", group: "rates", label: "Quarries", hint: "Ore, HQM and stone from quarries. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "modifiers.crudeoiloutputscale", group: "rates", label: "Crude oil", hint: "Pumpjacks and refineries. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "modifiers.lowgradeoutputscale", group: "rates", label: "Low grade fuel", hint: "From refineries. Max 3x.", kind: "scale", min: 0.1, max: 3, def: 1, step: 0.1, unit: "x", checked: "docs" },

  // Time of day.
  { id: "time.daylength", group: "time", label: "Day length", hint: "Real minutes of daylight.", kind: "number", min: 1, max: 1440, def: 50, unit: "min", checked: "docs" },
  { id: "time.nightlength", group: "time", label: "Night length", hint: "Real minutes of night.", kind: "number", min: 1, max: 1440, def: 10, unit: "min", checked: "docs" },
  { id: "time.timescale", group: "time", label: "Day speed", hint: "How fast the clock runs in the day. Higher is faster.", kind: "scale", min: 0.1, max: 10, def: 1, step: 0.1, unit: "x", checked: "docs" },
  { id: "env.progresstime", group: "time", label: "Clock runs", hint: "Off freezes the time of day.", kind: "toggle", min: 0, max: 1, def: 1, checked: "docs" },

  // World.
  { id: "server.radiation", group: "world", label: "Radiation", hint: "At monuments.", kind: "toggle", min: 0, max: 1, def: 1, checked: "docs" },
  { id: "server.events", group: "world", label: "World events", hint: "Cargo ship, Chinook and attack heli.", kind: "toggle", min: 0, max: 1, def: 1, checked: "docs" },
  { id: "bradley.enabled", group: "world", label: "Bradley", hint: "The tank at Launch Site.", kind: "toggle", min: 0, max: 1, def: 1, checked: "docs" },
  { id: "server.stability", group: "world", label: "Building stability", hint: "Off allows floating builds.", kind: "toggle", min: 0, max: 1, def: 1, checked: "docs" },
  { id: "decay.upkeep", group: "world", label: "Upkeep", hint: "Off: bases decay without needing upkeep.", kind: "toggle", min: 0, max: 1, def: 1, checked: "docs", afterRestart: true },
  { id: "decay.scale", group: "world", label: "Decay speed", hint: "0 stops decay.", kind: "scale", min: 0, max: 10, def: 1, step: 0.1, unit: "x", checked: "docs", afterRestart: true },
  { id: "server.max_sleeping_bags", group: "world", label: "Sleeping bags per player", kind: "number", min: 1, max: 100, def: 15, checked: "docs" },
  // Teams (Commands > Gameplay > Teams). Shown on the Moderation page.
  { id: "relationshipmanager.maxteamsize", group: "teams", label: "Most players in a team", kind: "number", min: 1, max: 32, def: 8, checked: "docs", afterRestart: true },
  { id: "relationshipmanager.limitbuildingauths", group: "teams", label: "Tool cupboard auths capped at team size", kind: "toggle", min: 0, max: 1, def: 0, checked: "docs", afterRestart: true },
  { id: "relationshipmanager.limitturretauths", group: "teams", label: "Turret auths capped at team size", kind: "toggle", min: 0, max: 1, def: 0, checked: "docs", afterRestart: true },
  { id: "relationshipmanager.limitteamlocks", group: "teams", label: "Code lock auths capped at team size", hint: "Also lets owners stop teammates using solo locks.", kind: "toggle", min: 0, max: 1, def: 0, checked: "docs", afterRestart: true },
  { id: "hackablelockedcrate.requiredhackseconds", group: "world", label: "Locked crate hack time", hint: "Real seconds.", kind: "number", min: 10, max: 3600, def: 900, unit: "s", checked: "docs", afterRestart: true },
];

export const settingCommand = (id: string, value: number) => `${id} ${value}`;

// ─── Per-item modifiers (Feature guides > Modifiers) ────────────────────────────────────────────────────

export const MODIFIER_TYPES = [
  { id: "gather", label: "Gather", hint: "From nodes and trees. Max 3x.", max: 3 },
  { id: "collection", label: "Pick up", hint: "Hemp, mushrooms, small stones. Max 3x.", max: 3 },
  { id: "loot", label: "Loot", hint: "From crates and barrels.", max: 10 },
  { id: "tool", label: "Per tool hit", hint: "For a tool, like the jackhammer.", max: 10 },
  { id: "cookspeed", label: "Cook speed", hint: "This item in a furnace.", max: 10 },
  { id: "cookamount", label: "Cook output", hint: "This item in a furnace.", max: 10 },
  { id: "craftspeed", label: "Craft speed", max: 10 },
  { id: "crafttime", label: "Craft time (seconds)", hint: "Replaces the craft time.", max: 3600 },
  { id: "workbenchlevel", label: "Workbench needed", hint: "0 to 3.", max: 3 },
] as const;
export type ModifierType = (typeof MODIFIER_TYPES)[number]["id"];

export const setModifierCommand = (item: string, type: ModifierType, value: number) => `modifiers.setmodifier "${item}" ${type} "${value}"`;
export const clearModifierCommand = (item: string, type: ModifierType) => `modifiers.clearmodifier "${item}" "${type}"`;

// ─── Item bans (Feature guides > Item management) ───────────────────────────────────────────────────────

export const BAN_OPTIONS = [
  { id: "NoCrafting", label: "No crafting" },
  { id: "NoResearch", label: "No research", hint: "Tech tree and research table." },
  { id: "NoItemSpawn", label: "Not in loot" },
  { id: "NoBlueprintSpawn", label: "No blueprints in loot" },
  { id: "All", label: "Everything" },
] as const;
export type BanOption = (typeof BAN_OPTIONS)[number]["id"];

export const banCommand = (item: string, options: readonly BanOption[]) => `banitem "${item}" "${options.join(" ")}"`;
/** Loot crates must respawn before an unban shows. */
export const unbanCommand = (item: string) => `unbanitem "${item}"`;

/** Ready-made tech tree locks: every item of that workbench tier. */
export const BAN_PRESETS = [
  { id: "Tier1", label: "Lock Tier 1 research" },
  { id: "Tier2", label: "Lock Tier 2 research" },
  { id: "Tier3", label: "Lock Tier 3 research" },
] as const;
export type BanPreset = (typeof BAN_PRESETS)[number]["id"];
export const enablePresetCommand = (p: BanPreset) => `enablebanitemcfg "${p}"`;
export const disablePresetCommand = (p: BanPreset) => `disablebanitemcfg "${p}"`;

// ─── Quick actions ──────────────────────────────────────────────────────────────────────────────────────

export interface QuickAction {
  id: string;
  label: string;
  hint?: string;
  icon: "sun" | "moon" | "clock" | "save" | "plane" | "ship" | "heli" | "info" | "pause" | "play";
  commands: string[];
  checked: Checked;
  /** Shown before it runs. */
  confirm?: string;
}

export const QUICK_ACTIONS: readonly QuickAction[] = [
  // env.time isn't on the docs; it's the same command Skip Night uses.
  { id: "morning", label: "Make it morning", icon: "sun", commands: ["env.time 8"], checked: "unverified" },
  { id: "noon", label: "Make it midday", icon: "sun", commands: ["env.time 12"], checked: "unverified" },
  { id: "night", label: "Make it night", icon: "moon", commands: ["env.time 22"], checked: "unverified" },
  { id: "addhour", label: "Skip 1 hour", icon: "clock", commands: ["env.addtime 1"], checked: "docs" },
  { id: "freeze", label: "Freeze the clock", icon: "pause", commands: ["env.progresstime 0"], checked: "docs" },
  { id: "unfreeze", label: "Start the clock", icon: "play", commands: ["env.progresstime 1"], checked: "docs" },
  { id: "save", label: "Save the world", icon: "save", commands: ["server.save"], checked: "docs" },
  { id: "heli", label: "Call the attack heli", icon: "heli", commands: ["heli.call"], checked: "docs", hint: "Only while world events are on." },
  { id: "supply", label: "Supply drop", icon: "plane", commands: ["supply.call"], checked: "docs" },
  { id: "chinook", label: "Chinook crate", icon: "heli", commands: ["events.triggerevent event_cargoheli"], checked: "docs" },
  { id: "cargo", label: "Spawn the cargo ship", icon: "ship", commands: ["cargoships.spawncargoship"], checked: "docs", hint: "One at a time." },
  { id: "cargoleave", label: "Send the cargo ship away", icon: "ship", commands: ["cargoships.startegressing"], checked: "docs" },
  { id: "serverinfo", label: "Server info", icon: "info", commands: ["global.serverinfo"], checked: "docs", hint: "Players, uptime and memory." },
];

/** Shown on the terrain card: these only take effect when the map is made, so they go in the boot commands. */
export const TERRAIN_BOOT_NOTE =
  "Terrain, biomes, rivers, roads and spawns are boot commands: the game reads them only when it makes a new map. Change them with the Terrain settings or Map builder, paste them into your host's Custom Boot Commands, and they show from the next wipe.";
