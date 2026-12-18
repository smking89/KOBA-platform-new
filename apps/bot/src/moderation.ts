import type { Client } from "discord.js";
import { afkTick, prisma, prisonTick, raidTick, type RaidAlert } from "@kobabot/core";
import { position } from "./positions";
import { sendCommand } from "./rcon/manager";
import { embed } from "./ui";

/**
 * In-game moderation (core/src/ingame-moderation.ts): prison every 5 s, AFK checks every minute and RF raid
 * alerts every 15 s, each only on servers that use them. Raid alerts are DMed to the player.
 */
const deps = (serverId: string) => ({
  send: (cmd: string) => sendCommand(serverId, cmd),
  position: (player: string, maxAgeMs?: number) => position(serverId, player, maxAgeMs),
});

function loop(name: string, everyMs: number, servers: () => Promise<string[]>, run: (serverId: string) => Promise<unknown>) {
  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    void (async () => {
      for (const id of await servers()) await run(id).catch((err) => console.warn(`[${name}] ${id}:`, err instanceof Error ? err.message : err));
    })()
      .catch((err) => console.error(`${name}:`, err))
      .finally(() => (busy = false));
  }, everyMs).unref();
}

async function dmAlert(client: Client, a: RaidAlert) {
  const user = await client.users.fetch(a.discordId).catch(() => null);
  await user
    ?.send({ embeds: [embed().setTitle("Raid alert").setDescription(`Your raid alert on frequency **${a.frequency}** went off.\n**${a.gamertag}**, your base at **${a.grid}** on **${a.serverName}** may be under attack.`)] })
    .catch(() => undefined);
}

export function startModeration(client: Client) {
  const ids = (rows: { serverId: string }[]) => rows.map((r) => r.serverId);
  loop(
    "prison",
    5_000,
    async () =>
      ids(
        await prisma.moderationSettings.findMany({
          where: { server: { enabled: true }, OR: [{ setSpotFrom: { not: null } }, { server: { sentences: { some: { releaseDone: false } } } }] },
          select: { serverId: true },
        }),
      ),
    (id) => prisonTick(id, deps(id)),
  );
  loop(
    "afk",
    60_000,
    async () => ids(await prisma.moderationSettings.findMany({ where: { afkEnabled: true, server: { enabled: true } }, select: { serverId: true } })),
    async (id) => {
      const kicked = await afkTick(id, deps(id));
      if (kicked.length) console.log(`[afk] ${id}: kicked ${kicked.join(", ")}`);
    },
  );
  loop(
    "raid alerts",
    15_000,
    async () => ids(await prisma.moderationSettings.findMany({ where: { raidAlerts: true, server: { enabled: true } }, select: { serverId: true } })),
    async (id) => {
      for (const a of await raidTick(id, deps(id))) await dmAlert(client, a);
    },
  );
}
