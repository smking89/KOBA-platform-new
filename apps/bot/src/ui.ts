import {
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  GuildMember,
  MessageFlags,
  type APIInteractionGuildMember,
  type RepliableInteraction,
} from "discord.js";
import { BRAND, UserError, prisma } from "@kobabot/core";
import { icon, type IconName } from "./icons";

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
    // The bot is in this server (again), so its game servers show in the KOBA app.
    update: { name: guild.name, iconUrl: guild.iconURL(), botLeftAt: null },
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

/** A button with a KOBAbot icon. Red for the main action, grey for the rest. */
export function button(id: string, label: string, iconName?: IconName, style: ButtonStyle = ButtonStyle.Secondary): ButtonBuilder {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  const e = iconName ? icon(iconName) : undefined;
  if (e) b.setEmoji(e);
  return b;
}

/** A link button (opens a URL). */
export function linkButton(url: string, label: string, iconName?: IconName): ButtonBuilder {
  const b = new ButtonBuilder().setURL(url).setLabel(label).setStyle(ButtonStyle.Link);
  const e = iconName ? icon(iconName) : undefined;
  if (e) b.setEmoji(e);
  return b;
}

/** The dashboard address for a guild, if WEB_URL is set. */
export function dashboardUrl(guildId: string, page = ""): string | null {
  const base = process.env.WEB_URL;
  return base ? `${base.replace(/\/+$/, "")}/dashboard/${guildId}${page}` : null;
}

/** Is this member KOBAbot staff here? Owners, Manage Server, or one of the staff roles. */
export async function isStaff(guildId: string, member: GuildMember | APIInteractionGuildMember | null, permissions?: { has(p: bigint): boolean } | null): Promise<boolean> {
  if (permissions?.has(1n << 5n) || permissions?.has(1n << 3n)) return true; // Manage Server or Administrator
  const guild = await prisma.guild.findUnique({ where: { id: guildId }, select: { staffRoleIds: true } });
  const roles = memberRoleIds(member);
  return !!guild?.staffRoleIds.some((r) => roles.includes(r));
}

/** Logs a staff action to the audit log and the guild's log channel (if set). */
export async function audit(guildId: string, actorId: string, action: string, target: string | null, details: Record<string, unknown> = {}) {
  await prisma.auditLog.create({ data: { guildId, actorId, action, target, details: details as object } });
}
