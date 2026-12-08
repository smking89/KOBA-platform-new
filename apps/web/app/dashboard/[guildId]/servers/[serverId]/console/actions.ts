"use server";

import { WebRcon, decryptSecret, prisma, recordConsoleLine, flushConsoleLines } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

/** Runs one console command on the game server and returns the reply. Only people who manage the Discord server. */
export async function runConsoleCommand(guildId: string, serverId: string, command: string): Promise<{ ok: boolean; reply: string }> {
  const { session } = await requireGuild(guildId);
  const cmd = command.trim().slice(0, 500);
  if (!cmd) return { ok: false, reply: "Type a command first." };
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId } });
  if (!server) return { ok: false, reply: "Server not found." };
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "console.command", target: `${server.name}: ${cmd.split(" ")[0]}` } });
  recordConsoleLine(serverId, "command", `> ${cmd}`);
  const rcon = new WebRcon({ host: server.host, port: server.rconPort, password: decryptSecret(server.rconPasswordEnc), timeoutMs: 10_000 });
  try {
    const reply = await rcon.send(cmd);
    recordConsoleLine(serverId, "reply", reply || "(no reply)");
    return { ok: true, reply };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    recordConsoleLine(serverId, "Error", `Couldn't run it: ${msg}`);
    return { ok: false, reply: `Couldn't run it: ${msg}` };
  } finally {
    rcon.close();
    await flushConsoleLines();
  }
}
