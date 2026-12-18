/** Server controls queue, bot sending and re-apply. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("server controls", async () => {
  const { prisma } = await import("../src/db");
  const sc = await import("../src/server-controls");
  const G = "g-controls";
  let S = "";
  let sent: string[] = [];
  const deps = {
    send: async (_s: string, c: string) => {
      sent.push(c);
      if (c === "boom") throw new Error("no answer from 10.0.0.1");
      return c === "global.serverinfo" ? "Hostname: test 1.2.3.4:28015" : "";
    },
    sleep: async () => undefined,
  };

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Controls" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x" } })).id;
    sent = [];
  });

  it("saves, applies, sends and remembers what was sent", async () => {
    await sc.saveServerControls(S, { settings: { "server.d11gatherscale": 2 }, bans: [{ item: "rifle.ak", options: ["NoCrafting"] }] });
    await sc.applyServerControls(S, "u1");
    expect(await sc.serverControlsTick(deps)).toBe(1);
    expect(sent).toEqual(["server.d11gatherscale 2", 'banitem "rifle.ak" "NoCrafting"']);
    const [r] = await sc.recentControlRuns(S);
    expect(r!.status).toBe("done");

    // Removing the ban unbans it on the next apply.
    await sc.saveServerControls(S, { bans: [] });
    await sc.applyServerControls(S, "u1");
    sent = [];
    await sc.serverControlsTick(deps);
    expect(sent).toEqual(["server.d11gatherscale 2", 'unbanitem "rifle.ak"']);
  });

  it("refuses unknown items", async () => {
    await expect(sc.saveServerControls(S, { bans: [{ item: "not.an.item", options: ["All"] }] })).rejects.toThrow(/isn't an item/);
  });

  it("quick actions keep the reply with IPs masked", async () => {
    await sc.runQuickAction(S, "serverinfo", "u1");
    await sc.serverControlsTick(deps);
    const [r] = await sc.recentControlRuns(S);
    expect((r!.results as { reply: string }[])[0]!.reply).toBe("Hostname: test •.•.•.•");
  });

  it("re-applies after a wipe and on the timer", async () => {
    await sc.saveServerControls(S, { settings: { "decay.upkeep": 0 }, reapplyAfterWipe: true, reapplyEveryHours: 0 });
    await sc.applyServerControls(S);
    await sc.serverControlsTick(deps);
    const t0 = new Date(Date.now() + 60_000);
    await prisma.serverWipe.create({ data: { serverId: S, saveCreated: "a", detectedAt: new Date(t0.getTime() - 86400_000) } });
    await prisma.serverWipe.create({ data: { serverId: S, saveCreated: "b", detectedAt: t0 } });
    expect(await sc.queueDueReapplies(new Date(t0.getTime() + 60_000))).toEqual([]); // too soon after the wipe
    expect(await sc.queueDueReapplies(new Date(t0.getTime() + 6 * 60_000))).toEqual([S]);
    await sc.serverControlsTick(deps);
    expect(await sc.queueDueReapplies(new Date(t0.getTime() + 7 * 60_000))).toEqual([]); // once per wipe

    await sc.saveServerControls(S, { reapplyAfterWipe: false, reapplyEveryHours: 6 });
    expect(await sc.queueDueReapplies(new Date(Date.now() + 7 * 3600_000))).toEqual([S]);
  });
});
