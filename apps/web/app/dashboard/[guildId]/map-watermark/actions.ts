"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, cleanMark, hasPaidPlan, prisma, saveMapMark } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (g: string) => `/dashboard/${g}/map-watermark`;
const back = (g: string, p: Record<string, string>): never => redirect(`${path(g)}?${new URLSearchParams(p)}`);

export async function uploadMarkAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const file = fd.get("file");
  try {
    if (!(file instanceof File) || file.size === 0) throw new UserError("no_file", "Choose a picture first.");
    if (file.size > 512 * 1024) throw new UserError("too_big", "That picture is too big (512 KB max).");
    await saveMapMark({ guildId, userId: session.userId, source: "web", filename: file.name }, new Uint8Array(await file.arrayBuffer()));
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "maps.mark_upload" } });
  } catch (e) {
    back(guildId, { error: e instanceof UserError ? e.message : "That picture couldn't be used. Try another." });
  }
  revalidatePath(path(guildId));
  back(guildId, { saved: "1" });
}

export async function saveMarkStyleAction(guildId: string, fd: FormData) {
  const { session, guild } = await requireGuild(guildId);
  if (!hasPaidPlan(guild)) back(guildId, { error: "Your own watermark comes with Pro and Max." });
  const s = cleanMark({ opacity: Number(fd.get("opacity")) / 100, size: Number(fd.get("size")) / 100, position: fd.get("position") });
  await prisma.guild.update({ where: { id: guildId }, data: { mapMarkOpacity: s.opacity, mapMarkSize: s.size, mapMarkPos: s.position } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "maps.mark_style", details: s } });
  revalidatePath(path(guildId));
  back(guildId, { saved: "1" });
}

export async function removeMarkAction(guildId: string) {
  const { session } = await requireGuild(guildId);
  await prisma.guild.update({ where: { id: guildId }, data: { mapMark: null, mapMarkSha: null } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "maps.mark_remove" } });
  revalidatePath(path(guildId));
  back(guildId, { saved: "removed" });
}
