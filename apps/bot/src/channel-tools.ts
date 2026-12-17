import { Events, type Client, type GuildBasedChannel } from "discord.js";
import { matchFaq, prisma, statChannelsDue, statRenamed, type FaqEntry } from "@kobabot/core";
import { embed } from "./ui";

/**
 * Stats channels (renamed with live player counts) and FAQ auto-replies (core/src/channel-tools.ts).
 */

/** Every minute: renames stats channels whose numbers changed (each at most once every 6 minutes). */
export function startStatChannels(client: Client) {
  let running = false;
  const tick = async () => {
    for (const { row, name } of await statChannelsDue()) {
      const guild = client.guilds.cache.get(row.guildId);
      const channel = guild?.channels.cache.get(row.channelId) as GuildBasedChannel | undefined;
      if (!channel || !("setName" in channel)) continue;
      if (channel.name !== name) {
        const ok = await channel.setName(name, "KOBAbot stats channel").then(
          () => true,
          (err: Error) => (console.warn(`stats channel ${row.channelId}:`, err.message), false),
        );
        if (!ok) continue;
      }
      await statRenamed(row.id, name);
    }
  };
  setInterval(() => {
    if (running) return;
    running = true;
    void tick()
      .catch((err) => console.error("stats channels:", err))
      .finally(() => (running = false));
  }, 60_000).unref();
}

const CACHE_MS = 60_000;
const COOLDOWN_MS = 15_000;

/** Answers keywords in chat. Entries are cached for a minute per server; one answer per channel every 15 s. */
export function startFaq(client: Client) {
  const cache = new Map<string, { at: number; entries: FaqEntry[] }>();
  const lastReply = new Map<string, number>();
  client.on(Events.MessageCreate, (msg) => {
    if (!msg.inGuild() || msg.author.bot || msg.webhookId || !msg.content) return;
    void (async () => {
      const now = Date.now();
      if (now - (lastReply.get(msg.channelId) ?? 0) < COOLDOWN_MS) return;
      let hit = cache.get(msg.guildId);
      if (!hit || now - hit.at > CACHE_MS) {
        hit = { at: now, entries: await prisma.faqEntry.findMany({ where: { guildId: msg.guildId, enabled: true }, orderBy: { createdAt: "asc" } }) };
        cache.set(msg.guildId, hit);
      }
      if (!hit.entries.length) return;
      const entry = matchFaq(hit.entries, msg.content.slice(0, 2000), msg.channelId);
      if (!entry) return;
      lastReply.set(msg.channelId, now);
      await msg.reply({ embeds: [embed().setDescription(entry.answer)], allowedMentions: { parse: [], repliedUser: false } });
      await prisma.faqEntry.update({ where: { id: entry.id }, data: { uses: { increment: 1 } } }).catch(() => {});
    })().catch((err) => console.warn("faq:", err.message ?? err));
  });
}
