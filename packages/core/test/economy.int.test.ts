/**
 * Database tests. Run with a throwaway Postgres:
 *   TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/kobabot_test pnpm --filter @kobabot/core test
 * Skipped when TEST_DATABASE_URL is not set.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const run = url ? describe : describe.skip;

run("economy and shop (database)", async () => {
  const { prisma } = await import("../src/db");
  const { claimDaily, transfer, getBalances } = await import("../src/economy");
  const { purchase, claimBag, refundPurchase } = await import("../src/shop");
  const { processDeliveryQueue } = await import("../src/queue");

  const guildId = "g-test";
  let coinsId = "";
  let tokensId = "";
  let shopId = "";
  let serverId = "";

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Test" } });
    const server = await prisma.gameServer.create({
      data: { guildId, name: "Main", host: "127.0.0.1", rconPort: 28016, rconPasswordEnc: "x" },
    });
    serverId = server.id;
    const coins = await prisma.currency.create({
      data: { guildId, name: "Coins", startingBalance: 100, dailyMin: 50, dailyMax: 50 },
    });
    const tokens = await prisma.currency.create({ data: { guildId, name: "Halloween Tokens", transferable: false } });
    coinsId = coins.id;
    tokensId = tokens.id;
    const shop = await prisma.shop.create({ data: { guildId, name: "Main Shop" } });
    shopId = shop.id;
  });

  async function makeItem(data: { stock?: number | null; prices: [string, number][]; perPlayerLimit?: number }) {
    return prisma.shopItem.create({
      data: {
        shopId,
        name: "Assault Rifle",
        stock: data.stock ?? null,
        perPlayerLimit: data.perPlayerLimit ?? null,
        prices: { create: data.prices.map(([currencyId, amount]) => ({ currencyId, amount })) },
        gameItems: { create: [{ shortname: "rifle.ak", quantity: 1 }] },
      },
    });
  }

  const buyer = { discordId: "u1", roleIds: [] };

  it("gives the starting balance and pays the daily once per cooldown", async () => {
    const first = await claimDaily(guildId, "u1");
    expect(first.paid).toHaveLength(1);
    expect(first.paid[0]?.balance).toBe(150);
    const second = await claimDaily(guildId, "u1");
    expect(second.paid).toHaveLength(0);
    expect(second.waiting).toHaveLength(1);
  });

  it("buys an item in one of several currencies and puts it in the bag", async () => {
    const item = await makeItem({ prices: [[coinsId, 60], [tokensId, 5]] });
    const res = await purchase({ shopItemId: item.id, currencyId: coinsId, buyer });
    expect(res.balance).toBe(40);
    expect(res.purchase.status).toBe("IN_BAG");
    await expect(purchase({ shopItemId: item.id, currencyId: coinsId, buyer })).rejects.toThrow(/Not enough/);
    await expect(purchase({ shopItemId: item.id, currencyId: tokensId, buyer })).rejects.toThrow(/Not enough/);
  });

  it("never sells more than the stock, even with many buyers at once", async () => {
    const item = await makeItem({ stock: 3, prices: [[coinsId, 10]] });
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        purchase({ shopItemId: item.id, currencyId: coinsId, buyer: { discordId: `b${i}`, roleIds: [] } }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    const after = await prisma.shopItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(after.stock).toBe(0);
  });

  it("never lets one player overspend with parallel clicks", async () => {
    const item = await makeItem({ prices: [[coinsId, 40]] });
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => purchase({ shopItemId: item.id, currencyId: coinsId, buyer })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    const [bal] = (await getBalances(guildId, "u1")).filter((b) => b.currency.id === coinsId);
    expect(bal?.balance).toBe(20);
  });

  it("transfers only transferable currencies", async () => {
    await transfer(coinsId, "u1", "u2", 30);
    const u2 = (await getBalances(guildId, "u2")).find((b) => b.currency.id === coinsId);
    expect(u2?.balance).toBe(130);
    await expect(transfer(tokensId, "u1", "u2", 1)).rejects.toThrow(/can't be sent/);
  });

  it("claims the bag, delivers over RCON and refunds", async () => {
    const item = await makeItem({ prices: [[coinsId, 25]] });
    const { purchase: p } = await purchase({ shopItemId: item.id, currencyId: coinsId, buyer });
    await expect(claimBag(guildId, "u1", serverId)).rejects.toThrow(/Link your gamertag/);
    await prisma.playerLink.create({ data: { guildId, discordId: "u1", gamertag: "Koba Test" } });
    expect(await claimBag(guildId, "u1", serverId)).toBe(1);

    const sent: string[] = [];
    await processDeliveryQueue(async (_server, cmd) => {
      sent.push(cmd);
    });
    expect(sent).toEqual(['inventory.giveto "Koba Test" rifle.ak 1']);
    expect((await prisma.purchase.findUniqueOrThrow({ where: { id: p.id } })).status).toBe("DELIVERED");

    await refundPurchase(p.id, "staff");
    const bal = (await getBalances(guildId, "u1")).find((b) => b.currency.id === coinsId);
    expect(bal?.balance).toBe(100);
    await expect(refundPurchase(p.id, "staff")).rejects.toThrow(/already refunded/);
  });
});
