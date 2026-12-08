/** Sessions, item spin and group rounds against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("arcade (database)", async () => {
  const { prisma } = await import("../src/db");
  const { startSession, sessionMove, expireSessions, playItemSpin, playTicket } = await import("../src/arcade");
  const { startGroup, joinGroup, resolveGroup } = await import("../src/group-games");
  const guildId = "g-arcade";
  let coins = "";
  const balance = async (id: string) => (await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: coins, discordId: id } } }))?.balance ?? 1000;
  const base = (discordId: string, bet = 100) => ({ guildId, discordId, currencyId: coins, bet, channelId: "c1" });

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Arcade" } });
    coins = (await prisma.currency.create({ data: { guildId, name: "Coins", startingBalance: 1000 } })).id;
    for (const game of ["mines", "defuse", "itemspin", "ticket", "jackpot", "raffle", "heist", "trivia"])
      await prisma.gameSetting.create({ data: { guildId, game, cooldownSeconds: 0, houseEdgePct: 10, minBet: 50 } });
  });

  it("mines: the bet is held, cash out pays with the edge on profit, an old button can't move twice", async () => {
    const v = await startSession("mines", { ...base("a"), input: { mines: 3 } });
    expect(await balance("a")).toBe(900);
    const mines = (v.session.state as { mines: number[] }).mines;
    const safe = [...Array(20).keys()].find((c) => !mines.includes(c))!;
    const step = await sessionMove(v.session.id, "a", 0, { cell: safe });
    await expect(sessionMove(v.session.id, "a", 0, { cashout: true })).rejects.toThrow();
    await expect(startSession("mines", { ...base("a"), input: { mines: 3 } })).rejects.toThrow(/already/);
    const done = await sessionMove(v.session.id, "a", step.session.version, { cashout: true });
    // 1 safe tile of 20 with 3 mines pays 1.15x: 15 profit, 10% edge leaves 14.
    expect(done.session.payout).toBe(114);
    expect(await balance("a")).toBe(1014);
  });

  it("an idle defuse cashes out on its own", async () => {
    const v = await startSession("defuse", base("b"));
    const live = (v.session.state as { live: number }).live;
    await sessionMove(v.session.id, "b", 0, { wire: (live + 1) % 6 });
    const later = new Date(Date.now() + 11 * 60_000);
    const done = await expireSessions(later);
    expect(done.map((d) => d.session.id)).toContain(v.session.id);
    expect(await balance("b")).toBe(900 + 117 - 1);
  });

  it("item spin costs the smallest bet and drops the item in the bag", async () => {
    const r = await playItemSpin({ guildId, discordId: "c", currencyId: coins, channelId: null, itemName: (s) => s, roll: () => 0 });
    expect(r.bet).toBe(50);
    expect(r.item.shortname).toBe("wood");
    const bag = await prisma.purchase.findMany({ where: { guildId, discordId: "c" }, include: { shopItem: { include: { shop: true } } } });
    expect(bag).toHaveLength(1);
    expect(bag[0]!.shopItem.shop.system).toBe(true);
  });

  it("lucky ticket pays 10x for two matches", async () => {
    const r = await playTicket({ ...base("d"), lucky: 7, draw: () => [7, 7, 2] });
    expect(r.payout).toBe(100 + Math.floor(900 * 0.9));
  });

  it("jackpot: the pot goes to the drawn player; one player alone gets their coins back", async () => {
    const g = await startGroup({ game: "jackpot", guildId, channelId: "c1", hostId: "e", currencyId: coins, entry: 100 });
    await joinGroup(g.id, "f", { amount: 300 });
    const done = await resolveGroup(g.id, new Date(), () => 50); // inside e's 100
    expect(done.winnerId).toBe("e");
    expect(await balance("e")).toBe(900 + 100 + Math.floor(300 * 0.9));
    expect(await balance("f")).toBe(700);
    const solo = await startGroup({ game: "jackpot", guildId, channelId: "c1", hostId: "f", currencyId: coins, entry: 100 });
    const back = await resolveGroup(solo.id);
    expect(back.status).toBe("CANCELLED");
    expect(await balance("f")).toBe(700);
  });

  it("trivia: first right answer takes the pot, nobody right means coins back", async () => {
    const g = await startGroup({ game: "trivia", guildId, channelId: "c2", hostId: "h", currencyId: coins, entry: 50 });
    const answer = (g.state as { answer: number }).answer;
    await joinGroup(g.id, "h", { pick: (answer + 1) % 4 });
    await joinGroup(g.id, "i", { pick: answer });
    await joinGroup(g.id, "j", { pick: answer });
    await expect(joinGroup(g.id, "j", { pick: answer })).rejects.toThrow(/already/);
    const done = await resolveGroup(g.id);
    expect(done.winnerId).toBe("i");
    expect(await balance("i")).toBe(950 + 50 + Math.floor(100 * 0.9));
  });

  it("raffle tickets cost the ticket price each and count as weight", async () => {
    const g = await startGroup({ game: "raffle", guildId, channelId: "c3", hostId: "k", currencyId: coins, entry: 50, minutes: 5 });
    await joinGroup(g.id, "k", { amount: 2 });
    await joinGroup(g.id, "l", { amount: 1 });
    expect(await balance("k")).toBe(900);
    const done = await resolveGroup(g.id, new Date(), () => 120); // past k's 100
    expect(done.winnerId).toBe("l");
  });
});
