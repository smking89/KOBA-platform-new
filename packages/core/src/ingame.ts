import { prisma } from "./db";
import { sayCommand } from "./moderation";
import { lengthCheck, stripTags } from "./rich-text";

/**
 * Messages shown inside the game: welcome on join, timed announcements and the in-game killfeed.
 * All go out with global.say, so styled text (colour tags) works in every one.
 */

const JOIN_PATTERNS = [/^(.+?)\s+joined the (?:server|game)\b/i, /^(.+?)\s+has joined\b/i, /^Client connected:\s*(.+)$/i];

/** "Bob joined the server" → "Bob". Console line shapes from the old KOBAbot; check on a live server. */
export function parseJoinLine(raw: string): string | null {
  const line = raw.replaceAll("\u0000", "").trim();
  if (line.length > 200) return null;
  for (const re of JOIN_PATTERNS) {
    const name = re.exec(line)?.[1]?.replace(/\s*\[\d{6,20}\]$/, "").trim();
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

export async function welcomeCommand(guildId: string, player: string): Promise<string | null> {
  const s = await prisma.inGameSetting.findUnique({ where: { guildId } });
  if (!s?.welcomeEnabled) return null;
  return inGameSay(s.welcomeMessage.replaceAll("{PlayerName}", safeInGameName(player)));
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
