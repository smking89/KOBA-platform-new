/** LFG posts and ticket numbering. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("lfg and tickets", async () => {
  const { prisma } = await import("../src/db");
  const lfg = await import("../src/lfg");
  const t = await import("../src/tickets");
  const G = "lfg-guild";

  beforeEach(async () => {
    await prisma.lfgPost.deleteMany({ where: { guildId: G } });
    await prisma.lfgSettings.deleteMany({ where: { guildId: G } });
    await prisma.ticket.deleteMany({ where: { guildId: G } });
    await prisma.ticketSettings.deleteMany({ where: { guildId: G } });
  });

  it("joins until full, leaves, closes and expires", async () => {
    const p = await lfg.createLfgPost(G, "a", { title: "Raid night", size: 2 });
    const full = await lfg.joinLfgPost(G, p.id, "b");
    expect(full.status).toBe("full");
    await expect(lfg.joinLfgPost(G, p.id, "c")).rejects.toThrow(/full/);
    expect((await lfg.leaveLfgPost(G, p.id, "b")).status).toBe("open");
    await expect(lfg.leaveLfgPost(G, p.id, "a")).rejects.toThrow();
    await expect(lfg.closeLfgPost(G, p.id, "b")).rejects.toThrow();
    expect((await lfg.closeLfgPost(G, p.id, "b", true)).status).toBe("closed");
    const old = await lfg.createLfgPost(G, "a", { title: "Old one", size: 3 }, new Date(Date.now() - 10 * 3600_000));
    const expired = await lfg.expireLfgPosts();
    expect(expired.map((x) => x.id)).toContain(old.id);
  });

  it("turns off", async () => {
    await lfg.saveLfgSettings(G, { enabled: false, channelId: null, pingRoleId: null, maxSize: 8, expiryHours: 4 });
    await expect(lfg.createLfgPost(G, "a", { title: "Raid night", size: 2 })).rejects.toThrow(/off/);
  });

  it("numbers tickets, limits open ones, claims and closes", async () => {
    const one = await t.openTicket(G, "p1", { topic: "Support", subject: "Lost my kit" });
    await expect(t.openTicket(G, "p1", { topic: "Support", subject: "Again please" })).rejects.toThrow(/already/);
    const two = await t.openTicket(G, "p2", { topic: "Nope", subject: "Shop broke" });
    expect([one.number, two.number]).toEqual([1, 2]);
    expect(two.topic).toBe("Support");
    await t.claimTicket(G, one.id, "staff");
    await expect(t.claimTicket(G, one.id, "staff2")).rejects.toThrow();
    await t.closeTicket(G, one.id, "staff", "done");
    expect((await t.openTicket(G, "p1", { topic: "Support", subject: "New thing" })).number).toBe(3);
  });
});
