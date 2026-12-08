/** Developer portal: apps, keys, grants, webhooks, OAuth and staff. Skipped when TEST_DATABASE_URL is not set. */
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.STAFF_USER_IDS = "staff-1";
const run = url ? describe : describe.skip;

run("developer portal", async () => {
  const { prisma } = await import("../src/db");
  const d = await import("../src/developer");
  const dev = "dev-1";
  const guildId = "880001";

  beforeEach(async () => {
    await prisma.devApp.deleteMany({ where: { ownerId: dev } });
    await prisma.devAudit.deleteMany({ where: { actorId: { in: [dev, "owner-1", "staff-1"] } } });
    await prisma.guild.upsert({ where: { id: guildId }, create: { id: guildId, name: "Dev test" }, update: { plan: "basic", planStatus: "none" } });
  });

  it("makes keys shown once, stored hashed, with scopes, rotate and revoke", async () => {
    const app = await d.createApp(dev, { name: "My Tracker", website: "https://example.com" });
    const { key, row } = await d.createKey(dev, app.id, { name: "prod", scopes: ["maps:read", "nope"] });
    expect(key).toMatch(/^kb_live_/);
    expect(row.scopes).toEqual(["maps:read"]);
    expect(row.hash).toBe(createHash("sha256").update(key).digest("hex"));
    expect(JSON.stringify(row)).not.toContain(key);
    const caller = await d.authenticate(`Bearer ${key}`);
    expect(caller.limit).toBe(60);
    expect(() => d.requireScope(caller, "rankings:read")).toThrow(/rankings:read/);
    const rotated = await d.rotateKey(dev, app.id, row.id);
    await expect(d.authenticate(`Bearer ${key}`)).rejects.toMatchObject({ status: 401 });
    expect((await d.authenticate(`Bearer ${rotated.key}`)).appId).toBe(app.id);
    await expect(d.createApp(dev, { name: "x" })).rejects.toThrow(/name/);
    await expect(d.updateApp(dev, app.id, { name: "A", redirectUris: "http://evil.com/cb" }, [])).rejects.toThrow();
  });

  it("limits requests a minute and lifts the limit for a Pro server", async () => {
    expect(() => {
      for (let i = 0; i < 61; i++) d.rateLimit("t-limit", 60, 1000);
    }).toThrow(/60 requests/);
    expect(d.rateLimit("t-limit", 60, 70_000)["x-ratelimit-remaining"]).toBe("59");
    const app = await d.createApp(dev, { name: "Boosted" });
    await expect(d.updateApp(dev, app.id, { name: "Boosted", boostGuildId: guildId }, [guildId])).rejects.toThrow(/Pro or Max/);
    await prisma.guild.update({ where: { id: guildId }, data: { plan: "max", planStatus: "active" } });
    await d.updateApp(dev, app.id, { name: "Boosted", boostGuildId: guildId }, [guildId]);
    const { key } = await d.createKey(dev, app.id, { name: "k", scopes: ["maps:read"] });
    expect((await d.authenticate(`Bearer ${key}`)).limit).toBe(1200);
    await d.recordUsage(app.id, "/v1/maps/render");
    await d.recordUsage(app.id, "/v1/maps/render", true);
    const u = await d.usageFor(app.id);
    expect(u.total).toBe(1);
    expect(u.byDay.at(-1)).toMatchObject({ count: 1, limited: 1 });
  });

  it("sends signed webhooks only to apps the owner approved, with retries", async () => {
    const app = await d.createApp(dev, { name: "Feed" });
    const { secret, hook } = await d.createWebhook(dev, app.id, { url: "https://hooks.example.com/koba", events: ["kill"] });
    expect(await d.emitEvent(guildId, "kill", { killer: "a", victim: "b" })).toBe(0);
    const grant = await d.requestGrant(dev, app.id, guildId, ["events", "maps:read"]);
    expect(grant.scopes).toEqual(["events"]);
    await d.decideGrant("owner-1", guildId, grant.id, "approved");
    expect(await d.emitEvent(guildId, "kill", { killer: "a", victim: "b" })).toBe(1);
    const got: { body: string; sig: string }[] = [];
    let fail = true;
    const fetcher = (async (_u: string, init: RequestInit) => {
      got.push({ body: String(init.body), sig: (init.headers as Record<string, string>)["koba-signature"]! });
      return new Response("", { status: fail ? 500 : 200 });
    }) as typeof fetch;
    expect(await d.deliverWebhooks({ fetcher })).toBe(0);
    let row = await prisma.webhookDelivery.findFirstOrThrow({ where: { webhookId: hook.id } });
    expect(row).toMatchObject({ status: "pending", attempts: 1, lastCode: 500 });
    fail = false;
    expect(await d.deliverWebhooks({ fetcher, now: new Date(Date.now() + 60_000) })).toBe(1);
    row = await prisma.webhookDelivery.findFirstOrThrow({ where: { webhookId: hook.id } });
    expect(row.status).toBe("ok");
    expect(d.verifyWebhook(secret, got[1]!.body, got[1]!.sig)).toBe(true);
    expect(d.verifyWebhook(secret, got[1]!.body + "x", got[1]!.sig)).toBe(false);
    expect(JSON.parse(got[1]!.body)).toMatchObject({ type: "kill", guildId, data: { killer: "a" } });
    const audit = await prisma.auditLog.findFirst({ where: { guildId, action: "developer.app_approved" }, orderBy: { createdAt: "desc" } });
    expect(audit?.target).toBe(app.id);
  });

  it("keeps webhooks off private addresses", async () => {
    expect(d.isPrivateAddress("10.1.2.3")).toBe(true);
    expect(d.isPrivateAddress("169.254.169.254")).toBe(true);
    expect(d.isPrivateAddress("::ffff:127.0.0.1")).toBe(true);
    expect(d.isPrivateAddress("8.8.8.8")).toBe(false);
    await expect(d.assertPublicUrl("https://x.test/", async () => [{ address: "192.168.1.5" }])).rejects.toThrow(/private/);
    await expect(d.assertPublicUrl("https://x.test/", async () => [{ address: "93.184.216.34" }])).resolves.toBeUndefined();
  });

  it("runs Login with KOBA with PKCE, single-use codes", async () => {
    const app = await d.createApp(dev, { name: "Clan Site" });
    await d.updateApp(dev, app.id, { name: "Clan Site", redirectUris: "https://clan.example.com/cb" }, []);
    const verifier = "v".repeat(50);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const q = new URLSearchParams({ client_id: app.id, redirect_uri: "https://clan.example.com/cb", response_type: "code", code_challenge: challenge, code_challenge_method: "S256", scope: "identify rank" });
    const a = await d.checkAuthorize(q);
    expect(a.scopes).toEqual(["identify", "rank"]);
    await expect(d.checkAuthorize(new URLSearchParams({ ...Object.fromEntries(q), redirect_uri: "https://evil.example.com/" }))).rejects.toThrow(/redirect/);
    const code = await d.issueCode({ appId: app.id, user: { id: "u1", username: "Kova", avatar: null }, scopes: a.scopes, redirectUri: a.redirectUri, challenge });
    const form = new URLSearchParams({ grant_type: "authorization_code", code, client_id: app.id, redirect_uri: a.redirectUri, code_verifier: verifier });
    const t = await d.exchangeCode(form);
    expect(t.token_type).toBe("Bearer");
    await expect(d.exchangeCode(form)).rejects.toMatchObject({ code: "invalid_grant" });
    const caller = await d.authenticate(`Bearer ${t.access_token}`);
    expect(caller.user).toEqual({ id: "u1", username: "Kova", avatar: null });
  });

  it("lets staff suspend an app, which stops its keys and is audited", async () => {
    const app = await d.createApp(dev, { name: "Spammy" });
    const { key } = await d.createKey(dev, app.id, { name: "k", scopes: ["maps:read"], sandbox: true });
    expect(key).toMatch(/^kb_test_/);
    await expect(d.setAppSuspended(dev, app.id, true, "spam")).rejects.toThrow(/staff/);
    await d.setAppSuspended("staff-1", app.id, true, "Scraping too hard");
    await expect(d.authenticate(`Bearer ${key}`)).rejects.toMatchObject({ status: 403 });
    await expect(d.createKey(dev, app.id, { name: "k2", scopes: ["maps:read"] })).rejects.toThrow(/suspended/);
    expect(await prisma.devAudit.count({ where: { appId: app.id, action: "staff.suspend" } })).toBe(1);
    await d.setAppSuspended("staff-1", app.id, false);
    expect((await d.authenticate(`Bearer ${key}`)).sandbox).toBe(true);
  });
});
