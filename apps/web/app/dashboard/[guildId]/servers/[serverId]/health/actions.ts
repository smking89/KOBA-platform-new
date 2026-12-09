"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  WebRcon,
  decryptSecret,
  prisma,
  recordServerInfo,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";

/** Takes a reading now instead of waiting for the next 5-minute check. */
export async function checkServerNow(
  guildId: string,
  serverId: string,
  range: string,
) {
  await requireGuild(guildId);
  const back = `/dashboard/${guildId}/servers/${serverId}/health?range=${encodeURIComponent(range)}`;
  const server = await prisma.gameServer.findFirst({
    where: { id: serverId, guildId },
  });
  if (!server) redirect(back);
  const rcon = new WebRcon({
    host: server!.host,
    port: server!.rconPort,
    password: decryptSecret(server!.rconPasswordEnc),
    timeoutMs: 10_000,
  });
  let error = "";
  try {
    const row = await recordServerInfo(serverId, await rcon.send("serverinfo"));
    if (!row)
      error =
        "The server answered, but not with numbers KOBA can read. Paste the serverinfo reply from the Live console to KOBA support.";
  } catch (e) {
    error = `Couldn't reach the server: ${e instanceof Error ? e.message : String(e)}`;
  } finally {
    rcon.close();
  }
  revalidatePath(back);
  redirect(
    error ? `${back}&error=${encodeURIComponent(error)}` : `${back}&checked=1`,
  );
}
