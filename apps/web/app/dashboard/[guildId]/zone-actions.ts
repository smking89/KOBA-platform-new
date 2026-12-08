"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma, removeOrp, saveZorp } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

function go(guildId: string, serverId: string, p: Record<string, string>): never {
  redirect(`/dashboard/${guildId}/zones?${new URLSearchParams({ server: serverId, ...p })}`);
}

async function ownServer(guildId: string, serverId: string) {
  const { session } = await requireGuild(guildId);
  const s = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { id: true } });
  if (!s) redirect(`/dashboard/${guildId}/zones`);
  return session;
}

export async function saveZorpAction(guildId: string, serverId: string, fd: FormData) {
  const session = await ownServer(guildId, serverId);
  let windows: unknown = [];
  try {
    windows = JSON.parse(String(fd.get("windows") ?? "[]"));
  } catch {
    go(guildId, serverId, { error: "Those raid windows couldn't be read. Try again." });
  }
  const saved = await saveZorp(serverId, { enabled: fd.get("enabled") === "on", windows, timeZone: String(fd.get("timeZone") ?? "UTC") });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "zorp.update", target: serverId, details: { enabled: saved.enabled, windows: saved.windows, timeZone: saved.timeZone } } });
  revalidatePath(`/dashboard/${guildId}/zones`);
  go(guildId, serverId, { saved: "zorp" });
}

export async function saveOrpAction(guildId: string, serverId: string, fd: FormData) {
  const session = await ownServer(guildId, serverId);
  const int = (k: string, min: number, max: number, d: number) => {
    const n = Number.parseInt(String(fd.get(k) ?? ""), 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const on = (k: string) => fd.get(k) === "on";
  const rgb = (k: string, d: string) => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(fd.get(k) ?? ""));
    return m ? m.slice(1).map((h) => parseInt(h, 16)).join(",") : d;
  };
  const data = {
    enabled: on("enabled"),
    size: int("size", 10, 150, 40),
    maxMembers: int("maxMembers", 1, 12, 4),
    maxPerTeam: int("maxPerTeam", 1, 5, 1),
    delayMinutes: int("delayMinutes", 0, 1440, 10),
    offlineMinutes: int("offlineMinutes", 0, 240, 15),
    requiredLevel: int("requiredLevel", 0, 500, 0),
    playersCanDelete: on("playersCanDelete"),
    pPvp: on("pPvp"),
    pNpc: on("pNpc"),
    pBuildingDamage: on("pBuildingDamage"),
    pBuilding: on("pBuilding"),
    pRadiation: on("pRadiation"),
    pColor: rgb("pColor", "0,255,0"),
    uPvp: on("uPvp"),
    uNpc: on("uNpc"),
    uBuildingDamage: on("uBuildingDamage"),
    uBuilding: on("uBuilding"),
    uRadiation: on("uRadiation"),
    uColor: rgb("uColor", "255,0,0"),
  };
  await prisma.$transaction([
    prisma.orpSetting.upsert({ where: { serverId }, create: { serverId, ...data }, update: data }),
    // New rules apply to every zone: mark them so the bot re-sends their settings.
    prisma.orpZone.updateMany({ where: { serverId, applied: { in: ["protected", "unprotected"] } }, data: { applied: "stale" } }),
  ]);
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "orp.update", target: serverId, details: data } });
  revalidatePath(`/dashboard/${guildId}/zones`);
  go(guildId, serverId, { saved: "orp" });
}

export async function removeOrpAction(guildId: string, serverId: string, zoneId: string) {
  const session = await ownServer(guildId, serverId);
  const zone = await prisma.orpZone.findFirst({ where: { id: zoneId, serverId } });
  if (zone) {
    await removeOrp(zone.id, { force: true });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "orp.remove", target: zone.id, details: { owner: zone.ownerTag } } });
  }
  revalidatePath(`/dashboard/${guildId}/zones`);
  go(guildId, serverId, { saved: "removed" });
}
