/** KOBA events. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("events", async () => {
  const { prisma } = await import("../src/db");
  const ev = await import("../src/events");
  const G = "g-events";
  const D = "111111111111111111";
  let S = "";
  let sent: string[] = [];
  const where = new Map<string, { x: number; y: number; z: number }>();
  let clock = new Date("2026-12-12T18:00:00Z");
  let rolls: number[] = [];
  const deps = {
    send: async (c: string) => void sent.push(c),
    position: async (p: string) => where.get(p) ?? null,
    sleep: async () => undefined,
    now: () => clock,
    pick: (n: number) => (rolls.length ? rolls.shift()! % n : 0),
  };
  const later = (sec: number) => (clock = new Date(clock.getTime() + sec * 1000));
  const online = (...names: string[]) =>
    prisma.playerPresence.createMany({ data: names.map((n) => ({ serverId: S, key: n.toLowerCase(), gamertag: n, online: true, firstSeen: clock, lastSeen: clock })) });
  const LETS_GO = "d11_quick_chat_orders_slot_6";
  const emote = (player: string, e = LETS_GO) => ev.eventsOnEmote(S, { channel: "LOCAL", player, emote: e }, deps);
  const kill = (killer: string, victim: string, pve = false) => ev.eventsOnKill(S, { killer, victim, pve }, deps);
  const lastRun = () => prisma.eventRun.findFirstOrThrow({ where: { serverId: S }, orderBy: { startedAt: "desc" }, include: { players: true } });
  const outbox = async () => (await prisma.messageOutbox.findMany({ where: { guildId: G }, orderBy: { createdAt: "asc" } })).map((m) => m.key);

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Events" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x", monuments: [{ name: "launch", label: "Launch Site", x: 1000, y: 0, z: 1000 }] } })).id;
    sent = [];
    where.clear();
    rolls = [];
    clock = new Date("2026-12-12T18:00:00Z");
  });

  it("cancels when not enough players are online", async () => {
    const e = await ev.saveGameEvent(S, { name: "Ring", type: "kotr", minPlayers: 4, settings: { center: { x: 0, y: 0, z: 0 }, radius: 20 } });
    await online("Amy", "Bob");
    const r = await ev.startEvent(e.id, clock);
    expect(r.status).toBe("cancelled");
    expect(await outbox()).toContain("match.cancelled");
  });

  it("runs King of the Ring: join by emote, out by leaving or dying, last one wins the prize", async () => {
    const coins = await prisma.currency.create({ data: { guildId: G, name: "Coins" } });
    await prisma.playerLink.create({ data: { guildId: G, discordId: D, gamertag: "Cid" } });
    const e = await ev.saveGameEvent(S, {
      name: "Ring", type: "kotr", minPlayers: 3, joinEmote: LETS_GO, joinSec: 60, durationMin: 10, kitName: "ring",
      settings: { center: { x: 0, y: 0, z: 0 }, radius: 20 }, prizes: [{ place: 1, currencyId: coins.id, amount: 500 }],
    });
    await online("Amy", "Bob", "Cid", "Dan");
    await ev.startEvent(e.id, clock);
    expect(await outbox()).toContain("match.joinOpen");
    for (const p of ["Amy", "Bob", "Cid"]) expect(await emote(p)).toBe(true);
    later(61);
    await ev.eventsTick(S, deps);
    expect((await lastRun()).status).toBe("running");
    expect(sent).toContain('teleportpos "0,0,0" "Amy"');
    expect(sent.filter((c) => c.includes('"ring"'))).toHaveLength(3);
    // Amy walks out, Bob dies.
    for (const p of ["Amy", "Bob", "Cid"]) where.set(p, { x: 5, y: 0, z: 5 });
    where.set("Amy", { x: 50, y: 0, z: 0 });
    await ev.eventsTick(S, deps);
    await kill("Cid", "Bob");
    const r = await lastRun();
    expect(r.status).toBe("ended");
    expect(r.result).toMatchObject({ winners: [{ gamertag: "Cid", place: 1, prize: "500 Coins" }] });
    expect((await prisma.wallet.findFirstOrThrow({ where: { currencyId: coins.id, discordId: D } })).balance).toBe(500);
    expect(await outbox()).toContain("match.winner");
  });

  it("runs Team Deathmatch to the target with teams split evenly", async () => {
    const e = await ev.saveGameEvent(S, { name: "TDM", type: "tdm", minPlayers: 4, settings: { target: 2, spawnA: { x: 1, y: 1, z: 1 }, spawnB: { x: 9, y: 9, z: 9 } }, prizes: [{ place: 1, kitName: "winner" }] });
    await online("A1", "A2", "B1", "B2");
    await ev.startEvent(e.id, clock);
    later(61);
    await ev.eventsTick(S, deps);
    const r = await lastRun();
    const team = (n: number) => r.players.filter((p) => p.team === n).map((p) => p.gamertag);
    expect(team(0)).toHaveLength(2);
    const [red1, red2] = team(0) as [string, string];
    const [blue1] = team(1) as [string];
    await kill(red1, red2); // team kill: no point
    await kill(red1, blue1);
    expect((await lastRun()).status).toBe("running");
    await kill(red2, blue1);
    const done = await lastRun();
    expect(done.status).toBe("ended");
    expect(done.result).toMatchObject({ team: "Red" });
    expect(sent.filter((c) => c.includes('"winner"'))).toHaveLength(2);
  });

  it("runs Gun Game: each kill gives the next kit", async () => {
    const e = await ev.saveGameEvent(S, { name: "GG", type: "gun_game", minPlayers: 2, settings: { levels: ["pistol", "smg", "ak"] } });
    await online("Amy", "Bob");
    await ev.startEvent(e.id, clock);
    later(61);
    await ev.eventsTick(S, deps);
    expect(sent.filter((c) => c.includes('"pistol"'))).toHaveLength(2);
    await kill("Amy", "Bob");
    expect(sent.at(-1)).toContain('"smg"');
    await kill("Amy", "Bob");
    expect(sent.at(-1)).toContain('"ak"');
    await kill("Amy", "Bob");
    expect((await lastRun()).result).toMatchObject({ winners: [{ gamertag: "Amy" }] });
  });

  it("ranks Aim Train by kills when time runs out", async () => {
    const e = await ev.saveGameEvent(S, { name: "Aim", type: "aim_train", minPlayers: 2, durationMin: 5, prizes: [{ place: 1, kitName: "gold" }, { place: 2, kitName: "silver" }] });
    await online("Amy", "Bob");
    await ev.startEvent(e.id, clock);
    later(61);
    await ev.eventsTick(S, deps);
    await kill("Bob", "scientist", true);
    await kill("Bob", "scientist", true);
    await kill("Amy", "scientist", true);
    later(301);
    await ev.eventsTick(S, deps);
    expect((await lastRun()).result).toMatchObject({ winners: [{ gamertag: "Bob", place: 1 }, { gamertag: "Amy", place: 2 }] });
  });

  it("runs Wipe Day Race goals for everyone online", async () => {
    const e = await ev.saveGameEvent(S, {
      name: "Race", type: "wipe_race", minPlayers: 1, durationMin: 120,
      settings: { goals: [{ kind: "kills", count: 2, prize: { kitName: "k1" } }, { kind: "heli", prize: { kitName: "k2" } }, { kind: "monument", monument: "Launch Site", emote: LETS_GO, prize: { kitName: "k3" } }] },
    });
    await online("Amy", "Bob");
    await ev.startEvent(e.id, clock);
    await ev.eventsTick(S, deps);
    expect((await lastRun()).status).toBe("running");
    await kill("Amy", "Bob");
    await kill("Bob", "Amy");
    await kill("Amy", "Bob");
    await kill("Bob", "patrolhelicopter", true);
    where.set("Amy", { x: 10, y: 0, z: 10 });
    expect(await emote("Amy")).toBe(true); // not at the monument
    where.set("Bob", { x: 1010, y: 0, z: 990 });
    await emote("Bob");
    const r = await lastRun();
    expect(r.status).toBe("ended");
    expect((r.state as { goals: { winner: string }[] }).goals.map((g) => g.winner)).toEqual(["Amy", "Bob", "Bob"]);
    expect(sent).toEqual(expect.arrayContaining(['kit givetoplayer "k1" "Amy"', 'kit givetoplayer "k2" "Bob"', 'kit givetoplayer "k3" "Bob"']));
  });

  it("spins the Mystery Box", async () => {
    const e = await ev.saveGameEvent(S, { name: "Box", type: "mystery_box", minPlayers: 1, settings: { kits: ["starter", "pvp", "raid"] } });
    await online("Amy", "Bob");
    await ev.startEvent(e.id, clock);
    later(61);
    rolls = [1, 2];
    await ev.eventsTick(S, deps);
    const r = await lastRun();
    expect(r.status).toBe("ended");
    expect((r.state as { box: unknown }).box).toEqual({ kits: ["starter", "pvp", "raid"], kit: "raid", winner: expect.any(String) });
    expect(sent).toHaveLength(1);
    expect(await outbox()).toContain("match.mysteryBox");
  });

  it("sends Crazy Cargo and starts on schedule", async () => {
    await ev.saveGameEvent(S, { name: "Cargo", type: "crazy_cargo", minPlayers: 1, settings: { count: 2 }, times: ["18:00"], timeZone: "UTC" });
    await online("Amy");
    later(90);
    await ev.eventsTick(S, deps); // starts
    await ev.eventsTick(S, deps); // runs (no join time)
    expect(sent).toEqual(["spawn cargoshiptest", "spawn cargoshiptest"]);
    later(60);
    await ev.eventsTick(S, deps);
    expect(await prisma.eventRun.count({ where: { serverId: S } })).toBe(1);
  });

  it("checks the settings", async () => {
    await expect(ev.saveGameEvent(S, { name: "Ring", type: "kotr" })).rejects.toThrow(/centre/);
    await expect(ev.saveGameEvent(S, { name: "GG", type: "gun_game", settings: { levels: ["one"] } })).rejects.toThrow(/2 kits/);
    await expect(ev.saveGameEvent(S, { name: "X", type: "nope" })).rejects.toThrow(/type/);
  });
});
