import { ChannelType, type Client } from "discord.js";
import { dueAnnouncements, inGameSay, parseJoinLine, parseKillLine, prisma, rankingDailyTick, recordKill, welcomeCommand } from "@kobabot/core";
import { getRcon, onConsoleLine, sendCommand } from "./rcon/manager";
import { embed } from "./ui";

/**
 * Keeps a live console connection to every server whose Discord has the killfeed on, reads
 * kills from it, and posts each one in the killfeed channel. Settings are re-read every minute.
 */
export function startKillfeed(client: Client) {
  const listening = new Set<string>();

  onConsoleLine((serverId, msg) => {
    const line = msg.Message ?? "";
    const joined = parseJoinLine(line);
    if (joined) {
      void (async () => {
        const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
        const command = server ? await welcomeCommand(server.guildId, joined) : null;
        if (command) await sendCommand(serverId, command);
      })().catch((err) => console.error("welcome:", err));
      return;
    }
    const kill = parseKillLine(line);
    if (!kill) return;
    void (async () => {
      const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
      if (!server) return;
      const r = await recordKill({ guildId: server.guildId, serverId, kill });
      const say = r.inGame ? inGameSay(r.inGame) : null;
      if (say) await sendCommand(serverId, say).catch((err) => console.warn("in-game killfeed:", err));
      if (!r.message || !r.channelId) return;
      const channel = await client.channels.fetch(r.channelId).catch(() => null);
      if (!channel || channel.type !== ChannelType.GuildText) return;
      await channel.send({
        embeds: [embed().setColor(r.event.pve ? 0x2fd16b : 0xf80801).setDescription(r.message)],
        allowedMentions: { parse: [] },
      });
    })().catch((err) => console.error("killfeed:", err));
  });

  // Timed in-game announcements, checked every minute.
  setInterval(() => {
    void dueAnnouncements()
      .then((due) => Promise.all(due.map((d) => sendCommand(d.serverId, d.command).catch((err) => console.warn("announcement:", err)))))
      .catch((err) => console.error("announcements:", err));
  }, 60_000).unref();

  const refresh = async () => {
    // Listen to servers that use the killfeed (Discord or in-game) or welcome messages.
    const [feeds, inGame] = await Promise.all([
      prisma.killfeedSetting.findMany({ where: { enabled: true }, select: { guildId: true } }),
      prisma.inGameSetting.findMany({ where: { OR: [{ killfeedInGame: true }, { welcomeEnabled: true }] }, select: { guildId: true } }),
    ]);
    const on = [...feeds, ...inGame];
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
