/** Recording kills against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("killfeed", async () => {
  const { prisma } = await import("../src/db");
  const { recordKill } = await import("../src/killfeed");
  const guildId = "g-kill";
  let serverId = "";
  let scrapId = "";

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Kills" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "Main", host: "h", rconPort: 1, rconPasswordEnc: "x" } })).id;
    scrapId = (await prisma.currency.create({ data: { guildId, name: "Scrap", startingBalance: 1000 } })).id;
    await prisma.playerLink.createMany({ data: [{ guildId, discordId: "d1", gamertag: "Bob" }, { guildId, discordId: "d2", gamertag: "Alice" }] });
  });

  const kill = (killer: string, victim: string, pve = false) => ({ killer, victim, weapon: "Assault Rifle", distance: 40, pve });

  it("counts kills, deaths and streaks, and builds the message", async () => {
    await prisma.killfeedSetting.create({ data: { guildId, enabled: true, channelId: "c1", pvpTemplates: ["{KillerPlayerName} {KillerKills}/{KillerCurrentStreak} vs {VictimPlayerName} {VictimDeaths}{if:Streak} hot{/if}"] } });
    for (let n = 0; n < 3; n++) await recordKill({ guildId, serverId, kill: kill("Bob", "Alice") });
    const r = await recordKill({ guildId, serverId, kill: kill("Alice", "Bob") });
    expect(r.message).toBe("Alice 1/1 vs Bob 1");
    const bob = await prisma.playerStat.findUniqueOrThrow({ where: { guildId_gamertag: { guildId, gamertag: "Bob" } } });
    expect(bob).toMatchObject({ kills: 3, pvpKills: 3, deaths: 1, currentStreak: 0, bestStreak: 3 });
  });

  it("takes a share of the victim's wallet for linked players only, and hides NPC kills by default", async () => {
    await prisma.killfeedSetting.create({ data: { guildId, enabled: true, channelId: "c1", stealPct: 10, stealCurrencyId: scrapId, pvpTemplates: ["{Stolen} {Currency} {KillerWallet}/{VictimWallet}"] } });
    const r = await recordKill({ guildId, serverId, kill: kill("Bob", "Alice") });
    expect(r.message).toBe("100 Scrap 1,100/900");
    const unlinked = await recordKill({ guildId, serverId, kill: kill("Bob", "Stranger") });
    expect(unlinked.event.stolen).toBe(0);
    const npc = await recordKill({ guildId, serverId, kill: kill("Scientist", "Bob", true) });
    expect(npc.message).toBeNull();
    expect(await prisma.killEvent.count({ where: { guildId } })).toBe(3);
  });

  it("posts nothing while the feed is off", async () => {
    expect((await recordKill({ guildId, serverId, kill: kill("Bob", "Alice") })).message).toBeNull();
  });
});
