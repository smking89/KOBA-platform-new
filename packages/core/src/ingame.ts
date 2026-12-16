import { prisma } from "./db";
import { notify } from "./messages";
import { sayCommand } from "./moderation";
import { lengthCheck, stripTags } from "./rich-text";

/**
 * Messages shown inside the game: timed announcements and the in-game killfeed. Join, leave and every
 * other event message goes through messages.ts (notify).
 * All go out with global.say, so styled text (colour tags) works in every one.
 */

// "[Connection] Bob [123] joined from IP …": the IP is never read or kept.
const JOIN_PATTERNS = [/^\[connection\]\s*(.+?)\s+(?:joined|connected)\b/i, /^(.+?)\s+joined the (?:server|game)\b/i, /^(.+?)\s+has joined\b/i, /^Client connected:\s*(.+)$/i];

/** "Bob joined the server" → "Bob". Console line shapes from the old KOBAbot; check on a live server. */
export function parseJoinLine(raw: string): string | null {
  const line = raw.replaceAll("\u0000", "").trim();
  if (line.length > 200) return null;
  for (const re of JOIN_PATTERNS) {
    const name = re.exec(line)?.[1]?.replace(/\s*\[[^\][]{1,40}\]$/, "").trim();
    if (name && name.length <= 64) return name;
  }
  return null;
}

const LEAVE_PATTERNS = [/^\[connection\]\s*(.+?)\s+(?:left|disconnected)\b/i, /^(.+?)\s+(?:left|disconnected from) the (?:server|game)\b/i, /^(.+?)\s+has (?:left|disconnected)\b/i, /^(.+?)\s+disconnecting:/i, /^Client disconnected:\s*(.+)$/i];

/** "Bob left the server" → "Bob". Shapes guessed from common RCON logs; check on a live server. */
export function parseLeaveLine(raw: string): string | null {
  const line = raw.replaceAll("\u0000", "").trim();
  if (line.length > 200) return null;
  for (const re of LEAVE_PATTERNS) {
    const name = re.exec(line)?.[1]?.replace(/\s*\[[^\][]{1,40}\]$/, "").trim();
    if (name && name.length <= 64) return name;
  }
  return null;
}

/** Player names go into the game too: never let them carry colour or size tags. */
export const safeInGameName = (s: string) => stripTags(s).replace(/[<>]/g, "");

/** The say command for a styled message, or null if it is too long for the game. */
export function inGameSay(message: string): string | null {
  return lengthCheck(message).over ? null : sayCommand(message);
}

/** Announcements due now, with the servers each goes to. Marks them sent. */
export async function dueAnnouncements(now = new Date()) {
  const all = await prisma.announcement.findMany({ where: { enabled: true } });
  const due = all.filter((a) => !a.lastSentAt || now.getTime() - a.lastSentAt.getTime() >= a.everyMinutes * 60_000 - 5_000);
  const out: { serverId: string; command: string }[] = [];
  for (const a of due) {
    const claimed = await prisma.announcement.updateMany({ where: { id: a.id, lastSentAt: a.lastSentAt }, data: { lastSentAt: now } });
    if (claimed.count === 0) continue; // another bot process sent it
    const command = inGameSay(a.message);
    if (!command) continue;
    const servers = await prisma.gameServer.findMany({ where: { guildId: a.guildId, enabled: true, ...(a.serverIds.length ? { id: { in: a.serverIds } } : {}) }, select: { id: true } });
    for (const s of servers) out.push({ serverId: s.id, command });
  }
  return out;
}

/**
 * Someone joined or left: updates who is online (ORP uses this) and sends the join, first-join or leave messages.
 * Returns true when this is the first time the player was seen on that server.
 */
export async function recordPresence(serverId: string, gamertag: string, online: boolean, now = new Date()) {
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true, name: true } });
  if (!server) return false;
  const key = gamertag.toLowerCase();
  const before = await prisma.playerPresence.findUnique({ where: { serverId_key: { serverId, key } } });
  await prisma.playerPresence.upsert({
    where: { serverId_key: { serverId, key } },
    create: { serverId, key, gamertag, online, firstSeen: now, lastSeen: now },
    update: { gamertag, online, lastSeen: now },
  });
  const values = { PlayerName: gamertag, ServerName: server.name };
  const first = online && !before;
  await notify(server.guildId, online ? (first ? "player.firstJoin" : "player.join") : "player.leave", values, { serverIds: [serverId] });
  if (first) await notify(server.guildId, "player.join", values, { serverIds: [serverId] });
  return first;
}
