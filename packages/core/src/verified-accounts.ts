/**
 * Verified KOBA accounts (koba, 2026-12-09). An account is verified when:
 *   (it has at least minFollowers followers on at least minPlatforms linked social platforms
 *    OR at least minMonthlySales KOBA marketplace sales in the last 30 days)
 *   AND its KOBA rating is at least minRating stars from at least minReviews reviews
 *   AND the KOBA account is at least minAccountDays old
 *   AND it has no active strikes.
 * Follower counts only come from accounts linked by signing in (OAuth), and are refreshed regularly.
 * Everyone is re-checked monthly, so an account that stops meeting the rule loses verification.
 * KOBA staff can override any account either way, and can change the numbers.
 */
import { z } from "zod";
import { prisma } from "./db";
import { isDevStaff } from "./developer";
import { UserError } from "./errors";
import { hashActor } from "./rank-engine";

/** koba's numbers (2026-12-09). KOBA staff can change them. */
export const DEFAULT_VERIFICATION = { minFollowers: 10_000, minPlatforms: 2, minMonthlySales: 100, minRating: 4, minReviews: 10, minAccountDays: 30 };
/** How often everyone is re-checked. */
export const RECHECK_DAYS = 30;
export type VerificationRule = typeof DEFAULT_VERIFICATION;

/** Follower counts older than this don't count until they are refreshed. */
export const FOLLOWERS_FRESH_DAYS = 7;

export async function verificationRule(): Promise<VerificationRule> {
  const row = await prisma.verificationConfig.findUnique({ where: { id: "global" } });
  return row
    ? { minFollowers: row.minFollowers, minPlatforms: row.minPlatforms, minMonthlySales: row.minMonthlySales, minRating: row.minRating, minReviews: row.minReviews, minAccountDays: row.minAccountDays }
    : { ...DEFAULT_VERIFICATION };
}

const ruleSchema = z.object({
  minFollowers: z.number().int().min(0).max(100_000_000),
  minPlatforms: z.number().int().min(1).max(10),
  minMonthlySales: z.number().int().min(0).max(1_000_000),
  minRating: z.number().min(1).max(5),
  minReviews: z.number().int().min(1).max(100_000),
  minAccountDays: z.number().int().min(0).max(3650),
});

/** Staff only, logged. */
export async function setVerificationRule(staffId: string, input: Partial<VerificationRule>) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  const parsed = ruleSchema.safeParse({ ...(await verificationRule()), ...input });
  if (!parsed.success) throw new UserError("verification_rule", "Those numbers don't work. Followers, sales, reviews and days are whole numbers, platforms 1 to 10, rating 1 to 5.");
  const data = { ...parsed.data, updatedBy: staffId };
  await prisma.verificationConfig.upsert({ where: { id: "global" }, create: { id: "global", ...data }, update: data });
  await prisma.devAudit.create({ data: { actorId: staffId, action: "verification.rule", details: parsed.data } });
  return parsed.data;
}

/** Saves a follower count read from the platform after the player signed in, or on a refresh. Never from typed input. */
export async function recordLinkedSocial(input: { userId: string; platform: string; platformUserId: string; handle: string; followers: number; now?: Date }) {
  const now = input.now ?? new Date();
  const platform = input.platform.toLowerCase();
  const followers = Math.max(0, Math.floor(input.followers));
  const taken = await prisma.linkedSocialAccount.findUnique({ where: { platform_platformUserId: { platform, platformUserId: input.platformUserId } } });
  if (taken && taken.userId !== input.userId) throw new UserError("social_taken", "That account is already linked to another KOBA account.");
  await prisma.linkedSocialAccount.upsert({
    where: { userId_platform: { userId: input.userId, platform } },
    create: { userId: input.userId, platform, platformUserId: input.platformUserId, handle: input.handle.slice(0, 100), followers, checkedAt: now, linkedAt: now },
    update: { platformUserId: input.platformUserId, handle: input.handle.slice(0, 100), followers, checkedAt: now },
  });
}

export async function unlinkSocial(userId: string, platform: string) {
  await prisma.linkedSocialAccount.deleteMany({ where: { userId, platform: platform.toLowerCase() } });
}

export interface VerificationStatus {
  verified: boolean;
  /** "override" when staff set it, otherwise "rule". */
  by: "rule" | "override";
  /** Platforms with at least minFollowers fresh followers. */
  platformsMet: string[];
  monthlySales: number;
  /** Average stars, null when nobody has rated them yet. */
  rating: number | null;
  ratings: number;
  /** Days since the account's first KOBA record (null = none yet). */
  accountDays: number | null;
  activeStrikes: number;
  rule: VerificationRule;
}

/** Works out one account's status from the rule (and any staff override). Doesn't save anything. */
export async function verificationStatus(userId: string, now = new Date(), rule?: VerificationRule): Promise<VerificationStatus> {
  rule ??= await verificationRule();
  const fresh = new Date(now.getTime() - FOLLOWERS_FRESH_DAYS * 86_400_000);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
  const [socials, monthlySales, listings, override, firstSeen, activeStrikes] = await Promise.all([
    prisma.linkedSocialAccount.findMany({ where: { userId, checkedAt: { gte: fresh }, followers: { gte: rule.minFollowers } }, select: { platform: true } }),
    prisma.marketOrder.count({ where: { listing: { sellerId: userId }, status: { in: ["paid", "delivered"] }, createdAt: { gte: monthAgo } } }),
    prisma.marketListing.findMany({ where: { sellerId: userId }, select: { id: true } }),
    prisma.verificationOverride.findUnique({ where: { userId } }),
    accountFirstSeen(userId),
    activeStrikeCount(userId, now),
  ]);
  // KOBA rating = average of each rater's latest stars on this seller's listings. Their own ratings never count.
  const own = hashActor(userId);
  const signals = listings.length
    ? await prisma.rankSignal.findMany({
        where: { entityType: "listing", entityId: { in: listings.map((l) => l.id) }, kind: "rating", weight: { gt: 0 }, actorKey: { not: own } },
        orderBy: { createdAt: "asc" },
        select: { entityId: true, actorKey: true, value: true },
      })
    : [];
  const latest = new Map<string, number>();
  for (const s of signals) latest.set(`${s.entityId}|${s.actorKey}`, s.value);
  const stars = [...latest.values()];
  const rating = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null;
  const platformsMet = socials.map((s) => s.platform);
  const reach = platformsMet.length >= rule.minPlatforms || monthlySales >= rule.minMonthlySales;
  const accountDays = firstSeen ? Math.floor((now.getTime() - firstSeen.getTime()) / 86_400_000) : null;
  const byRule = reach && stars.length >= rule.minReviews && rating !== null && rating >= rule.minRating && accountDays !== null && accountDays >= rule.minAccountDays && activeStrikes === 0;
  return { verified: override ? override.verified : byRule, by: override ? "override" : "rule", platformsMet, monthlySales, rating, ratings: stars.length, accountDays, activeStrikes, rule };
}

/** When the account first appeared on KOBA: its earliest gamertag link, shop or linked social. */
async function accountFirstSeen(userId: string): Promise<Date | null> {
  const [link, seller, social] = await Promise.all([
    prisma.playerLink.findFirst({ where: { discordId: userId }, orderBy: { linkedAt: "asc" }, select: { linkedAt: true } }),
    prisma.marketSeller.findUnique({ where: { id: userId }, select: { createdAt: true } }),
    prisma.linkedSocialAccount.findFirst({ where: { userId }, orderBy: { linkedAt: "asc" }, select: { linkedAt: true } }),
  ]);
  const dates = [link?.linkedAt, seller?.createdAt, social?.linkedAt].filter((d): d is Date => !!d);
  return dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
}

/**
 * Active strikes on any server (the 3-strike rule). The Strike table comes with the staff and strikes work; until
 * that is merged there is no table and nobody has strikes.
 */
async function activeStrikeCount(userId: string, now: Date): Promise<number> {
  const table = await prisma.$queryRaw<{ exists: boolean }[]>`SELECT to_regclass('"Strike"') IS NOT NULL AS exists`;
  if (!table[0]?.exists) return 0;
  const rows = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Strike" WHERE "discordId" = ${userId} AND status = 'active' AND ("expiresAt" IS NULL OR "expiresAt" > ${now})`;
  return rows[0]?.n ?? 0;
}

export async function isVerifiedAccount(userId: string): Promise<boolean> {
  return !!(await prisma.verifiedAccount.findUnique({ where: { userId }, select: { userId: true } }));
}

/** Re-works out one account and saves the result. Returns whether it is verified now. */
export async function recheckVerifiedAccount(userId: string, now = new Date(), rule?: VerificationRule): Promise<boolean> {
  const status = await verificationStatus(userId, now, rule);
  if (status.verified) {
    const method = status.by === "override" ? "staff" : "auto";
    await prisma.verifiedAccount.upsert({ where: { userId }, create: { userId, method, verifiedAt: now }, update: { method } });
  } else await prisma.verifiedAccount.deleteMany({ where: { userId } });
  return status.verified;
}

/** Runs recheckVerifiedAccounts once every RECHECK_DAYS (koba: monthly). Called daily by the bot. */
export async function recheckVerifiedAccountsIfDue(now = new Date()) {
  const row = await prisma.verificationConfig.findUnique({ where: { id: "global" }, select: { lastRecheckAt: true } });
  if (row?.lastRecheckAt && now.getTime() - row.lastRecheckAt.getTime() < RECHECK_DAYS * 86_400_000) return null;
  const result = await recheckVerifiedAccounts(now);
  const rule = await verificationRule();
  await prisma.verificationConfig.upsert({ where: { id: "global" }, create: { id: "global", ...rule, updatedBy: "system", lastRecheckAt: now }, update: { lastRecheckAt: now } });
  return result;
}

/**
 * Re-checks everyone who could be verified or is: linked socials, sellers, verified accounts and overrides.
 * Verification is lost when an account stops meeting the rule.
 */
export async function recheckVerifiedAccounts(now = new Date()) {
  const rule = await verificationRule();
  const [socials, sellers, verified, overrides] = await Promise.all([
    prisma.linkedSocialAccount.findMany({ select: { userId: true }, distinct: ["userId"] }),
    prisma.marketSeller.findMany({ select: { id: true } }),
    prisma.verifiedAccount.findMany({ select: { userId: true } }),
    prisma.verificationOverride.findMany({ select: { userId: true } }),
  ]);
  const ids = new Set([...socials.map((s) => s.userId), ...sellers.map((s) => s.id), ...verified.map((v) => v.userId), ...overrides.map((o) => o.userId)]);
  let gained = 0;
  let lost = 0;
  const before = new Set(verified.map((v) => v.userId));
  for (const id of ids) {
    const now2 = await recheckVerifiedAccount(id, now, rule);
    if (now2 && !before.has(id)) gained++;
    if (!now2 && before.has(id)) lost++;
  }
  return { checked: ids.size, gained, lost };
}

/**
 * Staff override, logged. `verified` true or false pins the account either way; null removes the override so the
 * rule decides again.
 */
export async function setVerificationOverride(staffId: string, userId: string, verified: boolean | null, note = "") {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  if (!userId || userId.length > 40) throw new UserError("account", "That isn't a Discord user id.");
  if (verified === null) await prisma.verificationOverride.deleteMany({ where: { userId } });
  else await prisma.verificationOverride.upsert({ where: { userId }, create: { userId, verified, staffId, note: note.slice(0, 300) }, update: { verified, staffId, note: note.slice(0, 300) } });
  await prisma.devAudit.create({ data: { actorId: staffId, action: "verification.override", details: { userId, verified, note: note.slice(0, 300) } } });
  return recheckVerifiedAccount(userId);
}
