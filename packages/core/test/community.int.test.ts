/** Giveaways, polls and role menus. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("community", async () => {
  const { prisma } = await import("../src/db");
  const c = await import("../src/community");
  const G = "community-guild";
  const CH = "123456789";

  beforeEach(async () => {
    await prisma.giveaway.deleteMany({ where: { guildId: G } });
    await prisma.poll.deleteMany({ where: { guildId: G } });
    await prisma.roleMenu.deleteMany({ where: { guildId: G } });
  });

  it("runs a giveaway: role gate, toggle, end, reroll", async () => {
    const g = await c.createGiveaway(G, "host", CH, { prize: "AK kit", winnerCount: 1, durationMs: 3_600_000, requiredRoleId: "55555" });
    await expect(c.toggleGiveawayEntry(G, g.id, "a", [])).rejects.toThrow(/role/);
    expect((await c.toggleGiveawayEntry(G, g.id, "a", ["55555"])).entered).toBe(true);
    expect((await c.toggleGiveawayEntry(G, g.id, "b", ["55555"])).entered).toBe(true);
    expect((await c.toggleGiveawayEntry(G, g.id, "b", ["55555"])).entered).toBe(false);
    await c.toggleGiveawayEntry(G, g.id, "b", ["55555"]);
    const ended = await c.endGiveaway(G, g.id);
    expect(ended.winnerIds).toHaveLength(1);
    await expect(c.endGiveaway(G, g.id)).rejects.toThrow();
    const r = await c.rerollGiveaway(G, g.id);
    expect(r.winnerId).not.toBe(ended.winnerIds[0]);
    await expect(c.rerollGiveaway(G, g.id)).rejects.toThrow(/already won/);
  });

  it("counts poll votes and lets members change them", async () => {
    const p = await c.createPoll(G, "host", CH, { question: "Best map?", choices: ["A", "B"] });
    await c.votePoll(G, p.id, "a", 0);
    await c.votePoll(G, p.id, "b", 0);
    await c.votePoll(G, p.id, "b", 1);
    expect(await c.pollTally(p.id, 2)).toEqual([1, 1]);
    await c.endPoll(G, p.id);
    await expect(c.votePoll(G, p.id, "c", 0)).rejects.toThrow(/ended/);
  });

  it("saves role menus and asks for a post", async () => {
    const m = await c.saveRoleMenu(G, null, { name: "Pings", roleIds: ["11111"] });
    await expect(c.saveRoleMenu(G, null, { name: "Pings", roleIds: ["22222"] })).rejects.toThrow(/already/);
    expect((await c.requestRoleMenuPost(G, m.id, CH)).needsPost).toBe(true);
  });
});
