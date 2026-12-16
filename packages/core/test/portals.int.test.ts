/** Dial-a-Ride and walk-in portals. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("rides and portals", async () => {
  const { prisma } = await import("../src/db");
  const t = await import("../src/travel");
  const pt = await import("../src/portals");
  const G = "g-portals";
  let S = "";
  let sent: string[] = [];
  const where = new Map<string, { x: number; y: number; z: number }>();
  let roles = new Set<string>();
  let clock = new Date("2026-12-09T12:00:00Z");
  const deps = {
    send: async (c: string) => void sent.push(c),
    position: async (p: string) => where.get(p) ?? null,
    hasRole: async (_g: string, d: string, r: string) => roles.has(`${d}:${r}`),
    sleep: async () => undefined,
    now: () => clock,
  };
  const HELI = "d11_quick_chat_i_need_phrase_format low_grade_fuel";
  const emote = (e: string, player = "Bob") => t.handleEmote(S, { channel: "LOCAL", player, emote: e }, deps);
  const online = (...names: string[]) =>
    prisma.playerPresence.createMany({ data: names.map((n) => ({ serverId: S, key: n.toLowerCase(), gamertag: n, online: true, firstSeen: clock, lastSeen: clock })) });

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Portals" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x", monuments: [{ name: "launch", label: "Launch Site", x: 1000, y: 0, z: 1000 }] } })).id;
    sent = [];
    where.clear();
    where.set("Bob", { x: 10, y: 5, z: 10 });
    roles = new Set();
    clock = new Date("2026-12-09T12:00:00Z");
    pt.resetPortalState();
  });

  it("asks to confirm, then spawns the ride with fuel and starts the cooldown", async () => {
    await t.saveRide(S, { name: "Minicopter", emote: HELI, chat: "any", entity: "minicopter.entity", fuel: 50, cooldownMin: 30 });
    expect((await emote(HELI)).kind).toBe("ride-confirm");
    expect(sent).toEqual([]);
    expect((await emote(HELI)).kind).toBe("ride");
    expect(sent[0]).toMatch(/^spawn minicopter\.entity 14,6,10/);
    expect(sent[1]).toContain("lowgradefuel");
    expect(await emote(HELI)).toEqual({ kind: "refused", reason: "cooldown" });
    // The confirm step never shows in the cooldown manager.
    expect((await t.listCooldowns(S, clock)).map((c) => c.system)).toEqual([expect.stringMatching(/^ride:/)]);
  });

  it("forgets the confirm after 10 seconds", async () => {
    await t.saveRide(S, { name: "Minicopter", emote: HELI, chat: "any", entity: "minicopter.entity" });
    await emote(HELI);
    clock = new Date(clock.getTime() + 11_000);
    expect((await emote(HELI)).kind).toBe("ride-confirm");
  });

  it("gives VIPs their own ride version and blocks monuments", async () => {
    await prisma.playerLink.create({ data: { guildId: G, discordId: "111111111111111111", gamertag: "Bob" } });
    await t.saveRide(S, { name: "Minicopter", emote: HELI, chat: "any", entity: "minicopter.entity", cooldownMin: 60, blockIn: ["Launch Site"] });
    await t.saveRide(S, { name: "VIP Scrap Heli", emote: HELI, chat: "any", entity: "scraptransporthelicopter", roleId: "222222222222222222", cooldownMin: 5 });
    await expect(t.saveRide(S, { name: "Again", emote: HELI, chat: "any", entity: "minicopter.entity" })).rejects.toThrow(/same players/);
    roles.add("111111111111111111:222222222222222222");
    await emote(HELI);
    expect(await emote(HELI)).toEqual({ kind: "ride", target: "VIP Scrap Heli" });
    roles.clear();
    where.set("Bob", { x: 1010, y: 0, z: 1000 });
    await emote(HELI);
    expect(await emote(HELI)).toEqual({ kind: "refused", reason: "monument" });
  });

  it("won't share an emote between a ride and a bind", async () => {
    await t.saveRide(S, { name: "Minicopter", emote: HELI, chat: "any", entity: "minicopter.entity" });
    await expect(t.saveEmoteBind(S, { name: "Heli kit", emote: HELI, chat: "any", action: "kit", kitName: "heli" })).rejects.toThrow(/ride/);
  });

  it("sends players who walk into a portal to the exit, once", async () => {
    await pt.savePortal(S, { name: "Arena", entryX: 0, entryY: 0, entryZ: 0, exitX: 500, exitY: 10, exitZ: 500, radius: 5, cooldownMin: 0, twoWay: true });
    await online("Bob", "Amy");
    where.set("Bob", { x: 100, y: 0, z: 100 });
    where.set("Amy", { x: 1, y: 0, z: 1 });
    // First tick only learns who is where: Amy was already standing in it.
    expect(await pt.portalTick(S, deps)).toBe(0);
    where.set("Bob", { x: 2, y: 0, z: 2 });
    expect(await pt.portalTick(S, deps)).toBe(1);
    expect(sent).toEqual(['teleportpos "500,10,500" "Bob"']);
    // Arriving at the two-way exit doesn't bounce him back.
    where.set("Bob", { x: 500, y: 10, z: 500 });
    expect(await pt.portalTick(S, deps)).toBe(0);
    // Step out and back in: back through to the entry.
    where.set("Bob", { x: 520, y: 10, z: 520 });
    await pt.portalTick(S, deps);
    where.set("Bob", { x: 501, y: 10, z: 501 });
    expect(await pt.portalTick(S, deps)).toBe(1);
    expect(sent.at(-1)).toBe('teleportpos "0,0,0" "Bob"');
  });

  it("kit-only portals give the kit, with cooldown and role", async () => {
    await pt.savePortal(S, { name: "Kit room", entryX: 0, entryY: 0, entryZ: 0, radius: 4, kitOnly: true, kitName: "starter", cooldownMin: 60, roleId: "333333333333333333" });
    await expect(pt.savePortal(S, { name: "Bad", entryX: 0, entryY: 0, entryZ: 0, kitOnly: true })).rejects.toThrow(/needs a kit/);
    await prisma.playerLink.create({ data: { guildId: G, discordId: "111111111111111111", gamertag: "Bob" } });
    await online("Bob");
    where.set("Bob", { x: 50, y: 0, z: 50 });
    await pt.portalTick(S, deps);
    where.set("Bob", { x: 1, y: 0, z: 0 });
    expect(await pt.portalTick(S, deps)).toBe(0); // no role
    roles.add("111111111111111111:333333333333333333");
    where.set("Bob", { x: 50, y: 0, z: 50 });
    await pt.portalTick(S, deps);
    where.set("Bob", { x: 1, y: 0, z: 0 });
    expect(await pt.portalTick(S, deps)).toBe(1);
    expect(sent.some((c) => c.includes("teleportpos"))).toBe(false);
    expect(sent.at(-1)).toContain("starter");
    where.set("Bob", { x: 50, y: 0, z: 50 });
    await pt.portalTick(S, deps);
    where.set("Bob", { x: 1, y: 0, z: 0 });
    expect(await pt.portalTick(S, deps)).toBe(0); // cooldown
  });

  it("refuses an exit inside the entry", async () => {
    await expect(pt.savePortal(S, { name: "Loop", entryX: 0, entryY: 0, entryZ: 0, exitX: 3, exitY: 0, exitZ: 0, radius: 5 })).rejects.toThrow(/inside the entry/);
  });
});
