import type { Client, Guild } from "discord.js";
import { type Platform, autoLinkGuild, backfillXboxIdentities, identitiesVerifiedSince, identityOnChat, notify, parseQuickChat, parseSpawnPlatform, prisma } from "@kobabot/core";
import { onConsoleLine } from "./rcon/manager";

/**
 * Central gaming identity on the bot side (core/src/identity.ts):
 *  - reads Quick Chat lines for pending in-game challenges,
 *  - remembers which platform each name spawned on ([SCARLETT] = Xbox),
 *  - links a verified name in every Discord server the player is in, so they never need /link there.
 */

/** serverId:lower-name → platform seen at spawn. Cleared when it gets big; only a hint, never stored. */
const seen = new Map<string, Platform>();
const SEEN_MAX = 50_000;

/** Links the player (a Discord user id) in every KOBA Discord server they're a member of, with each server's link role. */
export async function linkEverywhere(client: Client, userId: string) {
  const ids = [...client.guilds.cache.keys()];
  const known = new Set((await prisma.guild.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((g) => g.id));
  for (const guild of client.guilds.cache.values()) {
    if (!known.has(guild.id)) continue;
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) continue;
    await linkInGuild(guild, userId).catch((e) => console.warn(`[identity] link in ${guild.id}:`, e?.message ?? e));
  }
}

/** One server: saves the link (if new), gives the link role and posts the server's "linked" message. */
export async function linkInGuild(guild: Guild, userId: string) {
  const name = await autoLinkGuild(guild.id, userId);
  if (!name) return null;
  const g = await prisma.guild.findUnique({ where: { id: guild.id }, select: { linkRoleId: true } });
  if (g?.linkRoleId) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (member && !member.roles.cache.has(g.linkRoleId)) await member.roles.add(g.linkRoleId, "Verified KOBA identity").catch(() => {});
  }
  await notify(guild.id, "link.linked", { PlayerName: name, DiscordName: `<@${userId}>` }).catch(() => {});
  return name;
}

let since = new Date();
let sweeping = false;

/** Every minute: names verified anywhere (site, apps, Microsoft sign-in) get linked in the player's Discord servers. */
async function sweep(client: Client) {
  if (sweeping) return;
  sweeping = true;
  try {
    const rows = await identitiesVerifiedSince(since);
    for (const r of rows) {
      // Accounts without Discord have no Discord servers to link in.
      if (r.discordId) await linkEverywhere(client, r.discordId);
      since = r.verifiedAt;
    }
  } catch (e) {
    console.error("[identity] sweep:", e);
  } finally {
    sweeping = false;
  }
}

export function startIdentity(client: Client) {
  // First run: catch up on everything verified in the last day (covers bot restarts).
  since = new Date(Date.now() - 86_400_000);
  void backfillXboxIdentities()
    .then((n) => n && console.log(`[identity] ${n} Xbox links copied to the central identity`))
    .catch((e) => console.error("[identity] backfill:", e))
    .finally(() => void sweep(client));
  setInterval(() => void sweep(client), 60_000);

  onConsoleLine((serverId, msg) => {
    const text = String(msg.Message ?? "");
    for (const line of text.split("\n")) {
      const spawn = parseSpawnPlatform(line);
      if (spawn) {
        if (seen.size > SEEN_MAX) seen.clear();
        seen.set(`${serverId}:${spawn.player.toLowerCase()}`, spawn.platform);
        continue;
      }
      const chat = parseQuickChat(line);
      if (!chat) continue;
      void identityOnChat(serverId, chat, seen.get(`${serverId}:${chat.player.toLowerCase()}`) ?? null).then(
        (r) => {
          if (r.kind === "verified") {
            console.log(`[identity] ${r.userId} verified ${r.platform}`);
            if (r.discordId) void linkEverywhere(client, r.discordId);
          }
        },
        (e) => console.error("[identity] chat:", e),
      );
    }
  });
}
