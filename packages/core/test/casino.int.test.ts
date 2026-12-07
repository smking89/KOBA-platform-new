/** Dice, slots and blackjack against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

/** Cards are drawn from the end, so list them in deal order and reverse: player, player, dealer, dealer, then hits. */
const stack = (...cards: string[]) => [...Array.from({ length: 30 }, () => "2C"), ...cards.reverse()];

run("casino (database)", async () => {
  const { prisma } = await import("../src/db");
  const { playDice, playSlots, startBlackjack, blackjackMove, expireHands } = await import("../src/casino");
  const guildId = "g-casino";
  let coins = "";
  const balance = async (id: string) => (await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: coins, discordId: id } } }))?.balance ?? 0;
  const base = (discordId: string, bet = 100) => ({ guildId, discordId, currencyId: coins, bet, channelId: null });

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Casino" } });
    coins = (await prisma.currency.create({ data: { guildId, name: "Coins", startingBalance: 1000 } })).id;
    for (const game of ["dice", "slots", "blackjack"]) await prisma.gameSetting.create({ data: { guildId, game, cooldownSeconds: 0, houseEdgePct: 10 } });
  });

  it("dice pays 2.4x minus the edge on profit", async () => {
    const win = await playDice({ ...base("a"), pick: "over", roll: () => [6, 5] });
    expect(win).toMatchObject({ won: true, payout: 226, balance: 1126 });
    const loss = await playDice({ ...base("a"), pick: "seven", roll: () => [6, 5] });
    expect(loss).toMatchObject({ won: false, payout: 0, balance: 1026 });
  });

  it("slots: a common pair returns the bet untouched by the edge", async () => {
    const push = await playSlots({ ...base("b"), spin: () => [0, 0, 3] });
    expect(push).toMatchObject({ push: true, payout: 100, balance: 1000 });
    const triple = await playSlots({ ...base("b"), spin: () => [5, 5, 5] });
    expect(triple.payout).toBe(100 + 9900 - Math.floor(9900 * 0.1));
  });

  it("blackjack natural pays 3:2", async () => {
    const r = await startBlackjack({ ...base("c"), shoe: stack("AS", "KD", "9H", "7C") });
    expect(r.hand).toMatchObject({ status: "DONE", result: "blackjack", payout: 235 });
    expect(await balance("c")).toBe(1135);
  });

  it("blackjack hit and stand, with stale clicks refused", async () => {
    const r = await startBlackjack({ ...base("d"), shoe: stack("9S", "5D", "10H", "7C", "5H") });
    expect(r.hand.status).toBe("PLAYING");
    expect(await balance("d")).toBe(900);
    await expect(startBlackjack({ ...base("d") })).rejects.toThrow(/already have/);
    const hit = await blackjackMove(r.hand.id, "d", "hit", 0);
    expect(hit.hand.player).toEqual(["9S", "5D", "5H"]);
    await expect(blackjackMove(r.hand.id, "d", "stand", 0)).rejects.toThrow(/already made/);
    await expect(blackjackMove(r.hand.id, "x", "stand", 1)).rejects.toThrow(/isn't your/);
    const done = await blackjackMove(r.hand.id, "d", "stand", 1);
    expect(done.hand).toMatchObject({ status: "DONE", result: "win", payout: 190 });
    expect(await balance("d")).toBe(1090);
  });

  it("blackjack double takes a second bet and pays on both", async () => {
    const r = await startBlackjack({ ...base("e"), shoe: stack("6S", "5D", "10H", "7C", "10S") });
    const done = await blackjackMove(r.hand.id, "e", "double", 0);
    expect(done.hand).toMatchObject({ bet: 200, result: "win", payout: 380 });
    expect(await balance("e")).toBe(1180);
  });

  it("only one of two parallel moves goes through", async () => {
    const r = await startBlackjack({ ...base("f"), shoe: stack("9S", "5D", "10H", "7C") });
    const res = await Promise.all([blackjackMove(r.hand.id, "f", "hit", 0).then(() => 1, () => 0), blackjackMove(r.hand.id, "f", "stand", 0).then(() => 1, () => 0)]);
    expect(res.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it("idle hands stand on their own and a push returns the stake even at max balance", async () => {
    await prisma.currency.update({ where: { id: coins }, data: { maxBalance: 1000 } });
    const r = await startBlackjack({ ...base("g"), shoe: stack("10S", "7D", "10H", "7C") });
    await prisma.wallet.updateMany({ where: { currencyId: coins, discordId: "g" }, data: { balance: 1000 } });
    const later = new Date(Date.now() + 11 * 60_000);
    const done = await expireHands(later);
    expect(done.map((d) => d.hand.id)).toContain(r.hand.id);
    expect((await prisma.blackjackHand.findUniqueOrThrow({ where: { id: r.hand.id } })).result).toBe("push");
    expect(await balance("g")).toBe(1100);
  });
});

run("wheel, roulette, plinko (database)", async () => {
  const { prisma } = await import("../src/db");
  const { playWheel, playRoulette, playPlinko } = await import("../src/casino");
  const guildId = "g-casino2";
  let coins = "";
  const base = (discordId: string) => ({ guildId, discordId, currencyId: coins, bet: 100, channelId: null });
  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Casino 2" } });
    coins = (await prisma.currency.create({ data: { guildId, name: "Coins", startingBalance: 1000 } })).id;
    for (const game of ["wheel", "roulette", "plinko"]) await prisma.gameSetting.create({ data: { guildId, game, cooldownSeconds: 0, houseEdgePct: 10 } });
  });

  it("wheel half-back segment returns 50 with no edge", async () => {
    expect(await playWheel({ ...base("a"), spin: () => 1 })).toMatchObject({ payout: 50, balance: 950, won: false });
    expect(await playWheel({ ...base("a"), spin: () => 7 })).toMatchObject({ payout: 1000 - 90, won: true });
  });

  it("roulette pays a straight number 36x minus the edge", async () => {
    expect(await playRoulette({ ...base("b"), pick: "n17", spin: () => 17 })).toMatchObject({ payout: 100 + 3500 - 350 });
    expect(await playRoulette({ ...base("b"), pick: "red", spin: () => 0 })).toMatchObject({ payout: 0 });
  });

  it("plinko edge bucket pays 18x minus the edge", async () => {
    expect(await playPlinko({ ...base("c"), drop: () => [1, 1, 1, 1, 1, 1, 1, 1] })).toMatchObject({ payout: 100 + 1700 - 170 });
    expect(await playPlinko({ ...base("c"), drop: () => [1, 0, 1, 0, 1, 0, 1, 0] })).toMatchObject({ payout: 20 });
  });
});
