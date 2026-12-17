"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { WebRcon, cleanCustomEvent, createCustomEvent, decryptSecret, deleteCustomEvent, prisma, refreshMonuments } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const page = (guildId: string, serverId: string) => `/dashboard/${guildId}/servers/${serverId}`;
const back = (guildId: string, serverId: string, p: Record<string, string>): never => redirect(`${page(guildId, serverId)}?${new URLSearchParams({ tab: "live", ...p })}`);

export async function addCustomEvent(guildId: string, serverId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { mapWorldSize: true } });
  if (!server) back(guildId, serverId, { error: "Server not found." });
  let error = "";
  try {
    // The form sends the local start time and the browser's offset, so the time is the owner's own.
    const local = String(fd.get("startsAt") ?? "");
    const offset = Number(fd.get("tzOffset") ?? 0);
    const startsAt = local ? new Date(new Date(`${local}:00Z`).getTime() + (Number.isFinite(offset) ? offset : 0) * 60_000).toISOString() : "";
    const input = cleanCustomEvent({ title: fd.get("title"), note: fd.get("note"), x: fd.get("x"), z: fd.get("z"), startsAt, minutes: fd.get("minutes"), announce: fd.get("announce") }, server!.mapWorldSize);
    const e = await createCustomEvent(guildId, serverId, input, session.userId);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "event.create", target: e.id, details: { title: e.title, serverId } } });
  } catch (err) {
    error = err instanceof Error ? err.message : "Couldn't save the event.";
  }
  revalidatePath(page(guildId, serverId));
  back(guildId, serverId, error ? { error } : { saved: "event" });
}

export async function removeCustomEvent(guildId: string, serverId: string, eventId: string) {
  const { session } = await requireGuild(guildId);
  await deleteCustomEvent(guildId, eventId);
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "event.delete", target: eventId, details: { serverId } } });
  revalidatePath(page(guildId, serverId));
  back(guildId, serverId, { saved: "deleted" });
}

/** Asks the server for its monuments now (normally the bot does this each day). */
export async function refreshServerMonuments(guildId: string, serverId: string) {
  await requireGuild(guildId);
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId } });
  if (!server) back(guildId, serverId, { error: "Server not found." });
  const rcon = new WebRcon({ host: server!.host, port: server!.rconPort, password: decryptSecret(server!.rconPasswordEnc), timeoutMs: 10_000 });
  let result: Record<string, string>;
  try {
    const n = await refreshMonuments(serverId, (cmd) => rcon.sendCollect(cmd));
    result = n.positions || n.spawned ? { read: String(n.spawned || n.positions) } : { readError: "The server didn't list any monuments. Check that your RCON login is the owner login." };
  } catch (err) {
    result = { readError: `Couldn't reach the server: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    rcon.close();
  }
  revalidatePath(page(guildId, serverId));
  // Back to the Monuments card itself, so the result shows where the button was pressed.
  redirect(`${page(guildId, serverId)}?${new URLSearchParams({ ...result, at: String(Date.now()) })}#monuments`);
}

/**
 * Item damage on or off over RCON (debug.disablecondition 1 or 0). RCE has no per-item condition, only this
 * server-wide switch. The host panel's Item Settings > Disable Item Damage does the same and survives restarts.
 */
export async function setItemDamage(guildId: string, serverId: string, off: boolean) {
  const { session } = await requireGuild(guildId);
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId } });
  if (!server) back(guildId, serverId, { error: "Server not found." });
  const cmd = `debug.disablecondition ${off ? 1 : 0}`;
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "server.itemdamage", target: `${server!.name}: ${off ? "off" : "on"}` } });
  const rcon = new WebRcon({ host: server!.host, port: server!.rconPort, password: decryptSecret(server!.rconPasswordEnc), timeoutMs: 10_000 });
  let error = "";
  try {
    await rcon.send(cmd);
  } catch (e) {
    error = `Couldn't reach the server: ${e instanceof Error ? e.message : String(e)}`;
  } finally {
    rcon.close();
  }
  back(guildId, serverId, error ? { error } : { saved: off ? "damageoff" : "damageon" });
}
