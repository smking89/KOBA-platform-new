"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@kobabot/core";
import { requireSession, sessionDiscordId } from "@/lib/session";

/**
 * Removes KOBAbot from a Discord server the user manages. The server then drops off "Your servers" and its game
 * servers drop out of the KOBA app. Its settings stay saved, so adding KOBAbot again brings everything back.
 */
export async function removeServer(guildId: string) {
  const session = await requireSession();
  if (!session.guildIds.includes(guildId)) redirect("/dashboard");
  const token = process.env.DISCORD_TOKEN;
  if (!token) redirect("/dashboard?removed=error");
  const res = await fetch(`https://discord.com/api/v10/users/@me/guilds/${encodeURIComponent(guildId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bot ${token}` },
  }).catch(() => null);
  // 404 means the bot already left: still mark it gone here.
  if (!res || (!res.ok && res.status !== 404)) redirect("/dashboard?removed=error");
  await prisma.guild.updateMany({ where: { id: guildId }, data: { botLeftAt: new Date() } });
  await prisma.auditLog
    .create({ data: { guildId, actorId: sessionDiscordId(session) ?? session.userId, action: "bot.remove" } })
    .catch(() => null);
  revalidatePath("/dashboard");
  redirect("/dashboard?removed=1");
}
