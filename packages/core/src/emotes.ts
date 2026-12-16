/**
 * Quick-chat "emotes" and the console commands KOBA's in-game features use.
 *
 * When a player sends a quick-chat message, the RCE console prints
 *   [CHAT LOCAL] Bob : d11_quick_chat_orders_slot_4
 * KOBA reads that line and runs whatever the owner tied to the message (home, a teleport point, a bind).
 *
 * The ids below and the line shape match the community rce.js library (ISC) and RCE Admin. The command
 * shapes (printpos, teleportpos, spawn, kill) come from RCE Admin. None of them could be checked from the cloud:
 * check every one on the beta server, and fix them here, in one place.
 */

export type ChatChannel = "LOCAL" | "SERVER" | "TEAM";
/** Which chat an emote must come from: any, or one channel. */
export type ChatRule = "any" | ChatChannel;
export const CHAT_RULES: { id: ChatRule; label: string }[] = [
  { id: "any", label: "Any chat" },
  { id: "LOCAL", label: "Local chat" },
  { id: "SERVER", label: "Server chat" },
  { id: "TEAM", label: "Team chat" },
];

export interface Emote {
  id: string;
  label: string;
  group: string;
}

const slots = (group: string, key: string, labels: string[]): Emote[] => labels.map((label, i) => ({ id: `d11_quick_chat_${key}_slot_${i}`, label, group }));
const phrase = (group: string, key: string, list: [string, string][]): Emote[] => list.map(([arg, label]) => ({ id: `d11_quick_chat_${key}_phrase_format ${arg}`, label, group }));

/** Every quick-chat message a player can send, grouped as the game's quick-chat wheel groups them. */
export const EMOTES: Emote[] = [
  ...slots("Combat", "combat", ["We're under attack!", "Retreat!", "Move out", "Don't shoot", "Be careful", "They're better armed", "Out of ammo", "I'm hurt"]),
  ...slots("Building", "building", ["We need to upgrade the walls", "We need beds", "I need building permission", "What's the door code?", "Can I have a key?", "We need a better door", "Our upkeep is running low", "Which chest is free-game?"]),
  ...phrase("Activities", "activities", [
    ["d11_Stone", "I'm going for Stone"],
    ["d11_Wood", "I'm going for Wood"],
    ["d11_Metal", "I'm going for Metal"],
    ["d11_Food", "I'm going for Food"],
    ["d11_Water", "I'm going for Water"],
    ["d11_Scrap", "I'm going for Scrap"],
    ["d11_Metal_Fragments", "I'm going for Metal Fragments"],
    ["d11_Medicine", "I'm going for Medicine"],
  ]),
  ...slots("Questions", "questions", ["Are you friendly?", "Can I build around here?", "Do you want to team up?", "Do you need anything?", "Could you help me?", "Want to trade?", "Who's there?", "Can I enter?"]),
  ...slots("Responses", "responses", ["Yes", "No", "OK", "Thank you", "No problem", "Hello", "Goodbye", "I'm sorry"]),
  ...slots("Orders", "orders", ["Follow me", "Go away", "Repair this", "Wait here", "Come in", "Let's go!", "Here, take this...", "Hurry up!"]),
  ...slots("Location", "location", ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"]),
  // Ids from koba's live kit strings file (d11, 2026-05-27).
  ...phrase("I need", "i_need", [
    ["scrap", "I need Scrap"],
    ["low_grade_fuel", "I need Low Grade Fuel"],
    ["food", "I need Food"],
    ["water", "I need Water"],
    ["wood", "I need Wood"],
    ["stones", "I need Stones"],
    ["metal_fragments", "I need Metal Fragments"],
    ["high_quality_metal", "I need High Quality Metal"],
  ]),
  ...phrase("I have", "i_have", [
    ["d11_Scrap", "I have Scrap"],
    ["d11_Low_Grade_Fuel", "I have Low Grade Fuel"],
    ["d11_Food", "I have Food"],
    ["d11_Water", "I have Water"],
    ["d11_Hunting_Bow", "I have Hunting Bow"],
    ["d11_Pickaxe", "I have Pickaxe"],
    ["d11_Hatchet", "I have Hatchet"],
    ["d11_High_Quality_Metal", "I have High Quality Metal"],
  ]),
];

/** Ids KOBA used before koba's kit strings file: saved settings are moved to the real ids. */
export const OLD_EMOTE_IDS: Record<string, string> = {
  "d11_quick_chat_i_need_phrase_format lowgradefuel": "d11_quick_chat_i_need_phrase_format low_grade_fuel",
  "d11_quick_chat_i_need_phrase_format d11_Food": "d11_quick_chat_i_need_phrase_format food",
  "d11_quick_chat_i_need_phrase_format metal.fragments": "d11_quick_chat_i_need_phrase_format metal_fragments",
  "d11_quick_chat_i_need_phrase_format metal.refined": "d11_quick_chat_i_need_phrase_format high_quality_metal",
  "d11_quick_chat_i_have_phrase_format scrap": "d11_quick_chat_i_have_phrase_format d11_Scrap",
  "d11_quick_chat_i_have_phrase_format lowgradefuel": "d11_quick_chat_i_have_phrase_format d11_Low_Grade_Fuel",
  "d11_quick_chat_i_have_phrase_format water": "d11_quick_chat_i_have_phrase_format d11_Water",
  "d11_quick_chat_i_have_phrase_format bow.hunting": "d11_quick_chat_i_have_phrase_format d11_Hunting_Bow",
  "d11_quick_chat_i_have_phrase_format pickaxe": "d11_quick_chat_i_have_phrase_format d11_Pickaxe",
  "d11_quick_chat_i_have_phrase_format hatchet": "d11_quick_chat_i_have_phrase_format d11_Hatchet",
  "d11_quick_chat_i_have_phrase_format metal.refined": "d11_quick_chat_i_have_phrase_format d11_High_Quality_Metal",
};

const BY_ID = new Map(EMOTES.map((e) => [e.id, e]));
export const isEmote = (id: string) => BY_ID.has(id);
export const emoteLabel = (id: string) => BY_ID.get(id)?.label ?? id;
export const isChatRule = (v: string): v is ChatRule => CHAT_RULES.some((c) => c.id === v);

export interface QuickChat {
  channel: ChatChannel;
  player: string;
  emote: string;
}

const QUICK_CHAT = /^\[CHAT (TEAM|SERVER|LOCAL)\]\s+(.+?)\s+:\s+(d11_quick_chat_\S+(?: \S+)?)\s*$/;

/** "[CHAT LOCAL] Bob : d11_quick_chat_orders_slot_4" → { LOCAL, Bob, id }. Typed chat (not quick chat) is ignored. */
export function parseQuickChat(raw: string): QuickChat | null {
  const line = raw.replaceAll("\u0000", "").trim();
  if (line.length > 240) return null;
  const m = QUICK_CHAT.exec(line);
  if (!m) return null;
  const emote = m[3]!.trim();
  if (!isEmote(emote)) return null;
  return { channel: m[1] as ChatChannel, player: m[2]!.trim(), emote };
}

export const chatMatches = (rule: string, channel: ChatChannel) => rule === "any" || rule === channel;

// ─── Console commands ──────────────────────────────────────────────────────────────────────────────────

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const clean = (s: string) => `"${s.replace(/["\\\r\n]/g, "")}"`;
const n = (v: number) => String(Math.round(v * 100) / 100);

/** printpos "Bob" → the console answers with Bob's position, e.g. "(1023.51, 14.20, -332.07)". */
/**
 * Asks where a player stands. koba found server.printpos on RCE; plain printpos is the fallback.
 * Both unverified through G-Portal / Nitrado WebRCON until tested on the beta server.
 */
export const PRINTPOS_VERBS = ["server.printpos", "printpos"] as const;
export const printPosCommand = (player: string, verb: string = PRINTPOS_VERBS[0]) => `${verb} ${clean(player)}`;

/** Reads the first "(x, y, z)" in a console reply. */
export function parsePrintPos(text: string): Vec3 | null {
  // "X=100 Y=20 Z=100" or "x: 100, y: 20, z: 100"
  const named = /\bx\s*[=:]\s*(-?\d+(?:\.\d+)?)[\s,]+y\s*[=:]\s*(-?\d+(?:\.\d+)?)[\s,]+z\s*[=:]\s*(-?\d+(?:\.\d+)?)/i.exec(text);
  if (named) {
    const [x, y, z] = [Number(named[1]), Number(named[2]), Number(named[3])];
    if ([x, y, z].every(Number.isFinite)) return { x, y, z };
  }
  const m = /\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/.exec(text);
  if (!m) return null;
  const [x, y, z] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return [x, y, z].every(Number.isFinite) ? { x, y, z } : null;
}

/** teleportpos "x,y,z" "Bob" */
export const teleportCommand = (player: string, p: Vec3) => `teleportpos "${n(p.x)},${n(p.y)},${n(p.z)}" ${clean(player)}`;

/** Kills a player so they respawn (used before some teleports). Unverified on RCE: check on the beta server. */
export const killPlayerCommand = (player: string) => `global.killplayer ${clean(player)}`;

/** spawn minicopter.entity 10,20,30 */
export function spawnCommand(entity: string, p: Vec3): string {
  if (!/^[a-z0-9._/-]{1,120}$/i.test(entity)) throw new Error(`Invalid entity: ${entity}`);
  return `spawn ${entity} ${n(p.x)},${n(p.y)},${n(p.z)}`;
}

export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const flatDistance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Things a bind can spawn next to the player, by their console spawn name. Unverified on RCE: names that
 * don't spawn on the beta server get fixed here. Owners can also type any other spawn name.
 */
export const SPAWNABLES: { id: string; label: string; group: string }[] = [
  { id: "minicopter.entity", label: "Minicopter", group: "Vehicles" },
  { id: "scraptransporthelicopter", label: "Scrap heli", group: "Vehicles" },
  { id: "attackhelicopter.entity", label: "Attack heli", group: "Vehicles" },
  { id: "rowboat", label: "Rowboat", group: "Vehicles" },
  { id: "rhib", label: "RHIB", group: "Vehicles" },
  { id: "snowmobile", label: "Snowmobile", group: "Vehicles" },
  { id: "motorbike", label: "Motorbike", group: "Vehicles" },
  { id: "2module_car_spawned.entity", label: "Car (2 modules)", group: "Vehicles" },
  { id: "3module_car_spawned.entity", label: "Car (3 modules)", group: "Vehicles" },
  { id: "4module_car_spawned.entity", label: "Car (4 modules)", group: "Vehicles" },
  { id: "testridablehorse", label: "Horse", group: "Vehicles" },
  { id: "bear", label: "Bear", group: "Animals" },
  { id: "polarbear", label: "Polar bear", group: "Animals" },
  { id: "wolf", label: "Wolf", group: "Animals" },
  { id: "boar", label: "Boar", group: "Animals" },
  { id: "stag", label: "Deer", group: "Animals" },
  { id: "chicken", label: "Chicken", group: "Animals" },
  { id: "crate_normal", label: "Military crate", group: "Loot" },
  { id: "crate_elite", label: "Elite crate", group: "Loot" },
  { id: "codelockedhackablecrate", label: "Locked crate", group: "Loot" },
  { id: "supply_drop", label: "Supply drop", group: "Loot" },
  { id: "recycler_static", label: "Recycler", group: "Deployables" },
  { id: "sam_site_turret_deployed", label: "SAM site", group: "Deployables" },
  { id: "workbench3.deployed", label: "Workbench level 3", group: "Deployables" },
  { id: "researchtable_deployed", label: "Research table", group: "Deployables" },
];
