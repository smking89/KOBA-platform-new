"use server";

import { redirect } from "next/navigation";
import { rankedPlayerLevel, UserError, createOrp, prisma, removeOrp } from "@kobabot/core";
import { requireDiscordSession } from "@/lib/session";

function go(guildId: string, serverId: string, p: Record<string, string>): never {
  redirect(`/me/${guildId}/orp?${new URLSearchParams({ server: serverId, ...p })}`);
}

async function linked(guildId: string) {
  const session = await requireDiscordSession(`/me/${guildId}/orp`);
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: session.discordId } } });
  if (!link) redirect(`/me/${guildId}/orp`);
  return { session, link };
}

export async function createOrpAction(guildId: string, serverId: string, fd: FormData) {
  const { session, link } = await linked(guildId);
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, include: { orp: true } });
  if (!server?.orp?.enabled) go(guildId, serverId, { error: "ORP isn't switched on for that server." });
  if (server.orp.requiredLevel > 0 && (await rankedPlayerLevel(link.gamertag)) < server.orp.requiredLevel) {
    go(guildId, serverId, { error: `You need to be level ${server.orp.requiredLevel} to use ORP here.` });
  }
  const x = Number(fd.get("x"));
  const z = Number(fd.get("z"));
  if (String(fd.get("x") ?? "") === "") go(guildId, serverId, { error: "Tap your base on the map first." });
  const members = String(fd.get("members") ?? "")
    .split(/[\n,]/)
    .map((m) => m.trim())
    .filter((m) => /^[\p{L}\p{N} _.\-]{2,32}$/u.test(m));
  try {
    await createOrp({ serverId, ownerTag: link.gamertag, ownerDiscordId: session.discordId, members, x, z });
  } catch (e) {
    go(guildId, serverId, { error: e instanceof UserError ? e.message : "Something went wrong. Try again." });
  }
  go(guildId, serverId, { saved: "on" });
}

export async function removeOrpPlayerAction(guildId: string, serverId: string, zoneId: string) {
  const { link } = await linked(guildId);
  const zone = await prisma.orpZone.findFirst({ where: { id: zoneId, serverId, server: { guildId } } });
  try {
    if (zone) await removeOrp(zone.id, { ownerKey: link.gamertag });
  } catch (e) {
    go(guildId, serverId, { error: e instanceof UserError ? e.message : "Something went wrong. Try again." });
  }
  go(guildId, serverId, { saved: "off" });
}
