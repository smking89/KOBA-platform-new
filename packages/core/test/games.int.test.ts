/** Coin flip and duels against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("games (database)", async () => {
  const { prisma } = await import("../src/db");
  const { playCoinflip, createDuel, acceptDuel, declineDuel, expireDuels } = await import("../src/games");
  const guildId = "g-games";
  let coins = "";
  const balance = async (id: string) => (await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: coins, discordId: id } } }))?.balance ?? 0;

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Games" } });
    coins = (await prisma.currency.create({ data: { guildId, name: "Coins", startingBalance: 1000 } })).id;
    await prisma.gameSetting.create({ data: { guildId, game: "coinflip", cooldownSeconds: 0, houseEdgePct: 10 } });
    await prisma.gameSetting.create({ data: { guildId, game: "duel", cooldownSeconds: 0 } });
  });

  it("coin flip pays double minus the edge on a win and takes the bet on a loss", async () => {
    const win = await playCoinflip({ guildId, discordId: "a", currencyId: coins, bet: 100, pick: "heads", channelId: null, flip: () => "heads" });
    expect(win).toMatchObject({ won: true, payout: 190, balance: 1090 });
    const loss = await playCoinflip({ guildId, discordId: "a", currencyId: coins, bet: 100, pick: "heads", channelId: null, flip: () => "tails" });
    expect(loss).toMatchObject({ won: false, payout: 0, balance: 990 });
    expect(await prisma.gameRound.count({ where: { guildId } })).toBe(2);
  });

  it("coin flip can't bet more than you have, even in parallel", async () => {
    const plays = Array.from({ length: 5 }, () =>
      playCoinflip({ guildId, discordId: "b", currencyId: coins, bet: 400, pick: "heads", channelId: null, flip: () => "tails" }).then(() => "ok", () => "no"),
    );
    const results = await Promise.all(plays);
    expect(results.filter((r) => r === "ok")).toHaveLength(2);
    expect(await balance("b")).toBe(200);
  });

  it("enforces the daily loss limit", async () => {
    await prisma.gameSetting.update({ where: { guildId_game: { guildId, game: "coinflip" } }, data: { dailyLossLimit: 150 } });
    await playCoinflip({ guildId, discordId: "c", currencyId: coins, bet: 100, pick: "heads", channelId: null, flip: () => "tails" });
    await expect(playCoinflip({ guildId, discordId: "c", currencyId: coins, bet: 100, pick: "heads", channelId: null })).rejects.toThrow(/only risk 50/);
  });

  it("duels hold both bets and pay the winner the pot", async () => {
    const duel = await createDuel({ guildId, channelId: "ch", challengerId: "p1", opponentId: "p2", currencyId: coins, bet: 300 });
    expect(await balance("p1")).toBe(700);
    await expect(acceptDuel(duel.id, "p3")).rejects.toThrow(/isn't for you/);
    const r = await acceptDuel(duel.id, "p2", { pickWinner: (_a, b) => b });
    expect(r).toMatchObject({ winnerId: "p2", loserId: "p1", payout: 600 });
    expect(await balance("p1")).toBe(700);
    expect(await balance("p2")).toBe(1300);
    await expect(acceptDuel(duel.id, "p2")).rejects.toThrow(/already over/);
  });

  it("only one of two parallel accepts goes through", async () => {
    const duel = await createDuel({ guildId, channelId: "ch", challengerId: "q1", opponentId: "q2", currencyId: coins, bet: 100 });
    const res = await Promise.all([acceptDuel(duel.id, "q2").then(() => 1, () => 0), acceptDuel(duel.id, "q2").then(() => 1, () => 0)]);
    expect(res.reduce((a, b) => a + b, 0)).toBe(1);
    expect((await balance("q1")) + (await balance("q2"))).toBe(2000);
  });

  it("refunds the challenger on decline, cancel and expiry", async () => {
    const d1 = await createDuel({ guildId, channelId: "ch", challengerId: "r1", opponentId: "r2", currencyId: coins, bet: 200 });
    await declineDuel(d1.id, "r2");
    expect(await balance("r1")).toBe(1000);
    const d2 = await createDuel({ guildId, channelId: "ch", challengerId: "r1", opponentId: "r2", currencyId: coins, bet: 200 });
    await declineDuel(d2.id, "r1");
    expect((await prisma.duel.findUniqueOrThrow({ where: { id: d2.id } })).status).toBe("CANCELLED");
    const d3 = await createDuel({ guildId, channelId: "ch", challengerId: "r1", opponentId: "r2", currencyId: coins, bet: 200 });
    const closed = await expireDuels(new Date(Date.now() + 10 * 60_000));
    expect(closed.map((d) => d.id)).toContain(d3.id);
    expect(await balance("r1")).toBe(1000);
    await expect(acceptDuel(d3.id, "r2")).rejects.toThrow(/already over/);
  });

  it("an opponent who can't cover the bet leaves the duel open", async () => {
    const duel = await createDuel({ guildId, channelId: "ch", challengerId: "s1", opponentId: "s2", currencyId: coins, bet: 900 });
    await prisma.wallet.update({ where: { currencyId_discordId: { currencyId: coins, discordId: "s1" } }, data: { balance: 100 } });
    await playCoinflip({ guildId, discordId: "s2", currencyId: coins, bet: 500, pick: "heads", channelId: null, flip: () => "tails" });
    await expect(acceptDuel(duel.id, "s2")).rejects.toThrow(/Not enough/);
    expect((await prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe("OPEN");
  });
});
