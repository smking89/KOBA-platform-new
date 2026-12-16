import { randomBytes } from "node:crypto";
import type { OrpSetting, OrpZone } from "@prisma/client";
import { prisma } from "./db";
import { quoteArg } from "./delivery";
import { UserError } from "./errors";
import { notify } from "./messages";

/**
 * ZORP and ORP, built on the game's custom zones. Commands follow the RCE community server docs:
 *   zones.createcustomzone "Name" (x,y,z) rotation Sphere|Box size pvp npc radiation buildingDamage building
 *   zones.editcustomzone "Name" setting value
 * Where zones overlap the protective value wins, so a "building damage off" zone protects bases even
 * inside other zones. Custom zones don't apply on cargo ships.
 *
 * The dashboard and the Discord bot only write what they want into the database; the bot's zone tick
 * compares it with what the server has (`applied`) and sends the commands. That keeps every RCON call
 * in one place and makes a missed command heal itself on the next tick.
 */

export const ZORP_ZONE = "KOBA-ZORP";
/** ORP zones are boxes this tall, centred at sea level, so bases on hills and in valleys are covered. */
const ORP_HEIGHT = 400;

const b = (v: boolean) => (v ? "1" : "0");
const vec = (...n: number[]) => `(${n.map((x) => Math.round(x * 10) / 10).join(",")})`;

export function createZoneCommand(o: {
  name: string;
  x: number;
  y: number;
  z: number;
  shape: "Sphere" | "Box";
  size: number | [number, number, number];
  pvp: boolean;
  npc: boolean;
  radiation: number;
  buildingDamage: boolean;
  building: boolean;
}): string {
  const size = Array.isArray(o.size) ? vec(...o.size) : String(Math.round(o.size));
  return `zones.createcustomzone ${quoteArg(o.name)} ${vec(o.x, o.y, o.z)} 0 ${o.shape} ${size} ${b(o.pvp)} ${b(o.npc)} ${Math.max(0, Math.round(o.radiation))} ${b(o.buildingDamage)} ${b(o.building)}`;
}

export type ZoneSetting = "enabled" | "allowpvpdamage" | "allownpcdamage" | "allowbuildingdamage" | "allowbuilding" | "radiationdamage" | "showarea" | "color" | "showchatmessage" | "entermessage" | "leavemessage";

export function editZoneCommand(name: string, setting: ZoneSetting, value: string | number | boolean): string {
  const v = typeof value === "boolean" ? b(value) : typeof value === "number" ? String(Math.round(value)) : value;
  const quoted = setting === "entermessage" || setting === "leavemessage" ? quoteArg(v) : v;
  return `zones.editcustomzone ${quoteArg(name)} ${setting} ${quoted}`;
}

export const deleteZoneCommand = (name: string) => `zones.deletecustomzone ${quoteArg(name)}`;

/** "0,255,0" or "#00FF00" → "(0,255,0)". */
export function zoneColour(c: string): string {
  const hex = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c.trim());
  const parts = hex ? hex.slice(1).map((h) => parseInt(h, 16)) : c.split(",").map((n) => Number.parseInt(n, 10));
  const [r = 0, g = 0, bl = 0] = parts.map((n) => (Number.isFinite(n) ? Math.min(255, Math.max(0, n)) : 0));
  return `(${r},${g},${bl})`;
}

// ---------- ZORP ----------

export interface RaidWindow {
  /** 0 = Sunday … 6 = Saturday, in the owner's time zone. */
  day: number;
  /** "HH:MM", 24 h. A window may run past midnight (end < start). */
  start: string;
  end: string;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const mins = (s: string) => {
  const m = HHMM.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
};

export function parseWindows(raw: unknown): RaidWindow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w): w is RaidWindow => !!w && typeof w === "object" && Number.isInteger((w as RaidWindow).day) && HHMM.test(String((w as RaidWindow).start)) && HHMM.test(String((w as RaidWindow).end)))
    .filter((w) => w.day >= 0 && w.day <= 6 && w.start !== w.end)
    .slice(0, 21);
}

/** Day of week and minutes since midnight in a time zone. */
export function localTime(now: Date, timeZone: string): { day: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The window open right now, if any. */
export function openWindow(windows: RaidWindow[], timeZone: string, now: Date): RaidWindow | null {
  const { day, minute } = localTime(now, isValidTimeZone(timeZone) ? timeZone : "UTC");
  for (const w of windows) {
    const s = mins(w.start);
    const e = mins(w.end);
    if (s < e) {
      if (w.day === day && minute >= s && minute < e) return w;
    } else {
      // Runs past midnight: the evening part on its day, the morning part on the next.
      if ((w.day === day && minute >= s) || ((w.day + 1) % 7 === day && minute < e)) return w;
    }
  }
  return null;
}

/** When the next window starts, as "Sat 18:00", or null. */
export function nextWindowLabel(windows: RaidWindow[], timeZone: string, now: Date): string | null {
  if (!windows.length) return null;
  const { day, minute } = localTime(now, isValidTimeZone(timeZone) ? timeZone : "UTC");
  const nowAt = day * 1440 + minute;
  const best = windows
    .map((w) => {
      const at = w.day * 1440 + mins(w.start);
      return { w, wait: (at - nowAt + 7 * 1440) % (7 * 1440) || 7 * 1440 };
    })
    .sort((a, b) => a.wait - b.wait)[0];
  return best ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][best.w.day]} ${best.w.start}` : null;
}

/** What the ZORP zone should be now: "off" when ZORP is off, "open" in a raid window, else "protected". */
export function zorpWanted(s: { enabled: boolean; windows: unknown; timeZone: string }, now: Date): "off" | "open" | "protected" {
  if (!s.enabled) return "off";
  return openWindow(parseWindows(s.windows), s.timeZone, now) ? "open" : "protected";
}

/** Commands to move the ZORP zone from `from` to `to`. The zone covers the whole map plus a margin. */
export function zorpCommands(from: string, to: "off" | "open" | "protected", worldSize: number): string[] {
  if (from === to) return [];
  const cmds: string[] = [];
  if (from === "none") {
    const side = worldSize + 1000;
    cmds.push(createZoneCommand({ name: ZORP_ZONE, x: 0, y: 0, z: 0, shape: "Box", size: [side, 2000, side], pvp: true, npc: true, radiation: 0, buildingDamage: false, building: true }));
    cmds.push(editZoneCommand(ZORP_ZONE, "showarea", false));
    cmds.push(editZoneCommand(ZORP_ZONE, "showchatmessage", false));
  }
  // Open = the zone is switched off, so building damage follows the server's normal rules.
  cmds.push(editZoneCommand(ZORP_ZONE, "enabled", to === "protected"));
  return cmds;
}

export async function saveZorp(serverId: string, input: { enabled: boolean; windows: unknown; timeZone: string }) {
  const windows = parseWindows(input.windows);
  const timeZone = isValidTimeZone(input.timeZone) ? input.timeZone : "UTC";
  return prisma.zorpSetting.upsert({
    where: { serverId },
    create: { serverId, enabled: input.enabled, windows: windows as object[], timeZone },
    update: { enabled: input.enabled, windows: windows as object[], timeZone },
  });
}

// ---------- ORP ----------

export type OrpState = "pending" | "protected" | "unprotected" | "removed";

function stateFlags(s: OrpSetting, state: "protected" | "unprotected") {
  const p = state === "protected";
  return {
    pvp: p ? s.pPvp : s.uPvp,
    npc: p ? s.pNpc : s.uNpc,
    buildingDamage: p ? s.pBuildingDamage : s.uBuildingDamage,
    building: p ? s.pBuilding : s.uBuilding,
    radiation: (p ? s.pRadiation : s.uRadiation) ? 10 : 0,
    color: zoneColour(p ? s.pColor : s.uColor),
  };
}

/** Commands to bring one ORP zone from `applied` to `state`. Pending zones exist but don't protect yet. */
export function orpCommands(zone: Pick<OrpZone, "zoneName" | "x" | "y" | "z" | "applied" | "state">, s: OrpSetting): string[] {
  const { zoneName: name, applied } = zone;
  const want = zone.state as OrpState;
  if (want === applied) return [];
  if (want === "removed") return applied === "none" ? [] : [deleteZoneCommand(name)];
  const look = want === "protected" ? "protected" : "unprotected";
  const f = stateFlags(s, look);
  const cmds: string[] = [];
  if (applied === "none" || applied === "removed") {
    cmds.push(createZoneCommand({ name, x: zone.x, y: 0, z: zone.z, shape: "Box", size: [s.size * 2, ORP_HEIGHT, s.size * 2], pvp: f.pvp, npc: f.npc, radiation: f.radiation, buildingDamage: f.buildingDamage, building: f.building }));
    cmds.push(editZoneCommand(name, "showarea", true));
  } else {
    cmds.push(editZoneCommand(name, "allowpvpdamage", f.pvp));
    cmds.push(editZoneCommand(name, "allownpcdamage", f.npc));
    cmds.push(editZoneCommand(name, "allowbuildingdamage", f.buildingDamage));
    cmds.push(editZoneCommand(name, "allowbuilding", f.building));
    cmds.push(editZoneCommand(name, "radiationdamage", f.radiation));
  }
  cmds.push(editZoneCommand(name, "color", f.color));
  return cmds;
}

export function newOrpZoneName(): string {
  return `ORP-${randomBytes(4).toString("hex")}`;
}

/** What each ORP zone should be now, from who is online. */
export async function orpWanted(serverId: string, now = new Date()) {
  const setting = await prisma.orpSetting.findUnique({ where: { serverId } });
  const zones = await prisma.orpZone.findMany({ where: { serverId, OR: [{ state: { not: "removed" } }, { applied: { notIn: ["removed", "none"] } }] } });
  if (!setting) return { setting, changes: [] as { zone: OrpZone; to: OrpState; who: string | null }[] };
  const keys = [...new Set(zones.flatMap((z) => z.members))];
  const presence = await prisma.playerPresence.findMany({ where: { serverId, key: { in: keys } } });
  const byKey = new Map(presence.map((p) => [p.key, p]));
  const cutoff = now.getTime() - setting.offlineMinutes * 60_000;
  const changes: { zone: OrpZone; to: OrpState; who: string | null }[] = [];
  for (const z of zones) {
    if (z.state === "removed") continue;
    let to: OrpState;
    let who: string | null = null;
    if (!setting.enabled) to = "unprotected";
    else if (z.activeAt > now) to = "pending";
    else {
      const online = z.members.map((k) => byKey.get(k)).find((p) => p && (p.online || p.lastSeen.getTime() > cutoff));
      who = online?.gamertag ?? null;
      to = online ? "unprotected" : "protected";
    }
    if (to !== z.state) changes.push({ zone: z, to, who });
  }
  return { setting, changes };
}

/**
 * One pass for one server: works out ZORP and ORP, sends what changed with `send`, and records it.
 * A command that fails leaves `applied` as it was, so the next pass tries again.
 */
export async function zoneTick(serverId: string, send: (cmd: string) => Promise<unknown>, now = new Date()) {
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { id: true, guildId: true, name: true, mapWorldSize: true } });
  if (!server) return;

  // ZORP
  const z = await prisma.zorpSetting.findUnique({ where: { serverId } });
  if (z) {
    const want = zorpWanted(z, now);
    const cmds = zorpCommands(z.state, want, server.mapWorldSize);
    if (cmds.length && !(z.state === "none" && want === "off")) {
      for (const c of cmds) await send(c);
      await prisma.zorpSetting.update({ where: { id: z.id }, data: { state: want, stateAt: now } });
      const windows = parseWindows(z.windows);
      const values = { ServerName: server.name, EndsAt: openWindow(windows, z.timeZone, now)?.end ?? "", NextAt: nextWindowLabel(windows, z.timeZone, now) ?? "" };
      const key =
        z.state === "none" || z.state === "off"
          ? want === "protected" ? "zorp.on" : "zorp.raidStart"
          : want === "off" ? "zorp.off" : want === "open" ? "zorp.raidStart" : "zorp.raidEnd";
      await notify(server.guildId, key, values, { serverIds: [serverId] });
    }
  }

  // ORP: first record what each zone should be, then bring the server in line.
  const { setting, changes } = await orpWanted(serverId, now);
  for (const c of changes) {
    await prisma.orpZone.update({ where: { id: c.zone.id }, data: { state: c.to, stateAt: now } });
    if (c.to === "protected" || (c.to === "unprotected" && c.zone.state === "protected")) {
      await notify(server.guildId, c.to === "protected" ? "orp.protected" : "orp.unprotected", { PlayerName: c.who ?? c.zone.ownerTag, Zone: `${c.zone.ownerTag} base` }, { serverIds: [serverId] });
    }
  }
  if (!setting) return;
  const zones = await prisma.orpZone.findMany({ where: { serverId } });
  for (const zone of zones) {
    // Pending zones are made in their unprotected look.
    const target = zone.state === "pending" ? "unprotected" : zone.state;
    if (target === zone.applied) continue;
    const cmds = orpCommands({ ...zone, state: target }, setting);
    for (const c of cmds) await send(c);
    if (target === "removed") await prisma.orpZone.delete({ where: { id: zone.id } });
    else await prisma.orpZone.update({ where: { id: zone.id }, data: { applied: target } });
  }
}

/** A player turns ORP on for their base. Members are gamertags (owner first). */
export async function createOrp(input: { serverId: string; ownerTag: string; ownerDiscordId?: string | null; members: string[]; x: number; z: number; now?: Date }) {
  const now = input.now ?? new Date();
  const setting = await prisma.orpSetting.findUnique({ where: { serverId: input.serverId } });
  if (!setting?.enabled) throw new UserError("orp_off", "ORP is not switched on for this server.");
  const server = await prisma.gameServer.findUnique({ where: { id: input.serverId }, select: { guildId: true, mapWorldSize: true } });
  if (!server) throw new UserError("no_server", "That server doesn't exist.");
  const half = server.mapWorldSize / 2;
  if (!Number.isFinite(input.x) || !Number.isFinite(input.z) || Math.abs(input.x) > half || Math.abs(input.z) > half) throw new UserError("off_map", "Pick a spot on the map.");
  const ownerKey = input.ownerTag.toLowerCase();
  const members = [...new Set([ownerKey, ...input.members.map((m) => m.trim().toLowerCase()).filter(Boolean)])];
  if (members.length > setting.maxMembers) throw new UserError("too_many", `An ORP can cover at most ${setting.maxMembers} players.`);
  const mine = await prisma.orpZone.count({ where: { serverId: input.serverId, state: { not: "removed" }, members: { hasSome: members } } });
  if (mine >= setting.maxPerTeam) throw new UserError("limit", `Your team already has ${mine} ORP zone${mine === 1 ? "" : "s"}. The limit is ${setting.maxPerTeam}.`);
  // Zones must not overlap, or one team could protect another's base.
  const near = await prisma.orpZone.findMany({ where: { serverId: input.serverId, state: { not: "removed" } }, select: { x: true, z: true } });
  if (near.some((n) => Math.abs(n.x - input.x) < setting.size * 2 && Math.abs(n.z - input.z) < setting.size * 2)) {
    throw new UserError("overlap", "That spot is too close to another ORP. Pick the middle of your own base.");
  }
  const zone = await prisma.orpZone.create({
    data: {
      serverId: input.serverId,
      zoneName: newOrpZoneName(),
      ownerKey,
      ownerTag: input.ownerTag,
      ownerDiscordId: input.ownerDiscordId ?? null,
      members,
      x: input.x,
      z: input.z,
      activeAt: new Date(now.getTime() + setting.delayMinutes * 60_000),
    },
  });
  await notify(server.guildId, "orp.created", { PlayerName: input.ownerTag, Zone: `${input.ownerTag} base`, Delay: `${setting.delayMinutes} minutes` }, { serverIds: [input.serverId] });
  return zone;
}

/** Owner (or staff with `force`) removes an ORP. The bot deletes the zone on its next pass. */
export async function removeOrp(zoneId: string, by: { ownerKey?: string; force?: boolean }) {
  const zone = await prisma.orpZone.findUnique({ where: { id: zoneId }, include: { server: { select: { guildId: true } } } });
  if (!zone || zone.state === "removed") return null;
  if (!by.force) {
    const setting = await prisma.orpSetting.findUnique({ where: { serverId: zone.serverId } });
    if (zone.ownerKey !== by.ownerKey?.toLowerCase()) throw new UserError("not_owner", "Only the player who made this ORP can remove it.");
    if (!setting?.playersCanDelete) throw new UserError("staff_only", "On this server only staff can remove an ORP.");
  }
  await prisma.orpZone.update({ where: { id: zoneId }, data: { state: "removed" } });
  await notify(zone.server.guildId, "orp.removed", { PlayerName: zone.ownerTag, Zone: `${zone.ownerTag} base` }, { serverIds: [zone.serverId] });
  return zone;
}

/** The ORP a linked player owns or is part of on a server. */
export function playerOrps(serverId: string, gamertag: string) {
  return prisma.orpZone.findMany({ where: { serverId, state: { not: "removed" }, members: { has: gamertag.toLowerCase() } }, orderBy: { createdAt: "asc" } });
}
