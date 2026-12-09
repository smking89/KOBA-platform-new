/** Battle pass XP, tiers, claims and seasons. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("battle pass", async () => {
  const { prisma } = await import("../src/db");
  const p = await import("../src/pass");
  const G = "g-pass";
  let coins = "";
  const bal = async (id: string) => (await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: coins, discordId: id } } }))?.balance ?? 0;
  const base = { enabled: true, seasonName: "S1", tiers: 5, xpPerTier: 100, xpKill: 60, xpPveKill: 10, xpDaily: 100, xpGame: 5, vipRoleId: "123456", vipUrl: null, vipPrice: null };

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    for (const m of [prisma.passSettings, prisma.passReward, prisma.passProgress] as unknown as { deleteMany(a: object): Promise<unknown> }[]) await m.deleteMany({ where: { guildId: G } });
    await prisma.guild.create({ data: { id: G, name: "Pass" } });
    coins = (await prisma.currency.create({ data: { guildId: G, name: "Coins", startingBalance: 0 } })).id;
  });

  it("does nothing while off", async () => {
    expect(await p.addPassXp(G, "a", "kill")).toBeNull();
  });

  it("earns tiers and claims free and VIP rewards once", async () => {
    await p.savePassSettings(G, { ...base, currencyId: coins });
    await p.savePassRewards(G, [
      { tier: 1, track: "free", amount: 10, roleId: null },
      { tier: 2, track: "free", amount: 20, roleId: "999999" },
      { tier: 2, track: "vip", amount: 100, roleId: null },
      { tier: 9, track: "free", amount: 5, roleId: null },
    ]);
    expect((await p.listPassRewards(G)).length).toBe(3);
    await expect(p.claimPass(G, "a", false)).rejects.toThrow(/No unlocked/);
    expect((await p.addPassXp(G, "a", "kill"))?.tierUp).toBeNull();
    expect((await p.addPassXp(G, "a", "kill"))?.tierUp).toBe(1);
    await p.addPassXp(G, "a", "daily");
    const st = await p.passStatus(G, "a", false);
    expect(st.tier).toBe(2);
    expect(st.waiting.length).toBe(2);
    const c = await p.claimPass(G, "a", false);
    expect(c.paid).toBe(30);
    expect(c.roles).toEqual(["999999"]);
    await expect(p.claimPass(G, "a", false)).rejects.toThrow(/No unlocked/);
    // Buying VIP later unlocks the VIP rewards already earned.
    expect((await p.claimPass(G, "a", true)).paid).toBe(100);
    expect(await bal("a")).toBe(130);
  });

  it("caps at the last tier and resets on a new season", async () => {
    await p.savePassSettings(G, { ...base, currencyId: coins });
    for (let i = 0; i < 20; i++) await p.addPassXp(G, "a", "daily");
    expect((await p.passStatus(G, "a", false)).tier).toBe(5);
    await p.startNewSeason(G, "S2");
    expect((await p.passStatus(G, "a", false)).tier).toBe(0);
    expect((await p.getPassSettings(G)).season).toBe(2);
  });

  it("gives XP for games through the ledger", async () => {
    await p.savePassSettings(G, { ...base, currencyId: coins });
    const { applyChange } = await import("../src/economy");
    const cur = await prisma.currency.findUniqueOrThrow({ where: { id: coins } });
    await prisma.$transaction((tx) => applyChange(tx, cur, "a", 50, "admin_give"));
    await prisma.$transaction((tx) => applyChange(tx, cur, "a", -10, "game_bet"));
    expect((await p.passStatus(G, "a", false)).xp).toBe(5);
  });

  it("picks badge art along the rank pack", () => {
    expect(p.passBadgeArt(0, 30)).toBe("unranked");
    expect(p.passBadgeArt(1, 30)).toBe("wood-1");
    expect(p.passBadgeArt(30, 30)).toBe("master-12");
  });
});
