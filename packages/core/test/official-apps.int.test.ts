/** Official apps: Wipe Alerts (followed public events, Discord messages) and the widgets' data. Skipped without TEST_DATABASE_URL. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.WEB_URL = "https://beta.koba.games";
const run = url ? describe : describe.skip;

run("official apps", async () => {
  const { prisma } = await import("../src/db");
  const d = await import("../src/developer");
  const w = await import("../src/wipes");
  const e = await import("../src/embeds");
  const dev = "dev-official";
  const guildId = "880091";
  let serverId = "";

  beforeEach(async () => {
    await prisma.devApp.deleteMany({ where: { ownerId: dev } });
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Wipe Alerts test" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "KOBA EU 2x", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x", lastSyncAt: new Date() } })).id;
  });

  it("only follows real KOBA servers", async () => {
    const app = await d.createApp(dev, { name: "Wipes" });
    await expect(d.createWebhook(dev, app.id, { url: "https://hooks.example.com/w", events: ["server.wipe"], follow: "not-a-number" })).rejects.toThrow(/Discord server ids/);
    await expect(d.createWebhook(dev, app.id, { url: "https://hooks.example.com/w", events: ["server.wipe"], follow: "999999999" })).rejects.toThrow(/999999999/);
    const { hook } = await d.createWebhook(dev, app.id, { url: "https://hooks.example.com/w", events: ["server.wipe"], follow: `${guildId}, ${guildId}` });
    expect(hook.guildIds).toEqual([guildId]);
  });

  it("sends wipes to followers without approval, but never private events", async () => {
    const app = await d.createApp(dev, { name: "Wipes" });
    const { hook } = await d.createWebhook(dev, app.id, { url: "https://discord.com/api/webhooks/123/abc-DEF", events: ["server.wipe", "kill"], follow: [guildId] });
    expect(await d.emitEvent(guildId, "kill", { killer: "a" })).toBe(0);

    await w.recordWipe(serverId, "12/01/2026 06:00:00");
    await w.recordWipe(serverId, "12/08/2026 18:00:00");
    await w.fillWipe(serverId, { seed: 11505, worldSize: 4500, spawned: [{ id: "launch_site_1", label: "Launch Site" }, { id: "oilrig_1", label: "Oil Rig" }] });
    expect(await w.announceDueWipes()).toBe(1);
    const row = await prisma.webhookDelivery.findFirstOrThrow({ where: { webhookId: hook.id } });
    expect(row.event).toBe("server.wipe");
    expect(row.payload).toMatchObject({ type: "server.wipe", guildId, data: { serverId, serverName: "KOBA EU 2x", seed: 11505, size: 4500, wipedAt: "2026-12-08T18:00:00.000Z" } });

    const sent: { url: string; body: string }[] = [];
    const fetcher = (async (u: string, init: RequestInit) => {
      sent.push({ url: u, body: String(init.body) });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    expect(await d.deliverWebhooks({ fetcher })).toBe(1);
    const body = JSON.parse(sent[0]!.body);
    expect(body.username).toBe("KOBA");
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0].title).toBe("KOBA EU 2x just wiped");
    expect(body.embeds[0].description).toContain("Launch Site");
    expect(body.embeds[0].image.url).toMatch(/^https:\/\/beta\.koba\.games\/api\/maps\/wipe\//);
    expect(body.embeds[0].fields).toEqual([{ name: "Seed", value: "11505", inline: true }, { name: "Size", value: "4500", inline: true }]);
  });

  it("serves the widgets' data", async () => {
    const view = await e.serverMapView(serverId);
    expect(view).toMatchObject({ name: "KOBA EU 2x", kind: "none", image: null });
    await w.recordWipe(serverId, "12/01/2026 06:00:00");
    await prisma.gameServer.update({ where: { id: serverId }, data: { seed: 11505, worldSize: 4500 } });
    await w.fillWipe(serverId, { seed: 11505, worldSize: 4500, spawned: [] });
    // The baseline wipe has no seed row; add a real one.
    await w.recordWipe(serverId, "12/08/2026 18:00:00");
    await prisma.gameServer.update({ where: { id: serverId }, data: { seed: 11505, worldSize: 4500 } });
    await w.fillWipe(serverId, { seed: 11505, worldSize: 4500, spawned: [] });
    const drawn = await e.serverMapView(serverId);
    expect(drawn?.kind).toBe("drawn");
    expect(drawn?.image).toMatch(/^\/api\/maps\/wipe\//);
    expect(await e.serverMapView("nope")).toBeNull();
    expect((await e.followableServers()).some((g) => g.guildId === guildId)).toBe(true);
    const wipes = await e.serverWipes(guildId);
    expect(wipes.current[0]).toMatchObject({ name: "KOBA EU 2x", seed: 11505, size: 4500 });

    await prisma.rankScore.upsert({ where: { entityType_entityId: { entityType: "server", entityId: guildId } }, create: { entityType: "server", entityId: guildId, score: 99.6 }, update: { score: 99.6, held: false } });
    const servers = await e.publicRankings("servers", 100);
    expect(servers.find((r) => r.name === "Wipe Alerts test")).toMatchObject({ score: 100, sub: "1 game server" });
    expect(e.cleanBoardType("bogus")).toBe("players");
  });
});
