/** KOBA Score through recorded kills. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("ranking", async () => {
  const { prisma } = await import("../src/db");
  const { recordKill } = await import("../src/killfeed");
  const { reviewFlag, startSeason } = await import("../src/ranking");
  const guildId = "g-rank";
  let serverId = "";
  const k = (killer: string, victim: string) => ({ killer, victim, weapon: null, distance: null, pve: false });
  const get = (g: string) => prisma.rankedPlayer.findUniqueOrThrow({ where: { key: g.toLowerCase() } });

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.rankedPlayer.deleteMany({ where: { key: { startsWith: "rk_" } } });
    await prisma.rankChange.deleteMany({ where: { guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Rank" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "Main", host: "h", rconPort: 1, rconPasswordEnc: "x" } })).id;
    await prisma.killfeedSetting.create({ data: { guildId, enabled: true, channelId: "c", pvpTemplates: ["{KillerBadge} {KillerKobaScore} L{KillerLevel}"] } });
    // Both players are established, so kills count.
    await prisma.rankedPlayer.createMany({ data: [{ key: "rk_a", gamertag: "rk_A", fights: 30 }, { key: "rk_b", gamertag: "rk_B", fights: 30 }, { key: "rk_c", gamertag: "rk_C", fights: 30 }] });
  });

  it("moves points from victim to killer, halving for the same victim", async () => {
    const r = await recordKill({ guildId, serverId, kill: k("rk_A", "rk_B") });
    expect(r.message).toBe("Bronze II 1,012 L1");
    await recordKill({ guildId, serverId, kill: k("rk_A", "rk_B") });
    expect((await get("rk_A")).score).toBe(1012 + 5); // 11 points at the new scores, halved for the repeat
    expect((await get("rk_B")).score).toBe(1000 - 12 - 5);
    expect((await get("rk_A")).xp).toBe(20);
  });

  it("holds points for kill trading until staff review", async () => {
    for (let n = 0; n < 5; n++) {
      await recordKill({ guildId, serverId, kill: k("rk_A", "rk_C") });
      await recordKill({ guildId, serverId, kill: k("rk_C", "rk_A") });
    }
    expect(await get("rk_C")).toMatchObject({ flagged: true, flagReason: "kill trading" });
    await recordKill({ guildId, serverId, kill: k("rk_A", "rk_C") });
    const a = await get("rk_A");
    expect(a).toMatchObject({ flagged: true, flagReason: "kill trading" });
    await recordKill({ guildId, serverId, kill: k("rk_A", "rk_B") });
    const held = await get("rk_A");
    expect(held.score).toBe(a.score);
    expect(held.heldPoints).toBeGreaterThan(0);
    const released = await reviewFlag("rk_A", true);
    expect(released.score).toBe(held.score + held.heldPoints);
    expect(released.flagged).toBe(false);
  });

  it("unranked servers give XP but no score; new seasons soften scores", async () => {
    await prisma.gameServer.update({ where: { id: serverId }, data: { ranked: false } });
    await recordKill({ guildId, serverId, kill: k("rk_A", "rk_B") });
    expect(await get("rk_A")).toMatchObject({ score: 1000, xp: 10 });
    await prisma.rankedPlayer.update({ where: { key: "rk_a" }, data: { score: 1600 } });
    await startSeason("Test season");
    expect(await get("rk_A")).toMatchObject({ score: 1300, fights: 0 });
  });
});
