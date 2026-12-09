/** KOBA coins: ads and boosts only, never below zero, credits once per payment. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.STAFF_USER_IDS = "kc-staff";
const run = url ? describe : describe.skip;

run("koba coins", async () => {
  const { prisma } = await import("../src/db");
  const kc = await import("../src/koba-coins");
  const U = "kc-user";

  beforeEach(async () => {
    await prisma.kobaCoinWallet.deleteMany({ where: { userId: { startsWith: "kc-" } } });
  });

  it("credits a payment once, however often it is reported", async () => {
    await kc.creditKobaCoins(U, 500, "purchase", "pi_kc_1");
    await kc.creditKobaCoins(U, 500, "purchase", "pi_kc_1");
    expect(await kc.kobaCoinBalance(U)).toBe(500);
  });

  it("spends only on ads and boosts, and never below zero", async () => {
    await kc.creditKobaCoins(U, 150, "purchase", "pi_kc_2");
    await prisma.$transaction((tx) => kc.spendKobaCoins(tx, U, 100, "ad", "ad-1"));
    await expect(prisma.$transaction((tx) => kc.spendKobaCoins(tx, U, 100, "boost", "b-1"))).rejects.toThrow(/need 100/);
    // @ts-expect-error cosmetics are paid through Stripe, never with KOBA coins
    await expect(prisma.$transaction((tx) => kc.spendKobaCoins(tx, U, 10, "cosmetic", "c-1"))).rejects.toThrow(/only pay for ads and boosts/);
    expect(await kc.kobaCoinBalance(U)).toBe(50);
    expect((await kc.kobaCoinHistory(U)).map((e) => e.amount)).toEqual([-100, 150]);
  });

  it("two spends at once can't take the same coins", async () => {
    await kc.creditKobaCoins(U, 100, "purchase", "pi_kc_3");
    const r = await Promise.allSettled([1, 2].map((n) => prisma.$transaction((tx) => kc.spendKobaCoins(tx, U, 100, "boost", `race-${n}`))));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await kc.kobaCoinBalance(U)).toBe(0);
  });

  it("only staff can grant coins", async () => {
    await expect(kc.grantKobaCoins(U, U, 1000, "me")).rejects.toThrow(/staff/);
    expect(await kc.grantKobaCoins("kc-staff", U, 1000, "support")).toBe(1000);
  });
  it("coin packs and the boost price are koba's numbers, and only staff change them", async () => {
    await prisma.kobaCoinSettings.deleteMany({});
    expect(await kc.kobaCoinSettings()).toEqual({
      packs: [
        { coins: 500, priceCents: 500 },
        { coins: 1100, priceCents: 1000 },
        { coins: 3000, priceCents: 2500 },
      ],
      boostCost: 50,
      boostFeedEvery: 5,
    });
    await expect(kc.setKobaCoinSettings("kc-a", { boostCost: 1 })).rejects.toThrow(/staff/);
    await expect(kc.setKobaCoinSettings("kc-staff", { boostCost: 0 })).rejects.toThrow();
    expect((await kc.setKobaCoinSettings("kc-staff", { boostCost: 60 })).boostCost).toBe(60);
    expect((await kc.kobaCoinSettings()).boostCost).toBe(60);
    await prisma.kobaCoinSettings.deleteMany({});
  });
});
