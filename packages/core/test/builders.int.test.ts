/** Node builds and spawn groups. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("builders", async () => {
  const { prisma } = await import("../src/db");
  const b = await import("../src/builders");
  const G = "g-builders";
  let S = "";
  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Builders" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x" } })).id;
  });

  it("spawns a build a batch per tick, then respawns a share", async () => {
    const build = await b.createNodeBuild(S, { shape: "pyramid", size: 3, kinds: ["metal"], origin: { x: 0, y: 0, z: 0 }, respawnHours: 2, respawnPercent: 50 }, "u1");
    const sent: string[] = [];
    const send = async (c: string) => void sent.push(c);
    let n = 0;
    while ((n = await b.builderTick(S, send, new Date(1_000_000))) > 0);
    expect(sent.length).toBe(35);
    expect(sent[0]).toMatch(/^spawn metal-ore /);
    expect((await prisma.nodeBuild.findUnique({ where: { id: build.id } }))!.status).toBe("idle");
    expect(await b.queueNodeRespawns(new Date(1_000_000 + 3600_000))).toBe(0);
    expect(await b.queueNodeRespawns(new Date(1_000_000 + 3 * 3600_000), () => 0.2)).toBe(1);
    sent.length = 0;
    while ((n = await b.builderTick(S, send)) > 0);
    expect(sent.length).toBe(35);
  });

  it("stop halts a build", async () => {
    const build = await b.createNodeBuild(S, { shape: "pyramid", size: 5, kinds: ["stone"], origin: { x: 0, y: 0, z: 0 } }, null);
    await b.builderTick(S, async () => undefined);
    await b.stopNodeBuild(S, build.id);
    expect(await b.builderTick(S, async () => undefined)).toBe(0);
  });

  it("spawns groups on their timer or on demand", async () => {
    const g = await b.saveSpawnGroup(S, { name: "Loot", scheduled: true, intervalMin: 30, broadcast: "Loot is up" });
    await b.addGroupEntry(S, g.id, "crate_elite", { x: 1, y: 2, z: 3 });
    const t0 = new Date(5_000_000);
    expect((await b.dueSpawnGroups(t0)).length).toBe(1);
    expect((await b.dueSpawnGroups(new Date(t0.getTime() + 60_000))).length).toBe(0);
    await prisma.spawnGroup.update({ where: { id: g.id }, data: { spawnNow: true } });
    expect((await b.dueSpawnGroups(new Date(t0.getTime() + 120_000))).length).toBe(1);
    expect((await b.dueSpawnGroups(new Date(t0.getTime() + 33 * 60_000))).length).toBe(1);
  });
});
