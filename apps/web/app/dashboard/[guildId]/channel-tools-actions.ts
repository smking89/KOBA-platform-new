"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, prisma, saveFaq, saveStatChannel } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const go = (path: string, error: string, saved: string): never => redirect(`${path}?${error ? `error=${encodeURIComponent(error)}` : `saved=${saved}`}`);
const msg = (e: unknown) => (e instanceof UserError ? e.message : "Couldn't save.");

export async function saveStatChannelAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/stats-channels`;
  let error = "";
  try {
    const row = await saveStatChannel(guildId, { channelId: String(fd.get("channelId") ?? ""), serverId: String(fd.get("serverId") ?? "") || null, template: String(fd.get("template") ?? "") });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "stats_channel.save", target: row.channelId, details: { template: row.template } } });
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path);
  go(path, error, "1");
}

export async function deleteStatChannelAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/stats-channels`;
  await prisma.statChannel.deleteMany({ where: { id, guildId } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "stats_channel.delete", target: id } });
  revalidatePath(path);
  go(path, "", "deleted");
}

export async function saveFaqAction(guildId: string, id: string | null, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/faq`;
  let error = "";
  try {
    const e = await saveFaq(guildId, { keywords: String(fd.get("keywords") ?? ""), answer: String(fd.get("answer") ?? ""), channelIds: fd.getAll("channelIds").map(String), enabled: fd.get("enabled") === "on" }, id ?? undefined);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: id ? "faq.update" : "faq.create", target: e.keywords[0] ?? "" } });
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path);
  go(path, error, "1");
}

export async function deleteFaqAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/faq`;
  await prisma.faqEntry.deleteMany({ where: { id, guildId } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "faq.delete", target: id } });
  revalidatePath(path);
  go(path, "", "deleted");
}
