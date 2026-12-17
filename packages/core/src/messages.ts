import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { sayCommand } from "./moderation";
import { lengthCheck } from "./rich-text";
import {
  type EmbedConfig,
  type MessageEvent,
  type Values,
  checkMessage,
  messageEvent,
  parseEmbed,
  renderEmbed,
  renderInGameText,
} from "./message-catalog";

export * from "./message-catalog";

/** The settings for one event: the owner's row, or the KOBA default. */
export interface ResolvedMessage {
  event: MessageEvent;
  ingameEnabled: boolean;
  ingameTemplate: string;
  discordEnabled: boolean;
  channelId: string | null;
  embed: EmbedConfig;
  custom: boolean;
}

function resolve(event: MessageEvent, row?: { ingameEnabled: boolean; ingameTemplate: string; discordEnabled: boolean; channelId: string | null; embed: unknown } | null): ResolvedMessage {
  if (!row) {
    return { event, ingameEnabled: event.ingameOn, ingameTemplate: event.ingame, discordEnabled: event.discordOn, channelId: null, embed: event.embed, custom: false };
  }
  return {
    event,
    ingameEnabled: row.ingameEnabled,
    ingameTemplate: row.ingameTemplate,
    discordEnabled: row.discordEnabled,
    channelId: row.channelId,
    embed: parseEmbed(row.embed, event.embed),
    custom: true,
  };
}

export async function getMessage(guildId: string, key: string): Promise<ResolvedMessage> {
  const event = messageEvent(key);
  if (!event) throw new Error(`Unknown message ${key}`);
  const row = await prisma.messageSetting.findUnique({ where: { guildId_key: { guildId, key } } });
  return resolve(event, row);
}

export async function listMessages(guildId: string): Promise<Map<string, ResolvedMessage>> {
  const { MESSAGE_EVENTS } = await import("./message-catalog");
  const rows = await prisma.messageSetting.findMany({ where: { guildId } });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return new Map(MESSAGE_EVENTS.map((e) => [e.key, resolve(e, byKey.get(e.key))]));
}

export interface MessageInput {
  ingameEnabled: boolean;
  ingameTemplate: string;
  discordEnabled: boolean;
  channelId: string | null;
  embed: unknown;
}

/** Saves one event's messages. Returns a problem for the owner to fix, or null. */
export async function saveMessage(guildId: string, key: string, input: MessageInput): Promise<string | null> {
  const event = messageEvent(key);
  if (!event) return "Unknown message.";
  const embed = parseEmbed(input.embed, event.embed);
  const ingameTemplate = input.ingameTemplate.trim().slice(0, 2000);
  const problem = checkMessage(event, ingameTemplate, embed);
  if (problem) return problem;
  if (input.discordEnabled && !input.channelId) return "Pick a Discord channel for the embed, or switch the embed off.";
  if (input.channelId && !/^\d{15,25}$/.test(input.channelId)) return "That channel isn't valid.";
  const data = {
    ingameEnabled: input.ingameEnabled,
    ingameTemplate,
    discordEnabled: input.discordEnabled,
    channelId: input.channelId,
    embed: embed as unknown as Prisma.InputJsonValue,
  };
  await prisma.messageSetting.upsert({ where: { guildId_key: { guildId, key } }, create: { guildId, key, ...data }, update: data });
  return null;
}

export async function resetMessage(guildId: string, key: string) {
  await prisma.messageSetting.deleteMany({ where: { guildId, key } });
}

export interface RenderedMessage {
  /** Console command, ready for RCON, or null when off or too long. */
  ingame: string | null;
  discord: { channelId: string; embed: ReturnType<typeof renderEmbed> } | null;
}

export function renderMessage(m: ResolvedMessage, values: Values, opts: { mapUrl?: string | null; flameUrl?: string | null; wipeMapUrl?: string | null; pick?: (n: number) => number } = {}): RenderedMessage {
  let ingame: string | null = null;
  if (m.ingameEnabled && m.ingameTemplate.trim()) {
    const text = renderInGameText(m.ingameTemplate, values, opts.pick);
    ingame = text && !lengthCheck(text).over ? sayCommand(text) : null;
  }
  const discord = m.discordEnabled && m.channelId ? { channelId: m.channelId, embed: renderEmbed(m.embed, values, opts) } : null;
  return { ingame, discord };
}

/**
 * Sends an event's messages: renders them with the owner's settings and queues them for the bot.
 * Anything (bot, dashboard, payment webhook) can call this; the bot delivers within a few seconds.
 */
export async function notify(guildId: string, key: string, values: Values, opts: { serverIds?: string[]; mapUrl?: string | null; wipeMapUrl?: string | null } = {}) {
  const m = await getMessage(guildId, key);
  if (!m.event.live && !m.custom) return null;
  const r = renderMessage(m, values, { mapUrl: opts.mapUrl, wipeMapUrl: opts.wipeMapUrl, flameUrl: flameUrl() });
  if (!r.ingame && !r.discord) return null;
  return prisma.messageOutbox.create({
    data: {
      guildId,
      key,
      serverIds: opts.serverIds ?? [],
      ingame: r.ingame,
      channelId: r.discord?.channelId ?? null,
      embed: r.discord ? (r.discord.embed as unknown as Prisma.InputJsonValue) : undefined,
    },
  });
}

function flameUrl() {
  const base = process.env.WEB_URL;
  return base ? `${base.replace(/\/$/, "")}/brand/k-badge.png` : null;
}

/** Claims up to `limit` unsent messages for this bot process. */
export async function claimOutbox(limit = 25, now = new Date()) {
  const rows = await prisma.messageOutbox.findMany({ where: { sentAt: null, attempts: { lt: 5 } }, orderBy: { createdAt: "asc" }, take: limit });
  const mine = [];
  for (const r of rows) {
    // Mark as sent first: a message twice is worse than one lost after 5 tries.
    const ok = await prisma.messageOutbox.updateMany({ where: { id: r.id, sentAt: null }, data: { sentAt: now, attempts: { increment: 1 } } });
    if (ok.count) mine.push(r);
  }
  // Old messages are no use to anyone: drop the ones older than a day.
  await prisma.messageOutbox.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 86_400_000) } } });
  return mine;
}
