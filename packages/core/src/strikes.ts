import { prisma } from "./db";
import { UserError } from "./errors";
import { getStaffSettings } from "./staff";

/**
 * A Discord's 3-strike rule (koba, 2026-12-09): the first strike is a warning, the second a
 * strike, the third bans the player on every server of that Discord. Each strike has a reason and
 * proof, can expire after a set time, and can be appealed. Overturning a third strike lifts the ban.
 */

export const STRIKE_LEVELS = { 1: "Warning", 2: "Strike", 3: "Ban" } as const;

export function strikeLabel(level: number): string {
  return STRIKE_LEVELS[Math.min(3, Math.max(1, level)) as 1 | 2 | 3];
}

const TAG = /^[\p{L}\p{N} _.\-]{2,32}$/u;

export function cleanGamertag(raw: string): string {
  const t = raw.trim();
  if (!TAG.test(t)) throw new UserError("gamertag", "That doesn't look like a gamertag.");
  return t;
}

/** Strikes that still count: not overturned and not expired. */
export async function activeStrikes(guildId: string, gamertag: string, now = new Date()) {
  return prisma.strike.findMany({
    where: { guildId, key: gamertag.trim().toLowerCase(), status: "active", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    orderBy: { createdAt: "asc" },
  });
}

export async function issueStrike(guildId: string, actorId: string, input: { gamertag: string; discordId?: string | null; reason: string; proof?: string }, now = new Date()) {
  const settings = await getStaffSettings(guildId);
  if (!settings.strikesEnabled) throw new UserError("off", "The 3-strike rule is off. Turn it on in the dashboard under Staff.");
  const gamertag = cleanGamertag(input.gamertag);
  const reason = input.reason.trim().slice(0, 500);
  if (reason.length < 3) throw new UserError("reason", "Say what the strike is for. The player will see it.");
  const proof = (input.proof ?? "").trim().slice(0, 1000);
  if (proof && /^[a-z]+:/i.test(proof) && !/^https:\/\//i.test(proof)) throw new UserError("proof", "Proof links must start with https://");
  const key = gamertag.toLowerCase();
  const count = (await activeStrikes(guildId, gamertag, now)).length;
  if (count >= 3) throw new UserError("banned", `${gamertag} already has 3 strikes and is banned.`);
  const link = input.discordId ? null : await prisma.playerLink.findFirst({ where: { guildId, gamertag: { equals: gamertag, mode: "insensitive" } } });
  const discordId = input.discordId && /^\d{5,25}$/.test(input.discordId) ? input.discordId : (link?.discordId ?? null);
  const level = count + 1;
  return prisma.strike.create({
    data: {
      guildId,
      key,
      gamertag,
      discordId,
      level,
      reason,
      proof,
      issuedBy: actorId,
      createdAt: now,
      expiresAt: settings.strikeExpiryDays ? new Date(now.getTime() + settings.strikeExpiryDays * 86_400_000) : null,
      banState: level === 3 && settings.strikeBan ? "ban" : "none",
    },
  });
}

/** A player's strikes in one Discord, for their own page: by their Discord id or linked gamertag. */
export async function myStrikes(guildId: string, discordId: string) {
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  return prisma.strike.findMany({
    where: { guildId, OR: [{ discordId }, ...(link ? [{ key: link.gamertag.toLowerCase() }] : [])] },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function appealStrike(guildId: string, discordId: string, strikeId: string, text: string, now = new Date()) {
  const strike = (await myStrikes(guildId, discordId)).find((s) => s.id === strikeId);
  if (!strike) throw new UserError("missing", "That strike isn't yours.");
  if (strike.status !== "active") throw new UserError("closed", "That strike was already lifted.");
  if (strike.appealStatus !== "none") throw new UserError("appealed", "You already appealed this strike. Each strike can be appealed once.");
  const why = text.trim().slice(0, 1500);
  if (why.length < 10) throw new UserError("text", "Tell staff why the strike is wrong, in a sentence or two.");
  await prisma.strike.updateMany({ where: { id: strike.id, appealStatus: "none" }, data: { appealStatus: "pending", appealText: why, appealAt: now, appealBy: discordId } });
}

/**
 * Staff decide an appeal, or lift a strike on their own. Overturning a strike that banned the
 * player queues an unban; one whose ban was never sent just cancels it.
 */
export async function decideStrike(guildId: string, strikeId: string, actorId: string, overturn: boolean, note = "", now = new Date()) {
  const strike = await prisma.strike.findFirst({ where: { id: strikeId, guildId } });
  if (!strike) throw new UserError("missing", "That strike is gone.");
  if (strike.status !== "active") throw new UserError("closed", "That strike was already lifted.");
  const decided = strike.appealStatus === "pending" ? { appealStatus: overturn ? "overturned" : "upheld", appealDecidedBy: actorId, appealDecidedAt: now, appealNote: note.trim().slice(0, 500) || null } : {};
  if (!overturn) {
    if (strike.appealStatus !== "pending") throw new UserError("no_appeal", "There's no appeal to decide.");
    return prisma.strike.update({ where: { id: strike.id }, data: decided });
  }
  const banState = strike.banState === "ban" ? "none" : strike.banState === "done" || strike.banState === "ban_failed" ? "unban" : strike.banState === "unban_failed" ? "unban" : strike.banState;
  return prisma.strike.update({ where: { id: strike.id }, data: { ...decided, status: "overturned", banState, ...(strike.appealStatus === "pending" ? {} : { appealNote: note.trim().slice(0, 500) || null, appealDecidedBy: actorId, appealDecidedAt: now }) } });
}

/** Bans and unbans KOBAbot still has to send to the servers. */
export async function pendingStrikeBans(guildIds: readonly string[]) {
  if (!guildIds.length) return [];
  return prisma.strike.findMany({ where: { guildId: { in: [...guildIds] }, banState: { in: ["ban", "unban"] } }, take: 25, orderBy: { createdAt: "asc" } });
}

export async function markStrikeBan(id: string, from: "ban" | "unban", ok: boolean, error?: string) {
  await prisma.strike.updateMany({ where: { id, banState: from }, data: { banState: ok ? (from === "unban" ? "none" : "done") : `${from}_failed`, banError: ok ? null : (error ?? "").slice(0, 300) } });
}

/** Sends a ban or unban that failed (server offline, wrong RCON) again. */
export async function retryStrikeBan(guildId: string, id: string) {
  const s = await prisma.strike.findFirst({ where: { id, guildId, banState: { in: ["ban_failed", "unban_failed"] } } });
  if (!s) return;
  await prisma.strike.update({ where: { id }, data: { banState: s.banState === "ban_failed" ? "ban" : "unban", banError: null } });
}
