/** Wipe sync in the database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.WEB_URL = "https://beta.koba.games";
const run = url ? describe : describe.skip;

const info = (save: string) => `[Server] {"Hostname":"KOBA test","MaxPlayers":50,"Players":3,"Queued":0,"Joining":0,"EntityCount":1200,"Framerate":60,"Memory":2048,"SaveCreatedTime":"${save}"}`;

run("wipe sync", async () => {
  const { prisma } = await import("../src/db");
  const w = await import("../src/wipes");
  const { recordServerInfo } = await import("../src/server-metrics");
  const { refreshMonuments } = await import("../src/live-events");
  const { saveMessage } = await import("../src/messages");
  const { MESSAGE_EVENTS } = await import("../src/message-catalog");
  const guildId = "880078";
  let serverId = "";

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.messageOutbox.deleteMany({ where: { guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Wipe test" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "KOBA Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x" } })).id;
  });

  it("treats the first save as a starting point, then records each new one once", async () => {
    await recordServerInfo(serverId, info("12/01/2026 06:00:00"));
    let rows = await prisma.serverWipe.findMany({ where: { serverId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.announcedAt).not.toBeNull();
    await recordServerInfo(serverId, info("12/01/2026 06:00:00"));
    expect(await prisma.serverWipe.count({ where: { serverId } })).toBe(1);
    expect((await prisma.gameServer.findUnique({ where: { id: serverId } }))!.lastSyncAt).not.toBeNull();

    await prisma.gameServer.update({ where: { id: serverId }, data: { monumentsAt: new Date(), seed: 1, spawned: [{ id: "airfield_1", label: "Airfield" }] } });
    await recordServerInfo(serverId, info("12/08/2026 06:44:17"));
    rows = await prisma.serverWipe.findMany({ where: { serverId }, orderBy: { detectedAt: "asc" } });
    expect(rows).toHaveLength(2);
    expect(rows[1]!.announcedAt).toBeNull();
    const s = await prisma.gameServer.findUnique({ where: { id: serverId } });
    expect(s!.monumentsAt).toBeNull();
    expect(s!.spawned).toBeNull();
    expect(s!.seed).toBeNull();
  });

  it("fills the wipe from the monument check and posts it once with the map picture", async () => {
    const ev = MESSAGE_EVENTS.find((e) => e.key === "wipe.detected")!;
    expect(await saveMessage(guildId, "wipe.detected", { ingameEnabled: false, ingameTemplate: ev.ingame, discordEnabled: true, channelId: "123456789012345678", embed: ev.embed })).toBeNull();
    await w.recordWipe(serverId, "12/01/2026 06:00:00");
    await w.recordWipe(serverId, "12/08/2026 06:44:17");
    // Not ready yet: no monuments and the wait hasn't run out.
    expect(await w.announceDueWipes()).toBe(0);

    const replies: Record<string, string> = {
      "world.monuments": "",
      "zones.listmonumentkillzones": "Name [launch_site_1] Enabled [True]\nName [lighthouse] Enabled [True]\nName [lighthouse_2] Enabled [True]",
      "server.seed": 'server.seed: "11505"',
      "server.worldsize": 'server.worldsize: "4500"',
    };
    await refreshMonuments(serverId, async (cmd) => replies[cmd] ?? "");
    const wipe = await prisma.serverWipe.findFirst({ where: { serverId, announcedAt: null } });
    expect(wipe).toMatchObject({ seed: 11505, worldSize: 4500 });

    expect(await w.announceDueWipes()).toBe(1);
    expect(await w.announceDueWipes()).toBe(0);
    const out = await prisma.messageOutbox.findMany({ where: { guildId, key: "wipe.detected" } });
    expect(out).toHaveLength(1);
    const embed = out[0]!.embed as { title: string; image: string; fields: { name: string; value: string }[] };
    expect(embed.title).toBe("KOBA Main has wiped");
    expect(embed.image).toBe(`https://beta.koba.games/api/maps/wipe/${wipe!.id}`);
    expect(embed.fields[0]).toMatchObject({ name: "Monuments (3)", value: "Launch Site, Lighthouse ×2" });

    const [view] = await w.wipeViews([serverId], new Date("2026-12-08T09:44:17Z"));
    expect(view).toMatchObject({ seed: 11505, size: 4500, wiped: "3h ago", monuments: ["Launch Site", "Lighthouse ×2"] });
  });

  it("posts after 30 minutes without monuments, and never posts a wipe found far too late", async () => {
    await w.recordWipe(serverId, "a");
    const now = new Date();
    await w.recordWipe(serverId, "b", new Date(now.getTime() - 31 * 60_000));
    await w.recordWipe(serverId, "c", new Date(now.getTime() - 13 * 3600_000));
    const ev = MESSAGE_EVENTS.find((e) => e.key === "wipe.detected")!;
    await saveMessage(guildId, "wipe.detected", { ingameEnabled: false, ingameTemplate: ev.ingame, discordEnabled: true, channelId: "123456789012345678", embed: ev.embed });
    expect(await w.announceDueWipes(now)).toBe(1);
    const out = await prisma.messageOutbox.findFirst({ where: { guildId, key: "wipe.detected" } });
    expect((out!.embed as { image: string | null }).image).toBeNull();
    expect(await prisma.serverWipe.count({ where: { serverId, announcedAt: null } })).toBe(0);
  });
});
