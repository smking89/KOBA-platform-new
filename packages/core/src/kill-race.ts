import { prisma } from "./db";
import { UserError } from "./errors";
import { applyChange } from "./economy";

/**
 * Kill race (ASTRObot parity): a Discord competition that runs again and again (every raceDays days).
 * Linked players press Join on the card; PvP kills from the killfeed (KillEvent) during the race count.
 * Most kills wins; prizes for 1st, 2nd, 3rd... are paid when it ends, and the next race starts.
 */

export function racePrizes(raw: unknown): number[] {
  return (Array.isArray(raw) ? raw : [])
    .map((n) => Math.round(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100_000_000)
    .slice(0, 10);
}

export function prizesFromText(text: string): number[] {
  return racePrizes(
    String(text ?? "")
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number),
  );
}

export interface RaceStanding {
  discordId: string;
  gamertag: string;
  kills: number;
}

/** PvP kills by each entrant during the race, most first (ties: who joined first). */
export async function raceStandings(raceId: string, now = new Date()): Promise<RaceStanding[]> {
  const race = await prisma.killRace.findUnique({ where: { id: raceId }, include: { entries: { orderBy: { joinedAt: "asc" } } } });
  if (!race) return [];
  const until = race.endsAt < now ? race.endsAt : now;
  const out: RaceStanding[] = [];
  for (const e of race.entries) {
    const kills = await prisma.killEvent.count({
      where: { guildId: race.guildId, pve: false, killer: { equals: e.gamertag, mode: "insensitive" }, NOT: { victim: { equals: e.gamertag, mode: "insensitive" } }, createdAt: { gte: race.startsAt, lte: until } },
    });
    out.push({ discordId: e.discordId, gamertag: e.gamertag, kills });
  }
  return out.sort((a, b) => b.kills - a.kills);
}

export async function joinRace(raceId: string, guildId: string, discordId: string, now = new Date()) {
  const race = await prisma.killRace.findFirst({ where: { id: raceId, guildId } });
  if (!race || race.status !== "open" || race.endsAt <= now) throw new UserError("closed", "This kill race has ended. A new one starts soon.");
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!link) throw new UserError("link", "Link your gamertag first with /link, so your kills count.");
  const had = await prisma.killRaceEntry.findUnique({ where: { raceId_discordId: { raceId, discordId } } });
  if (had) return { joined: false, gamertag: had.gamertag };
  await prisma.killRaceEntry.create({ data: { raceId, discordId, gamertag: link.gamertag } });
  return { joined: true, gamertag: link.gamertag };
}

/** Guilds with the race on and no open race: start one. Returns the new races (the bot posts their cards). */
export async function startDueRaces(now = new Date()) {
  const rules = await prisma.economyRules.findMany({ where: { raceOn: true, raceChannelId: { not: null } } });
  const started = [];
  for (const r of rules) {
    const open = await prisma.killRace.findFirst({ where: { guildId: r.guildId, status: "open" } });
    if (open) continue;
    started.push(
      await prisma.killRace.create({
        data: { guildId: r.guildId, channelId: r.raceChannelId!, startsAt: now, endsAt: new Date(now.getTime() + Math.max(1, r.raceDays) * 86_400_000), currencyId: r.raceCurrencyId, prizes: racePrizes(r.racePrizes) },
      }),
    );
  }
  return started;
}

/** Ends races whose time is up and pays the prizes. Returns each ended race with its results. */
export async function finishDueRaces(now = new Date()) {
  const due = await prisma.killRace.findMany({ where: { status: "open", endsAt: { lte: now } }, take: 20 });
  const done = [];
  for (const race of due) {
    const claimed = await prisma.killRace.updateMany({ where: { id: race.id, status: "open" }, data: { status: "done" } });
    if (!claimed.count) continue;
    const standings = (await raceStandings(race.id, now)).filter((s) => s.kills > 0);
    const prizes = racePrizes(race.prizes);
    const currency = race.currencyId ? await prisma.currency.findFirst({ where: { id: race.currencyId, guildId: race.guildId } }) : null;
    const results = [];
    for (const [n, s] of standings.entries()) {
      const prize = currency ? (prizes[n] ?? 0) : 0;
      let paid = 0;
      if (prize > 0 && currency) {
        await prisma
          .$transaction((tx) => applyChange(tx, currency, s.discordId, prize, "race_prize", { refId: race.id, note: `kill race #${n + 1}` }))
          .then(() => (paid = prize))
          .catch(() => {});
      }
      results.push({ ...s, prize: paid });
    }
    await prisma.killRace.update({ where: { id: race.id }, data: { results } });
    done.push({ race, results, currency });
  }
  return done;
}

export const openRace = (guildId: string) => prisma.killRace.findFirst({ where: { guildId, status: "open" } });
