/** Home, teleport points and emote binds. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("travel", async () => {
  const { prisma } = await import("../src/db");
  const t = await import("../src/travel");
  const G = "g-travel";
  let S = "";
  let sent: string[] = [];
  let pos = { x: 10, y: 5, z: 10 };
  let roles = new Set<string>();
  const deps = {
    send: async (c: string) => void sent.push(c),
    position: async () => pos,
    hasRole: async (_g: string, d: string, r: string) => roles.has(`${d}:${r}`),
    sleep: async () => undefined,
  };
  const emote = (e: string, player = "Bob", channel: "LOCAL" | "SERVER" | "TEAM" = "LOCAL") => t.handleEmote(S, { channel, player, emote: e }, deps);
  const COME_IN = "d11_quick_chat_orders_slot_4";
  const WOOD = "d11_quick_chat_i_need_phrase_format wood";

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Travel" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x", monuments: [{ name: "launch", label: "Launch Site", x: 1000, y: 0, z: 1000 }] } })).id;
    sent = [];
    pos = { x: 10, y: 5, z: 10 };
    roles = new Set();
  });

  it("saves a home, then goes home after the cooldown", async () => {
    await t.saveTravelSettings(S, { homeEnabled: true, homeEmote: COME_IN, homeChat: "any", homeDelaySec: 5, homeStandStill: true, homeCooldownMin: 30, homeNoMonuments: true });
    expect((await emote(COME_IN)).kind).toBe("home-set");
    pos = { x: 300, y: 5, z: 300 };
    expect((await emote(COME_IN)).kind).toBe("home");
    expect(sent).toContain('teleportpos "10,5,10" "Bob"');
    expect(await emote(COME_IN)).toEqual({ kind: "refused", reason: "cooldown" });
    await t.resetCooldowns(S, { system: "home" });
    pos = { x: 1000, y: 0, z: 1050 };
    // Moving during the wait cancels it: position() returns the same spot here, so it goes.
    expect((await emote(COME_IN)).kind).toBe("home");
  });

  it("won't save a home inside a monument", async () => {
    await t.saveTravelSettings(S, { homeEnabled: true, homeEmote: COME_IN, homeChat: "any", homeNoMonuments: true });
    pos = { x: 1020, y: 0, z: 1000 };
    expect(await emote(COME_IN)).toEqual({ kind: "refused", reason: "monument" });
  });

  it("refuses an emote already in use", async () => {
    await t.saveTravelSettings(S, { homeEnabled: true, homeEmote: COME_IN, homeChat: "LOCAL" });
    await expect(t.saveTeleportPoint(G, S, { name: "Arena", emote: COME_IN, chat: "any", positions: [{ x: 1, y: 2, z: 3 }] })).rejects.toThrow(/home emote/);
    await expect(t.saveTeleportPoint(G, S, { name: "Arena", emote: COME_IN, chat: "TEAM", positions: [{ x: 1, y: 2, z: 3 }] })).resolves.toBeTruthy();
  });

  it("charges for a teleport point and refuses when broke", async () => {
    const coins = await prisma.currency.create({ data: { guildId: G, name: "Coins", startingBalance: 150 } });
    await prisma.playerLink.create({ data: { guildId: G, discordId: "111", gamertag: "Bob" } });
    await t.saveTeleportPoint(G, S, { name: "Arena", emote: WOOD, chat: "any", positions: [{ x: 1, y: 2, z: 3 }], costCurrencyId: coins.id, costAmount: 100, playerCooldownMin: 0, kitName: "arena" });
    expect((await emote(WOOD, "bob")).kind).toBe("teleport");
    expect(sent).toEqual(['teleportpos "1,2,3" "bob"', 'kit givetoplayer "arena" "bob"']);
    expect(await emote(WOOD, "bob")).toEqual({ kind: "refused", reason: "money" });
  });

  it("gives VIPs the role version of a bind", async () => {
    await prisma.playerLink.create({ data: { guildId: G, discordId: "222", gamertag: "Vip" } });
    await t.saveEmoteBind(S, { name: "Starter", emote: WOOD, chat: "any", action: "kit", kitName: "starter", cooldownMin: 0 });
    await t.saveEmoteBind(S, { name: "VIP starter", emote: WOOD, chat: "any", action: "kit", kitName: "vip", roleId: "123456789012345678", cooldownMin: 0 });
    await expect(t.saveEmoteBind(S, { name: "Dup", emote: WOOD, chat: "LOCAL", action: "kit", kitName: "x" })).rejects.toThrow(/same players/);
    roles.add("222:123456789012345678");
    expect(await emote(WOOD, "Vip")).toEqual({ kind: "bind", target: "VIP starter" });
    expect(await emote(WOOD, "Bob")).toEqual({ kind: "bind", target: "Starter" });
    expect(sent).toEqual(['kit givetoplayer "vip" "Vip"', 'kit givetoplayer "starter" "Bob"']);
  });

  it("ignores blacklisted players and unknown emotes", async () => {
    await t.saveTravelSettings(S, { homeEnabled: true, homeEmote: COME_IN, homeChat: "any", blacklist: ["BOB"] });
    expect(await emote(COME_IN)).toEqual({ kind: "refused", reason: "blacklist" });
    expect(await emote("d11_quick_chat_responses_slot_0")).toEqual({ kind: "none" });
  });
});
