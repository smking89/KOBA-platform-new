/** Verified accounts: the rule, losing it, staff overrides and settings. Skipped when TEST_DATABASE_URL is not set. */
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.STAFF_USER_IDS = "va-staff";
const run = url ? describe : describe.skip;

run("verified accounts", async () => {
  const { prisma } = await import("../src/db");
  const v = await import("../src/verified-accounts");
  const { hashActor } = await import("../src/rank-engine");
  const now = new Date();
  const S = "va-seller";

  beforeAll(async () => {
    await prisma.marketSeller.deleteMany({ where: { id: { startsWith: "va-" } } });
    await prisma.linkedSocialAccount.deleteMany({ where: { userId: { startsWith: "va-" } } });
    await prisma.verifiedAccount.deleteMany({ where: { userId: { startsWith: "va-" } } });
    await prisma.verificationOverride.deleteMany({ where: { userId: { startsWith: "va-" } } });
    await prisma.verificationConfig.deleteMany({});
    await prisma.rankSignal.deleteMany({ where: { entityId: "va-kit" } });
    await prisma.serverClaim.deleteMany({ where: { ownerId: { startsWith: "va-" } } });
    const claim = await prisma.serverClaim.create({ data: { ownerId: S, host: "h", rconPort: 1, verifiedAt: now } });
    await prisma.marketSeller.create({ data: { id: S, handle: "va-seller", name: "VA" } });
    await prisma.marketListing.create({ data: { id: "va-kit", sellerId: S, claimId: claim.id, title: "Kit", kitName: "kit", items: [], priceCents: 100 } });
    // Smaller numbers so the test stays short; the rule's shape is what's tested.
    await v.setVerificationRule("va-staff", { minFollowers: 1000, minMonthlySales: 10, minReviews: 2, minAccountDays: 0 });
  });

  const rate = (who: string, stars: number) =>
    prisma.rankSignal.create({ data: { entityType: "listing", entityId: "va-kit", actorKey: hashActor(who), netKey: who, kind: "rating", value: stars, day: "2026-12-01" } });
  const sell = (n: number, at = now) =>
    prisma.marketOrder.createMany({ data: Array.from({ length: n }, () => ({ listingId: "va-kit", gamertag: "g", amountCents: 100, feeCents: 3, currency: "usd", status: "delivered", createdAt: at })) });

  it("followers on 2 platforms count only with a 4-star rating", async () => {
    await v.recordLinkedSocial({ userId: S, platform: "twitch", platformUserId: "t1", handle: "va", followers: 5000, now });
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false); // one platform
    await v.recordLinkedSocial({ userId: S, platform: "youtube", platformUserId: "y1", handle: "va", followers: 1200, now });
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false); // no rating yet
    await rate("va-a", 5);
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false); // one review isn't enough
    await rate("va-b", 3);
    expect((await v.verificationStatus(S, now)).rating).toBe(4);
    expect(await v.recheckVerifiedAccount(S, now)).toBe(true);
    expect(await v.isVerifiedAccount(S)).toBe(true);
    await rate(S, 1); // their own rating never counts
    expect((await v.verificationStatus(S, now)).rating).toBe(4);
  });

  it("is lost when follower counts go stale or drop", async () => {
    const later = new Date(now.getTime() + 8 * 86_400_000);
    expect((await v.recheckVerifiedAccounts(later)).lost).toBeGreaterThanOrEqual(1);
    expect(await v.isVerifiedAccount(S)).toBe(false);
    await v.recordLinkedSocial({ userId: S, platform: "twitch", platformUserId: "t1", handle: "va", followers: 5000, now: later });
    await v.recordLinkedSocial({ userId: S, platform: "youtube", platformUserId: "y1", handle: "va", followers: 900, now: later });
    expect(await v.recheckVerifiedAccount(S, later)).toBe(false);
  });

  it("10 sales in 30 days also count", async () => {
    await sell(9, new Date(now.getTime() - 40 * 86_400_000)); // too old
    await sell(9);
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false);
    await sell(1);
    expect(await v.recheckVerifiedAccount(S, now)).toBe(true);
    await rate("va-c", 1); // rating falls to 3: lost
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false);
  });

  it("only staff change the numbers or override, and overrides win until cleared", async () => {
    await expect(v.setVerificationRule(S, { minMonthlySales: 1 })).rejects.toThrow(/staff/);
    await expect(v.setVerificationRule("va-staff", { minRating: 9 })).rejects.toThrow();
    await v.setVerificationRule("va-staff", { minRating: 3 });
    expect(await v.recheckVerifiedAccount(S, now)).toBe(true);
    // The account must be old enough.
    await v.setVerificationRule("va-staff", { minAccountDays: 30 });
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false);
    expect(await v.recheckVerifiedAccount(S, new Date(now.getTime() + 31 * 86_400_000))).toBe(false); // followers stale by then, sales too old
    await v.setVerificationRule("va-staff", { minAccountDays: 0 });
    await expect(v.setVerificationOverride(S, S, true)).rejects.toThrow(/staff/);
    expect(await v.setVerificationOverride("va-staff", S, false, "test")).toBe(false);
    expect(await v.recheckVerifiedAccount(S, now)).toBe(false);
    expect(await v.setVerificationOverride("va-staff", S, null)).toBe(true);
  });

  it("an active strike blocks verification", async () => {
    expect(await v.recheckVerifiedAccount(S, now)).toBe(true);
    const g = "va-strike-guild";
    await prisma.guild.deleteMany({ where: { id: g } });
    await prisma.guild.create({ data: { id: g, name: "Strikes" } });
    const strike = (status: string, expiresAt: Date | null) => ({ guildId: g, key: "va", gamertag: "va", discordId: S, level: 1, reason: "test", issuedBy: "x", status, expiresAt });
    try {
      await prisma.strike.createMany({ data: [strike("overturned", null), strike("active", new Date(now.getTime() - 86_400_000))] });
      expect(await v.recheckVerifiedAccount(S, now)).toBe(true); // overturned and expired don't count
      await prisma.strike.create({ data: strike("active", null) });
      expect(await v.recheckVerifiedAccount(S, now)).toBe(false);
    } finally {
      await prisma.guild.deleteMany({ where: { id: g } });
    }
  });

  it("the full re-check runs once a month", async () => {
    await prisma.verificationConfig.update({ where: { id: "global" }, data: { lastRecheckAt: null } });
    expect(await v.recheckVerifiedAccountsIfDue(now)).not.toBeNull();
    expect(await v.recheckVerifiedAccountsIfDue(new Date(now.getTime() + 29 * 86_400_000))).toBeNull();
    expect(await v.recheckVerifiedAccountsIfDue(new Date(now.getTime() + 31 * 86_400_000))).not.toBeNull();
  });

  it("uses koba's numbers by default", () => {
    expect(v.DEFAULT_VERIFICATION).toEqual({ minFollowers: 10_000, minPlatforms: 2, minMonthlySales: 100, minRating: 4, minReviews: 10, minAccountDays: 30 });
  });

  it("one social account can't verify two KOBA accounts", async () => {
    await expect(v.recordLinkedSocial({ userId: "va-other", platform: "twitch", platformUserId: "t1", handle: "x", followers: 1 })).rejects.toThrow(/already linked/);
  });
});
