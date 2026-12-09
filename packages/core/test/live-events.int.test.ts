/** Live events in the database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
const run = url ? describe : describe.skip;

run("live events", async () => {
  const { prisma } = await import("../src/db");
  const le = await import("../src/live-events");
  const guildId = "880077";
  let serverId = "";

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Events test" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x", mapWorldSize: 3500 } })).id;
  });

  it("records a native event once while it is live, and ends it", async () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(await le.recordNativeEvent(serverId, "cargo", null, now)).not.toBeNull();
    expect(await le.recordNativeEvent(serverId, "cargo", null, new Date(now.getTime() + 60_000))).toBeNull();
    const rig = await le.recordNativeEvent(serverId, "oilrig_small", { x: 0, z: 0 }, now);
    expect(rig?.x).toBe(0);
    let live = await le.liveEvents(serverId, new Date(now.getTime() + 120_000));
    expect(live.map((e) => e.type).sort()).toEqual(["cargo", "oilrig_small"]);
    expect(live.find((e) => e.type === "oilrig_small")?.grid).toBe("L11");
    await le.endNativeEvent(serverId, "oilrig_small", new Date(now.getTime() + 180_000));
    live = await le.liveEvents(serverId, new Date(now.getTime() + 240_000));
    expect(live.map((e) => e.type)).toEqual(["cargo"]);
    // After an hour the cargo event times out on its own.
    expect(await le.liveEvents(serverId, new Date(now.getTime() + 2 * 3600_000))).toEqual([]);
  });

  it("announces a custom event when it starts, once", async () => {
    const now = new Date();
    const input = le.cleanCustomEvent({ title: "Koth", x: 10, z: 10, startsAt: new Date(now.getTime() + 60_000).toISOString(), minutes: 30, announce: "on" }, 3500, now);
    const e = await le.createCustomEvent(guildId, serverId, input, "owner-1");
    expect((await le.liveEvents(serverId, now))[0]).toMatchObject({ id: e.id, live: false, source: "custom" });
    await le.announceDueEvents(now);
    expect((await prisma.serverEvent.findUnique({ where: { id: e.id } }))?.announcedAt).toBeNull();
    const later = new Date(now.getTime() + 120_000);
    await le.announceDueEvents(later);
    await le.announceDueEvents(later);
    expect((await prisma.serverEvent.findUnique({ where: { id: e.id } }))?.announcedAt).not.toBeNull();
    await expect(le.createCustomEvent("other", serverId, input, "x")).rejects.toThrow(/not found/);
    await le.deleteCustomEvent(guildId, e.id);
    expect(await le.liveEvents(serverId, later)).toEqual([]);
  });

  it("saves monuments from the console", async () => {
    const n = await le.refreshMonuments(serverId, async (cmd) =>
      cmd === "world.monuments" ? "launch_site_1 (100, 0, 200)\nairfield_1 (-300, 0, 50)" : "Name [launch_site_1] Enabled [True]\nName [oilrig_1] Enabled [True]",
    );
    expect(n).toEqual({ positions: 2, spawned: 2 });
    const s = await prisma.gameServer.findUnique({ where: { id: serverId } });
    expect(le.storedMonuments(s?.monuments).map((m) => m.label)).toEqual(["Launch Site", "Airfield"]);
    expect(le.storedSpawned(s?.spawned).map((m) => m.label)).toEqual(["Launch Site", "Large Oil Rig"]);
    expect(await le.refreshMonuments(serverId, async () => "Unknown command")).toEqual({ positions: 0, spawned: 0 });
  });
});
