"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  UserError,
  WebRcon,
  decryptSecret,
  parsePrintPos,
  printPosCommand,
  prisma,
  resetCooldowns,
  saveEmoteBind,
  savePortal,
  saveRide,
  saveTeleportPoint,
  saveTeamCombatSettings,
  saveTravelSettings,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (guildId: string) => `/dashboard/${guildId}/travel`;
function go(guildId: string, p: Record<string, string | undefined>): never {
  const q = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]));
  redirect(`${path(guildId)}?${q}`);
}

async function own(guildId: string, serverId: string) {
  const { session } = await requireGuild(guildId);
  const s = await prisma.gameServer.findFirst({ where: { id: serverId, guildId } });
  if (!s) redirect(path(guildId));
  return { session, server: s };
}

const lines = (v: FormDataEntryValue | null) => String(v ?? "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const on = (fd: FormData, k: string) => fd.get(k) === "on";

/** "x, y, z" per line → spots. */
function spots(v: FormDataEntryValue | null) {
  return lines(v)
    .map((l) => l.replace(/[()]/g, "").split(/[\s,]+/).filter(Boolean).map(Number))
    .filter((n) => n.length === 3 && n.every(Number.isFinite))
    .map(([x, y, z]) => ({ x: x!, y: y!, z: z! }));
}

const message = (e: unknown) => (e instanceof UserError ? e.message : e instanceof Error ? e.message : "Couldn't save.");

export async function saveHomeAction(guildId: string, serverId: string, fd: FormData) {
  const { session } = await own(guildId, serverId);
  let error = "";
  try {
    const s = await saveTravelSettings(serverId, {
      homeEnabled: on(fd, "homeEnabled"),
      homeEmote: fd.get("homeEmote"),
      homeChat: fd.get("homeChat"),
      homeDelaySec: fd.get("homeDelaySec"),
      homeStandStill: on(fd, "homeStandStill"),
      homeCooldownMin: fd.get("homeCooldownMin"),
      homeRoleId: fd.get("homeRoleId"),
      homeBlockFrom: fd.getAll("homeBlockFrom"),
      homeNoMonuments: on(fd, "homeNoMonuments"),
      blacklist: lines(fd.get("blacklist")),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.home", target: serverId, details: { enabled: s.homeEnabled, emote: s.homeEmote } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "home", ...(error ? { error } : { saved: "home" }) });
}

export async function saveCombatAction(guildId: string, serverId: string, fd: FormData) {
  const { session } = await own(guildId, serverId);
  let error = "";
  try {
    const s = await saveTeamCombatSettings(serverId, {
      combatOn: on(fd, "combatOn"),
      combatSec: fd.get("combatSec"),
      combatTeleports: on(fd, "combatTeleports"),
      combatRides: on(fd, "combatRides"),
      combatKits: on(fd, "combatKits"),
      teamTpOn: on(fd, "teamTpOn"),
      teamSummonOn: on(fd, "teamSummonOn"),
      teamRoleId: fd.get("teamRoleId"),
      teamDelaySec: fd.get("teamDelaySec"),
      teamCooldownMin: fd.get("teamCooldownMin"),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.combat", target: serverId, details: { combat: s.combatOn, seconds: s.combatSec, teamTp: s.teamTpOn, teamSummon: s.teamSummonOn } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "combat", ...(error ? { error } : { saved: "combat" }) });
}

export async function deleteHomeAction(guildId: string, serverId: string, homeId: string) {
  const { session } = await own(guildId, serverId);
  const h = await prisma.playerHome.findFirst({ where: { id: homeId, serverId } });
  if (h) {
    await prisma.playerHome.delete({ where: { id: h.id } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.home.delete", target: h.gamertag } });
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "home", saved: "deleted" });
}

export async function savePointAction(guildId: string, serverId: string, pointId: string | null, fd: FormData) {
  const { session } = await own(guildId, serverId);
  let error = "";
  let id = pointId ?? undefined;
  try {
    const p = await saveTeleportPoint(
      guildId,
      serverId,
      {
        name: fd.get("name"),
        enabled: on(fd, "enabled"),
        emote: fd.get("emote"),
        chat: fd.get("chat"),
        positions: spots(fd.get("positions")),
        delaySec: fd.get("delaySec"),
        killFirst: on(fd, "killFirst"),
        kitName: fd.get("kitName"),
        playerCooldownMin: fd.get("playerCooldownMin"),
        serverCooldownMin: fd.get("serverCooldownMin"),
        roleId: fd.get("roleId"),
        costCurrencyId: fd.get("costCurrencyId"),
        costAmount: fd.get("costAmount"),
        blockFrom: fd.getAll("blockFrom"),
      },
      id,
    );
    id = p.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: pointId ? "travel.point.update" : "travel.point.create", target: p.id, details: { name: p.name } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "teleports", ...(error ? { error, edit: id ?? "new" } : { saved: "point" }) });
}

export async function deletePointAction(guildId: string, serverId: string, pointId: string) {
  const { session } = await own(guildId, serverId);
  const n = await prisma.teleportPoint.deleteMany({ where: { id: pointId, serverId } });
  if (n.count) {
    await prisma.playerCooldown.deleteMany({ where: { serverId, system: `tp:${pointId}` } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.point.delete", target: pointId } });
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "teleports", saved: "deleted" });
}

export async function saveBindAction(guildId: string, serverId: string, bindId: string | null, fd: FormData) {
  const { session } = await own(guildId, serverId);
  let error = "";
  let id = bindId ?? undefined;
  const action = String(fd.get("action") ?? "kit");
  let items: unknown = [];
  try {
    items = JSON.parse(String(fd.get("gameItems") ?? "[]"));
  } catch {
    items = [];
  }
  try {
    const entity = String(fd.get("entity") ?? "") === "custom" ? fd.get("customEntity") : fd.get("entity");
    const b = await saveEmoteBind(
      serverId,
      {
        name: fd.get("name"),
        enabled: on(fd, "enabled"),
        emote: fd.get("emote"),
        chat: fd.get("chat"),
        roleId: fd.get("roleId"),
        action,
        kitName: fd.get("kitName"),
        items,
        entity,
        offsetX: fd.get("offsetX"),
        offsetY: fd.get("offsetY"),
        offsetZ: fd.get("offsetZ"),
        commands: lines(fd.get("commands")),
        cooldownMin: fd.get("cooldownMin"),
        blockIn: fd.getAll("blockIn"),
        primer: fd.get("primer"),
        comboSec: fd.get("comboSec"),
      },
      id,
    );
    id = b.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: bindId ? "travel.bind.update" : "travel.bind.create", target: b.id, details: { name: b.name, action: b.action } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "binds", ...(error ? { error, edit: id ?? "new", action } : { saved: "bind" }) });
}

export async function deleteBindAction(guildId: string, serverId: string, bindId: string) {
  const { session } = await own(guildId, serverId);
  const n = await prisma.emoteBind.deleteMany({ where: { id: bindId, serverId } });
  if (n.count) {
    await prisma.playerCooldown.deleteMany({ where: { serverId, system: `bind:${bindId}` } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.bind.delete", target: bindId } });
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "binds", saved: "deleted" });
}

export async function saveRideAction(guildId: string, serverId: string, rideId: string | null, fd: FormData) {
  const { session } = await own(guildId, serverId);
  let error = "";
  let id = rideId ?? undefined;
  try {
    const entity = String(fd.get("entity") ?? "") === "custom" ? fd.get("customEntity") : fd.get("entity");
    const r = await saveRide(
      serverId,
      {
        name: fd.get("name"),
        enabled: on(fd, "enabled"),
        emote: fd.get("emote"),
        chat: fd.get("chat"),
        roleId: fd.get("roleId"),
        entity,
        ahead: fd.get("ahead"),
        up: fd.get("up"),
        fuel: fd.get("fuel"),
        cooldownMin: fd.get("cooldownMin"),
        blockIn: fd.getAll("blockIn"),
      },
      id,
    );
    id = r.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: rideId ? "travel.ride.update" : "travel.ride.create", target: r.id, details: { name: r.name, entity: r.entity } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "rides", ...(error ? { error, edit: id ?? "new" } : { saved: "ride" }) });
}

export async function deleteRideAction(guildId: string, serverId: string, rideId: string) {
  const { session } = await own(guildId, serverId);
  const n = await prisma.rideVehicle.deleteMany({ where: { id: rideId, serverId } });
  if (n.count) {
    await prisma.playerCooldown.deleteMany({ where: { serverId, system: { in: [`ride:${rideId}`, `confirm:ride:${rideId}`] } } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.ride.delete", target: rideId } });
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "rides", saved: "deleted" });
}

/** "x, y, z" → three numbers, or empty strings when it isn't a spot. */
function xyz(v: FormDataEntryValue | null): [string, string, string] {
  const n = String(v ?? "").replace(/[()]/g, "").split(/[\s,]+/).filter(Boolean);
  return n.length === 3 && n.every((x) => Number.isFinite(Number(x))) ? [n[0]!, n[1]!, n[2]!] : ["", "", ""];
}

export async function savePortalAction(guildId: string, serverId: string, portalId: string | null, fd: FormData) {
  const { session } = await own(guildId, serverId);
  let error = "";
  let id = portalId ?? undefined;
  const [entryX, entryY, entryZ] = xyz(fd.get("entry"));
  const [exitX, exitY, exitZ] = xyz(fd.get("exit"));
  try {
    const p = await savePortal(
      serverId,
      {
        name: fd.get("name"),
        enabled: on(fd, "enabled"),
        entryX, entryY, entryZ, exitX, exitY, exitZ,
        radius: fd.get("radius"),
        twoWay: on(fd, "twoWay"),
        cooldownMin: fd.get("cooldownMin"),
        kitName: fd.get("kitName"),
        kitOnly: on(fd, "kitOnly"),
        killFirst: on(fd, "killFirst"),
        roleId: fd.get("roleId"),
      },
      id,
    );
    id = p.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: portalId ? "travel.portal.update" : "travel.portal.create", target: p.id, details: { name: p.name } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  const keep = error ? { entry: String(fd.get("entry") ?? ""), exit: String(fd.get("exit") ?? "") } : {};
  go(guildId, { server: serverId, tab: "portals", ...(error ? { error, edit: id ?? "new", ...keep } : { saved: "portal" }) });
}

export async function deletePortalAction(guildId: string, serverId: string, portalId: string) {
  const { session } = await own(guildId, serverId);
  const n = await prisma.portal.deleteMany({ where: { id: portalId, serverId } });
  if (n.count) {
    await prisma.playerCooldown.deleteMany({ where: { serverId, system: `portal:${portalId}` } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.portal.delete", target: portalId } });
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "portals", saved: "deleted" });
}

export async function resetCooldownAction(guildId: string, serverId: string, opts: { id?: string; system?: string }) {
  const { session } = await own(guildId, serverId);
  const n = await resetCooldowns(serverId, opts);
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "travel.cooldown.reset", target: serverId, details: { ...opts, cleared: n } } });
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "cooldowns", saved: "reset" });
}

/**
 * Asks the console where a player stands (printpos) and returns to the page with that spot in the query
 * (as `field`, default "spot"), so the form fills it in. Used by Teleports and binds and World builders.
 */
export async function grabSpotAction(guildId: string, serverId: string, back: { page: "travel" | "builders" | "events"; field?: string; params: Record<string, string> }, fd: FormData) {
  const { server } = await own(guildId, serverId);
  const to = (p: Record<string, string>): never => redirect(`/dashboard/${guildId}/${back.page}?${new URLSearchParams({ server: serverId, ...back.params, ...p })}`);
  const player = String(fd.get("player") ?? "").trim().slice(0, 64);
  if (!player) to({ error: "Type the gamertag of a player who is online." });
  const rcon = new WebRcon({ host: server.host, port: server.rconPort, password: decryptSecret(server.rconPasswordEnc), timeoutMs: 8_000 });
  let spot = "";
  let error = "";
  try {
    const p = parsePrintPos(await rcon.send(printPosCommand(player)));
    if (p) spot = `${p.x}, ${p.y}, ${p.z}`;
    else error = `The console didn't give a position for ${player}. Check they are online and the name is exact.`;
  } catch (e) {
    error = `Couldn't reach the server: ${e instanceof Error ? e.message : String(e)}`;
  } finally {
    rcon.close();
  }
  to(error ? { error } : { [back.field ?? "spot"]: spot });
}
