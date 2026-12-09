import type { Client } from "discord.js";
import { handleEmote, parsePrintPos, parseQuickChat, printPosCommand, type Vec3 } from "@kobabot/core";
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

export function startTravel(client: Client) {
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
      void serial(queues, `${serverId}:${chat.player.toLowerCase()}`, () =>
        handleEmote(serverId, chat, {
          send: (cmd) => sendCommand(serverId, cmd),
          position: (player) => serial(posQueues, serverId, () => position(serverId, player)),
          hasRole: async (guildId, discordId, roleId) => {
            const guild = client.guilds.cache.get(guildId);
            const member = await guild?.members.fetch(discordId).catch(() => null);
            return !!member?.roles.cache.has(roleId);
          },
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
