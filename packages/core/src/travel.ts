import type { EmoteBind, PlayerCooldown, RideVehicle, TeleportPoint, TravelSettings } from "@prisma/client";
import { prisma } from "./db";
import { applyChange } from "./economy";
import { UserError } from "./errors";
import { giveItemCommand, giveKitCommand } from "./delivery";
import {
  OLD_EMOTE_IDS,
  chatMatches,
  emoteLabel,
  flatDistance,
  isChatRule,
  isEmote,
  killPlayerCommand,
  spawnCommand,
  teleportCommand,
  type QuickChat,
  type Vec3,
} from "./emotes";
import { notify } from "./messages";
import { combatLeft, combatSeconds, type CombatFeature } from "./combat";
import type { ServerMonument } from "./live-events";

/**
 * Home teleport, teleport points and emote binds: everything a player starts with a quick-chat emote.
 *
 * The bot calls handleEmote() for each quick-chat line. Rules (role, cooldown, monument, price) are checked
 * here; the bot only supplies the console (send, position) and Discord (roles). Every answer to the player
 * goes through notify(), so owners edit the wording under Messages > Teleports and binds.
 */

export interface EmoteDeps {
  send(command: string): Promise<unknown>;
  /** The player's position from printpos, or null when the console didn't answer. */
  position(player: string): Promise<Vec3 | null>;
  hasRole(guildId: string, discordId: string, roleId: string): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now?: () => Date;
}

export type EmoteResult =
  | { kind: "none" }
  | { kind: "home-set" | "home" | "teleport" | "bind" | "ride" | "ride-confirm" | "primed"; target: string }
  | { kind: "refused"; reason: "blacklist" | "cooldown" | "monument" | "role" | "money" | "moved" | "position" | "team" | "failed" | "combat" };

// ─── Monuments ──────────────────────────────────────────────────────────────────────────────────────────

const BIG = /launch|airfield|military|power ?plant|train ?yard|water treatment|excavator|outpost|bandit|ferry|harbor|harbour|arctic|missile|nuclear|dome|satellite/i;
const SMALL = /gas station|supermarket|lighthouse|mining outpost|water well|cave|quarry|oxum|fishing/i;
/** How far from a monument's middle counts as inside it, in metres. */
export const monumentRadius = (label: string) => (BIG.test(label) ? 150 : SMALL.test(label) ? 45 : 90);

export function serverMonuments(json: unknown): ServerMonument[] {
  return Array.isArray(json) ? (json as ServerMonument[]).filter((m) => m && typeof m.label === "string" && Number.isFinite(m.x) && Number.isFinite(m.z)) : [];
}

/** The monument the spot is inside, among `only` (labels) or any when `only` is "all". */
export function monumentAt(monuments: ServerMonument[], p: { x: number; z: number }, only: string[] | "all"): ServerMonument | null {
  for (const m of monuments) {
    if (only !== "all" && !only.includes(m.label)) continue;
    if (flatDistance(m, p) <= monumentRadius(m.label)) return m;
  }
  return null;
}

/** Monument labels on this server, for the dashboard pickers. */
export function monumentLabels(json: unknown): string[] {
  return [...new Set(serverMonuments(json).map((m) => m.label))].sort();
}

// ─── Cooldowns ──────────────────────────────────────────────────────────────────────────────────────────

export function timeLeft(ms: number): string {
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export async function cooldownLeft(serverId: string, key: string, system: string, now: Date): Promise<number> {
  const rows = await prisma.playerCooldown.findMany({ where: { serverId, system, key: { in: [key, "*"] }, until: { gt: now } } });
  return Math.max(0, ...rows.map((r) => r.until.getTime() - now.getTime()));
}

export async function startCooldown(serverId: string, key: string, gamertag: string, system: string, minutes: number, now: Date) {
  if (minutes <= 0) return;
  const until = new Date(now.getTime() + minutes * 60_000);
  await prisma.playerCooldown.upsert({ where: { serverId_key_system: { serverId, key, system } }, create: { serverId, key, gamertag, system, until }, update: { gamertag, until } });
}

export async function listCooldowns(serverId: string, now = new Date()): Promise<PlayerCooldown[]> {
  return prisma.playerCooldown.findMany({ where: { serverId, until: { gt: now }, NOT: [{ system: { startsWith: "confirm:" } }, { system: { startsWith: "primer:" } }] }, orderBy: { until: "asc" }, take: 500 });
}

/** Clears one cooldown, every cooldown of a system ("home", "tp:<id>", "bind:<id>"), or everything (no system). */
export async function resetCooldowns(serverId: string, opts: { id?: string; system?: string } = {}) {
  if (opts.id) return (await prisma.playerCooldown.deleteMany({ where: { id: opts.id, serverId } })).count;
  return (await prisma.playerCooldown.deleteMany({ where: { serverId, ...(opts.system ? { system: opts.system } : {}) } })).count;
}

// ─── The emote handler ──────────────────────────────────────────────────────────────────────────────────

const STILL_METRES = 2;

export async function handleEmote(serverId: string, chat: QuickChat, deps: EmoteDeps): Promise<EmoteResult> {
  const now = deps.now?.() ?? new Date();
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true, monuments: true } });
  if (!server) return { kind: "none" };
  const [settings, points, binds, rides] = await Promise.all([
    prisma.travelSettings.findUnique({ where: { serverId } }),
    prisma.teleportPoint.findMany({ where: { serverId, enabled: true, emote: chat.emote } }),
    prisma.emoteBind.findMany({ where: { serverId, enabled: true, emote: chat.emote } }),
    prisma.rideVehicle.findMany({ where: { serverId, enabled: true, emote: chat.emote } }),
  ]);
  const home = settings?.homeEnabled && settings.homeEmote === chat.emote && chatMatches(settings.homeChat, chat.channel);
  const point = points.find((p) => chatMatches(p.chat, chat.channel));
  const bindsHere = binds.filter((b) => chatMatches(b.chat, chat.channel));
  const ridesHere = rides.filter((r) => chatMatches(r.chat, chat.channel));
  const key = chat.player.toLowerCase();
  // A primer (e.g. "Out of ammo") opens a combo window for this player only.
  const primed = await openPrimer(serverId, chat, key, now);
  if (!home && !point && !bindsHere.length && !ridesHere.length) return primed ? { kind: "primed", target: emoteLabel(chat.emote) } : { kind: "none" };

  const say = (k: string, values: Record<string, string> = {}) => notify(server.guildId, `travel.${k}`, { PlayerName: chat.player, ...values }, { serverIds: [serverId] });
  if (settings?.blacklist.includes(key)) return { kind: "refused", reason: "blacklist" };
  // Combat Lock: a PvP kill a moment ago blocks teleports, rides or kit binds (each has its own switch).
  const combatLocked = async (feature: CombatFeature) => {
    const left = await combatLeft(serverId, chat.player, feature, now);
    if (left > 0) await say("combat", { TimeLeft: combatSeconds(left) });
    return left > 0;
  };
  if ((home || point || ridesHere.length) && (await combatLocked(home || point ? "teleports" : "rides"))) return { kind: "refused", reason: "combat" };

  const link = await prisma.playerLink.findFirst({ where: { guildId: server.guildId, gamertag: { equals: chat.player, mode: "insensitive" } } });
  const hasRole = async (roleId: string | null) => !roleId || (!!link && (await deps.hasRole(server.guildId, link.discordId, roleId).catch(() => false)));
  const monuments = serverMonuments(server.monuments);
  const ctx: Ctx = { serverId, guildId: server.guildId, chat, key, now, deps, say, hasRole, monuments, discordId: link?.discordId ?? null };

  if (home) return runHome(ctx, settings!);
  if (point) return runTeleport(ctx, point);
  if (ridesHere.length) {
    const ride = await pickRoleVersion(ridesHere, hasRole);
    if (!ride) {
      await say("noRole", { Place: ridesHere[0]!.name });
      return { kind: "refused", reason: "role" };
    }
    return runRide(ctx, ride);
  }
  // A combo bind wins when this player's primer window is open; else only direct binds count.
  const open = await openPrimers(serverId, key, now);
  const combos = bindsHere.filter((b) => b.primer && open.has(b.primer));
  const pool = combos.length ? combos : bindsHere.filter((b) => !b.primer);
  if (!pool.length) return primed ? { kind: "primed", target: emoteLabel(chat.emote) } : { kind: "none" };
  // VIP version first: the bind with a role the player has, else the one without a role.
  let bind: EmoteBind | undefined;
  for (const b of pool.filter((x) => x.roleId)) if (await hasRole(b.roleId)) bind = b;
  bind ??= pool.find((b) => !b.roleId);
  if (bind && (await combatLocked("kits"))) return { kind: "refused", reason: "combat" };
  if (bind?.primer) await prisma.playerCooldown.deleteMany({ where: { serverId, key, system: `primer:${bind.primer}` } });
  if (!bind) {
    await say("noRole", { Place: bindsHere[0]!.name });
    return { kind: "refused", reason: "role" };
  }
  return runBind(ctx, bind);
}

/** Starts (or restarts) the combo window when this emote is a primer for any enabled bind. */
async function openPrimer(serverId: string, chat: QuickChat, key: string, now: Date): Promise<boolean> {
  const combos = await prisma.emoteBind.findMany({ where: { serverId, enabled: true, primer: chat.emote }, select: { comboSec: true } });
  if (!combos.length) return false;
  const sec = Math.max(...combos.map((c) => c.comboSec));
  const system = `primer:${chat.emote}`;
  const until = new Date(now.getTime() + sec * 1000);
  await prisma.playerCooldown.upsert({
    where: { serverId_key_system: { serverId, key, system } },
    create: { serverId, key, gamertag: chat.player, system, until },
    update: { gamertag: chat.player, until },
  });
  return true;
}

async function openPrimers(serverId: string, key: string, now: Date): Promise<Set<string>> {
  const rows = await prisma.playerCooldown.findMany({ where: { serverId, key, system: { startsWith: "primer:" }, until: { gt: now } }, select: { system: true } });
  return new Set(rows.map((r) => r.system.slice("primer:".length)));
}

/** What the console said back to a give. RCE often answers nothing, so that is "unconfirmed", never "accepted". */
export function deliveryStatus(reply: unknown): { status: "accepted" | "failed" | "unconfirmed"; detail: string | null } {
  const text = typeof reply === "string" ? reply.trim() : "";
  if (!text) return { status: "unconfirmed", detail: null };
  if (/\b(not found|no such|unknown|invalid|error|failed|couldn'?t|cannot)\b/i.test(text)) return { status: "failed", detail: text.slice(0, 200) };
  if (/\b(gave|given|giving|received|kit)\b/i.test(text)) return { status: "accepted", detail: text.slice(0, 200) };
  return { status: "unconfirmed", detail: text.slice(0, 200) };
}

interface Ctx {
  serverId: string;
  guildId: string;
  chat: QuickChat;
  key: string;
  now: Date;
  deps: EmoteDeps;
  discordId: string | null;
  monuments: ServerMonument[];
  say(k: string, values?: Record<string, string>): Promise<unknown>;
  hasRole(roleId: string | null): Promise<boolean>;
}

async function blockedAt(ctx: Ctx, pos: Vec3, only: string[] | "all"): Promise<boolean> {
  if (only !== "all" && !only.length) return false;
  const m = monumentAt(ctx.monuments, pos, only);
  if (!m) return false;
  await ctx.say("blocked", { Monument: m.label });
  return true;
}

/** Waits the delay; with standStill, checks the player is still within 2 m of where they started. */
async function waitStill(ctx: Ctx, start: Vec3 | null, seconds: number, standStill: boolean): Promise<boolean> {
  if (seconds <= 0) return true;
  await ctx.deps.sleep(seconds * 1000);
  // A fight during the wait cancels the teleport.
  const locked = await combatLeft(ctx.serverId, ctx.chat.player, "teleports", new Date(ctx.now.getTime() + seconds * 1000));
  if (locked > 0) {
    await ctx.say("combat", { TimeLeft: combatSeconds(locked) });
    return false;
  }
  if (!standStill || !start) return true;
  const after = await ctx.deps.position(ctx.chat.player);
  if (after && Math.hypot(after.x - start.x, after.y - start.y, after.z - start.z) <= STILL_METRES) return true;
  await ctx.say("moved");
  return false;
}

async function runHome(ctx: Ctx, s: TravelSettings): Promise<EmoteResult> {
  if (!(await ctx.hasRole(s.homeRoleId))) {
    await ctx.say("noRole", { Place: "Home" });
    return { kind: "refused", reason: "role" };
  }
  const pos = await ctx.deps.position(ctx.chat.player);
  if (!pos) return { kind: "refused", reason: "position" };
  const saved = await prisma.playerHome.findUnique({ where: { serverId_key: { serverId: ctx.serverId, key: ctx.key } } });
  if (!saved) {
    if (s.homeNoMonuments && (await blockedAt(ctx, pos, "all"))) return { kind: "refused", reason: "monument" };
    await prisma.playerHome.create({ data: { serverId: ctx.serverId, key: ctx.key, gamertag: ctx.chat.player, ...pos } });
    await ctx.say("homeSet");
    return { kind: "home-set", target: "home" };
  }
  const left = await cooldownLeft(ctx.serverId, ctx.key, "home", ctx.now);
  if (left > 0) {
    await ctx.say("cooldown", { Place: "Home", TimeLeft: timeLeft(left) });
    return { kind: "refused", reason: "cooldown" };
  }
  if (await blockedAt(ctx, pos, s.homeBlockFrom)) return { kind: "refused", reason: "monument" };
  if (s.homeDelaySec > 0) await ctx.say("homeWait", { Seconds: String(s.homeDelaySec) });
  // Start the cooldown before the wait, so spamming the emote can't queue several teleports.
  await startCooldown(ctx.serverId, ctx.key, ctx.chat.player, "home", s.homeCooldownMin, ctx.now);
  if (!(await waitStill(ctx, pos, s.homeDelaySec, s.homeStandStill))) {
    await prisma.playerCooldown.deleteMany({ where: { serverId: ctx.serverId, system: "home", key: ctx.key } });
    return { kind: "refused", reason: "moved" };
  }
  await ctx.deps.send(teleportCommand(ctx.chat.player, saved));
  await ctx.say("home");
  return { kind: "home", target: "home" };
}

export function pointPositions(json: unknown): Vec3[] {
  return (Array.isArray(json) ? json : []).filter((p): p is Vec3 => !!p && [p.x, p.y, p.z].every((v: unknown) => typeof v === "number" && Number.isFinite(v)));
}

async function runTeleport(ctx: Ctx, p: TeleportPoint): Promise<EmoteResult> {
  const system = `tp:${p.id}`;
  if (!(await ctx.hasRole(p.roleId))) {
    await ctx.say("noRole", { Place: p.name });
    return { kind: "refused", reason: "role" };
  }
  const left = await cooldownLeft(ctx.serverId, ctx.key, system, ctx.now);
  if (left > 0) {
    await ctx.say("cooldown", { Place: p.name, TimeLeft: timeLeft(left) });
    return { kind: "refused", reason: "cooldown" };
  }
  const spots = pointPositions(p.positions);
  if (!spots.length) return { kind: "none" };
  const pos = p.blockFrom.length || p.delaySec > 0 ? await ctx.deps.position(ctx.chat.player) : null;
  if (pos && (await blockedAt(ctx, pos, p.blockFrom))) return { kind: "refused", reason: "monument" };

  // Price: taken before the teleport, refunded if it doesn't happen.
  const currency = p.costAmount > 0 && p.costCurrencyId ? await prisma.currency.findFirst({ where: { id: p.costCurrencyId, guildId: ctx.guildId } }) : null;
  if (currency) {
    const price = `${p.costAmount.toLocaleString("en-US")} ${currency.name}`;
    if (!ctx.discordId) {
      await ctx.say("noMoney", { Place: p.name, Price: price });
      return { kind: "refused", reason: "money" };
    }
    try {
      await prisma.$transaction((tx) => applyChange(tx, currency, ctx.discordId!, -p.costAmount, "teleport", { refId: p.id, note: p.name }));
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      await ctx.say("noMoney", { Place: p.name, Price: price });
      return { kind: "refused", reason: "money" };
    }
  }
  await startCooldown(ctx.serverId, ctx.key, ctx.chat.player, system, p.playerCooldownMin, ctx.now);
  if (p.serverCooldownMin > 0) await startCooldown(ctx.serverId, "*", "everyone", system, p.serverCooldownMin, ctx.now);
  if (!(await waitStill(ctx, pos, p.delaySec, true))) {
    if (currency && ctx.discordId) await prisma.$transaction((tx) => applyChange(tx, currency, ctx.discordId!, p.costAmount, "refund", { refId: p.id, note: `${p.name} cancelled` }));
    await prisma.playerCooldown.deleteMany({ where: { serverId: ctx.serverId, system, key: { in: [ctx.key, "*"] } } });
    return { kind: "refused", reason: "moved" };
  }
  const spot = spots[Math.floor(Math.random() * spots.length)]!;
  if (p.killFirst) {
    await ctx.deps.send(killPlayerCommand(ctx.chat.player));
    await ctx.deps.sleep(1500);
  }
  await ctx.deps.send(teleportCommand(ctx.chat.player, spot));
  if (p.kitName) {
    await ctx.deps.sleep(500);
    await ctx.deps.send(giveKitCommand(ctx.chat.player, p.kitName));
  }
  await prisma.teleportPoint.update({ where: { id: p.id }, data: { lastUsedAt: ctx.now } });
  await ctx.say("teleport", { Place: p.name });
  return { kind: "teleport", target: p.name };
}

export interface BindItem {
  shortname: string;
  quantity: number;
}

export function bindItems(json: unknown): BindItem[] {
  return (Array.isArray(json) ? json : []).filter((i): i is BindItem => !!i && typeof i.shortname === "string" && Number.isInteger(i.quantity) && i.quantity > 0);
}

/** The console commands a bind sends for this player at this spot. */
export function bindCommands(b: Pick<EmoteBind, "action" | "kitName" | "items" | "entity" | "offsetX" | "offsetY" | "offsetZ" | "commands">, player: string, pos: Vec3 | null): string[] {
  if (b.action === "kit") return b.kitName ? [giveKitCommand(player, b.kitName)] : [];
  if (b.action === "items") return bindItems(b.items).map((i) => giveItemCommand(player, i.shortname, i.quantity));
  if (b.action === "spawn") return b.entity && pos ? [spawnCommand(b.entity, { x: pos.x + b.offsetX, y: pos.y + b.offsetY, z: pos.z + b.offsetZ })] : [];
  const name = player.replace(/["\r\n]/g, "");
  const r = (v: number | undefined) => (v === undefined ? "" : String(Math.round(v * 100) / 100));
  return b.commands
    .map((c) => c.replace(/\{player\}/g, name).replace(/\{x\}/g, r(pos?.x)).replace(/\{y\}/g, r(pos?.y)).replace(/\{z\}/g, r(pos?.z)).trim())
    .filter(Boolean);
}

const needsPosition = (b: EmoteBind) => b.action === "spawn" || b.blockIn.length > 0 || (b.action === "command" && b.commands.some((c) => /\{[xyz]\}/.test(c)));

async function runBind(ctx: Ctx, b: EmoteBind): Promise<EmoteResult> {
  const system = `bind:${b.id}`;
  const left = await cooldownLeft(ctx.serverId, ctx.key, system, ctx.now);
  if (left > 0) {
    await ctx.say("cooldown", { Place: b.name, TimeLeft: timeLeft(left) });
    return { kind: "refused", reason: "cooldown" };
  }
  const pos = needsPosition(b) ? await ctx.deps.position(ctx.chat.player) : null;
  if (needsPosition(b) && !pos) return { kind: "refused", reason: "position" };
  if (pos && (await blockedAt(ctx, pos, b.blockIn))) return { kind: "refused", reason: "monument" };
  await startCooldown(ctx.serverId, ctx.key, ctx.chat.player, system, b.cooldownMin, ctx.now);
  const log = await prisma.bindDelivery.create({ data: { serverId: ctx.serverId, bindId: b.id, gamertag: ctx.chat.player, status: "requested" } });
  let result: ReturnType<typeof deliveryStatus> = { status: "unconfirmed", detail: null };
  try {
    for (const cmd of bindCommands(b, ctx.chat.player, pos)) {
      const r = deliveryStatus(await ctx.deps.send(cmd));
      if (r.status === "failed" || result.status === "unconfirmed") result = r;
      if (r.status === "failed") break;
    }
  } catch (e) {
    result = { status: "failed", detail: String((e as Error)?.message ?? e).slice(0, 200) };
  }
  await prisma.bindDelivery.update({ where: { id: log.id }, data: result });
  if (result.status === "failed") {
    // Don't make the player wait out a cooldown for a kit they never got.
    await prisma.playerCooldown.deleteMany({ where: { serverId: ctx.serverId, key: ctx.key, system } });
    return { kind: "refused", reason: "failed" };
  }
  await ctx.say("bind", { Bind: b.name });
  return { kind: "bind", target: b.name };
}

/** The version for a role the player has (VIP), else the one for everyone. */
async function pickRoleVersion<T extends { roleId: string | null }>(list: T[], hasRole: (roleId: string | null) => Promise<boolean>): Promise<T | undefined> {
  for (const x of list.filter((r) => r.roleId)) if (await hasRole(x.roleId)) return x;
  return list.find((r) => !r.roleId);
}

const CONFIRM_SECONDS = 10;

/** Dial-a-Ride: first emote asks to confirm; the same emote again within 10 s spawns the vehicle by the player. */
async function runRide(ctx: Ctx, r: RideVehicle): Promise<EmoteResult> {
  const system = `ride:${r.id}`;
  const confirm = `confirm:${system}`;
  const left = await cooldownLeft(ctx.serverId, ctx.key, system, ctx.now);
  if (left > 0) {
    await ctx.say("cooldown", { Place: r.name, TimeLeft: timeLeft(left) });
    return { kind: "refused", reason: "cooldown" };
  }
  const pending = await cooldownLeft(ctx.serverId, ctx.key, confirm, ctx.now);
  if (pending <= 0) {
    await prisma.playerCooldown.upsert({
      where: { serverId_key_system: { serverId: ctx.serverId, key: ctx.key, system: confirm } },
      create: { serverId: ctx.serverId, key: ctx.key, gamertag: ctx.chat.player, system: confirm, until: new Date(ctx.now.getTime() + CONFIRM_SECONDS * 1000) },
      update: { until: new Date(ctx.now.getTime() + CONFIRM_SECONDS * 1000) },
    });
    await ctx.say("ridePrompt", { Ride: r.name });
    return { kind: "ride-confirm", target: r.name };
  }
  await prisma.playerCooldown.deleteMany({ where: { serverId: ctx.serverId, key: ctx.key, system: confirm } });
  const pos = await ctx.deps.position(ctx.chat.player);
  if (!pos) return { kind: "refused", reason: "position" };
  if (await blockedAt(ctx, pos, r.blockIn)) return { kind: "refused", reason: "monument" };
  await startCooldown(ctx.serverId, ctx.key, ctx.chat.player, system, r.cooldownMin, ctx.now);
  await ctx.deps.send(spawnCommand(r.entity, { x: pos.x + r.ahead, y: pos.y + r.up, z: pos.z }));
  if (r.fuel > 0) await ctx.deps.send(giveItemCommand(ctx.chat.player, "lowgradefuel", r.fuel));
  await ctx.say("ride", { Ride: r.name });
  return { kind: "ride", target: r.name };
}

// ─── Dashboard: saving ──────────────────────────────────────────────────────────────────────────────────

const int = (v: unknown, min: number, max: number, d: number) => {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const num = (v: unknown, min: number, max: number, d: number) => {
  const n = Number.parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const text = (v: unknown, max: number) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
const roleOrNull = (v: unknown) => (/^\d{17,20}$/.test(String(v ?? "")) ? String(v) : null);
const labels = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => text(x, 60)).filter(Boolean).slice(0, 60);

function emoteAndChat(emote: unknown, chat: unknown) {
  const e = String(emote ?? "");
  if (!isEmote(e)) throw new UserError("bad_emote", "Pick an emote.");
  const c = String(chat ?? "any");
  return { emote: e, chat: isChatRule(c) ? c : "any" };
}

/** Two features can't share an emote in overlapping chats; two binds may, when exactly one has a role (VIP version). */
async function checkEmoteFree(serverId: string, emote: string, chat: string, self: { kind: "home" | "tp" | "bind" | "ride"; id?: string; roleId?: string | null; primer?: string | null }) {
  const overlaps = (other: string) => other === "any" || chat === "any" || other === chat;
  const [s, points, binds, rides] = await Promise.all([
    prisma.travelSettings.findUnique({ where: { serverId } }),
    prisma.teleportPoint.findMany({ where: { serverId, emote } }),
    prisma.emoteBind.findMany({ where: { serverId, emote } }),
    prisma.rideVehicle.findMany({ where: { serverId, emote } }),
  ]);
  const name = emoteLabel(emote);
  const rideOthers = rides.filter((x) => !(self.kind === "ride" && x.id === self.id) && overlaps(x.chat));
  if (rideOthers.length && self.kind !== "ride") throw new UserError("emote_taken", `"${name}" calls the ride ${rideOthers[0]!.name}.`);
  if (self.kind === "ride") {
    if (s?.homeEnabled && s.homeEmote === emote && overlaps(s.homeChat)) throw new UserError("emote_taken", `"${name}" is the home emote. Pick another one.`);
    const p = points.find((x) => overlaps(x.chat));
    if (p) throw new UserError("emote_taken", `"${name}" already goes to ${p.name}.`);
    const b = binds.find((x) => overlaps(x.chat));
    if (b) throw new UserError("emote_taken", `"${name}" is used by the bind ${b.name}.`);
    const same = rideOthers.find((x) => (x.roleId ?? null) === (self.roleId ?? null));
    if (same) throw new UserError("emote_taken", `"${name}" already calls ${same.name} for the same players. Give one of them a Discord role (the VIP version) or pick another emote.`);
    return;
  }
  if (self.kind !== "home" && s?.homeEnabled && s.homeEmote === emote && overlaps(s.homeChat)) throw new UserError("emote_taken", `"${name}" is the home emote. Pick another one.`);
  const p = points.find((x) => !(self.kind === "tp" && x.id === self.id) && overlaps(x.chat));
  if (p) throw new UserError("emote_taken", `"${name}" already goes to ${p.name}. Pick another emote or chat.`);
  // Combo binds only fire after their primer, so they don't clash with direct binds or other primers.
  const directOthers = binds.filter((x) => !x.primer && !(self.kind === "bind" && x.id === self.id) && overlaps(x.chat));
  if (directOthers.length && self.kind !== "bind") throw new UserError("emote_taken", `"${name}" is used by the bind ${directOthers[0]!.name}.`);
  const others = binds.filter((x) => (x.primer ?? null) === (self.primer ?? null) && !(self.kind === "bind" && x.id === self.id) && overlaps(x.chat));
  if (others.length && self.kind !== "bind") throw new UserError("emote_taken", `"${name}" is used by the bind ${others[0]!.name}.`);
  if (self.kind === "bind") {
    const sameRole = others.find((x) => (x.roleId ?? null) === (self.roleId ?? null));
    if (sameRole) throw new UserError("emote_taken", `"${name}" is already used by ${sameRole.name} for the same players. Give one of them a Discord role (the VIP version) or pick another emote.`);
    if (others.length >= 2) throw new UserError("emote_taken", `"${name}" already has an everyone and a role version.`);
  }
}

export async function saveTravelSettings(serverId: string, input: Record<string, unknown>) {
  const { emote, chat } = emoteAndChat(input.homeEmote, input.homeChat);
  const homeEnabled = input.homeEnabled === true;
  if (homeEnabled) await checkEmoteFree(serverId, emote, chat, { kind: "home" });
  const data = {
    homeEnabled,
    homeEmote: emote,
    homeChat: chat,
    homeDelaySec: int(input.homeDelaySec, 0, 120, 10),
    homeStandStill: input.homeStandStill === true,
    homeCooldownMin: int(input.homeCooldownMin, 0, 10080, 30),
    homeRoleId: roleOrNull(input.homeRoleId),
    homeBlockFrom: labels(input.homeBlockFrom),
    homeNoMonuments: input.homeNoMonuments === true,
    blacklist: [...new Set((Array.isArray(input.blacklist) ? input.blacklist : []).map((x) => text(x, 64).toLowerCase()).filter(Boolean))].slice(0, 500),
  };
  return prisma.travelSettings.upsert({ where: { serverId }, create: { serverId, ...data }, update: data });
}

export const MAX_POINTS = 50;
export const MAX_BINDS = 100;

export async function saveTeleportPoint(guildId: string, serverId: string, input: Record<string, unknown>, id?: string) {
  const name = text(input.name, 40);
  if (!name) throw new UserError("bad_name", "Give the teleport point a name.");
  const { emote, chat } = emoteAndChat(input.emote, input.chat);
  await checkEmoteFree(serverId, emote, chat, { kind: "tp", id });
  const positions = pointPositions(input.positions).slice(0, 10);
  if (!positions.length) throw new UserError("no_position", "Add at least one spot (grab it from a player in game, or type x, y, z).");
  const costCurrencyId = typeof input.costCurrencyId === "string" && input.costCurrencyId ? input.costCurrencyId : null;
  if (costCurrencyId && !(await prisma.currency.findFirst({ where: { id: costCurrencyId, guildId } }))) throw new UserError("bad_currency", "That currency isn't in this Discord.");
  const teamRule = ["any", "solo", "team"].includes(String(input.teamRule)) ? String(input.teamRule) : "any";
  const data = {
    name,
    enabled: input.enabled !== false,
    emote,
    chat,
    positions: positions as unknown as object,
    delaySec: int(input.delaySec, 0, 120, 0),
    killFirst: input.killFirst === true,
    kitName: text(input.kitName, 40) || null,
    playerCooldownMin: int(input.playerCooldownMin, 0, 10080, 10),
    serverCooldownMin: int(input.serverCooldownMin, 0, 10080, 0),
    roleId: roleOrNull(input.roleId),
    teamRule,
    costCurrencyId,
    costAmount: costCurrencyId ? int(input.costAmount, 0, 1_000_000_000, 0) : 0,
    blockFrom: labels(input.blockFrom),
    message: text(input.message, 200) || null,
  };
  if (id) {
    const found = await prisma.teleportPoint.findFirst({ where: { id, serverId } });
    if (!found) throw new UserError("not_found", "That teleport point is gone.");
    return prisma.teleportPoint.update({ where: { id }, data });
  }
  if ((await prisma.teleportPoint.count({ where: { serverId } })) >= MAX_POINTS) throw new UserError("too_many", `Up to ${MAX_POINTS} teleport points per server.`);
  return prisma.teleportPoint.create({ data: { serverId, ...data } });
}

const ACTIONS = ["kit", "items", "spawn", "command"] as const;

export async function saveEmoteBind(serverId: string, input: Record<string, unknown>, id?: string) {
  const name = text(input.name, 40);
  if (!name) throw new UserError("bad_name", "Give the bind a name.");
  const { emote, chat } = emoteAndChat(input.emote, input.chat);
  const roleId = roleOrNull(input.roleId);
  const primer = typeof input.primer === "string" && input.primer && input.primer !== "none" ? input.primer : null;
  if (primer && !isEmote(primer)) throw new UserError("bad_primer", "Pick a Quick Chat from the list for the combo.");
  if (primer === emote) throw new UserError("bad_primer", "The combo needs two different Quick Chats.");
  await checkEmoteFree(serverId, emote, chat, { kind: "bind", id, roleId, primer });
  const action = ACTIONS.find((a) => a === input.action);
  if (!action) throw new UserError("bad_action", "Pick what the bind does.");
  const items = bindItems(input.items).slice(0, 30).map((i) => ({ shortname: i.shortname, quantity: Math.min(100_000, i.quantity) }));
  const entity = text(input.entity, 120) || null;
  const commands = (Array.isArray(input.commands) ? input.commands : String(input.commands ?? "").split("\n"))
    .map((c) => text(c, 300))
    .filter(Boolean)
    .slice(0, 20);
  if (action === "kit" && !text(input.kitName, 40)) throw new UserError("no_kit", "Type the kit's name as it is on your server.");
  if (action === "items" && !items.length) throw new UserError("no_items", "Pick at least one item.");
  if (action === "spawn") {
    if (!entity) throw new UserError("no_entity", "Pick what to spawn.");
    spawnCommand(entity, { x: 0, y: 0, z: 0 });
  }
  if (action === "command" && !commands.length) throw new UserError("no_commands", "Add at least one command.");
  const data = {
    name,
    enabled: input.enabled !== false,
    emote,
    chat,
    roleId,
    action,
    kitName: action === "kit" ? text(input.kitName, 40) : null,
    items: action === "items" ? (items as unknown as object) : undefined,
    entity: action === "spawn" ? entity : null,
    offsetX: num(input.offsetX, -50, 50, 0),
    offsetY: num(input.offsetY, -50, 50, action === "spawn" ? 1 : 0),
    offsetZ: num(input.offsetZ, -50, 50, 0),
    commands: action === "command" ? commands : [],
    cooldownMin: int(input.cooldownMin, 0, 47520, 60),
    blockIn: labels(input.blockIn),
    message: text(input.message, 200) || null,
    primer,
    comboSec: int(input.comboSec, 3, 60, 15),
  };
  if (id) {
    const found = await prisma.emoteBind.findFirst({ where: { id, serverId } });
    if (!found) throw new UserError("not_found", "That bind is gone.");
    return prisma.emoteBind.update({ where: { id }, data });
  }
  if ((await prisma.emoteBind.count({ where: { serverId } })) >= MAX_BINDS) throw new UserError("too_many", `Up to ${MAX_BINDS} binds per server.`);
  return prisma.emoteBind.create({ data: { serverId, ...data } });
}

export const MAX_RIDES = 30;

export async function saveRide(serverId: string, input: Record<string, unknown>, id?: string) {
  const name = text(input.name, 40);
  if (!name) throw new UserError("bad_name", "Give the ride a name.");
  const { emote, chat } = emoteAndChat(input.emote, input.chat);
  const roleId = roleOrNull(input.roleId);
  await checkEmoteFree(serverId, emote, chat, { kind: "ride", id, roleId });
  const entity = text(input.entity, 120);
  if (!entity) throw new UserError("no_entity", "Pick the vehicle.");
  spawnCommand(entity, { x: 0, y: 0, z: 0 });
  const data = {
    name,
    enabled: input.enabled !== false,
    emote,
    chat,
    roleId,
    entity,
    ahead: num(input.ahead, -20, 20, 4),
    up: num(input.up, 0, 20, 1),
    fuel: int(input.fuel, 0, 500, 0),
    cooldownMin: int(input.cooldownMin, 0, 10080, 30),
    blockIn: labels(input.blockIn),
  };
  if (id) {
    if (!(await prisma.rideVehicle.findFirst({ where: { id, serverId } }))) throw new UserError("not_found", "That ride is gone.");
    return prisma.rideVehicle.update({ where: { id }, data });
  }
  if ((await prisma.rideVehicle.count({ where: { serverId } })) >= MAX_RIDES) throw new UserError("too_many", `Up to ${MAX_RIDES} rides per server.`);
  return prisma.rideVehicle.create({ data: { serverId, ...data } });
}

/**
 * Moves saved settings off the quick-chat ids KOBA guessed before koba's kit strings file (OLD_EMOTE_IDS) onto
 * the real ones. Safe to run on every start. Returns how many rows changed.
 */
export async function migrateEmoteIds(): Promise<number> {
  let n = 0;
  for (const [from, to] of Object.entries(OLD_EMOTE_IDS)) {
    n += (await prisma.travelSettings.updateMany({ where: { homeEmote: from }, data: { homeEmote: to } })).count;
    n += (await prisma.teleportPoint.updateMany({ where: { emote: from }, data: { emote: to } })).count;
    n += (await prisma.emoteBind.updateMany({ where: { emote: from }, data: { emote: to } })).count;
    n += (await prisma.emoteBind.updateMany({ where: { primer: from }, data: { primer: to } })).count;
    n += (await prisma.rideVehicle.updateMany({ where: { emote: from }, data: { emote: to } })).count;
    n += (await prisma.gameEvent.updateMany({ where: { joinEmote: from }, data: { joinEmote: to } })).count;
    n += (await prisma.skipNight.updateMany({ where: { emote: from }, data: { emote: to } })).count;
  }
  return n;
}
