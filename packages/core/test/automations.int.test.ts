/** Automations and Skip Night. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("automations", async () => {
  const { prisma } = await import("../src/db");
  const au = await import("../src/automations");
  const G = "g-auto";
  let S = "";
  let sent: string[] = [];
  let slept = 0;
  let clock = new Date("2026-12-12T18:00:00Z");
  const deps = {
    send: async (c: string) => void sent.push(c),
    sleep: async (ms: number) => void (slept += ms),
    now: () => clock,
    pick: () => 0,
  };
  const later = (sec: number) => (clock = new Date(clock.getTime() + sec * 1000));
  const online = (...names: string[]) =>
    prisma.playerPresence.createMany({ data: names.map((n) => ({ serverId: S, key: n.toLowerCase(), gamertag: n, online: true, firstSeen: clock, lastSeen: clock })) });
  const YES = "d11_quick_chat_responses_slot_0";
  const vote = (player: string) => au.skipNightVote(S, { channel: "LOCAL", player, emote: YES }, deps);
  const outbox = async () => (await prisma.messageOutbox.findMany({ where: { guildId: G }, orderBy: { createdAt: "asc" } })).map((m) => m.key);

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Auto" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x" } })).id;
    sent = [];
    slept = 0;
    clock = new Date("2026-12-12T18:00:00Z");
  });

  it("runs steps in order: say, wait, kits for everyone and for a random player", async () => {
    await online("Amy", "Bob");
    const a = await au.saveAutomation(S, {
      name: "Wipe",
      trigger: "manual",
      steps: [
        { kind: "say", text: "Fresh wipe" },
        { kind: "wait", seconds: 30 },
        { kind: "kitAll", kit: "starter" },
        { kind: "kitRandom", kit: "drop", count: 1 },
        { kind: "command", text: "env.time 12" },
        { kind: "bogus" },
      ],
    });
    expect(au.automationSteps(a.steps)).toHaveLength(5);
    expect(await au.runAutomation(a.id, deps)).toBe(true);
    expect(sent[0]).toMatch(/Fresh wipe/);
    expect(slept).toBe(30_000);
    expect(sent.slice(1)).toEqual(['kit givetoplayer "starter" "Amy"', 'kit givetoplayer "starter" "Bob"', 'kit givetoplayer "drop" "Amy"', "env.time 12"]);
    expect(await outbox()).toEqual(["automation.drop"]);
  });

  it("skips when too few players are online, unless forced", async () => {
    const a = await au.saveAutomation(S, { name: "Drop", trigger: "manual", minPlayers: 3, steps: [{ kind: "command", text: "x" }] });
    expect(await au.runAutomation(a.id, deps)).toBe(false);
    expect(await au.runAutomation(a.id, deps, { force: true })).toBe(true);
  });

  it("finds due automations: schedule, interval and after a wipe", async () => {
    await au.saveAutomation(S, { name: "Sched", trigger: "schedule", times: ["18:00"], steps: [{ kind: "command", text: "a" }] });
    const iv = await au.saveAutomation(S, { name: "Every", trigger: "interval", everyMinutes: 30, steps: [{ kind: "command", text: "b" }] });
    const wipe = await au.saveAutomation(S, { name: "Wipe", trigger: "wipe", wipeDelayMin: 5, steps: [{ kind: "command", text: "c" }] });
    later(60);
    const names = async () => (await au.dueAutomations(S, clock)).map((a) => a.name).sort();
    expect(await names()).toEqual(["Every", "Sched"]);
    await au.runAutomation(iv.id, deps);
    expect(await names()).toEqual(["Sched"]);
    // The first save seen is not a wipe; the next one is.
    await prisma.serverWipe.create({ data: { serverId: S, saveCreated: "a", detectedAt: new Date(clock.getTime() - 86400_000), announcedAt: clock } });
    await prisma.serverWipe.create({ data: { serverId: S, saveCreated: "b", detectedAt: clock } });
    expect(await names()).not.toContain("Wipe");
    later(301);
    expect(await names()).toContain("Wipe");
    await au.runAutomation(wipe.id, deps);
    expect(await names()).not.toContain("Wipe");
  });

  it("won't run the same automation twice at once", async () => {
    const a = await au.saveAutomation(S, { name: "Slow", trigger: "manual", steps: [{ kind: "wait", seconds: 10 }] });
    let release: () => void = () => undefined;
    const slow = { ...deps, sleep: () => new Promise<void>((r) => (release = r)) };
    const first = au.runAutomation(a.id, slow);
    await new Promise((r) => setTimeout(r, 50));
    expect(await au.runAutomation(a.id, deps)).toBe(false);
    release();
    expect(await first).toBe(true);
  });

  it("checks what it saves", async () => {
    await expect(au.saveAutomation(S, { name: "X", trigger: "manual", steps: [] })).rejects.toThrow(/step/);
    await expect(au.saveAutomation(S, { name: "X", trigger: "schedule", steps: [{ kind: "command", text: "a" }] })).rejects.toThrow(/time/);
    await expect(au.saveAutomation(S, { name: "X", trigger: "manual", steps: [{ kind: "wait", seconds: 3600 }, { kind: "wait", seconds: 3600 }, { kind: "wait", seconds: 3600 }, { kind: "wait", seconds: 60 }] })).rejects.toThrow(/3 hours/);
  });

  it("skips the night when enough players vote", async () => {
    await au.saveSkipNight(S, { enabled: true, emote: YES, percent: 50, minVotes: 2, windowSec: 60, command: "env.time 8", cooldownMin: 20 });
    await online("Amy", "Bob", "Cid", "Dan", "Eve", "Fay");
    expect(await vote("Amy")).toBe(true);
    expect(await vote("Amy")).toBe(true); // same player twice counts once
    await vote("Bob");
    expect(sent).toEqual([]);
    await vote("Cid");
    expect(sent).toEqual(["env.time 8"]);
    expect(await outbox()).toContain("automation.skipped");
    await vote("Dan");
    expect((await outbox()).at(-1)).toBe("automation.skipCooldown");
    // Votes expire with the window.
    later(25 * 60);
    await vote("Amy");
    later(61);
    await vote("Bob");
    expect(sent).toHaveLength(1);
    expect(await au.skipNightVote(S, { channel: "LOCAL", player: "Amy", emote: "d11_quick_chat_responses_slot_1" }, deps)).toBe(false);
  });

  it("runs a manual automation when Run now is pressed, even below its player minimum", async () => {
    const a = await au.saveAutomation(S, { name: "Hand", trigger: "manual", minPlayers: 5, steps: [{ kind: "command", text: "hello" }] });
    expect(await au.dueAutomations(S, clock)).toEqual([]);
    await au.requestAutomationRun(S, a.id);
    expect((await au.dueAutomations(S, clock)).map((x) => x.id)).toEqual([a.id]);
    await au.runAutomation(a.id, deps);
    expect(sent).toEqual(["hello"]);
    expect(await au.dueAutomations(S, clock)).toEqual([]);
  });
});
