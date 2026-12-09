"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, prisma, saveLfgSettings, saveTicketSettings } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const num = (fd: FormData, k: string) => Number(String(fd.get(k) ?? "").trim()) || 0;

async function run(guildId: string, page: string, fn: () => Promise<unknown>): Promise<never> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof UserError) redirect(`/dashboard/${guildId}${page}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath(`/dashboard/${guildId}${page}`);
  redirect(`/dashboard/${guildId}${page}?saved=1`);
}

export async function saveLfgAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/lfg", async () => {
    await saveLfgSettings(guildId, {
      enabled: fd.get("enabled") === "on",
      channelId: str(fd, "channelId", 25) || null,
      pingRoleId: str(fd, "pingRoleId", 25) || null,
      maxSize: num(fd, "maxSize"),
      expiryHours: num(fd, "expiryHours"),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "lfg.settings" } });
  });
}

export async function closeLfgAction(guildId: string, postId: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/lfg", async () => {
    // Ends it now: the bot closes it within a minute and updates its Discord message.
    await prisma.lfgPost.updateMany({ where: { id: postId, guildId, status: { in: ["open", "full"] } }, data: { expiresAt: new Date() } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "lfg.close", target: postId } });
  });
}

export async function saveTicketsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/tickets", async () => {
    await saveTicketSettings(guildId, {
      enabled: fd.get("enabled") === "on",
      categoryId: str(fd, "categoryId", 25) || null,
      supportRoleIds: fd.getAll("supportRoleIds").map(String),
      logChannelId: str(fd, "logChannelId", 25) || null,
      topics: str(fd, "topics", 1000).split("\n"),
      welcome: str(fd, "welcome", 1000),
      maxOpen: num(fd, "maxOpen"),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "ticket.settings" } });
  });
}
