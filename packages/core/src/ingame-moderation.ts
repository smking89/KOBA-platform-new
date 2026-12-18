import type { ModerationSettings, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { distance, flatDistance, killPlayerCommand, teleportCommand, type Vec3 } from "./emotes";
import { UserError } from "./errors";
import { gridRef } from "./maps";
import { notify } from "./messages";
import { moderationCommand } from "./moderation";
import { MAX_FREQUENCY, MIN_FREQUENCY, RF_LIST_COMMAND, muteChatCommand, parseRfBroadcasters, unmuteChatCommand } from "./moderation-commands";
import { maskAddresses } from "./server-controls";

export * from "./moderation-commands";

/**
 * In-game moderation: prison, AFK kicks and RF raid alerts (team size is a server setting, see
 * server-control-commands.ts). The bot runs prisonTick every 5 s, afkTick every minute and raidTick every 15 s.
 * Positions come from the bot's Player Position Service: KOBA never guesses where a player is.
 */

export interface ModDeps {
  send(command: string): Promise<unknown>;
  /** Where the player is, from the console; null when it doesn't say. maxAgeMs lets a recent answer count. */
  position(player: string, maxAgeMs?: number): Promise<Vec3 | null>;
  now?: () => Date;
}

const keyOf = (s: string) => s.trim().toLowerCase();
const TAG = /^[^"\\\r\n]{2,32}$/;
/** Don't pull the same prisoner back more often than this. */
const PULL_GAP_MS = 5000;
/** A release that never found the player online is closed after this. */
const RELEASE_GIVE_UP_MS = 3 * 86400_000;

const spot = (x: number | null, y: number | null, z: number | null): Vec3 | null => (x !== null && y !== null && z !== null ? { x, y, z } : null);
export const prisonSpot = (s: Pick<ModerationSettings, "prisonX" | "prisonY" | "prisonZ"> | null) => (s ? spot(s.prisonX, s.prisonY, s.prisonZ) : null);
export const releaseSpot = (s: Pick<ModerationSettings, "releaseX" | "releaseY" | "releaseZ"> | null) => (s ? spot(s.releaseX, s.releaseY, s.releaseZ) : null);

async function serverInfo(serverId: string) {
  return prisma.gameServer.findUniqueOrThrow({ where: { id: serverId }, select: { guildId: true, name: true } });
}

async function onlineKeys(serverId: string): Promise<Map<string, string>> {
  const rows = await prisma.playerPresence.findMany({ where: { serverId, online: true }, select: { key: true, gamertag: true }, take: 300 });
  return new Map(rows.map((r) => [r.key, r.gamertag]));
}

// ─── Settings ───────────────────────────────────────────────────────────────────────────────────────────

export const getModeration = (serverId: string) => prisma.moderationSettings.findUnique({ where: { serverId } });

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) < 100_000 ? Math.round(n * 100) / 100 : null;
};
const int = (v: unknown, min: number, max: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export async function saveModeration(serverId: string, input: Record<string, unknown>) {
  const data: Prisma.ModerationSettingsUncheckedUpdateInput = {};
  if ("prisonX" in input) {
    const p = [num(input.prisonX), num(input.prisonY), num(input.prisonZ)];
    if (p.some((v) => v === null) && p.some((v) => v !== null)) throw new UserError("bad_spot", "Fill in all three numbers for the prison spot, or none.");
    [data.prisonX, data.prisonY, data.prisonZ] = p;
  }
  if ("releaseX" in input) {
    const p = [num(input.releaseX), num(input.releaseY), num(input.releaseZ)];
    if (p.some((v) => v === null) && p.some((v) => v !== null)) throw new UserError("bad_spot", "Fill in all three numbers for the release spot, or none.");
    [data.releaseX, data.releaseY, data.releaseZ] = p;
  }
  if ("prisonRadius" in input) data.prisonRadius = int(input.prisonRadius, 3, 200, 15);
  if ("releaseMode" in input) data.releaseMode = input.releaseMode === "spot" ? "spot" : "respawn";
  if ("prisonMuteChat" in input) data.prisonMuteChat = input.prisonMuteChat === true;
  if ("afkEnabled" in input) data.afkEnabled = input.afkEnabled === true;
  if ("afkMinutes" in input) data.afkMinutes = int(input.afkMinutes, 3, 240, 20);
  if ("afkMinPlayers" in input) data.afkMinPlayers = int(input.afkMinPlayers, 0, 500, 0);
  if ("afkWarn" in input) data.afkWarn = input.afkWarn === true;
  if ("afkExempt" in input) {
    const list = (Array.isArray(input.afkExempt) ? input.afkExempt : String(input.afkExempt ?? "").split(/[\n,]+/)).map((t) => String(t).trim()).filter((t) => TAG.test(t));
    data.afkExempt = [...new Map(list.map((t) => [keyOf(t), t])).values()].slice(0, 100);
  }
  if ("raidAlerts" in input) data.raidAlerts = input.raidAlerts === true;
  if ("raidCooldownMin" in input) data.raidCooldownMin = int(input.raidCooldownMin, 1, 120, 5);
  const s = await prisma.moderationSettings.upsert({ where: { serverId }, create: { ...(data as Prisma.ModerationSettingsUncheckedCreateInput), serverId }, update: data });
  if (s.releaseMode === "spot" && !releaseSpot(s)) throw new UserError("no_release", "Saved. Set a release spot too, or released players stay in the prison.");
  return s;
}

/** "Use this player's position": the bot asks the console where they stand and saves it as the spot. */
export async function requestSpotFromPlayer(serverId: string, kind: "prison" | "release", gamertag: string) {
  const tag = gamertag.trim();
  if (!TAG.test(tag)) throw new UserError("bad_gamertag", "Type the gamertag exactly as it shows in game.");
  await prisma.moderationSettings.upsert({
    where: { serverId },
    create: { serverId, setSpotFrom: tag, setSpotKind: kind, setSpotError: null },
    update: { setSpotFrom: tag, setSpotKind: kind, setSpotError: null },
  });
}

// ─── Prison ─────────────────────────────────────────────────────────────────────────────────────────────

/** Sends a player to prison. A player already in prison gets the new time instead. minutes = 0: until released. */
export async function sendToPrison(input: { serverId: string; gamertag: string; minutes: number; reason?: string; byId?: string | null; now?: Date }) {
  const tag = input.gamertag.trim();
  if (!TAG.test(tag)) throw new UserError("bad_gamertag", "Type the gamertag exactly as it shows in game.");
  const s = await getModeration(input.serverId);
  if (!prisonSpot(s)) throw new UserError("no_prison", "Set the prison spot first, on the dashboard under Moderation.");
  const now = input.now ?? new Date();
  const minutes = Math.max(0, Math.min(7 * 24 * 60, Math.round(Number(input.minutes) || 0)));
  const until = minutes ? new Date(now.getTime() + minutes * 60_000) : null;
  const reason = String(input.reason ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  const open = await prisma.prisonSentence.findFirst({ where: { serverId: input.serverId, key: keyOf(tag), releasedAt: null } });
  if (open) return prisma.prisonSentence.update({ where: { id: open.id }, data: { until, reason: reason || open.reason } });
  return prisma.prisonSentence.create({ data: { serverId: input.serverId, key: keyOf(tag), gamertag: tag, until, reason, byId: input.byId ?? null } });
}

export async function releasePrisoner(serverId: string, gamertagOrId: string, by: string) {
  const n = await prisma.prisonSentence.updateMany({
    where: { serverId, releasedAt: null, OR: [{ id: gamertagOrId }, { key: keyOf(gamertagOrId) }] },
    data: { releasedAt: new Date(), releasedBy: by },
  });
  if (!n.count) throw new UserError("not_in_prison", "That player isn't in prison.");
}

export const prisoners = (serverId: string) => prisma.prisonSentence.findMany({ where: { serverId, releasedAt: null }, orderBy: { createdAt: "asc" } });

export async function prisonTick(serverId: string, deps: ModDeps): Promise<void> {
  const now = deps.now?.() ?? new Date();
  let s = await getModeration(serverId);
  if (!s) return;
  const send = (cmd: string) => deps.send(cmd).catch((err) => console.warn(`prison ${serverId}:`, err instanceof Error ? err.message : err));

  if (s.setSpotFrom) {
    const pos = await deps.position(s.setSpotFrom);
    const kind = s.setSpotKind === "release" ? "release" : "prison";
    s = await prisma.moderationSettings.update({
      where: { id: s.id },
      data: pos
        ? { setSpotFrom: null, setSpotError: null, ...(kind === "release" ? { releaseX: pos.x, releaseY: pos.y, releaseZ: pos.z } : { prisonX: pos.x, prisonY: pos.y, prisonZ: pos.z }) }
        : { setSpotFrom: null, setSpotError: `KOBA couldn't get ${s.setSpotFrom}'s position. They need to be online; try again.` },
    });
  }

  await prisma.prisonSentence.updateMany({ where: { serverId, releasedAt: null, until: { lte: now } }, data: { releasedAt: now, releasedBy: "timer" } });
  const [active, releasing, online] = await Promise.all([
    prisma.prisonSentence.findMany({ where: { serverId, releasedAt: null } }),
    prisma.prisonSentence.findMany({ where: { serverId, releasedAt: { not: null }, releaseDone: false } }),
    onlineKeys(serverId),
  ]);
  if (!active.length && !releasing.length) return;
  const { guildId, name: ServerName } = await serverInfo(serverId);
  const prison = prisonSpot(s);

  for (const r of releasing) {
    const here = online.get(r.key);
    if (!here && now.getTime() - r.releasedAt!.getTime() < RELEASE_GIVE_UP_MS) continue;
    if (r.jailedAt && s.prisonMuteChat) await send(unmuteChatCommand(r.gamertag));
    if (here && r.jailedAt) {
      const out = releaseSpot(s);
      if (s.releaseMode === "spot" && out) await send(teleportCommand(r.gamertag, out));
      else if (s.releaseMode !== "spot") await send(killPlayerCommand(r.gamertag));
      await notify(guildId, "moderation.release", { PlayerName: r.gamertag, ServerName }, { serverIds: [serverId] });
    }
    await prisma.prisonSentence.update({ where: { id: r.id }, data: { releaseDone: true } });
  }

  if (!prison) return;
  for (const p of active) {
    if (!online.has(p.key)) continue;
    if (!p.jailedAt) {
      await send(teleportCommand(p.gamertag, prison));
      if (s.prisonMuteChat) await send(muteChatCommand(p.gamertag));
      await prisma.prisonSentence.update({ where: { id: p.id }, data: { jailedAt: now, lastPullAt: now } });
      const minutes = p.until ? Math.max(1, Math.round((p.until.getTime() - now.getTime()) / 60_000)) : 0;
      await notify(guildId, "moderation.prison", { PlayerName: p.gamertag, ServerName, Time: minutes ? `${minutes} min` : "until staff release them", Reason: p.reason || "No reason given" }, { serverIds: [serverId] });
      continue;
    }
    if (p.lastPullAt && now.getTime() - p.lastPullAt.getTime() < PULL_GAP_MS) continue;
    const pos = await deps.position(p.gamertag, 4000);
    if (!pos || distance(pos, prison) <= s.prisonRadius) continue;
    await send(teleportCommand(p.gamertag, prison));
    await prisma.prisonSentence.update({ where: { id: p.id }, data: { lastPullAt: now, escapes: { increment: 1 } } });
    await notify(guildId, "moderation.escape", { PlayerName: p.gamertag, ServerName }, { serverIds: [serverId] });
  }
}

// ─── AFK kicks ──────────────────────────────────────────────────────────────────────────────────────────

/** Metres a player must move for KOBA to count them as active. */
const AFK_MOVE_M = 2;
const afkState = new Map<string, Map<string, { pos: Vec3; since: number; warned: boolean }>>();
export const resetAfkState = () => afkState.clear();

/** Checks every online player's position; kicks those who haven't moved for the set minutes. Returns who was kicked. */
export async function afkTick(serverId: string, deps: ModDeps): Promise<string[]> {
  const s = await getModeration(serverId);
  if (!s?.afkEnabled) {
    afkState.delete(serverId);
    return [];
  }
  const now = (deps.now?.() ?? new Date()).getTime();
  const online = await onlineKeys(serverId);
  const jailed = new Set((await prisma.prisonSentence.findMany({ where: { serverId, releasedAt: null }, select: { key: true } })).map((p) => p.key));
  const exempt = new Set(s.afkExempt.map(keyOf));
  let state = afkState.get(serverId);
  if (!state) afkState.set(serverId, (state = new Map()));
  for (const k of state.keys()) if (!online.has(k)) state.delete(k);
  const kicking = online.size >= s.afkMinPlayers;
  const limit = s.afkMinutes * 60_000;
  const warnAt = limit - Math.min(2 * 60_000, limit / 2);
  const { guildId, name: ServerName } = await serverInfo(serverId);
  const kicked: string[] = [];
  for (const [key, tag] of [...online].slice(0, 100)) {
    if (exempt.has(key) || jailed.has(key)) continue;
    const pos = await deps.position(tag);
    if (!pos) continue;
    const prev = state.get(key);
    if (!prev || flatDistance(prev.pos, pos) >= AFK_MOVE_M) {
      state.set(key, { pos, since: now, warned: false });
      continue;
    }
    const idle = now - prev.since;
    if (!kicking) continue;
    if (idle >= limit) {
      await deps.send(moderationCommand("kick", tag, `AFK for ${s.afkMinutes} minutes`)).catch(() => undefined);
      state.delete(key);
      kicked.push(tag);
      await notify(guildId, "moderation.afkKick", { PlayerName: tag, ServerName, Minutes: String(s.afkMinutes) }, { serverIds: [serverId] });
    } else if (s.afkWarn && !prev.warned && idle >= warnAt) {
      prev.warned = true;
      await notify(guildId, "moderation.afkWarn", { PlayerName: tag, Minutes: String(Math.max(1, Math.round((limit - idle) / 60_000))) }, { serverIds: [serverId] });
    }
  }
  return kicked;
}

// ─── RF raid alerts ─────────────────────────────────────────────────────────────────────────────────────

export const MAX_RAID_ALERTS = 3;

export async function addRaidAlert(guildId: string, discordId: string, frequency: number) {
  const f = Math.round(Number(frequency));
  if (!Number.isInteger(f) || f < MIN_FREQUENCY || f > MAX_FREQUENCY) throw new UserError("bad_frequency", `Use a frequency from ${MIN_FREQUENCY} to ${MAX_FREQUENCY}.`);
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!link) throw new UserError("not_linked", "Link your gamertag first, so KOBA knows whose base it is.");
  const mine = await prisma.raidAlertSub.findMany({ where: { guildId, discordId } });
  if (mine.some((m) => m.frequency === f)) return mine.find((m) => m.frequency === f)!;
  if (mine.length >= MAX_RAID_ALERTS) throw new UserError("too_many", `Up to ${MAX_RAID_ALERTS} frequencies each. Remove one first.`);
  return prisma.raidAlertSub.create({ data: { guildId, discordId, gamertag: link.gamertag, frequency: f } });
}

export async function removeRaidAlerts(guildId: string, discordId: string, frequency?: number) {
  return prisma.raidAlertSub.deleteMany({ where: { guildId, discordId, ...(frequency ? { frequency } : {}) } });
}

export const myRaidAlerts = (guildId: string, discordId: string) => prisma.raidAlertSub.findMany({ where: { guildId, discordId }, orderBy: { frequency: "asc" } });

export interface RaidAlert {
  discordId: string;
  gamertag: string;
  frequency: number;
  grid: string;
  serverName: string;
}

/** Frequencies broadcasting at the last check, per server. The first check after a start only sets this. */
const rfActive = new Map<string, Set<number>>();
export const resetRaidState = () => rfActive.clear();

export async function raidTick(serverId: string, deps: Pick<ModDeps, "send" | "now">): Promise<RaidAlert[]> {
  const s = await getModeration(serverId);
  if (!s?.raidAlerts) {
    rfActive.delete(serverId);
    return [];
  }
  const { guildId, name: serverName } = await serverInfo(serverId);
  if (!(await prisma.raidAlertSub.count({ where: { guildId } }))) return [];
  const now = deps.now?.() ?? new Date();
  const reply = String((await deps.send(RF_LIST_COMMAND)) ?? "");
  const masked = maskAddresses(reply).slice(0, 2000);
  if (masked !== s.rfLastReply || !s.rfLastAt || now.getTime() - s.rfLastAt.getTime() > 5 * 60_000) {
    await prisma.moderationSettings.update({ where: { id: s.id }, data: { rfLastReply: masked, rfLastAt: now } });
  }
  const list = parseRfBroadcasters(reply);
  const nowActive = new Set(list.map((b) => b.frequency));
  const before = rfActive.get(serverId);
  rfActive.set(serverId, nowActive);
  if (!before) return [];
  const fresh = [...nowActive].filter((f) => !before.has(f));
  if (!fresh.length) return [];
  const subs = await prisma.raidAlertSub.findMany({ where: { guildId, frequency: { in: fresh } } });
  if (!subs.length) return [];
  const worldSize = (await prisma.serverWipe.findFirst({ where: { serverId, worldSize: { not: null } }, orderBy: { detectedAt: "desc" }, select: { worldSize: true } }))?.worldSize;
  const alerts: RaidAlert[] = [];
  for (const sub of subs) {
    if (sub.lastAlertAt && now.getTime() - sub.lastAlertAt.getTime() < s.raidCooldownMin * 60_000) continue;
    const claim = await prisma.raidAlertSub.updateMany({ where: { id: sub.id, lastAlertAt: sub.lastAlertAt }, data: { lastAlertAt: now } });
    if (!claim.count) continue;
    const pos = list.find((b) => b.frequency === sub.frequency && b.pos)?.pos;
    const grid = pos && worldSize ? gridRef(pos.x, pos.z, worldSize) : "unknown grid";
    alerts.push({ discordId: sub.discordId, gamertag: sub.gamertag, frequency: sub.frequency, grid, serverName });
    await notify(guildId, "raid.alert", { PlayerName: sub.gamertag, Grid: grid, Frequency: String(sub.frequency), ServerName: serverName }, { serverIds: [serverId] });
  }
  return alerts;
}
