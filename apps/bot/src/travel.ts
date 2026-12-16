import type { Client } from "discord.js";
import { eventsOnEmote, handleEmote, skipNightVote, parsePrintPos, portalTick, prisma, parseQuickChat, printPosCommand, type Vec3 } from "@kobabot/core";
import { onConsoleLine, sendCommand } from "./rcon/manager";

/**
 * Quick-chat emotes in game → home, teleport points and emote binds (core/src/travel.ts).
 * The killfeed keeps a live console open to every enabled server, so the chat lines already arrive here.
 */

// printpos may answer as the command's reply or as a plain console line a moment later: accept either.
const waiting = new Map<string, (p: Vec3) => void>();

async function position(serverId: string, player: string): Promise<Vec3 | null> {
  const reply = await sendCommand(serverId, printPosCommand(player)).catch(() => "");
  const direct = parsePrintPos(reply);
  if (direct) return direct;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(serverId);
      resolve(null);
    }, 2500);
    waiting.set(serverId, (p) => {
      clearTimeout(timer);
      waiting.delete(serverId);
      resolve(p);
    });
  });
}

/** One emote at a time per player, so spamming can't run the same teleport twice. */
const queues = new Map<string, Promise<unknown>>();
// Positions are asked one at a time per server, so a stray console line can't answer the wrong player.
const posQueues = new Map<string, Promise<unknown>>();
function serial<T>(map: Map<string, Promise<unknown>>, key: string, fn: () => Promise<T>): Promise<T> {
  const next = (map.get(key) ?? Promise.resolve()).then(fn, fn);
  map.set(
    key,
    next.catch(() => undefined).finally(() => {
      if (map.get(key) === next) map.delete(key);
    }),
  );
  return next;
}

/** Console access for core engines: commands, positions (one at a time per server) and sleep. */
export function consoleDeps(serverId: string) {
  return {
    send: (cmd: string) => sendCommand(serverId, cmd),
    position: (player: string) => serial(posQueues, serverId, () => position(serverId, player)),
    sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  };
}

const PORTAL_TICK_MS = 5000;
let portalBusy = false;

/** Walk-in portals: every 5 s, finds who stepped into a portal on each server that has one. */
async function portalsLoop(client: Client) {
  if (portalBusy) return;
  portalBusy = true;
  try {
    const servers = await prisma.portal.findMany({ where: { enabled: true, server: { enabled: true } }, distinct: ["serverId"], select: { serverId: true } });
    await Promise.all(
      servers.map(({ serverId }) =>
        portalTick(serverId, {
          send: (cmd) => sendCommand(serverId, cmd),
          position: (player) => serial(posQueues, serverId, () => position(serverId, player)),
          hasRole: (guildId, discordId, roleId) => hasRole(client, guildId, discordId, roleId),
          sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        })
          .then((n) => n && console.log(`[portals] ${n} used on ${serverId}`))
          .catch((err) => console.error("portals:", err)),
      ),
    );
  } finally {
    portalBusy = false;
  }
}

async function hasRole(client: Client, guildId: string, discordId: string, roleId: string) {
  const guild = client.guilds.cache.get(guildId);
  const member = await guild?.members.fetch(discordId).catch(() => null);
  return !!member?.roles.cache.has(roleId);
}

export function startTravel(client: Client) {
  setInterval(() => void portalsLoop(client), PORTAL_TICK_MS);
  onConsoleLine((serverId, msg) => {
    const text = String(msg.Message ?? "");
    const hit = waiting.get(serverId);
    if (hit) {
      const p = parsePrintPos(text);
      if (p) hit(p);
    }
    for (const line of text.split("\n")) {
      const chat = parseQuickChat(line);
      if (!chat) continue;
      void serial(queues, `${serverId}:${chat.player.toLowerCase()}`, async () =>
        // An event's join emote (while joining), a race goal or a Skip Night vote takes the emote first.
        (await eventsOnEmote(serverId, chat, consoleDeps(serverId)).catch((err) => (console.error("events emote:", err), false))) ||
        (await skipNightVote(serverId, chat, consoleDeps(serverId)).catch((err) => (console.error("skip night:", err), false)))
          ? ({ kind: "none" } as const)
          : handleEmote(serverId, chat, {
          send: (cmd) => sendCommand(serverId, cmd),
          position: (player) => serial(posQueues, serverId, () => position(serverId, player)),
          hasRole: (guildId, discordId, roleId) => hasRole(client, guildId, discordId, roleId),
          sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        }),
      ).then(
        (r) => {
          if (r.kind !== "none") console.log(`[travel] ${chat.player} ${chat.emote} → ${r.kind}${"reason" in r ? ` (${r.reason})` : ""}`);
        },
        (err) => console.error("travel:", err),
      );
    }
  });
}
