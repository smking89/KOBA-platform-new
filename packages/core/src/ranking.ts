import type { RankedPlayer } from "@prisma/client";
import { prisma, type Tx } from "./db";

/**
 * KOBA Score: one ranking for every player across servers, Rivals and leaderboards.
 * Elo style: a kill moves points from victim to killer, more when the victim is stronger.
 * The rules are in the plan doc under "Ranking engine". XP is separate and only goes up.
 */
export const RANK = {
  start: 1000,
  placementFights: 20,
  kPlacement: 32,
  k: 24,
  streakFrom: 3,
  streakBonusPerKill: 2,
  streakBonusMax: 10,
  unrankedUnder: 10,
  /** Same killer and victim within this window: full points once, then halving. */
  farmWindowMs: 24 * 3600_000,
  farmZeroAfter: 5,
  /** A victim this far below the killer gives nothing. */
  maxGap: 600,
  /** Kill trading: both ways at least this often in 7 days. */
  tradeEachWay: 5,
  /** One victim giving more than this share of a killer's kills (with enough kills to judge). */
  feederShare: 0.4,
  feederMinKills: 10,
  decayFromScore: 1400,
  decayFloor: 1250,
  decayAfterDays: 7,
  decayPct: 1,
  xpPvP: 10,
  xpPvE: 3,
  prestigeAtLevel: 100,
} as const;

export const TIERS = [
  { name: "Bronze", from: 0 },
  { name: "Silver", from: 1100 },
  { name: "Gold", from: 1250 },
  { name: "Platinum", from: 1400 },
  { name: "Diamond", from: 1550 },
  { name: "Master", from: 1700 },
  { name: "KOBA Elite", from: 1850 },
] as const;

const ROMAN = ["I", "II", "III"] as const;

/** Tier and division (III is the top of a tier) for a score. */
export function tierFor(score: number, fights: number): { tier: string; division: string; label: string } {
  if (fights < RANK.unrankedUnder) return { tier: "Unranked", division: "", label: "Unranked" };
  let i = 0;
  for (let n = 0; n < TIERS.length; n++) if (score >= TIERS[n]!.from) i = n;
  const t = TIERS[i]!;
  const next = TIERS[i + 1]?.from ?? t.from + 150;
  const span = Math.max(1, next - Math.max(t.from, i === 0 ? 950 : t.from));
  const into = Math.max(0, score - Math.max(t.from, i === 0 ? 950 : t.from));
  const d = Math.min(2, Math.floor((into / span) * 3));
  return { tier: t.name, division: ROMAN[d]!, label: `${t.name} ${ROMAN[d]}` };
}

/** Chance the killer "should" win, from both scores. */
export function expected(killer: number, victim: number): number {
  return 1 / (1 + 10 ** ((victim - killer) / 400));
}

/**
 * Points for one ranked kill, before any hold. `pairKills` = earlier kills of this victim by
 * this killer in the last 24 hours.
 */
export function killPoints(o: { killer: number; victim: number; killerFights: number; victimFights: number; streak: number; pairKills: number }): { points: number; why: string } {
  if (o.victimFights < RANK.unrankedUnder) return { points: 0, why: "victim is new" };
  if (o.killer - o.victim > RANK.maxGap) return { points: 0, why: "victim far below" };
  if (o.pairKills >= RANK.farmZeroAfter) return { points: 0, why: "same victim too often" };
  const k = o.killerFights < RANK.placementFights ? RANK.kPlacement : RANK.k;
  let points = Math.max(1, Math.round(k * (1 - expected(o.killer, o.victim))));
  if (o.streak > RANK.streakFrom) points += Math.min(RANK.streakBonusMax, (o.streak - RANK.streakFrom) * RANK.streakBonusPerKill);
  points = Math.floor(points / 2 ** o.pairKills);
  return { points, why: o.pairKills ? "repeat victim" : "kill" };
}

/** XP → level. Level 1 at 0 XP, 2 at 100, 3 at 400, … */
export function levelFor(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
}

/** New season: scores soften halfway back to the start. */
export function softReset(score: number): number {
  return Math.round(RANK.start + (score - RANK.start) / 2);
}

/** Score after idle days. Only Platinum and up decay, and never below Platinum's floor. */
export function decayed(score: number, idleDays: number): number {
  if (score < RANK.decayFromScore || idleDays <= RANK.decayAfterDays) return score;
  let s = score;
  for (let d = RANK.decayAfterDays; d < idleDays; d++) s = s - Math.ceil(((s - RANK.decayFloor) * RANK.decayPct) / 100);
  return Math.max(RANK.decayFromScore, s);
}

export const rankKey = (gamertag: string) => gamertag.trim().toLowerCase();

async function player(tx: Tx, gamertag: string): Promise<RankedPlayer> {
  const key = rankKey(gamertag);
  return tx.rankedPlayer.upsert({ where: { key }, create: { key, gamertag }, update: { gamertag } });
}

/** Looks for kill trading or a feeder account between these two. Returns a reason, or null. */
export async function abuseCheck(tx: Tx, killerKey: string, victimKey: string, now: Date): Promise<string | null> {
  const since = new Date(now.getTime() - 7 * 24 * 3600_000);
  const [ab, ba, total] = await Promise.all([
    tx.rankChange.count({ where: { killerKey, victimKey, createdAt: { gte: since } } }),
    tx.rankChange.count({ where: { killerKey: victimKey, victimKey: killerKey, createdAt: { gte: since } } }),
    tx.rankChange.count({ where: { killerKey, createdAt: { gte: since } } }),
  ]);
  // Count this kill too.
  if (ab + 1 >= RANK.tradeEachWay && ba >= RANK.tradeEachWay) return "kill trading";
  if (total + 1 >= RANK.feederMinKills && (ab + 1) / (total + 1) > RANK.feederShare) return "one victim gives most kills";
  return null;
}

export interface RankedKill {
  killer: RankedPlayer;
  victim: RankedPlayer;
  points: number;
  held: boolean;
}

/**
 * Applies one PvP kill to both players' KOBA Score and XP. Call inside the kill's transaction.
 * Unranked servers still give XP but never move the score.
 */
export async function applyRankedKill(tx: Tx, o: { guildId: string; killer: string; victim: string; ranked: boolean; now: Date }): Promise<RankedKill> {
  let killer = await player(tx, o.killer);
  let victim = await player(tx, o.victim);
  const xp = killer.xp + RANK.xpPvP;
  const levelUp = levelFor(xp) > RANK.prestigeAtLevel;
  killer = await tx.rankedPlayer.update({
    where: { id: killer.id },
    data: levelUp ? { xp: 0, prestige: { increment: 1 } } : { xp },
  });
  if (!o.ranked) return { killer, victim, points: 0, held: false };

  const pairKills = await tx.rankChange.count({ where: { killerKey: killer.key, victimKey: victim.key, createdAt: { gte: new Date(o.now.getTime() - RANK.farmWindowMs) } } });
  const { points } = killPoints({ killer: killer.score, victim: victim.score, killerFights: killer.fights, victimFights: victim.fights, streak: killer.streak + 1, pairKills });
  const abuse = await abuseCheck(tx, killer.key, victim.key, o.now);
  const held = !!abuse || killer.flagged;
  await tx.rankChange.create({ data: { killerKey: killer.key, victimKey: victim.key, points, held, guildId: o.guildId, createdAt: o.now } });

  const newScore = held ? killer.score : killer.score + points;
  killer = await tx.rankedPlayer.update({
    where: { id: killer.id },
    data: {
      fights: { increment: 1 },
      streak: { increment: 1 },
      lastFightAt: o.now,
      ...(held ? { heldPoints: { increment: points }, flagged: true, flagReason: killer.flagReason ?? abuse } : { score: newScore, peakScore: Math.max(killer.peakScore, newScore) }),
    },
  });
  // The victim loses what the killer earns, but never below 0. Held kills cost the victim nothing yet.
  victim = await tx.rankedPlayer.update({
    where: { id: victim.id },
    data: { fights: { increment: 1 }, streak: 0, lastFightAt: o.now, ...(held ? {} : { score: Math.max(0, victim.score - points) }) },
  });
  return { killer, victim, points, held };
}

/** PvE kill: XP only. */
export async function applyPveXp(tx: Tx, gamertag: string): Promise<RankedPlayer> {
  const p = await player(tx, gamertag);
  return tx.rankedPlayer.update({ where: { id: p.id }, data: { xp: { increment: RANK.xpPvE } } });
}

/** A player's ranked card values, for placeholders and profiles. */
export function rankCard(p: Pick<RankedPlayer, "score" | "fights" | "xp" | "prestige"> | null) {
  const s = p ?? { score: RANK.start, fights: 0, xp: 0, prestige: 0 };
  return { score: s.score, tier: tierFor(s.score, s.fights), level: levelFor(s.xp), xp: s.xp, prestige: s.prestige };
}

/** Daily: decay idle high scores. */
export async function runDecay(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - RANK.decayAfterDays * 24 * 3600_000);
  const idle = await prisma.rankedPlayer.findMany({ where: { score: { gt: RANK.decayFromScore }, lastFightAt: { lt: cutoff } } });
  let changed = 0;
  for (const p of idle) {
    const days = Math.floor((now.getTime() - p.lastFightAt!.getTime()) / (24 * 3600_000));
    // Applied once a day, so take one more day's worth from today's score.
    const next = decayed(p.score, Math.min(days, RANK.decayAfterDays + 1));
    if (next !== p.score) {
      await prisma.rankedPlayer.update({ where: { id: p.id }, data: { score: next } });
      changed++;
    }
  }
  return changed;
}

/** Starts a new season: ends the active one and softens every score. */
export async function startSeason(name: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await tx.rankSeason.updateMany({ where: { active: true }, data: { active: false, endsAt: now } });
    const players = await tx.rankedPlayer.findMany({ select: { id: true, score: true } });
    for (const p of players) await tx.rankedPlayer.update({ where: { id: p.id }, data: { score: softReset(p.score), fights: 0, streak: 0 } });
    return tx.rankSeason.create({ data: { name, startsAt: now, active: true } });
  });
}

/** Staff decision on a flagged player: release held points, or clear them. */
export async function reviewFlag(gamertag: string, release: boolean) {
  const key = rankKey(gamertag);
  return prisma.$transaction(async (tx) => {
    const p = await tx.rankedPlayer.findUniqueOrThrow({ where: { key } });
    const score = release ? p.score + p.heldPoints : p.score;
    return tx.rankedPlayer.update({ where: { key }, data: { score, peakScore: Math.max(p.peakScore, score), heldPoints: 0, flagged: false, flagReason: null } });
  });
}

/**
 * Run once a day: starts the first season if there is none, starts a new one on the 1st of
 * each month (UTC), and decays idle scores.
 */
export async function rankingDailyTick(now = new Date()) {
  const active = await prisma.rankSeason.findFirst({ where: { active: true } });
  const monthName = now.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  if (!active) await prisma.rankSeason.create({ data: { name: monthName, startsAt: now } });
  else if (active.startsAt.getUTCMonth() !== now.getUTCMonth() || active.startsAt.getUTCFullYear() !== now.getUTCFullYear()) await startSeason(monthName, now);
  return runDecay(now);
}

/** A player's KOBA level (1 for players never seen). */
export async function rankedPlayerLevel(gamertag: string): Promise<number> {
  const p = await prisma.rankedPlayer.findUnique({ where: { key: rankKey(gamertag) }, select: { xp: true } });
  return levelFor(p?.xp ?? 0);
}
