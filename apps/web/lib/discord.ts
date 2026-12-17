import "server-only";
import type { ApiChannel, ApiRole } from "@kobabot/core";

const API = "https://discord.com/api/v10";

export interface DiscordRole {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
}
export interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  position: number;
}

async function botGet<T>(path: string): Promise<T | null> {
  const token = process.env.DISCORD_TOKEN;
  if (!token) return null;
  // If Discord can't be reached, show the page without its channel and role lists rather than an error.
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bot ${token}` },
    next: { revalidate: 30 },
  }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json()) as T;
}

/**
 * Discord servers the bot account is in right now, or null if Discord can't be asked. The database keeps a server's
 * settings after the bot leaves, so the dashboard checks this rather than trusting old rows.
 */
export async function getBotGuildIds(): Promise<Set<string> | null> {
  const ids = new Set<string>();
  let after = "0";
  for (let page = 0; page < 10; page++) {
    const batch = await botGet<{ id: string }[]>(`/users/@me/guilds?limit=200&after=${after}`);
    if (!batch) return page === 0 ? null : ids;
    for (const g of batch) ids.add(g.id);
    if (batch.length < 200) break;
    after = batch[batch.length - 1]!.id;
  }
  return ids;
}

/** Roles in the guild, highest first, without @everyone and bot-managed roles. */
export async function getGuildRoles(guildId: string): Promise<DiscordRole[]> {
  const roles = (await botGet<DiscordRole[]>(`/guilds/${guildId}/roles`)) ?? [];
  return roles.filter((r) => r.id !== guildId && !r.managed).sort((a, b) => b.position - a.position);
}

/** Text and announcement channels, in sidebar order. */
export async function getTextChannels(guildId: string): Promise<DiscordChannel[]> {
  const channels = (await botGet<DiscordChannel[]>(`/guilds/${guildId}/channels`)) ?? [];
  return channels.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
}

/** Voice channels, in sidebar order. */
export async function getVoiceChannels(guildId: string): Promise<DiscordChannel[]> {
  const channels = (await botGet<DiscordChannel[]>(`/guilds/${guildId}/channels`)) ?? [];
  return channels.filter((c) => c.type === 2).sort((a, b) => a.position - b.position);
}

/** Channel categories, in sidebar order. */
export async function getCategories(guildId: string): Promise<DiscordChannel[]> {
  const channels = (await botGet<DiscordChannel[]>(`/guilds/${guildId}/channels`)) ?? [];
  return channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
}

export function inviteUrl(guildId?: string) {
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID ?? "",
    scope: "bot applications.commands",
    // View channels, send messages, embed links, read history, manage channels and roles
    // (templates, role rewards, link role) and manage server (restoring the server name).
    permissions: String(1024 + 2048 + 16384 + 65536 + 16 + 32 + 268435456),
  });
  if (guildId) params.set("guild_id", guildId);
  return `https://discord.com/oauth2/authorize?${params}`;
}

/** Roles and channels as Discord sends them, with permissions, for templates and backups. Never cached. */
export async function getGuildStructure(guildId: string): Promise<{ roles: ApiRole[]; channels: ApiChannel[] } | null> {
  const token = process.env.DISCORD_TOKEN;
  if (!token) return null;
  const get = async <T,>(path: string) => {
    const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bot ${token}` }, cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  };
  const [roles, channels] = await Promise.all([get<ApiRole[]>(`/guilds/${guildId}/roles`), get<ApiChannel[]>(`/guilds/${guildId}/channels`)]);
  return roles && channels ? { roles, channels } : null;
}

/** One member of the guild, or null if they aren't in it (no privileged intent needed). Never cached. */
export async function getGuildMember(guildId: string, userId: string): Promise<{ id: string; username: string; displayName: string } | null> {
  const token = process.env.DISCORD_TOKEN;
  if (!token || !/^\d{5,25}$/.test(userId)) return null;
  const res = await fetch(`${API}/guilds/${guildId}/members/${userId}`, { headers: { Authorization: `Bot ${token}` }, cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const m = (await res.json()) as { nick?: string | null; user?: { id: string; username: string; global_name?: string | null; bot?: boolean } };
  if (!m.user || m.user.bot) return null;
  return { id: m.user.id, username: m.user.username, displayName: m.nick || m.user.global_name || m.user.username };
}

/** The Discord server owner's user id, or null if Discord can't be asked. */
export async function getGuildOwnerId(guildId: string): Promise<string | null> {
  return (await botGet<{ owner_id?: string }>(`/guilds/${guildId}`))?.owner_id ?? null;
}
