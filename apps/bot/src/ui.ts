import {
  EmbedBuilder,
  GuildMember,
  MessageFlags,
  type APIInteractionGuildMember,
  type RepliableInteraction,
} from "discord.js";
import { BRAND, UserError, prisma } from "@kobabot/core";

/** Every KOBAbot embed uses the brand colour and the copyright footer. */
export function embed(): EmbedBuilder {
  return new EmbedBuilder().setColor(BRAND.embedColor).setFooter({ text: BRAND.footer });
}

export function errorEmbed(message: string): EmbedBuilder {
  return embed().setTitle("Can't do that").setDescription(message);
}

export function memberRoleIds(member: GuildMember | APIInteractionGuildMember | null): string[] {
  if (!member) return [];
  if (member instanceof GuildMember) return [...member.roles.cache.keys()];
  return member.roles;
}

/** Only this person sees the reply. */
export const PRIVATE = { flags: MessageFlags.Ephemeral } as const;

/** Replies (or edits the deferred reply) with an error. Unknown errors are logged, not shown. */
export async function replyError(i: RepliableInteraction, err: unknown) {
  const message = err instanceof UserError ? err.message : "Something went wrong. Please try again.";
  if (!(err instanceof UserError)) console.error(err);
  const payload = { embeds: [errorEmbed(message)], components: [] };
  if (i.deferred || i.replied) await i.editReply(payload).catch(() => {});
  else await i.reply({ ...payload, ...PRIVATE }).catch(() => {});
}

/** Makes sure the guild row exists before anything references it. */
export async function ensureGuild(guild: { id: string; name: string; iconURL(): string | null }) {
  await prisma.guild.upsert({
    where: { id: guild.id },
    create: { id: guild.id, name: guild.name, iconUrl: guild.iconURL() },
    update: { name: guild.name, iconUrl: guild.iconURL() },
  });
}

export function formatAmount(n: number): string {
  return n.toLocaleString("en-US");
}

export function priceText(prices: { amount: number; currency: { emoji: string; name: string } }[]): string {
  if (prices.length === 0) return "Free";
  return prices.map((p) => `${p.currency.emoji} ${formatAmount(p.amount)} ${p.currency.name}`).join("  or  ");
}

/** customId format: kb:<action>:<arg>:<arg>. Discord allows 100 characters. */
export function cid(...parts: string[]): string {
  const id = ["kb", ...parts].join(":");
  if (id.length > 100) throw new Error(`customId too long: ${id}`);
  return id;
}
