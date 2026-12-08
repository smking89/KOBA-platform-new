import { prisma } from "./db";
import { buildDeliveryCommands } from "./delivery";

export type SendCommand = (serverId: string, command: string) => Promise<void>;

const MAX_ATTEMPTS = 3;

/**
 * Delivers queued purchases: builds the console commands and sends them over RCON.
 * A purchase that fails 3 times is marked FAILED so staff can retry or refund it.
 */
export async function processDeliveryQueue(send: SendCommand, batchSize = 20) {
  const jobs = await prisma.purchase.findMany({
    where: { status: "QUEUED", serverId: { not: null } },
    include: { shopItem: { include: { gameItems: true, commands: true } } },
    orderBy: { createdAt: "asc" },
    take: batchSize,
  });
  const results: { id: string; ok: boolean; error?: string }[] = [];

  for (const job of jobs) {
    const link = await prisma.playerLink.findUnique({
      where: { guildId_discordId: { guildId: job.guildId, discordId: job.discordId } },
    });
    try {
      if (!link) throw new Error("Player is not linked to a gamertag");
      const commands = buildDeliveryCommands(
        job.shopItem.gameItems,
        job.shopItem.commands.map((c) => c.template),
        { gamertag: link.gamertag },
      );
      for (const cmd of commands) await send(job.serverId!, cmd);
      await prisma.purchase.update({
        where: { id: job.id },
        data: { status: "DELIVERED", deliveredAt: new Date(), attempts: { increment: 1 }, error: null },
      });
      results.push({ id: job.id, ok: true });
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      const attempts = job.attempts + 1;
      await prisma.purchase.update({
        where: { id: job.id },
        data: { attempts, error, status: attempts >= MAX_ATTEMPTS ? "FAILED" : "QUEUED" },
      });
      results.push({ id: job.id, ok: false, error });
    }
  }
  return results;
}
