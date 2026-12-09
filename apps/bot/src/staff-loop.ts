import type { Client } from "discord.js";
import { markStaffRoleSynced, markStrikeBan, moderationCommand, pendingStaffRoleSyncs, pendingStrikeBans, prisma, setStaffVoice, staffTick } from "@kobabot/core";
import { sendCommand } from "./rcon/manager";

/**
 * Staff programme in the background: voice channel tracking (one way to be "present" for a
 * shift), the per-minute shift tick, Discord staff roles, and 3-strike bans and unbans.
 */
export function startStaffLoop(client: Client<true>) {
  // Who is in voice now. Voice states come with the GuildVoiceStates intent (not privileged).
  void (async () => {
    for (const g of client.guilds.cache.values()) {
      await prisma.staffMember.updateMany({ where: { guildId: g.id, voiceChannelId: { not: null } }, data: { voiceChannelId: null } });
      for (const v of g.voiceStates.cache.values()) if (v.channelId) await setStaffVoice(g.id, v.id, v.channelId);
    }
  })().catch((err) => console.error("staff voice sync:", err));

  let ticking = false;
  setInterval(() => {
    if (ticking) return;
    ticking = true;
    void staffTick()
      .then(async (ended) => {
        for (const e of ended) {
          if (e.endedBy !== "away" && e.endedBy !== "shift_over") continue;
          const user = await client.users.fetch(e.discordId).catch(() => null);
          const g = client.guilds.cache.get(e.guildId);
          const why = e.endedBy === "away" ? "you were on no game server and in no voice channel for a while" : "your shift time is up";
          await user?.send(`You were clocked out in **${g?.name ?? "a server"}** because ${why}.`).catch(() => null);
        }
      })
      .catch((err) => console.error("staff tick:", err))
      .finally(() => (ticking = false));
  }, 60_000).unref();

  let syncing = false;
  setInterval(() => {
    if (syncing) return;
    syncing = true;
    void syncRolesAndBans(client)
      .catch((err) => console.error("staff sync:", err))
      .finally(() => (syncing = false));
  }, 30_000).unref();
}

async function syncRolesAndBans(client: Client<true>) {
  const guildIds = [...client.guilds.cache.keys()];
  for (const s of await pendingStaffRoleSyncs(guildIds)) {
    const g = client.guilds.cache.get(s.guildId);
    const member = await g?.members.fetch(s.discordId).catch(() => null);
    if (member) {
      for (const r of s.remove) if (member.roles.cache.has(r)) await member.roles.remove(r, "KOBAbot staff").catch((err) => console.warn("staff role remove:", err.message));
      for (const r of s.add) if (!member.roles.cache.has(r)) await member.roles.add(r, "KOBAbot staff").catch((err) => console.warn("staff role add:", err.message));
    }
    // Marked done even when the member left or the role is above KOBAbot's: nothing more to do.
    await markStaffRoleSynced(s.id);
  }
  for (const strike of await pendingStrikeBans(guildIds)) {
    const from = strike.banState as "ban" | "unban";
    const servers = await prisma.gameServer.findMany({ where: { guildId: strike.guildId, enabled: true }, select: { id: true, name: true } });
    const command = moderationCommand(from, strike.gamertag, `3 strikes: ${strike.reason}`.slice(0, 120));
    const failed: string[] = [];
    for (const s of servers) await sendCommand(s.id, command).catch(() => failed.push(s.name));
    await markStrikeBan(strike.id, from, failed.length === 0 && servers.length > 0, servers.length === 0 ? "No servers connected." : `Couldn't reach: ${failed.join(", ")}`);
  }
}
