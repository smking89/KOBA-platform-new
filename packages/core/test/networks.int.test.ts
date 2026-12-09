/** Partner networks: shared currency across servers. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("partner networks", async () => {
  const { prisma } = await import("../src/db");
  const N = await import("../src/networks");
  const E = await import("../src/economy");
  const [A, B, C] = ["910000000000000001", "910000000000000002", "910000000000000003"];
  const local: Record<string, string> = {};
  const bal = async (currencyId: string, who: string) => (await E.getBalances((await prisma.currency.findUniqueOrThrow({ where: { id: currencyId } })).guildId, who)).find((b) => b.currency.id === currencyId)?.balance ?? 0;

  beforeEach(async () => {
    const nets = await prisma.networkMember.findMany({ where: { guildId: { in: [A, B, C] } }, select: { networkId: true } });
    await prisma.guild.deleteMany({ where: { id: { in: nets.map((n) => `network:${n.networkId}`) } } });
    await prisma.partnerNetwork.deleteMany({ where: { id: { in: nets.map((n) => n.networkId) } } });
    await prisma.networkEarning.deleteMany({ where: { guildId: { in: [A, B, C] } } });
    await prisma.guild.deleteMany({ where: { id: { in: [A, B, C] } } });
    for (const g of [A, B, C]) {
      await prisma.guild.create({ data: { id: g, name: `S${g.slice(-1)}` } });
      local[g] = (await prisma.currency.create({ data: { guildId: g, name: "Scrap", startingBalance: 1000 } })).id;
    }
  });

  it("shares one balance, needs every member to approve, and converts back on leaving", async () => {
    const net = await N.createNetwork({ ownerGuildId: A, name: "Alliance", currencyName: "Alliance Coins", localCurrencyId: local[A]!, rate: 10 });
    // B joins: A alone approves (it invited), then B accepts at its own rate.
    const invB = await N.inviteToNetwork(net.id, A, B, "u");
    expect(invB.status).toBe("approved");
    const mirrorB = await N.acceptNetworkInvite(invB.id, B, local[B]!, 5);
    // C needs both A and B.
    const invC = await N.inviteToNetwork(net.id, A, C, "u");
    expect(invC.status).toBe("invited");
    await expect(N.acceptNetworkInvite(invC.id, C, local[C]!, 1)).rejects.toThrow(/approved/);
    expect((await N.voteOnInvite(invC.id, B, true)).status).toBe("approved");
    const mirrorC = await N.acceptNetworkInvite(invC.id, C, local[C]!, 1);

    const mirrorA = (await prisma.currency.findFirstOrThrow({ where: { guildId: A, networkId: net.id } })).id;
    // Exchange 20 network coins in A: costs 200 Scrap there.
    await N.exchangeNetwork(net.id, A, "p", "in", 20);
    expect(await bal(local[A]!, "p")).toBe(800);
    // The same balance shows in every member server.
    expect(await bal(mirrorB.id, "p")).toBe(20);
    expect(await bal(mirrorC.id, "p")).toBe(20);
    // Pay in B with the network currency.
    await E.transfer(mirrorB.id, "p", "q", 5);
    expect(await bal(mirrorA, "q")).toBe(5);
    expect(await E.leaderboardRank(mirrorC.id, "p")).toBe(1);

    // A leaves: p's 15 left (earned 20 there, spent 5 in B) convert back at A's rate.
    const r = await N.leaveNetwork(net.id, A);
    expect(r.players).toBe(1);
    expect(await bal(local[A]!, "p")).toBe(950);
    expect(await bal(mirrorB.id, "p")).toBe(0);
    expect((await prisma.currency.findUniqueOrThrow({ where: { id: mirrorA } })).archived).toBe(true);
    // q earned in B, so their coins stay.
    expect(await bal(mirrorC.id, "q")).toBe(5);
  });

  it("lets a server be in two networks with separate balances", async () => {
    const n1 = await N.createNetwork({ ownerGuildId: A, name: "One", currencyName: "Ones", localCurrencyId: local[A]!, rate: 1 });
    const n2 = await N.createNetwork({ ownerGuildId: A, name: "Two", currencyName: "Twos", localCurrencyId: local[A]!, rate: 1 });
    await N.exchangeNetwork(n1.id, A, "p", "in", 3);
    const bals = await N.networkBalances(A, "p");
    expect(bals.find((b) => b.network.id === n1.id)?.balance).toBe(3);
    expect(bals.find((b) => b.network.id === n2.id)?.balance).toBe(0);
    await expect(N.inviteToNetwork(n1.id, B, C, "u")).rejects.toThrow(/members/);
  });
});
