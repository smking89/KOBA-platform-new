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

  it("sends a styled in-game line, join messages and timed announcements", async () => {
    const { recordPresence, dueAnnouncements, parseJoinLine, parseLeaveLine } = await import("../src/ingame");
    const { saveMessage, claimOutbox } = await import("../src/messages");
    await prisma.inGameSetting.create({ data: { guildId, killfeedInGame: true, killfeedTemplate: "<#FF0000>{KillerPlayerName}</color> > {VictimPlayerName}"} });
    const r = await recordKill({ guildId, serverId, kill: kill("<b>Bob", "Alice") });
    expect(r.inGame).toBe("<#FF0000>Bob</color> > Alice");
    expect(r.message).toBeNull();
    expect(parseJoinLine("Kova_US[76561198000000000] joined the server")).toBe("Kova_US");
    expect(parseLeaveLine("Kova_US left the server")).toBe("Kova_US");
    const embed = { title: "Hi", description: "**{PlayerName}** 🔥", color: "#22C55E", fields: [], thumbnail: "none", image: "", footer: "" };
    expect(await saveMessage(guildId, "player.join", { ingameEnabled: true, ingameTemplate: "<b>Hi {PlayerName}</b> 🔥", discordEnabled: false, channelId: null, embed })).toMatch(/emojis/);
    expect(await saveMessage(guildId, "player.join", { ingameEnabled: true, ingameTemplate: "<b>Hi {PlayerName}</b>", discordEnabled: true, channelId: "123456789012345678", embed })).toBeNull();
    await claimOutbox(100);
    expect(await recordPresence(serverId, "Kova<size=90>😀", true)).toBe(true);
    const sent = (await claimOutbox(100)).filter((m) => m.guildId === guildId);
    const join = sent.find((m) => m.key === "player.join");
    expect(join?.ingame).toBe('global.say "<b>Hi Kova</b>"');
    expect((join?.embed as { description: string }).description).toBe("**Kova<size=90\\>😀** 🔥");
    expect(await recordPresence(serverId, "Kova<size=90>😀", false)).toBe(false);
    await prisma.announcement.create({ data: { guildId, message: "Raid night at 8", everyMinutes: 30 } });
    const now = new Date();
    expect((await dueAnnouncements(now)).filter((d) => d.serverId === serverId)).toHaveLength(1);
    expect((await dueAnnouncements(new Date(now.getTime() + 60_000))).filter((d) => d.serverId === serverId)).toHaveLength(0);
    expect((await dueAnnouncements(new Date(now.getTime() + 31 * 60_000))).filter((d) => d.serverId === serverId)).toHaveLength(1);
  });

  it("keeps scientists and traps out of player stats, and clears old rows saved by id", async () => {
    const { parseKillLine } = await import("../src/killfeed-template");
    const { removeNonPlayerStats } = await import("../src/killfeed");
    await recordKill({ guildId, serverId, kill: parseKillLine("Bob was killed by 1449205855")! });
    await recordKill({ guildId, serverId, kill: parseKillLine("Bob was killed by autoturret_deployed (entity)")! });
    const names = (await prisma.playerStat.findMany({ where: { guildId } })).map((r) => r.gamertag);
    expect(names).toEqual(["Bob"]);
    expect((await prisma.killEvent.findMany({ where: { guildId } })).map((k) => k.killer)).toEqual(["Scientist", "Auto Turret"]);
    await prisma.playerStat.createMany({ data: [{ guildId, gamertag: "1449205855", kills: 4 }, { guildId, gamertag: "guntrap.deployed (entity)", kills: 1 }, { guildId, gamertag: "2Fast4U" }] });
    expect(await removeNonPlayerStats(guildId)).toBe(2);
    expect((await prisma.playerStat.findMany({ where: { guildId }, orderBy: { gamertag: "asc" } })).map((r) => r.gamertag)).toEqual(["2Fast4U", "Bob"]);
  });
});
