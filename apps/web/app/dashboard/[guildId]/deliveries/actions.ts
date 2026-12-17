"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { WebRcon, decryptSecret, prisma, sendLogged } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (g: string) => `/dashboard/${g}/deliveries`;

/** Sends a logged give again, as a new log row, and closes the old one. Staff check in game first. */
export async function resendDeliveryAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const row = await prisma.deliveryLog.findFirst({ where: { id, guildId } });
  let error = "";
  if (row && row.status !== "confirmed" && row.status !== "dismissed") {
    const server = await prisma.gameServer.findFirst({ where: { id: row.serverId, guildId } });
    if (!server) error = "That server no longer exists.";
    else {
      const rcon = new WebRcon({ host: server.host, port: server.rconPort, password: decryptSecret(server.rconPasswordEnc), timeoutMs: 8000 });
      try {
        // Close the old row first so a double press can't send twice.
        const claimed = await prisma.deliveryLog.updateMany({ where: { id, status: row.status }, data: { status: "dismissed", reply: `Resent by staff. ${row.reply ?? ""}`.slice(0, 300) } });
        if (claimed.count) await sendLogged(server.id, row.command, (cmd) => rcon.send(cmd));
      } catch {
        error = `Couldn't reach ${server.name}. Check the server is online.`;
      } finally {
        rcon.close();
      }
      await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "delivery.resend", target: row.gamertag, details: { id, command: row.command } } });
    }
  }
  revalidatePath(path(guildId));
  redirect(`${path(guildId)}?${error ? `error=${encodeURIComponent(error)}` : "saved=resent"}`);
}

/** Marks a row handled (the player got it, or staff sorted it out another way). */
export async function dismissDeliveryAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const done = await prisma.deliveryLog.updateMany({ where: { id, guildId, status: { notIn: ["confirmed", "dismissed"] } }, data: { status: "dismissed" } });
  if (done.count) await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "delivery.dismiss", target: id } });
  revalidatePath(path(guildId));
  redirect(`${path(guildId)}?saved=dismissed`);
}
