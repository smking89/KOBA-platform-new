import { PRINTPOS_VERBS, distance, parsePrintPos, printPosCommand, type Vec3 } from "@kobabot/core";
import { onConsoleLine, sendCommand } from "./rcon/manager";

/**
 * Player Position Service: the one place KOBA asks the console where players are. Teleports, portals,
 * events and the killfeed all use it, so every feature shares the same positions.
 *
 * - Asks with server.printpos (plain printpos as a fallback; whichever answers is remembered per server).
 * - The answer may come back as the command's reply or as a console line a moment later: either counts.
 * - One question at a time per server, so a stray line can't answer for the wrong player.
 * - Keeps each player's last position with its time; callers say how old is too old.
 *
 * Unverified: whether G-Portal and Nitrado pass printpos answers through WebRCON. Tested on the beta server.
 */

interface Seen {
  pos: Vec3;
  at: number;
}

const cache = new Map<string, Map<string, Seen>>();
const verbFor = new Map<string, string>();
const waiting = new Map<string, (p: Vec3) => void>();
const queues = new Map<string, Promise<unknown>>();

const keyOf = (player: string) => player.trim().toLowerCase();

export function remember(serverId: string, player: string, pos: Vec3, at = Date.now()) {
  let m = cache.get(serverId);
  if (!m) cache.set(serverId, (m = new Map()));
  m.set(keyOf(player), { pos, at });
}

/** The last position KOBA saw for the player, if it is at most maxAgeMs old. */
export function lastSeen(serverId: string, player: string, maxAgeMs: number): Vec3 | null {
  const s = cache.get(serverId)?.get(keyOf(player));
  return s && Date.now() - s.at <= maxAgeMs ? s.pos : null;
}

function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
  queues.set(
    key,
    next.catch(() => undefined).finally(() => {
      if (queues.get(key) === next) queues.delete(key);
    }),
  );
  return next;
}

async function ask(serverId: string, player: string, verb: string): Promise<Vec3 | null> {
  const reply = await sendCommand(serverId, printPosCommand(player, verb)).catch(() => "");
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

/**
 * Where the player is now. With maxAgeMs, a cached position that new is used without asking the console.
 * Returns null when the console doesn't say: callers never guess a position.
 */
export function position(serverId: string, player: string, maxAgeMs = 0): Promise<Vec3 | null> {
  const cached = maxAgeMs > 0 ? lastSeen(serverId, player, maxAgeMs) : null;
  if (cached) return Promise.resolve(cached);
  return serial(serverId, async () => {
    const known = verbFor.get(serverId);
    for (const verb of known ? [known] : PRINTPOS_VERBS) {
      const p = await ask(serverId, player, verb);
      if (p) {
        verbFor.set(serverId, verb);
        remember(serverId, player, p);
        return p;
      }
    }
    return null;
  });
}

/**
 * Kill distance from both players' positions, in whole metres. Uses positions no older than maxAgeMs
 * (fresh ones are asked for); null when either is missing, so no distance is ever made up.
 */
export async function killDistance(serverId: string, killer: string, victim: string, maxAgeMs = 5000): Promise<number | null> {
  // The victim is dead: their last position before the kill is the useful one, so take the cache first.
  const v = lastSeen(serverId, victim, maxAgeMs) ?? (await position(serverId, victim));
  const k = await position(serverId, killer, 1000);
  if (!k || !v) return null;
  return Math.round(distance(k, v));
}

export function startPositions() {
  onConsoleLine((serverId, msg) => {
    const hit = waiting.get(serverId);
    if (!hit) return;
    const p = parsePrintPos(String(msg.Message ?? ""));
    if (p) hit(p);
  });
}
