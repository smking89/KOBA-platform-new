import "server-only";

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
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bot ${token}` },
    next: { revalidate: 30 },
  });
  if (!res.ok) return null;
  return (await res.json()) as T;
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

export function inviteUrl(guildId?: string) {
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID ?? "",
    scope: "bot applications.commands",
    // View channels, send messages, embed links, manage roles (for role rewards)
    permissions: String(1024 + 2048 + 16384 + 268435456),
  });
  if (guildId) params.set("guild_id", guildId);
  return `https://discord.com/oauth2/authorize?${params}`;
}
