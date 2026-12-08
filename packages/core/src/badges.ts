import { RANK, TIERS, levelFor } from "./ranking";

/** A badge shown on public pages. `art` is a picture under /ranks/free (CC0 rank art). */
export type Badge = { id: string; label: string; art: string };

const TIER_ART: Record<string, string> = { Bronze: "bronze-4", Silver: "silver-4", Gold: "gold-4", Platinum: "platinum-4", Diamond: "sapphire-4", Master: "master-4", "KOBA Elite": "ruby-12" };
const KILLS = [[10, "wood-3"], [100, "onyx-6"], [1000, "amethyst-9"], [5000, "ruby-10"]] as const;
const STREAKS = [[5, "silver-7"], [10, "gold-9"], [25, "master-11"]] as const;
const LEVELS = [[10, "bronze-8"], [25, "platinum-8"], [50, "sapphire-10"], [100, "master-12"]] as const;

/** XP needed to reach a level (the inverse of levelFor). */
export const xpForLevel = (level: number) => 100 * Math.max(0, level - 1) ** 2;

/** Level, and how far through it the player is (0..1), for an XP bar. */
export function levelProgress(xp: number) {
  const level = levelFor(xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return { level, xp, into: xp - from, need: to - from, pct: Math.min(1, (xp - from) / Math.max(1, to - from)) };
}

/** Badges a player has earned from their ranked play: every tier reached, kill, streak and level milestones. */
export function earnedBadges(s: { peakScore: number; fights: number; xp: number; kills: number; bestStreak: number }): Badge[] {
  const out: Badge[] = [];
  if (s.fights >= RANK.unrankedUnder) for (const t of TIERS) if (s.peakScore >= t.from) out.push({ id: `tier-${t.name}`, label: `Reached ${t.name}`, art: TIER_ART[t.name]! });
  for (const [n, art] of KILLS) if (s.kills >= n) out.push({ id: `kills-${n}`, label: `${n.toLocaleString("en-US")} kills`, art });
  for (const [n, art] of STREAKS) if (s.bestStreak >= n) out.push({ id: `streak-${n}`, label: `${n} kill streak`, art });
  const level = levelFor(s.xp);
  for (const [n, art] of LEVELS) if (level >= n) out.push({ id: `level-${n}`, label: `Level ${n}`, art });
  return out;
}
