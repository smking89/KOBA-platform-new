/** KOBA Pulse over the real database: feed, not interested, boosts and staff labels. Skipped when TEST_DATABASE_URL is not set. */
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.STAFF_USER_IDS = "pl-staff";
const run = url ? describe : describe.skip;

run("pulse", async () => {
  const { prisma } = await import("../src/db");
  const pulse = await import("../src/pulse");
  const coins = await import("../src/koba-coins");
  const accounts = await import("../src/verified-accounts");
  const G = "pl-guild";
  const now = new Date();
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);

  beforeAll(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.publicProfile.deleteMany({ where: { OR: [{ ownerKey: { startsWith: "pl-" } }, { slug: { startsWith: "pl-" } }] } });
    await prisma.clan.deleteMany({ where: { nameKey: { startsWith: "pl " } } });
    await prisma.rankedPlayer.deleteMany({ where: { key: { startsWith: "pl_" } } });
    await prisma.marketSeller.deleteMany({ where: { id: { startsWith: "pl-" } } });
    await prisma.serverClaim.deleteMany({ where: { ownerId: { startsWith: "pl-" } } });
    await prisma.pulseBoost.deleteMany({ where: { userId: { startsWith: "pl-" } } });
    await prisma.pulseDismiss.deleteMany({ where: { userId: { startsWith: "pl-" } } });
    await prisma.pulseOverride.deleteMany({ where: { staffId: "pl-staff" } });
    await prisma.kobaCoinWallet.deleteMany({ where: { userId: { startsWith: "pl-" } } });
    await prisma.verifiedAccount.deleteMany({ where: { userId: { startsWith: "pl-" } } });
    await prisma.verificationOverride.deleteMany({ where: { userId: { startsWith: "pl-" } } });

    await prisma.guild.create({ data: { id: G, name: "Pulse test" } });
    const server = await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "h", rconPort: 1, rconPasswordEnc: "x" } });
    // Me, my clanmate and a stranger play on the server; my clanmate is in a clan with me.
    await prisma.playerLink.createMany({
      data: [
        { guildId: G, discordId: "pl-me", gamertag: "pl_Me" },
        { guildId: G, discordId: "pl-mate", gamertag: "pl_Mate" },
        { guildId: G, discordId: "pl-other", gamertag: "pl_Other" },
      ],
    });
    await prisma.playerPresence.createMany({
      data: ["pl_me", "pl_mate", "pl_other"].map((key, i) => ({ serverId: server.id, key, gamertag: key, online: i === 0, lastSeen: ago(30) })),
    });
    await prisma.rankedPlayer.createMany({ data: [{ key: "pl_me", gamertag: "pl_Me", score: 1150, fights: 40, lastFightAt: ago(60) }, { key: "pl_other", gamertag: "pl_Other", score: 1180, fights: 40, lastFightAt: ago(90) }] });
    await prisma.playerStat.createMany({ data: [{ guildId: G, gamertag: "pl_Me", pvpKills: 30, pvpDeaths: 12, pveKills: 5, bestStreak: 6 }] });
    for (let i = 0; i < 4; i++) await prisma.killEvent.create({ data: { guildId: G, serverId: server.id, killer: i % 2 ? "pl_Me" : "pl_Other", victim: i % 2 ? "pl_Other" : "pl_Me", pve: false, distance: 50, createdAt: ago(100 + i) } });
    const clan = await prisma.clan.create({ data: { name: "pl Wolves", nameKey: "pl wolves", tag: "PLW", code: "9911", leaderId: "pl-mate", ranks: [], members: [] } });
    await prisma.clanMember.createMany({ data: [{ userId: "pl-me", clanId: clan.id }, { userId: "pl-mate", clanId: clan.id }] });
    const other = await prisma.clan.create({ data: { name: "pl Ravens", nameKey: "pl ravens", tag: "PLR", code: "9912", leaderId: "pl-other", ranks: [], members: [], region: "na" } });
    await prisma.clanMember.create({ data: { userId: "pl-other", clanId: other.id } });
    await prisma.publicProfile.createMany({
      data: [
        { kind: "server", ownerKey: G, slug: "pl-server", name: "PL Main Server" },
        { kind: "clan", ownerKey: clan.id, slug: "pl-wolves", name: "Wolves" },
        { kind: "clan", ownerKey: other.id, slug: "pl-ravens", name: "Ravens" },
        { kind: "player", ownerKey: "pl-me", slug: "pl-me", name: "Me" },
        { kind: "player", ownerKey: "pl-other", slug: "pl-other", name: "Other" },
      ],
    });
    await prisma.marketSeller.create({ data: { id: "pl-other", handle: "pl-other", name: "Other" } });
    const claim = await prisma.serverClaim.create({ data: { ownerId: "pl-other", host: "h", rconPort: 2, verifiedAt: now } });
    await prisma.marketListing.create({ data: { id: "pl-kit", sellerId: "pl-other", claimId: claim.id, title: "PL Raider kit", kitName: "Raider", items: [], priceCents: 499 } });
    pulse.clearPulseCache();
  });

  const keys = async (userId: string | null, extra: { query?: string } = {}) => {
    pulse.clearPulseCache();
    return (await pulse.pulseFeed({ userId, limit: 30, now, ...extra })).cards.map((c) => c.key);
  };

  it("recommends the server, the other clan, the rival's page and the kit, never my own things", async () => {
    const feed = await keys("pl-me");
    expect(feed).toEqual(expect.arrayContaining([`server:${G}`, "listing:pl-kit", "player:pl-other"]));
    expect(feed).not.toContain("player:pl-me");
    const myClan = (await prisma.clanMember.findUniqueOrThrow({ where: { userId: "pl-me" } })).clanId;
    expect(feed).not.toContain(`clan:${myClan}`);
  });

  it("works for a visitor", async () => {
    const f = await pulse.pulseFeed({ userId: null, now });
    expect(f.coldStart).toBe(true);
    expect(f.trace).toBeUndefined();
  });

  it("not interested hides a card for that player only", async () => {
    await pulse.dismissPulse("pl-me", "listing:pl-kit");
    expect(await keys("pl-me")).not.toContain("listing:pl-kit");
    expect(await keys("pl-mate")).toContain("listing:pl-kit");
    await pulse.undismissPulse("pl-me", "listing:pl-kit");
    await expect(pulse.dismissPulse("pl-me", "bad key")).rejects.toThrow();
  });

  it("anyone can boost live content, a boost costs 50 KOBA coins, and staff-held things can't be boosted", async () => {
    const cost = (await coins.kobaCoinSettings()).boostCost;
    expect(cost).toBe(50);
    await expect(pulse.startBoost({ userId: "pl-me", key: "player:pl-other", now })).rejects.toThrow(/can't be boosted/); // someone else's player page
    await expect(pulse.startBoost({ userId: "pl-other", key: "listing:pl-kit", now })).rejects.toThrow(/KOBA coins/);
    expect(await prisma.pulseBoost.count({ where: { userId: "pl-other" } })).toBe(0); // nothing started without coins
    await coins.grantKobaCoins("pl-staff", "pl-other", cost * 4 - 1, "test");
    const b = await pulse.startBoost({ userId: "pl-other", key: "listing:pl-kit", now });
    expect(b.balance).toBe(cost * 3 - 1);
    expect(b.percent).toBe(2.5); // unverified
    const st = await pulse.boostStatus("listing:pl-kit", "pl-other", now);
    expect(st).toMatchObject({ percent: 2.5, mine: 1, maxStack: 3, perBoost: 2.5, cost: 50, minutes: 10, balance: cost * 3 - 1, canBoost: true });
    expect((await pulse.boostStatus("listing:pl-kit", null, now)).canBoost).toBe(false);
    const f = await pulse.pulseFeed({ userId: "pl-me", limit: 30, now });
    const card = f.cards.find((c) => c.key === "listing:pl-kit");
    if (card) expect(card).toMatchObject({ boosted: true, boostPercent: 2.5 });
    await pulse.setPulseVisibility("pl-staff", `server:${G}`, "hold", "test");
    expect(await pulse.canBoost("pl-other", `server:${G}`)).toBe(false);
    await pulse.clearPulseVisibility("pl-staff", `server:${G}`);
  });

  it("unverified accounts stack 3 boosts at +2.5%, verified ones 10 at +5%", async () => {
    // pl-other already has one running from the test above, with coins for 3 more.
    await pulse.startBoost({ userId: "pl-other", key: "listing:pl-kit", now });
    const third = await pulse.startBoost({ userId: "pl-other", key: "listing:pl-kit", now });
    expect(third).toMatchObject({ stacked: 3, maxStack: 3, stackPercent: 7.5 });
    await expect(pulse.startBoost({ userId: "pl-other", key: "listing:pl-kit", now })).rejects.toThrow(/Verified accounts can stack up to 10/);
    expect(await coins.kobaCoinBalance("pl-other")).toBe(50 - 1); // the refused one cost nothing

    await expect(accounts.setVerificationOverride("pl-me", "pl-me", true)).rejects.toThrow(/staff/);
    await accounts.setVerificationOverride("pl-staff", "pl-me", true, "test");
    await coins.grantKobaCoins("pl-staff", "pl-me", 50 * 11, "test");
    let last;
    for (let i = 0; i < 10; i++) last = await pulse.startBoost({ userId: "pl-me", key: "player:pl-me", now });
    expect(last).toMatchObject({ percent: 5, stacked: 10, maxStack: 10, stackPercent: 50 });
    await expect(pulse.startBoost({ userId: "pl-me", key: "player:pl-me", now })).rejects.toThrow(/most a verified account/);
    // Once the first ten minutes pass, the stack frees up.
    const later = new Date(now.getTime() + 11 * 60_000);
    expect((await pulse.startBoost({ userId: "pl-me", key: "player:pl-me", now: later })).stacked).toBe(1);
  });

  it("staff labels win over score, and only staff can set them", async () => {
    await expect(pulse.setPulseVisibility("pl-me", `server:${G}`, "drop")).rejects.toThrow(/staff/);
    await pulse.setPulseVisibility("pl-staff", `server:${G}`, "hold", "Checking reports");
    pulse.clearPulseCache();
    const f = await pulse.pulseFeed({ userId: "pl-me", limit: 30, now, staff: true });
    expect(f.cards.map((c) => c.key)).not.toContain(`server:${G}`);
    expect(f.held?.map((c) => c.key)).toContain(`server:${G}`);
    await pulse.clearPulseVisibility("pl-staff", `server:${G}`);
    expect(await keys("pl-me")).toContain(`server:${G}`);
  });

  it("staff weights are checked and stored", async () => {
    await expect(pulse.setPulseWeights("pl-staff", { open: 9 })).rejects.toThrow(/0 to 3/);
    const w = await pulse.setPulseWeights("pl-staff", { open: 0.5 });
    expect(w.open).toBe(0.5);
    expect((await pulse.pulseWeights()).open).toBe(0.5);
    await pulse.setPulseWeights("pl-staff", { open: pulse.DEFAULT_WEIGHTS.open });
  });

  it("my playstyle comes from my real stats", async () => {
    const world = await pulse.buildWorld(now);
    const v = pulse.viewerFrom(world, "pl-me");
    expect(v.node).toBe("p:pl_me");
    expect(v.vector[0]).toBeCloseTo(30 / 35);
    expect(v.rivals).toContain("p:pl_other");
    expect(v.friends).toContain("p:pl_mate");
  });
});
