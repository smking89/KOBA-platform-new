/** Referrals, vouchers, bounties and rivals. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("rewards", async () => {
  const { prisma } = await import("../src/db");
  const r = await import("../src/rewards");
  const G = "g-rewards";
  let coins = "";
  const bal = async (id: string) => (await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: coins, discordId: id } } }))?.balance ?? 0;
  const link = (discordId: string, gamertag: string) => prisma.playerLink.create({ data: { guildId: G, discordId, gamertag } });

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    for (const m of [prisma.referralSettings, prisma.referralCode, prisma.referralUse, prisma.voucher, prisma.bounty, prisma.bountySettings, prisma.rival] as unknown as { deleteMany(a: object): Promise<unknown> }[]) await m.deleteMany({ where: { guildId: G } });
    await prisma.guild.create({ data: { id: G, name: "Rewards" } });
    coins = (await prisma.currency.create({ data: { guildId: G, name: "Coins", startingBalance: 1000 } })).id;
  });

  it("pays both sides of a referral once", async () => {
    await r.saveReferralSettings(G, { enabled: true, currencyId: coins, ownerReward: 50, newReward: 20, maxAgeDays: 14, requireLink: true });
    const code = await r.myReferralCode(G, "owner");
    expect((await r.myReferralCode(G, "owner")).code).toBe(code.code);
    await expect(r.redeemReferral(G, "new", code.code, new Date())).rejects.toThrow(/Link/);
    await link("new", "Newbie");
    await expect(r.redeemReferral(G, "owner", code.code, new Date())).rejects.toThrow(/own/);
    await expect(r.redeemReferral(G, "new", code.code, new Date(Date.now() - 30 * 86_400_000))).rejects.toThrow(/joined/);
    await r.redeemReferral(G, "new", code.code.toLowerCase(), new Date());
    expect([await bal("owner"), await bal("new")]).toEqual([1050, 1020]);
    await expect(r.redeemReferral(G, "new", code.code, new Date())).rejects.toThrow(/already/);
  });

  it("limits voucher uses", async () => {
    await r.createVoucher(G, "admin", { code: "WIPE-DAY", currencyId: coins, amount: 100, maxUses: 1 });
    await expect(r.createVoucher(G, "admin", { code: "wipe-day", currencyId: coins, amount: 5 })).rejects.toThrow(/exists/);
    await expect(r.createVoucher(G, "admin", { code: "NOTHING" })).rejects.toThrow(/reward/);
    expect((await r.redeemVoucher(G, "a", "wipe-day")).amount).toBe(100);
    expect(await bal("a")).toBe(1100);
    await expect(r.redeemVoucher(G, "b", "WIPE-DAY")).rejects.toThrow(/used up/);
    await r.createVoucher(G, "admin", { code: "MANY", roleId: "123456", maxUses: 5 });
    expect((await r.redeemVoucher(G, "a", "MANY")).roleId).toBe("123456");
    await expect(r.redeemVoucher(G, "a", "MANY")).rejects.toThrow(/already/);
  });

  it("holds a bounty and pays the linked killer, or refunds it", async () => {
    await link("hunter", "Hunter");
    const { bounty } = await r.placeBounty(G, "placer", { gamertag: "Target", currencyId: coins, amount: 200 });
    expect(await bal("placer")).toBe(800);
    expect(await r.claimBounties(G, "Unlinked Guy", "target")).toEqual([]);
    const paid = await r.claimBounties(G, "hunter", "TARGET");
    expect(paid[0]?.killerId).toBe("hunter");
    expect(await bal("hunter")).toBe(1200);
    expect((await prisma.bounty.findUnique({ where: { id: bounty.id } }))?.status).toBe("claimed");
    await r.placeBounty(G, "placer", { gamertag: "Other", currencyId: coins, amount: 100 }, new Date(Date.now() - 30 * 86_400_000));
    await r.refundExpiredBounties();
    expect(await bal("placer")).toBe(800);
    await expect(r.placeBounty(G, "placer", { gamertag: "Target", currencyId: coins, amount: 5 })).rejects.toThrow(/smallest/);
  });

  it("races rivals to the target", async () => {
    await link("a", "Alpha");
    await link("b", "Bravo");
    const rv = await r.challengeRival(G, "a", "b", 3);
    await expect(r.answerRival(G, rv.id, "a", true)).rejects.toThrow(/isn't for you/);
    await r.answerRival(G, rv.id, "b", true);
    await r.recordRivalKill(G, "Alpha", "Bravo");
    await r.recordRivalKill(G, "bravo", "alpha");
    await r.recordRivalKill(G, "Alpha", "Someone");
    await r.recordRivalKill(G, "Alpha", "Bravo");
    const [done] = await r.recordRivalKill(G, "Alpha", "Bravo");
    expect(done).toMatchObject({ status: "done", winnerId: "a", challengerKills: 3, opponentKills: 1 });
  });
});
