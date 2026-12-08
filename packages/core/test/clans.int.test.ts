/** Clans (ported from Rivals). Skipped when TEST_DATABASE_URL is not set. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("clans", async () => {
  const { prisma } = await import("../src/db");
  const k = await import("../src/clans");
  const tag = () => `T${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const ids = Array.from({ length: 6 }, (_, i) => `clan-u${i}-${Date.now()}`);
  const [lead, a, b, c, d, e] = ids as [string, string, string, string, string, string];
  const clean = () => prisma.clan.deleteMany({ where: { leaderId: { in: ids } } });
  beforeAll(clean);
  afterAll(async () => {
    await clean();
    await prisma.publicProfile.deleteMany({ where: { kind: "clan", name: { startsWith: "[T" } } });
  });

  it("checks names and tags", () => {
    expect(() => k.cleanClanName("ab")).toThrow();
    expect(k.cleanClanTag("ab1")).toBe("AB1");
    expect(() => k.cleanClanTag("a b")).toThrow();
  });

  let id = "";
  it("makes a clan with the leader on the top rank and a public page", async () => {
    const t = tag();
    const clan = await k.createClan(lead, { name: `Raiders ${t}`, tag: t, region: "eu", cap: 3 });
    id = clan.id;
    expect(clan.members).toHaveLength(1);
    expect(k.permsOf(clan, lead)).toEqual([...k.PERMS]);
    expect(await prisma.publicProfile.count({ where: { kind: "clan", ownerKey: id } })).toBe(1);
    await expect(k.createClan(lead, { name: "Second clan", tag: tag() })).rejects.toThrow(/already in a clan/);
    await expect(k.createClan(a, { name: `Raiders ${t}`, tag: tag() })).rejects.toThrow(/name/);
  });

  it("joins by code, request and invite, and keeps to the size", async () => {
    const clan = (await k.getClan(id))!;
    await k.joinClanWithCode(a, clan.code);
    expect((await k.clanOfPlayer(a))?.id).toBe(id);
    await expect(k.joinClanWithCode(b, "0000x")).rejects.toThrow(/4 digits/);

    await k.requestToJoinClan(id, b);
    await expect(k.requestToJoinClan(id, b)).rejects.toThrow(/already waiting/);
    // A Recruit can't answer requests.
    await expect(k.answerClanRequest(id, a, b, true)).rejects.toThrow();
    await k.answerClanRequest(id, lead, b, true);
    expect((await k.getClan(id))!.members).toHaveLength(3);

    await expect(k.joinClanWithCode(c, clan.code)).rejects.toThrow(/full/);
    await k.updateClan(id, lead, { cap: 4 });
    await k.inviteToClan(id, lead, c);
    expect((await k.clanInvitesFor(c)).map((x) => x.id)).toEqual([id]);
    await k.answerClanInvite(id, c, true);
    expect((await k.getClan(id))!.members).toHaveLength(4);
    await expect(k.updateClan(id, lead, { cap: 2 })).rejects.toThrow(/can't be lower/);
  });

  it("promotes only below your own rank, and removes", async () => {
    await k.manageClanMember(id, lead, a, "promote");
    await k.manageClanMember(id, lead, a, "promote");
    let clan = (await k.getClan(id))!;
    expect(k.clanRankOf(clan, a)?.name).toBe("Officer");
    // An officer can remove a Recruit, but not the leader.
    await k.manageClanMember(id, a, b, "remove");
    await expect(k.manageClanMember(id, a, lead, "remove")).rejects.toThrow();
    clan = (await k.getClan(id))!;
    expect(k.isClanMember(clan, b)).toBe(false);
    expect(await prisma.clanMember.findUnique({ where: { userId: b } })).toBeNull();
  });

  it("edits ranks, passes leadership, and the old leader can leave", async () => {
    const clan = (await k.getClan(id))!;
    await k.setClanRanks(id, lead, [...clan.ranks.map((r) => ({ id: r.id, name: r.name, icon: r.icon, perms: r.perms })), { name: "Scout", icon: 3, perms: [] }]);
    expect((await k.getClan(id))!.ranks.map((r) => r.name)).toEqual(["Leader", "Officer", "Member", "Recruit", "Scout"]);
    await expect(k.setClanRanks(id, a, [])).rejects.toThrow(/Only the leader/);
    await expect(k.leaveClan(id, lead)).rejects.toThrow(/Pass leadership/);
    await k.transferClanLeader(id, lead, a);
    expect((await k.getClan(id))!.leaderId).toBe(a);
    await k.leaveClan(id, lead);
    expect(await k.clanOfPlayer(lead)).toBeNull();
  });

  it("scores clans from members' KOBA Scores and closes", async () => {
    await prisma.playerLink.deleteMany({ where: { discordId: { in: [a, c] } } });
    await prisma.rankedPlayer.deleteMany({ where: { key: { in: [`gt-${a}`, `gt-${c}`].map((x) => x.toLowerCase()) } } });
    const g = await prisma.guild.upsert({ where: { id: "clan-test-guild" }, create: { id: "clan-test-guild", name: "Clan test" }, update: {} });
    for (const [u, score] of [[a, 1300], [c, 1100]] as const) {
      await prisma.playerLink.create({ data: { guildId: g.id, discordId: u, gamertag: `GT-${u}` } });
      await prisma.rankedPlayer.create({ data: { key: `gt-${u}`.toLowerCase(), gamertag: `GT-${u}`, score } });
    }
    const clan = (await k.getClan(id))!;
    expect(await k.clanScore(clan)).toBe(2400);
    const board = await k.clanLeaderboard("eu", 500);
    expect(board.find((r) => r.id === id)?.score).toBe(2400);
    await expect(k.closeClan(id, d)).rejects.toThrow(/Only the leader/);
    await k.closeClan(id, a);
    expect(await k.getClan(id)).toBeNull();
    expect(await prisma.clanMember.count({ where: { userId: { in: [a, c] } } })).toBe(0);
    expect(await prisma.publicProfile.count({ where: { kind: "clan", ownerKey: id } })).toBe(0);
    await prisma.playerLink.deleteMany({ where: { discordId: { in: [a, c] } } });
    await prisma.rankedPlayer.deleteMany({ where: { key: { in: [`gt-${a}`, `gt-${c}`].map((x) => x.toLowerCase()) } } });
    void e;
  });
});
