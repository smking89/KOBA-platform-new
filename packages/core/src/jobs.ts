import type { GuildJob, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";

/** Work the dashboard hands to the bot, because it needs a live Discord connection. */
export type JobType = "APPLY_TEMPLATE" | "RESTORE" | "REMOVE_MODULE";

export async function enqueueJob(guildId: string, type: JobType, payload: Prisma.InputJsonValue, requestedBy: string) {
  const busy = await prisma.guildJob.count({ where: { guildId, status: { in: ["PENDING", "RUNNING"] } } });
  if (busy > 0) throw new UserError("job_busy", "KOBAbot is still working on the last change. Try again in a minute.");
  return prisma.guildJob.create({ data: { guildId, type, payload, requestedBy } });
}

/**
 * Takes the oldest waiting job for one of these guilds. The conditional update means two
 * bot processes can never run the same job.
 */
export async function claimNextJob(guildIds: readonly string[]): Promise<GuildJob | null> {
  if (guildIds.length === 0) return null;
  const next = await prisma.guildJob.findFirst({
    where: { status: "PENDING", guildId: { in: [...guildIds] } },
    orderBy: { createdAt: "asc" },
  });
  if (!next) return null;
  const { count } = await prisma.guildJob.updateMany({
    where: { id: next.id, status: "PENDING" },
    data: { status: "RUNNING", startedAt: new Date() },
  });
  return count === 1 ? { ...next, status: "RUNNING" } : null;
}

export async function finishJob(id: string, ok: boolean, result: Prisma.InputJsonValue) {
  await prisma.guildJob.update({ where: { id }, data: { status: ok ? "DONE" : "FAILED", result, finishedAt: new Date() } });
}

/** Jobs left RUNNING by a bot that stopped are marked failed so the owner can try again. */
export async function failStaleJobs(olderThanMinutes = 15) {
  await prisma.guildJob.updateMany({
    where: { status: "RUNNING", startedAt: { lt: new Date(Date.now() - olderThanMinutes * 60_000) } },
    data: { status: "FAILED", result: { error: "KOBAbot restarted while working on this. Please try again." }, finishedAt: new Date() },
  });
}
