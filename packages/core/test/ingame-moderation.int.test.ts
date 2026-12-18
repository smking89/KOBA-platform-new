/** Prison, AFK kicks and RF raid alerts. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("in-game moderation", async () => {
  const { prisma } = await import("../src/db");
  const m = await import("../src/ingame-moderation");
  const G = "g-mod";
  let S = "";
  let sent: string[] = [];
  let clock = new Date("2026-12-18T12:00:00Z");
  const where: Record<string, { x: number; y: number; z: number } | null> = {};
  let rf = "";
  const deps = {
    send: async (c: string) => {
      sent.push(c);
      return c === "rf.listboardcaster" ? rf : "";
    },
    position: async (p: string) => where[p] ?? null,
    now: () => clock,
  };
  const later = (sec: number) => (clock = new Date(clock.getTime() + sec * 1000));
  const online = (...names: string[]) =>
    prisma.playerPresence.createMany({ data: names.map((n) => ({ serverId: S, key: n.toLowerCase(), gamertag: n, online: true, firstSeen: clock, lastSeen: clock })) });
  const outbox = async () => (await prisma.messageOutbox.findMany({ where: { guildId: G }, orderBy: { createdAt: "asc" } })).map((o) => o.key);

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Mod" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x" } })).id;
    sent = [];
    clock = new Date("2026-12-18T12:00:00Z");
    for (const k of Object.keys(where)) delete where[k];
    m.resetAfkState();
    m.resetRaidState();
  });

  it("needs a prison spot, jails on join, pulls escapes back and releases on the timer", async () => {
    await expect(m.sendToPrison({ serverId: S, gamertag: "Bob", minutes: 10 })).rejects.toThrow(/prison spot/);
    await m.saveModeration(S, { prisonX: 100, prisonY: 10, prisonZ: 100, prisonRadius: 10 });
    await m.sendToPrison({ serverId: S, gamertag: "Bob", minutes: 10, reason: "Spawn killing", now: clock });

    await m.prisonTick(S, deps); // offline: nothing yet
    expect(sent).toEqual([]);
    await online("Bob");
    await m.prisonTick(S, deps);
    expect(sent).toEqual(['teleportpos "100,10,100" "Bob"', 'global.mutechat "Bob"']);

    sent = [];
    later(10);
    where.Bob = { x: 130, y: 10, z: 100 };
    await m.prisonTick(S, deps);
    expect(sent).toEqual(['teleportpos "100,10,100" "Bob"']);
    expect((await m.prisoners(S))[0]!.escapes).toBe(1);

    sent = [];
    later(600);
    await m.prisonTick(S, deps);
    expect(sent).toEqual(['global.unmutechat "Bob"', 'global.killplayer "Bob"']);
    expect(await m.prisoners(S)).toEqual([]);
    expect(await outbox()).toEqual(["moderation.prison", "moderation.release"]); // escape messages are off by default
  });

  it("sets the prison spot from a player's position", async () => {
    await m.requestSpotFromPlayer(S, "prison", "Staffer");
    where.Staffer = { x: 1, y: 2, z: 3 };
    await m.prisonTick(S, deps);
    expect(m.prisonSpot(await m.getModeration(S))).toEqual({ x: 1, y: 2, z: 3 });
  });

  it("warns then kicks players who don't move, skipping exempt ones", async () => {
    await m.saveModeration(S, { afkEnabled: true, afkMinutes: 10, afkWarn: true, afkExempt: "Streamer" });
    await online("Amy", "Streamer");
    where.Amy = { x: 0, y: 0, z: 0 };
    where.Streamer = { x: 5, y: 0, z: 5 };
    expect(await m.afkTick(S, deps)).toEqual([]);
    later(8 * 60 + 30);
    expect(await m.afkTick(S, deps)).toEqual([]);
    later(2 * 60);
    expect(await m.afkTick(S, deps)).toEqual(["Amy"]);
    expect(sent).toEqual(['kick "Amy" "AFK for 10 minutes"']);
    expect(await outbox()).toEqual(["moderation.afkWarn", "moderation.afkKick"]);
  });

  it("alerts a player when a broadcaster on their frequency powers up, once per cooldown", async () => {
    await m.saveModeration(S, { raidAlerts: true, raidCooldownMin: 5 });
    await expect(m.addRaidAlert(G, "d1", 4521)).rejects.toThrow(/Link your gamertag/);
    await prisma.playerLink.create({ data: { guildId: G, discordId: "d1", gamertag: "Amy" } });
    await m.addRaidAlert(G, "d1", 4521);
    await prisma.serverWipe.create({ data: { serverId: S, saveCreated: "a", worldSize: 3000 } });

    expect(await m.raidTick(S, deps)).toEqual([]); // first look only remembers
    rf = "Frequency: 4521 (0, 10, 0)";
    later(15);
    const [a] = await m.raidTick(S, deps);
    expect(a).toMatchObject({ discordId: "d1", gamertag: "Amy", frequency: 4521, serverName: "Main" });
    expect(a!.grid).toMatch(/^[A-Z]+\d+$/);
    rf = "";
    later(15);
    await m.raidTick(S, deps);
    rf = "Frequency: 4521 (0, 10, 0)";
    later(15);
    expect(await m.raidTick(S, deps)).toEqual([]); // cooldown
    expect((await m.getModeration(S))!.rfLastReply).toContain("4521");
  });
});
