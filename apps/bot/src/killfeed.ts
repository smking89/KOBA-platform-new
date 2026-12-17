import { ChannelType, type Client } from "discord.js";
import { bountyChannel, onPlayerKill } from "./panels/rewards";
import { eventsOnKill, passKillXp, removeNonPlayerStats } from "@kobabot/core";
import { consoleDeps } from "./travel";
import { killDistance } from "./positions";
import { EmbedBuilder } from "discord.js";
import { claimOutbox, combatFromKill, economyOnKill, zoneTick, dueAnnouncements, inGameSay, parseJoinLine, parseKillLine, parseLeaveLine, prisma, rankingDailyTick, recordKill, recordPresence } from "@kobabot/core";
import { getRcon, onConsoleLine, sendCommand } from "./rcon/manager";
import { embed } from "./ui";

/**
 * Keeps a live console connection to every server whose Discord has the killfeed on, reads
 * kills from it, and posts each one in the killfeed channel. Settings are re-read every minute.
 */
export function startKillfeed(client: Client) {
  const listening = new Set<string>();
  // Older builds saved scientists (a number) and traps ("… (entity)") as players: clear those once.
  void removeNonPlayerStats()
    .then((n) => n && console.log(`[killfeed] removed ${n} non-player stats rows`))
    .catch((err) => console.error("killfeed clean-up:", err));

  onConsoleLine((serverId, msg) => {
    const line = msg.Message ?? "";
    const joined = parseJoinLine(line);
    const left = joined ? null : parseLeaveLine(line);
    if (joined || left) {
      // Join, first-join and leave messages go out through the outbox like every other message.
      void recordPresence(serverId, (joined ?? left)!, !!joined).catch((err) => console.error("presence:", err));
      return;
    }
    const kill = parseKillLine(line);
    if (!kill) return;
    void (async () => {
      const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
      if (!server) return;
      // No distance in the line: work it out from both players' positions (never guessed when one is missing).
      if (kill.distance == null && kill.killerKind === "player" && kill.victimKind === "player" && kill.killer.toLowerCase() !== kill.victim.toLowerCase()) {
        kill.distance = await killDistance(serverId, kill.killer, kill.victim).catch(() => null);
      }
      const r = await recordKill({ guildId: server.guildId, serverId, kill });
      void combatFromKill(serverId, kill).catch((err) => console.error("combat lock:", err));
      void economyOnKill(server.guildId, kill).catch((err) => console.error("death penalty / kill streak:", err));
      void eventsOnKill(serverId, kill, consoleDeps(serverId)).catch((err) => console.error("events kill:", err));
      const say = r.inGame ? inGameSay(r.inGame) : null;
      if (say) await sendCommand(serverId, say).catch((err) => console.warn("in-game killfeed:", err));
      if (kill.killerKind !== "npc" && kill.killerKind !== "entity" && kill.killerKind !== "natural" && kill.killer.trim().toLowerCase() !== kill.victim.trim().toLowerCase()) await passKillXp(server.guildId, kill.killer, kill.pve).catch((err) => console.error("battle pass xp:", err));
      if (!kill.pve) {
        // Bounties and rivals: announced in the bounty channel, or the killfeed channel.
        const lines = await onPlayerKill(server.guildId, kill.killer, kill.victim).catch((err) => (console.error("bounties/rivals:", err), [] as string[]));
        const target = lines.length ? ((await bountyChannel(server.guildId)) ?? r.channelId) : null;
        const ch = target ? await client.channels.fetch(target).catch(() => null) : null;
        if (ch?.isSendable()) for (const line of lines) await ch.send({ content: line, allowedMentions: { parse: [] } }).catch(() => {});
      }
      if (!r.message) return;
      for (const id of r.channelIds) {
        const channel = await client.channels.fetch(id).catch(() => null);
        if (!channel || channel.type !== ChannelType.GuildText) continue;
        await channel
          .send({ embeds: [embed().setColor(r.event.pve ? 0x2fd16b : 0xf80801).setDescription(r.message)], allowedMentions: { parse: [] } })
          .catch((err) => console.warn(`killfeed channel ${id}:`, err.message ?? err));
      }
    })().catch((err) => console.error("killfeed:", err));
  });

  // Timed in-game announcements, checked every minute.
  setInterval(() => {
    void dueAnnouncements()
      .then((due) => Promise.all(due.map((d) => sendCommand(d.serverId, d.command).catch((err) => console.warn("announcement:", err)))))
      .catch((err) => console.error("announcements:", err));
  }, 60_000).unref();

  // Every event message (shop, ZORP, ORP, join, games…) is queued by core's notify(); send it here.
  let sending = false;
  setInterval(() => {
    if (sending) return;
    sending = true;
    void sendOutbox(client)
      .catch((err) => console.error("outbox:", err))
      .finally(() => (sending = false));
  }, 3_000).unref();

  // ZORP and ORP: compare what each server should have with what it has, every 30 seconds.
  let zoning = false;
  setInterval(() => {
    if (zoning) return;
    zoning = true;
    void (async () => {
      const servers = await prisma.gameServer.findMany({ where: { enabled: true, OR: [{ zorp: { isNot: null } }, { orp: { isNot: null } }] }, select: { id: true } });
      for (const s of servers) await zoneTick(s.id, (cmd) => sendCommand(s.id, cmd)).catch((err) => console.warn(`zones ${s.id}:`, err.message ?? err));
    })()
      .catch((err) => console.error("zones:", err))
      .finally(() => (zoning = false));
  }, 30_000).unref();

  const refresh = async () => {
    // Listen to every enabled server: join and leave lines drive messages and ORP, kill lines the killfeed.
    const servers = await prisma.gameServer.findMany({ where: { enabled: true }, select: { id: true } });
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

async function sendOutbox(client: Client) {
  for (const m of await claimOutbox()) {
    if (m.ingame) {
      const servers = await prisma.gameServer.findMany({ where: { guildId: m.guildId, enabled: true, ...(m.serverIds.length ? { id: { in: m.serverIds } } : {}) }, select: { id: true } });
      await Promise.all(servers.map((s) => sendCommand(s.id, m.ingame!).catch((err) => console.warn(`message ${m.key}:`, err))));
    }
    if (m.channelId && m.embed) {
      const e = m.embed as { title: string; description: string; color: number; fields: { name: string; value: string; inline: boolean }[]; thumbnail: string | null; image: string | null; footer: string };
      const channel = await client.channels.fetch(m.channelId).catch(() => null);
      if (!channel || channel.type !== ChannelType.GuildText || channel.guildId !== m.guildId) continue;
      const b = new EmbedBuilder().setColor(e.color).setFooter({ text: e.footer });
      if (e.title) b.setTitle(e.title);
      if (e.description) b.setDescription(e.description);
      if (e.fields.length) b.addFields(e.fields);
      if (e.thumbnail) b.setThumbnail(e.thumbnail);
      if (e.image) b.setImage(e.image);
      if (m.key === "match.mysteryBox") await spin(channel, b, e.fields).catch((err) => console.warn("mystery box spin:", err));
      else await channel.send({ embeds: [b], allowedMentions: { parse: [] } }).catch((err) => console.warn(`message ${m.key}:`, err));
    }
  }
}

/**
 * Mystery Box: posts a spinning box that runs through the kits in the box (the "In the box" field), slowing
 * down, then shows the real result.
 */
async function spin(channel: { send: (o: { embeds: EmbedBuilder[]; allowedMentions: { parse: [] } }) => Promise<{ edit: (o: { embeds: EmbedBuilder[] }) => Promise<unknown> }> }, result: EmbedBuilder, fields: { name: string; value: string }[]) {
  const kits = (fields.find((f) => f.name === "In the box")?.value ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  if (kits.length < 2) {
    await channel.send({ embeds: [result], allowedMentions: { parse: [] } });
    return;
  }
  const frame = (kit: string) => new EmbedBuilder().setColor(0x8b5cf6).setTitle("Mystery Box").setDescription(`Spinning...\n\n## ${kit}`).setFooter({ text: "© 2026 KOBA. All rights reserved." });
  const msg = await channel.send({ embeds: [frame(kits[0]!)], allowedMentions: { parse: [] } });
  const delays = [700, 800, 1000, 1300, 1700];
  for (let i = 0; i < delays.length; i++) {
    await new Promise((r) => setTimeout(r, delays[i]));
    await msg.edit({ embeds: [frame(kits[(i + 1) % kits.length]!)] });
  }
  await new Promise((r) => setTimeout(r, 1200));
  await msg.edit({ embeds: [result] });
}
