import { ChannelType, type Client } from "discord.js";
import { parseKillLine, prisma, rankingDailyTick, recordKill } from "@kobabot/core";
import { getRcon, onConsoleLine } from "./rcon/manager";
import { embed } from "./ui";

/**
 * Keeps a live console connection to every server whose Discord has the killfeed on, reads
 * kills from it, and posts each one in the killfeed channel. Settings are re-read every minute.
 */
export function startKillfeed(client: Client) {
  const listening = new Set<string>();

  onConsoleLine((serverId, msg) => {
    const kill = parseKillLine(msg.Message ?? "");
    if (!kill) return;
    void (async () => {
      const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
      if (!server) return;
      const r = await recordKill({ guildId: server.guildId, serverId, kill });
      if (!r.message || !r.channelId) return;
      const channel = await client.channels.fetch(r.channelId).catch(() => null);
      if (!channel || channel.type !== ChannelType.GuildText) return;
      await channel.send({
        embeds: [embed().setColor(r.event.pve ? 0x2fd16b : 0xf80801).setDescription(r.message)],
        allowedMentions: { parse: [] },
      });
    })().catch((err) => console.error("killfeed:", err));
  });

  const refresh = async () => {
    const on = await prisma.killfeedSetting.findMany({ where: { enabled: true }, select: { guildId: true } });
    const servers = await prisma.gameServer.findMany({ where: { enabled: true, guildId: { in: on.map((s) => s.guildId) } }, select: { id: true } });
    for (const s of servers) {
      if (listening.has(s.id)) continue;
      try {
        (await getRcon(s.id)).listen((err) => console.warn(`killfeed: server ${s.id} not reachable: ${err.message}`));
        listening.add(s.id);
      } catch (err) {
        console.warn("killfeed:", err);
      }
    }
  };
  void refresh();
  // KOBA Score seasons and decay, once at start and then every 24 hours.
  const tick = () => void rankingDailyTick().catch((err) => console.error("ranking:", err));
  tick();
  setInterval(tick, 24 * 3600_000).unref();
  setInterval(() => void refresh().catch((err) => console.error("killfeed refresh:", err)), 60_000).unref();
}
