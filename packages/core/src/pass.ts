import { prisma, type Tx } from "./db";
import { applyChange, isCurrencyActive } from "./economy";
import { UserError } from "./errors";

/** Battle pass: per-server seasons, XP from kills/daily/games, free and VIP reward tracks. */

export type PassSource = "kill" | "pve" | "daily" | "game";
export type PassSettingsInput = {
  enabled: boolean;
  seasonName: string;
  tiers: number;
  xpPerTier: number;
  xpKill: number;
  xpPveKill: number;
  xpDaily: number;
  xpGame: number;
  currencyId: string | null;
  vipRoleId: string | null;
  vipUrl: string | null;
  vipPrice: string | null;
};

const DEFAULTS = { enabled: false, season: 1, seasonName: "Season 1", tiers: 30, xpPerTier: 1000, xpKill: 50, xpPveKill: 10, xpDaily: 100, xpGame: 10, currencyId: null, vipRoleId: null, vipUrl: null, vipPrice: null };
const int = (n: unknown, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number.isFinite(Number(n)) ? Number(n) : min)));
const snowflake = (v: string | null | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);

export async function getPassSettings(guildId: string, db: Tx | typeof prisma = prisma) {
  return (await db.passSettings.findUnique({ where: { guildId } })) ?? { guildId, ...DEFAULTS, updatedAt: new Date(0) };
}

export async function savePassSettings(guildId: string, input: PassSettingsInput) {
  const url = (input.vipUrl ?? "").trim();
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) throw new UserError("url", "The VIP store link must start with https://");
  const data = {
    enabled: !!input.enabled,
    seasonName: (input.seasonName ?? "").trim().slice(0, 40) || "Season 1",
    tiers: int(input.tiers, 1, 100),
    xpPerTier: int(input.xpPerTier, 10, 1_000_000),
    xpKill: int(input.xpKill, 0, 100_000),
    xpPveKill: int(input.xpPveKill, 0, 100_000),
    xpDaily: int(input.xpDaily, 0, 100_000),
    xpGame: int(input.xpGame, 0, 100_000),
    currencyId: input.currencyId || null,
    vipRoleId: snowflake(input.vipRoleId),
    vipUrl: url.slice(0, 300) || null,
    vipPrice: (input.vipPrice ?? "").trim().slice(0, 20) || null,
  };
  return prisma.passSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** Starts a new season: everyone starts again from tier 0. */
export async function startNewSeason(guildId: string, name: string) {
  const s = await getPassSettings(guildId);
  const data = { season: s.season + 1, seasonName: name.trim().slice(0, 40) || `Season ${s.season + 1}` };
  return prisma.passSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

export function listPassRewards(guildId: string) {
  return prisma.passReward.findMany({ where: { guildId }, orderBy: [{ tier: "asc" }, { track: "asc" }] });
}

/** Replaces every tier reward. Rows with no amount and no role are dropped. */
export async function savePassRewards(guildId: string, rows: { tier: number; track: string; amount: number; roleId: string | null }[]) {
  const s = await getPassSettings(guildId);
  const clean = rows
    .filter((r) => (r.track === "free" || r.track === "vip") && r.tier >= 1 && r.tier <= s.tiers)
    .map((r) => ({ guildId, tier: Math.round(r.tier), track: r.track, amount: int(r.amount, 0, 1_000_000_000), roleId: snowflake(r.roleId) }))
    .filter((r) => r.amount > 0 || r.roleId);
  await prisma.$transaction([prisma.passReward.deleteMany({ where: { guildId } }), prisma.passReward.createMany({ data: clean, skipDuplicates: true })]);
  return clean.length;
}

export const passTierFor = (xp: number, xpPerTier: number, tiers: number) => Math.min(tiers, Math.floor(xp / Math.max(1, xpPerTier)));

/** Adds pass XP for something a member did. Does nothing when the pass is off or that source gives 0. */
export async function addPassXp(guildId: string, discordId: string, source: PassSource, db: Tx | typeof prisma = prisma) {
  const s = await db.passSettings.findUnique({ where: { guildId } });
  if (!s?.enabled) return null;
  const xp = { kill: s.xpKill, pve: s.xpPveKill, daily: s.xpDaily, game: s.xpGame }[source];
  if (xp <= 0) return null;
  const before = await db.passProgress.findUnique({ where: { guildId_discordId_season: { guildId, discordId, season: s.season } } });
  const row = await db.passProgress.upsert({
    where: { guildId_discordId_season: { guildId, discordId, season: s.season } },
    create: { guildId, discordId, season: s.season, xp },
    update: { xp: { increment: xp } },
  });
  const from = passTierFor(before?.xp ?? 0, s.xpPerTier, s.tiers);
  const to = passTierFor(row.xp, s.xpPerTier, s.tiers);
  return { xp, total: row.xp, tierUp: to > from ? to : null };
}

/** Pass XP for a kill by a linked gamertag. */
export async function passKillXp(guildId: string, killer: string, pve: boolean) {
  const link = await prisma.playerLink.findFirst({ where: { guildId, gamertag: { equals: killer.trim(), mode: "insensitive" } } });
  if (!link) return null;
  return addPassXp(guildId, link.discordId, pve ? "pve" : "kill");
}

/** Everything the battle pass panel shows. */
export async function passStatus(guildId: string, discordId: string, isVip: boolean) {
  const s = await getPassSettings(guildId);
  const p = await prisma.passProgress.findUnique({ where: { guildId_discordId_season: { guildId, discordId, season: s.season } } });
  const xp = p?.xp ?? 0;
  const tier = passTierFor(xp, s.xpPerTier, s.tiers);
  const rewards = await listPassRewards(guildId);
  const currency = s.currencyId ? await prisma.currency.findFirst({ where: { id: s.currencyId, guildId } }) : null;
  const claimedFree = p?.claimedFree ?? 0;
  const claimedVip = p?.claimedVip ?? 0;
  const waiting = rewards.filter((r) => r.tier <= tier && (r.track === "free" ? r.tier > claimedFree : isVip && r.tier > claimedVip));
  return {
    settings: s,
    currency,
    xp,
    tier,
    into: tier >= s.tiers ? s.xpPerTier : xp - tier * s.xpPerTier,
    claimedFree,
    claimedVip,
    waiting,
    next: rewards.filter((r) => r.tier > tier).slice(0, 4),
  };
}

/** Pays every unlocked, unclaimed tier. VIP tiers only when the member has the VIP role. Returns roles to hand out. */
export async function claimPass(guildId: string, discordId: string, isVip: boolean) {
  const s = await getPassSettings(guildId);
  if (!s.enabled) throw new UserError("off", "The battle pass is off on this server.");
  return prisma.$transaction(async (tx) => {
    const p = await tx.passProgress.findUnique({ where: { guildId_discordId_season: { guildId, discordId, season: s.season } } });
    const tier = passTierFor(p?.xp ?? 0, s.xpPerTier, s.tiers);
    const fromFree = p?.claimedFree ?? 0;
    const fromVip = isVip ? (p?.claimedVip ?? 0) : tier;
    if (!p || (tier <= fromFree && tier <= fromVip)) throw new UserError("nothing", "No unlocked tiers are waiting. Earn XP from kills, daily claims and games.");
    // Move the claimed marks first, guarded on the old values, so two clicks can't both pay.
    const moved = await tx.passProgress.updateMany({
      where: { id: p.id, claimedFree: fromFree, ...(isVip ? { claimedVip: fromVip } : {}) },
      data: { claimedFree: Math.max(fromFree, tier), ...(isVip ? { claimedVip: Math.max(fromVip, tier) } : {}) },
    });
    if (moved.count === 0) throw new UserError("busy", "Already claimed.");
    const rewards = await tx.passReward.findMany({
      where: { guildId, tier: { lte: tier }, OR: [{ track: "free", tier: { gt: fromFree } }, ...(isVip ? [{ track: "vip", tier: { gt: fromVip } }] : [])] },
    });
    const amount = rewards.reduce((n, r) => n + r.amount, 0);
    const currency = s.currencyId ? await tx.currency.findFirst({ where: { id: s.currencyId, guildId } }) : null;
    let paid = 0;
    if (amount > 0 && currency && isCurrencyActive(currency)) {
      await applyChange(tx, currency, discordId, amount, "battlepass", { note: `tiers to ${tier}` });
      paid = amount;
    }
    return { tier, paid, currency, roles: [...new Set(rewards.map((r) => r.roleId).filter((r): r is string => !!r))], tiers: rewards.length };
  });
}

/** Top of the pass this season. */
export async function passLeaderboard(guildId: string, take = 10) {
  const s = await getPassSettings(guildId);
  const rows = await prisma.passProgress.findMany({ where: { guildId, season: s.season }, orderBy: { xp: "desc" }, take });
  return rows.map((r) => ({ discordId: r.discordId, xp: r.xp, tier: passTierFor(r.xp, s.xpPerTier, s.tiers) }));
}

/** Badge art for a pass tier: walks up the CC0 rank pack (wood → master), 12 steps per material. */
const MATERIALS = ["wood", "bronze", "silver", "gold", "platinum", "sapphire", "ruby", "amethyst", "onyx", "master"];
export function passBadgeArt(tier: number, tiers: number): string {
  if (tier <= 0) return "unranked";
  const steps = MATERIALS.length * 12;
  const i = Math.min(steps - 1, Math.floor(((tier - 1) / Math.max(1, tiers - 1)) * (steps - 1)));
  return `${MATERIALS[Math.floor(i / 12)]}-${(i % 12) + 1}`;
}
