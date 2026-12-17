import type { FaqEntry, StatChannel } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * Stats channels and FAQ auto-replies (ASTRObot parity).
 * Stats channels: a channel name with live numbers from the latest serverinfo reading (ServerMetric, read
 * every 5 minutes). FAQ: keyword → answer in chat, with a 15 second cooldown per channel.
 */

export type { FaqEntry, StatChannel };

export const MAX_STAT_CHANNELS = 10;
export const MAX_FAQ = 50;
/** Discord allows two renames per channel per 10 minutes. */
export const STAT_RENAME_MS = 6 * 60_000;
/** A reading older than this counts as offline. */
const FRESH_MS = 15 * 60_000;
export const STAT_PLACEHOLDERS = ["{online}", "{max}", "{queued}", "{server}", "{status}"] as const;

export interface StatValues {
  online: number;
  max: number;
  queued: number;
  server: string;
  status: "online" | "offline";
}

/** "Online: {online}/{max}" → "Online: 42/100". Discord channel names are 1–100 characters. */
export function statChannelName(template: string, v: StatValues): string {
  const name = template
    .replaceAll("{online}", String(v.online))
    .replaceAll("{max}", String(v.max))
    .replaceAll("{queued}", String(v.queued))
    .replaceAll("{server}", v.server)
    .replaceAll("{status}", v.status === "online" ? "Online" : "Offline")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return name || "stats";
}

/** Latest numbers for one server, or every server in the guild added up. */
export async function statValues(guildId: string, serverId: string | null, now = new Date()): Promise<StatValues> {
  const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true, ...(serverId ? { id: serverId } : {}) }, select: { id: true, name: true } });
  const out: StatValues = { online: 0, max: 0, queued: 0, server: serverId ? (servers[0]?.name ?? "") : "All servers", status: "offline" };
  for (const s of servers) {
    const m = await prisma.serverMetric.findFirst({ where: { serverId: s.id, createdAt: { gt: new Date(now.getTime() - FRESH_MS) } }, orderBy: { createdAt: "desc" } });
    if (!m) continue;
    out.status = "online";
    out.online += m.players ?? 0;
    out.max += m.maxPlayers ?? 0;
    out.queued += m.queued ?? 0;
  }
  return out;
}

/** Stats channels due a rename: returns each with its new name. The bot renames, then calls statRenamed. */
export async function statChannelsDue(now = new Date()) {
  const rows = await prisma.statChannel.findMany({ where: { OR: [{ renamedAt: null }, { renamedAt: { lt: new Date(now.getTime() - STAT_RENAME_MS) } }] }, take: 200 });
  const out: { row: StatChannel; name: string }[] = [];
  for (const row of rows) {
    const name = statChannelName(row.template, await statValues(row.guildId, row.serverId, now));
    if (name !== row.lastName) out.push({ row, name });
  }
  return out;
}

export const statRenamed = (id: string, name: string, now = new Date()) => prisma.statChannel.update({ where: { id }, data: { lastName: name, renamedAt: now } });

export async function saveStatChannel(guildId: string, input: { channelId: string; serverId: string | null; template: string }) {
  if (!/^\d{5,25}$/.test(input.channelId)) throw new UserError("channel", "Pick a channel.");
  const template = input.template.trim().slice(0, 100);
  if (!STAT_PLACEHOLDERS.some((p) => template.includes(p))) throw new UserError("template", "Put at least one number in the name, like {online}.");
  if (input.serverId && !(await prisma.gameServer.findFirst({ where: { id: input.serverId, guildId } }))) throw new UserError("server", "Pick one of your servers.");
  const existing = await prisma.statChannel.findUnique({ where: { channelId: input.channelId } });
  if (existing && existing.guildId !== guildId) throw new UserError("channel", "Pick a channel.");
  if (!existing && (await prisma.statChannel.count({ where: { guildId } })) >= MAX_STAT_CHANNELS) throw new UserError("too_many", `Up to ${MAX_STAT_CHANNELS} stats channels.`);
  const data = { serverId: input.serverId, template, lastName: null, renamedAt: null };
  return prisma.statChannel.upsert({ where: { channelId: input.channelId }, create: { guildId, channelId: input.channelId, ...data }, update: data });
}

// ---------- FAQ ----------

/** "wipe, when is wipe | discord" → ["wipe", "when is wipe", "discord"]. */
export function parseKeywords(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[,|\n]/)
        .map((k) => k.toLowerCase().replace(/\s+/g, " ").trim())
        .filter((k) => k.length >= 2 && k.length <= 60),
    ),
  ].slice(0, 15);
}

/** The first entry whose keyword appears in the message as whole words. */
export function matchFaq<T extends Pick<FaqEntry, "keywords" | "channelIds" | "enabled">>(entries: T[], content: string, channelId: string): T | null {
  const text = ` ${content.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  if (text.trim().length < 2) return null;
  for (const e of entries) {
    if (!e.enabled) continue;
    if (e.channelIds.length && !e.channelIds.includes(channelId)) continue;
    for (const k of e.keywords) {
      const word = k.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (word && text.includes(` ${word} `)) return e;
    }
  }
  return null;
}

export async function saveFaq(guildId: string, input: { keywords: string; answer: string; channelIds: string[]; enabled: boolean }, id?: string) {
  const keywords = parseKeywords(input.keywords);
  if (!keywords.length) throw new UserError("keywords", "Add at least one keyword (2 letters or more).");
  const answer = input.answer.trim().slice(0, 1500);
  if (!answer) throw new UserError("answer", "Write the answer.");
  const data = { keywords, answer, channelIds: input.channelIds.filter((c) => /^\d{5,25}$/.test(c)).slice(0, 25), enabled: input.enabled };
  if (id) {
    if (!(await prisma.faqEntry.findFirst({ where: { id, guildId } }))) throw new UserError("gone", "That answer is gone.");
    return prisma.faqEntry.update({ where: { id }, data });
  }
  if ((await prisma.faqEntry.count({ where: { guildId } })) >= MAX_FAQ) throw new UserError("too_many", `Up to ${MAX_FAQ} answers.`);
  return prisma.faqEntry.create({ data: { guildId, ...data } });
}
