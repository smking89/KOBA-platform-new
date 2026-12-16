
/**
* Killfeed lines and templates. No database here, so the dashboard's live preview can use it.
 *
 * Killfeed: reads kills from the game server console, keeps kill and death totals, moves money
 * for kills if the owner turned that on, and writes the message from the owner's template.
 *
 * Console line shapes are taken from the old KOBAbot, which read them from live servers. They
 * still need a check against a live Rust Console Edition server before launch.
 */

import { CONSOLE_ITEMS, getItem } from "./items";

// ---------- reading console lines ----------

export interface KillLine {
  killer: string;
  victim: string;
  weapon: string | null;
  /** Meters, when the line says where it happened and we know where the killer was. */
  distance: number | null;
  /** An NPC or animal on either side. */
  pve: boolean;
  /** Where it happened, in world meters (x east, z north), when the line says. */
  pos?: { x: number; z: number } | null;
  /** What each side is. Only "player" sides get stats, XP, money and bounties. */
  killerKind?: KillerKind;
  victimKind?: KillerKind;
  /** The weapon exactly as the console wrote it ("rifle.ak", "ak47u.entity"), kept for analytics. */
  weaponRaw?: string | null;
  /** True when the weapon was found in the item catalogue; false = shown tidied but not recognised. */
  weaponKnown?: boolean;
  /** The console line it came from. */
  raw?: string;
}

export type KillerKind = "player" | "npc" | "entity" | "natural";

/** "at (120.4, 3.0, -890.2)" → x 120.4, z -890.2 (y is height). */
export function parsePosition(line: string): { x: number; z: number } | null {
  const m = /\bat\s*\(?\s*(-?\d{1,5}(?:\.\d+)?)\s*,\s*(-?\d{1,5}(?:\.\d+)?)\s*,\s*(-?\d{1,5}(?:\.\d+)?)\s*\)?/i.exec(line);
  if (!m) return null;
  const x = Number(m[1]);
  const z = Number(m[3]);
  return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null;
}

export const NPC_PATTERN = /\b(scientist|scarecrow|murderer|tunnel dweller|bear|polar bear|wolf|boar|stag|chicken|shark|crocodile|tiger|panther|snake|helicopter|patrol|bradley|tank|npc|bot)\b/i;

/** "Bob [76561198…]", "Bob[1234]", "Bob [2535…xuid]": the id in brackets after a name. */
const ID_SUFFIX = /^(.+?)\s*\[[^\][]{1,40}\]$/;

/**
 * RCE's console names whatever isn't a player by its game id: scientists as a bare number
 * ("Bob was killed by 1449205855"), traps, turrets, walls and vehicles by their prefab
 * ("autoturret_deployed (entity)"), and natural deaths by a word ("fall!", "thirst").
 * This table turns the ones we know into readable names; others are tidied by sideName().
 */
const SIDES: Record<string, [string, KillerKind]> = {
  thirst: ["Thirst", "natural"], hunger: ["Hunger", "natural"], cold: ["Cold", "natural"], heat: ["Heat", "natural"],
  bleeding: ["Bleeding", "natural"], fall: ["Fall", "natural"], "fall!": ["Fall", "natural"], drowned: ["Drowned", "natural"],
  radiation: ["Radiation", "natural"], poison: ["Poison", "natural"], suicide: ["Suicide", "natural"], "pee pee 9000": ["Pee Pee 9000", "natural"],
  bear: ["Bear", "npc"], polarbear: ["Polar Bear", "npc"], boar: ["Boar", "npc"], wolf: ["Wolf", "npc"], stag: ["Stag", "npc"], chicken: ["Chicken", "npc"],
  shark: ["Shark", "npc"], simpleshark: ["Shark", "npc"], crocodile: ["Crocodile", "npc"], tiger: ["Tiger", "npc"], panther: ["Panther", "npc"], snake: ["Snake", "npc"],
  scarecrow: ["Scarecrow", "npc"], murderer: ["Murderer", "npc"], bradleyapc: ["Bradley APC", "npc"], patrolhelicopter: ["Patrol Helicopter", "npc"],
  "ch47scientists.entity": ["Chinook Scientist", "npc"],
  "guntrap.deployed": ["Shotgun Trap", "entity"], autoturret_deployed: ["Auto Turret", "entity"], "flameturret.deployed": ["Flame Turret", "entity"],
  flameturret_fireball: ["Flame Turret", "entity"], "teslacoil.deployed": ["Tesla Coil", "entity"], landmine: ["Landmine", "entity"], beartrap: ["Bear Trap", "entity"],
  "spikes.floor": ["Floor Spikes", "entity"], "lock.code": ["Code Lock", "entity"], campfire: ["Campfire", "entity"],
  "barricade.wood": ["Wooden Barricade", "entity"], "barricade.woodwire": ["Wooden Barricade", "entity"], "barricade.metal": ["Metal Barricade", "entity"],
  "wall.external.high": ["High External Wooden Wall", "entity"], "wall.external.high.wood": ["High External Wooden Wall", "entity"],
  "wall.external.high.stone": ["High External Stone Wall", "entity"], "wall.external.high.ice": ["High External Ice Wall", "entity"],
  "wall.external.high.adobe": ["High External Adobe Wall", "entity"], icewall: ["Ice Wall", "entity"], graveyardfence: ["Graveyard Fence", "entity"],
  "gates.external.high.wood": ["High External Wooden Gate", "entity"], "gates.external.high.stone": ["High External Stone Gate", "entity"],
  "gates.external.high.adobe": ["High External Adobe Gate", "entity"],
  "sentry.bandit.static": ["Bandit Sentry", "entity"], "sentry.scientist.static": ["Scientist Sentry", "entity"],
  sam_site_turret_deployed: ["SAM Site", "entity"], sam_static: ["SAM Site", "entity"],
  oilfireballsmall: ["Oil Fire", "entity"], napalm: ["Napalm", "entity"], fireball: ["Fireball", "entity"], fireball_small: ["Fireball", "entity"],
  cargoshipdynamic1: ["Cargo Ship", "entity"], cargoshipdynamic2: ["Cargo Ship", "entity"], rowboat: ["Rowboat", "entity"], rhib: ["RHIB", "entity"],
  hotairballoon: ["Hot Air Balloon", "entity"], "minicopter.entity": ["Minicopter", "entity"], "attackhelicopter.entity": ["Attack Helicopter", "entity"],
  scraptransporthelicopter: ["Scrap Transport Helicopter", "entity"], "submarinesolo.entity": ["Submarine", "entity"], "submarineduo.entity": ["Submarine", "entity"],
  rocket_crane_lift_trigger: ["Crane Lift", "entity"],
};

const titleCase = (v: string) => v.replace(/\b\w/g, (c) => c.toUpperCase());

/** A console name → the name to show and what it is. "1449205855" → Scientist; "autoturret_deployed (entity)" → Auto Turret. */
export function sideName(raw: string): { name: string; kind: KillerKind } {
  const name = cleanName(raw);
  const lower = name.toLowerCase();
  // "bear (bear)", "autoturret_deployed (entity)" → the part before the brackets.
  const bare = lower.replace(/\s*\((?:entity|[a-z0-9_. -]+)\)$/, "").trim();
  const hit = SIDES[lower] ?? SIDES[bare];
  if (hit) return { name: hit[0], kind: hit[1] };
  if (/^\d{3,}$/.test(name)) return { name: "Scientist", kind: "npc" };
  if (/\(entity\)$/i.test(name)) {
    const pretty = titleCase(bare.replace(/(\.entity|\.deployed|_deployed|\.static)$/g, "").replace(/[._-]+/g, " ").trim());
    return { name: pretty || "Something", kind: NPC_PATTERN.test(pretty) ? "npc" : "entity" };
  }
  // Exact NPC names only: a gamertag like "WolfGang" or "xBotx" is still a player.
  return { name, kind: /^(scientist|scarecrow|murderer|tunnel dweller|bear|polar bear|wolf|boar|stag|chicken|shark|bradley|patrol helicopter)$/i.test(name) ? "npc" : "player" };
}

/** "Bob[7656...]" → "Bob". Trims quotes and squeezes spaces. */
export function cleanName(raw: string): string {
  const s = raw.trim().replace(/^["']|["']$/g, "").replace(/\s+/g, " ");
  return (ID_SUFFIX.exec(s)?.[1] ?? s).trim();
}

/** World-model and prefab names RCE may print instead of the item shortname. */
const WEAPON_ALIASES: Record<string, string> = {
  ak47u: "rifle.ak", ak: "rifle.ak", assaultrifle: "rifle.ak", lr300: "rifle.lr300", m39: "rifle.m39", l96: "rifle.l96",
  bolt_rifle: "rifle.bolt", boltrifle: "rifle.bolt", semi_auto_rifle: "rifle.semiauto", semiautorifle: "rifle.semiauto", sar: "rifle.semiauto",
  thompson: "smg.thompson", mp5: "smg.mp5", mp5a4: "smg.mp5", smg: "smg.2", customsmg: "smg.2", m249: "lmg.m249",
  python: "pistol.python", revolver: "pistol.revolver", m92: "pistol.m92", semi_auto_pistol: "pistol.semiauto", semiautopistol: "pistol.semiauto",
  nailgun: "pistol.nailgun", eoka: "pistol.eoka", spas12: "shotgun.spas12", double_barrel: "shotgun.double", doublebarrel: "shotgun.double",
  waterpipe: "shotgun.waterpipe", pump_shotgun: "shotgun.pump", pumpshotgun: "shotgun.pump", bow_hunting: "bow.hunting", huntingbow: "bow.hunting",
  compound_bow: "bow.compound", compoundbow: "bow.compound", crossbow: "crossbow", rocket_launcher: "rocket.launcher", rocketlauncher: "rocket.launcher",
  f1: "grenade.f1", "grenade.f1": "grenade.f1", beancan: "grenade.beancan", "grenade.beancan": "grenade.beancan", c4: "explosive.timed",
  "explosive.timed": "explosive.timed", satchel: "explosive.satchel", "explosive.satchel": "explosive.satchel",
  rocket_basic: "ammo.rocket.basic", rocket_hv: "ammo.rocket.hv", rocket_fire: "ammo.rocket.fire",
  knife_bone: "knife.bone", bone_knife: "knife.bone", combat_knife: "knife.combat", machete: "machete", salvaged_sword: "salvaged.sword",
  stone_spear: "spear.stone", spear_stone: "spear.stone", wooden_spear: "spear.wooden", spear_wooden: "spear.wooden", rock: "rock", torch: "torch",
  hatchet: "hatchet", stonehatchet: "stonehatchet", pickaxe: "pickaxe", stone_pickaxe: "stone.pickaxe", mace: "mace", longsword: "longsword",
  flamethrower: "flamethrower", military_flamethrower: "military flamethrower", multiple_grenade_launcher: "multiplegrenadelauncher", mgl: "multiplegrenadelauncher",
};

const byName = new Map<string, string>();
for (const i of CONSOLE_ITEMS) {
  byName.set(i.name.toLowerCase(), i.shortname);
  byName.set(i.name.toLowerCase().replace(/[^a-z0-9]/g, ""), i.shortname);
}

/**
 * A weapon id from the console → its name from the RCE item catalogue: "rifle.ak" → Assault Rifle,
 * "ak47u.entity" → Assault Rifle, "AssaultRifle" → Assault Rifle. Unknown ones are tidied, and marked unknown.
 */
export function resolveWeapon(raw: string | undefined | null): { name: string; known: boolean } | null {
  const v = (raw ?? "").trim().replace(/^["']|["']$/g, "");
  if (!v) return null;
  const base = v
    .toLowerCase()
    .replace(/\s*\((?:entity|[a-z0-9_. -]+)\)$/, "")
    .replace(/(\.entity|\.deployed|\.weapon|_deployed|\.prefab)+$/g, "")
    .trim();
  const short = getItem(base) ? base : (WEAPON_ALIASES[base] ?? WEAPON_ALIASES[base.replace(/[^a-z0-9_.]/g, "")] ?? byName.get(base) ?? byName.get(base.replace(/[^a-z0-9]/g, "")));
  const item = short ? getItem(short) : undefined;
  if (item) return { name: item.name, known: true };
  return { name: prettyWeapon(v) ?? v, known: false };
}

/** "some_thing.entity" or "SomeThing" → "Some Thing": a readable guess for weapons not in the catalogue. */
export function prettyWeapon(raw: string | undefined): string | null {
  const v = (raw ?? "").trim().replace(/\s*\(entity\)$/i, "").replace(/(\.entity|\.deployed|_deployed)$/i, "");
  if (!v) return null;
  return v
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[._]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

const KILL_PATTERNS = [
  // "[Kill] Bob [123] killed Alice [456] with rifle.ak from 85m" (bracket ids are stripped by cleanName)
  { re: /^\[kill\]\s*(?<killer>.+?)\s+killed\s+(?<victim>.+?)(?:\s+with\s+(?<weapon>.+?))?(?:\s+from\s+(?<dist>\d+(?:\.\d+)?)\s*m)?(?:\s+at\s+\(?-?\d.*)?$/i },
  // victim first: "Alice was killed by Bob using AssaultRifle at (1, 2, 3)"
  { re: /^(?<victim>.+?)\s+was killed by\s+(?<killer>.+?)(?:\s+using\s+(?<weapon>[^()[\]]+?))?(?:\s+from\s+(?<dist>\d+(?:\.\d+)?)\s*m)?(?:\s+at\s+\(?-?\d.*)?$/i },
  // killer first: "Bob killed Alice with AssaultRifle"
  { re: /^(?<killer>.+?)\s+killed\s+(?<victim>.+?)(?:\s+with\s+(?<weapon>[^()[\]]+?))?(?:\s+from\s+(?<dist>\d+(?:\.\d+)?)\s*m)?(?:\s+at\s+\(?-?\d.*)?$/i },
];

/** "[Death] Bob [123] died (Fall)" → a death with no killer: the cause is the killer, as a natural death. */
const DEATH = /^\[death\]\s*(?<victim>.+?)\s+died\s*(?:\((?<cause>[^)]*)\))?\s*$/i;

/** One console line → a kill, or null if the line isn't a kill. Downed lines are never kills. */
export function parseKillLine(raw: string): KillLine | null {
  const line = raw.replaceAll("\u0000", "").trim();
  if (!line || line.length > 300) return null;
  if (/^\[downed\]/i.test(line) || /\bwas downed by\b/i.test(line)) return null;
  const death = DEATH.exec(line)?.groups;
  if (death) {
    const v = sideName(death.victim ?? "");
    if (!v.name || v.name.length > 64) return null;
    const cause = sideName(death.cause?.trim() || "Unknown");
    const kind: KillerKind = cause.kind === "player" ? "natural" : cause.kind;
    return { killer: cause.name, victim: v.name, weapon: null, distance: null, pve: true, pos: parsePosition(line), killerKind: kind, victimKind: v.kind, weaponRaw: null, weaponKnown: false, raw: line };
  }
  for (const { re } of KILL_PATTERNS) {
    const g = re.exec(line)?.groups;
    if (!g) continue;
    const k = sideName(g.killer ?? "");
    const v = sideName(g.victim ?? "");
    if (!k.name || !v.name || k.name.length > 64 || v.name.length > 64) return null;
    const dist = g.dist ? Math.round(Number(g.dist)) : null;
    const w = resolveWeapon(g.weapon);
    return {
      killer: k.name,
      victim: v.name,
      weapon: w?.name ?? null,
      weaponRaw: g.weapon?.trim() || null,
      weaponKnown: w?.known ?? false,
      raw: line,
      distance: Number.isFinite(dist) ? dist : null,
      pve: k.kind !== "player" || v.kind !== "player",
      pos: parsePosition(line),
      killerKind: k.kind,
      victimKind: v.kind,
    };
  }
  return null;
}

// ---------- placeholders ----------

export interface Placeholder {
  key: string;
  group: "Names" | "Totals" | "Streaks" | "PvP" | "PvE" | "Money" | "KOBA" | "Clans" | "Rivals and bounties" | "Server";
  hint: string;
  /** Shown in the editor preview. */
  sample: string;
  /** Helios has the same placeholder, so templates copied from Helios keep working. */
  helios?: boolean;
}

const both = (key: string, group: Placeholder["group"], hint: string, killer: string, victim: string, helios = false): Placeholder[] => [
  { key: `Killer${key}`, group, hint: `Killer's ${hint}`, sample: killer, helios },
  { key: `Victim${key}`, group, hint: `Victim's ${hint}`, sample: victim, helios },
];

export const PLACEHOLDERS: Placeholder[] = [
  ...both("PlayerName", "Names", "gamertag", "Kova_US", "xRaidBoss", true),
  ...both("Kills", "Totals", "total kills", "1842", "211", true),
  ...both("Deaths", "Totals", "total deaths", "949", "340", true),
  ...both("KD", "Totals", "K/D, 2 decimals", "1.94", "0.62", true),
  ...both("CurrentStreak", "Streaks", "kills since their last death", "7", "0", true),
  ...both("BestStreak", "Streaks", "best streak ever", "23", "5", true),
  ...both("Streak", "Streaks", "current streak (same as CurrentStreak)", "7", "0", true),
  ...both("PvPKills", "PvP", "player kills", "1530", "190", true),
  ...both("PvPDeaths", "PvP", "deaths to players", "801", "322", true),
  ...both("PvPKD", "PvP", "PvP K/D", "1.91", "0.59", true),
  ...both("PvEKills", "PvE", "NPC and animal kills", "312", "21", true),
  ...both("PvEDeaths", "PvE", "deaths to NPCs and animals", "148", "18", true),
  ...both("PvEKD", "PvE", "PvE K/D", "2.11", "1.17", true),
  ...both("Wallet", "Money", "balance after the kill", "12,450", "3,020", true),
  { key: "Currency", group: "Money", hint: "Currency name used for the killfeed", sample: "Scrap", helios: true },
  { key: "Stolen", group: "Money", hint: "Amount the killer took from the victim", sample: "150", helios: true },
  { key: "Distance", group: "Money", hint: "Meters between them, or Mystery Box", sample: "84m", helios: true },
  { key: "Weapon", group: "Names", hint: "Weapon used, when the server says", sample: "Assault Rifle" },
  ...both("Wallet:Scrap", "Money", "balance in one currency (put your currency name after the colon)", "12,450", "3,020"),
  ...both("KobaScore", "KOBA", "KOBA Score", "1,512", "880"),
  ...both("XP", "KOBA", "XP", "28,614", "9,120"),
  ...both("Level", "KOBA", "level", "37", "14"),
  ...both("Prestige", "KOBA", "prestige", "2", "0"),
  ...both("BattlePassTier", "KOBA", "battle pass tier", "18", "6"),
  ...both("Badge", "KOBA", "rank badge name", "Diamond III", "Bronze I"),
  ...both("ClanName", "Clans", "clan name", "Night Raiders", "Solo Squad"),
  ...both("ClanTag", "Clans", "clan tag", "NR", "SOLO"),
  ...both("ClanRank", "Clans", "rank in their clan", "Officer", "Member"),
  { key: "KillerRivalOf", group: "Rivals and bounties", hint: "Who the killer is rivals with, if the victim is their rival", sample: "xRaidBoss" },
  { key: "RivalryScore", group: "Rivals and bounties", hint: "Rivalry score, killer vs victim", sample: "4–2" },
  { key: "Bounty", group: "Rivals and bounties", hint: "Bounty on the victim", sample: "500 Scrap" },
  { key: "BountyClaimed", group: "Rivals and bounties", hint: "Bounty the killer just claimed", sample: "500 Scrap" },
  { key: "ServerName", group: "Server", hint: "Game server name", sample: "KOBA 2x Main" },
  { key: "WipeDay", group: "Server", hint: "Days since the last wipe", sample: "3" },
  { key: "Time", group: "Server", hint: "Time of the kill (UTC, 24 hour)", sample: "21:47" },
];

/** Conditions for {if:Name}...{/if} (and {if:!Name} for the opposite). */
export const CONDITIONS: { key: string; hint: string }[] = [
  { key: "PvE", hint: "An NPC or animal was involved" },
  { key: "Distance", hint: "The distance is known" },
  { key: "Stolen", hint: "Money was taken" },
  { key: "Streak", hint: "The killer is on 3 or more kills in a row" },
  { key: "Weapon", hint: "The weapon is known" },
  { key: "Clan", hint: "The killer is in a clan" },
  { key: "VictimClan", hint: "The victim is in a clan" },
  { key: "Rival", hint: "The victim is the killer's rival" },
  { key: "Bounty", hint: "The killer claimed a bounty" },
];

export const DEFAULT_PVP_TEMPLATE = "**{KillerPlayerName}** killed **{VictimPlayerName}**{if:Weapon} with {Weapon}{/if}{if:Distance} from {Distance}{/if}{if:Streak} · {KillerCurrentStreak} in a row{/if}";
export const DEFAULT_PVE_TEMPLATE = "**{KillerPlayerName}** killed **{VictimPlayerName}**{if:Weapon} with {Weapon}{/if}";

// ---------- template engine ----------

export interface KillContext {
  values: Record<string, string>;
  /** Wallet balances by lower-case currency name, for {KillerWallet:Scrap}. */
  killerWallets: Record<string, string>;
  victimWallets: Record<string, string>;
  flags: Record<string, boolean>;
}

/** Splits on | outside {braces}, so a template can hold variants. */
export function splitVariants(template: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of template) {
    if (ch === "{") depth++;
    if (ch === "}") depth = Math.max(0, depth - 1);
    if (ch === "|" && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((v) => v.trim()).filter(Boolean);
}

/** Names come from players: keep them from breaking Discord formatting or pinging anyone. */
export function safeText(s: string): string {
  return s.replace(/[\\*_~`|>#[\]()]/g, (c) => `\\${c}`).replace(/@/g, "@​");
}

const MAX_OUT = 1000;

/**
 * Fills a template. Unknown placeholders stay as typed, so a mistake shows in the preview.
 * `pick` chooses a variant (random in the bot, first in tests).
 */
export function renderKillTemplate(template: string, ctx: KillContext, pick: (n: number) => number = (n) => Math.floor(Math.random() * n)): string {
  const variants = splitVariants(template.slice(0, 2000));
  if (variants.length === 0) return "";
  let s = variants[Math.min(variants.length - 1, Math.max(0, pick(variants.length)))] ?? "";
  // {if:Name}…{/if}, innermost first so blocks can nest.
  const IF = /\{if:(!?)(\w+)\}((?:(?!\{if:)[\s\S])*?)\{\/if\}/;
  for (let guard = 0; guard < 50 && IF.test(s); guard++) {
    s = s.replace(IF, (_m, not: string, name: string, body: string) => ((ctx.flags[name] ?? false) !== (not === "!") ? body : ""));
  }
  s = s.replace(/\{(Killer|Victim)Wallet:([^{}]{1,40})\}/g, (m, who: string, cur: string) => {
    const w = who === "Killer" ? ctx.killerWallets : ctx.victimWallets;
    return w[cur.trim().toLowerCase()] ?? m;
  });
  s = s.replace(/\{(\w+)\}/g, (m, key: string) => ctx.values[key] ?? m);
  return s.length > MAX_OUT ? `${s.slice(0, MAX_OUT - 1)}…` : s;
}

/** The context the editor preview uses: every placeholder at its sample value. */
export function sampleContext(): KillContext {
  const values: Record<string, string> = {};
  for (const p of PLACEHOLDERS) if (!p.key.includes(":")) values[p.key] = p.sample;
  return {
    values,
    killerWallets: { scrap: "12,450", "koba coins": "4,200" },
    victimWallets: { scrap: "3,020", "koba coins": "900" },
    flags: { PvE: false, Distance: true, Stolen: true, Streak: true, Weapon: true, Clan: true, VictimClan: true, Rival: true, Bounty: true },
  };
}

/** Problems an owner should fix before saving. */
export function checkTemplate(template: string): string | null {
  if (template.length > 1000) return "Keep a template under 1,000 characters.";
  const opens = (template.match(/\{if:!?\w+\}/g) ?? []).length;
  const closes = (template.match(/\{\/if\}/g) ?? []).length;
  if (opens !== closes) return "Every {if:...} needs a matching {/if}.";
  const known = new Set([...PLACEHOLDERS.map((p) => p.key), "Weapon"]);
  for (const [, key = ""] of template.matchAll(/\{(\w+)\}/g)) {
    if (!known.has(key)) return `{${key}} isn't a placeholder. Pick one from the list.`;
  }
  for (const [, name] of template.matchAll(/\{if:!?(\w+)\}/g)) {
    if (!CONDITIONS.some((c) => c.key === name)) return `{if:${name}} isn't a condition. Pick one from the list.`;
  }
  return null;
}

