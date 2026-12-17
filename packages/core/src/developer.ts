import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";
import { UserError } from "./errors";
import { effectivePlan, hasPaidPlan } from "./map-mark";
import { API_SCOPES, OAUTH_SCOPES, OWNER_SCOPES, RATE_LIMITS, WEBHOOK_EVENTS, type ApiScope, type WebhookEvent } from "./developer-catalog";

/*
 * developer.koba.games: apps, API keys, owner grants, webhooks, "Login with KOBA", usage and staff controls.
 * Secrets (API keys, client secrets, tokens) are stored as sha256 only and shown once.
 * Webhook signing secrets must be readable to sign, so they're encrypted with ENCRYPTION_KEY instead.
 */

export const MAX_APPS_PER_DEV = 10;
export const MAX_KEYS_PER_APP = 10;
export const MAX_WEBHOOKS_PER_APP = 5;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const token = (prefix: string, bytes = 24) => `${prefix}${randomBytes(bytes).toString("base64url")}`;

export async function devAudit(actorId: string, action: string, appId: string | null, details?: Prisma.InputJsonValue) {
  await prisma.devAudit.create({ data: { actorId, action, appId, details } });
}

// ---------------------------------------------------------------- apps

function cleanName(raw: unknown) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (name.length < 2) throw new UserError("name", "Give your app a name (2 to 40 characters).");
  return name;
}

function cleanUrl(raw: unknown, what: string): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new UserError("url", `${what} must be a full web address.`);
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new UserError("url", `${what} must start with https://`);
  if (u.username || u.password) throw new UserError("url", `${what} can't hold a username or password.`);
  return u.toString().slice(0, 300);
}

export function cleanRedirects(raw: unknown): string[] {
  const list = String(raw ?? "").split(/[\s,]+/).filter(Boolean).slice(0, 10);
  return [...new Set(list.map((r) => cleanUrl(r, "A redirect URL")!))];
}

export async function createApp(ownerId: string, input: { name: unknown; description?: unknown; website?: unknown }) {
  const count = await prisma.devApp.count({ where: { ownerId } });
  if (count >= MAX_APPS_PER_DEV) throw new UserError("limit", `You can have up to ${MAX_APPS_PER_DEV} apps.`);
  const app = await prisma.devApp.create({
    data: { ownerId, name: cleanName(input.name), description: String(input.description ?? "").trim().slice(0, 300), website: cleanUrl(input.website, "Website") },
  });
  await devAudit(ownerId, "app.create", app.id, { name: app.name });
  return app;
}

/** The app if this developer owns it. Suspended apps can be read but not changed. */
export async function ownedApp(ownerId: string, appId: string, opts: { forChange?: boolean } = {}) {
  const app = await prisma.devApp.findFirst({ where: { id: appId, ownerId } });
  if (!app) throw new UserError("not_found", "That app doesn't exist.");
  if (opts.forChange && app.status === "suspended") throw new UserError("suspended", "This app is suspended by KOBA staff. Contact support to appeal.");
  return app;
}

export async function updateApp(ownerId: string, appId: string, input: { name: unknown; description?: unknown; website?: unknown; redirectUris?: unknown; boostGuildId?: unknown }, managedGuildIds: string[]) {
  await ownedApp(ownerId, appId, { forChange: true });
  let boostGuildId: string | null = String(input.boostGuildId ?? "") || null;
  if (boostGuildId) {
    const g = await prisma.guild.findUnique({ where: { id: boostGuildId } });
    if (!g || !managedGuildIds.includes(boostGuildId) || !hasPaidPlan(g)) throw new UserError("boost", "Pick a Pro or Max server you manage.");
  }
  const app = await prisma.devApp.update({
    where: { id: appId },
    data: { name: cleanName(input.name), description: String(input.description ?? "").trim().slice(0, 300), website: cleanUrl(input.website, "Website"), redirectUris: cleanRedirects(input.redirectUris), boostGuildId },
  });
  await devAudit(ownerId, "app.update", appId);
  return app;
}

export async function deleteApp(ownerId: string, appId: string) {
  await ownedApp(ownerId, appId);
  await prisma.devApp.delete({ where: { id: appId } });
  await devAudit(ownerId, "app.delete", appId);
}

/** A new OAuth client secret. Returned once. */
export async function rotateClientSecret(ownerId: string, appId: string) {
  await ownedApp(ownerId, appId, { forChange: true });
  const secret = token("kbs_", 32);
  await prisma.devApp.update({ where: { id: appId }, data: { clientSecretHash: sha(secret) } });
  await devAudit(ownerId, "app.secret_rotate", appId);
  return secret;
}

// ---------------------------------------------------------------- API keys

export function cleanScopes(raw: unknown): ApiScope[] {
  const want = (Array.isArray(raw) ? raw : [raw]).map(String);
  const ok = API_SCOPES.map((s) => s.id).filter((s) => want.includes(s));
  if (!ok.length) throw new UserError("scopes", "Pick at least one scope.");
  return ok;
}

/** Makes a key and returns it in full once: kb_live_… or kb_test_… for sandbox keys. */
export async function createKey(ownerId: string, appId: string, input: { name: unknown; scopes: unknown; sandbox?: boolean }) {
  await ownedApp(ownerId, appId, { forChange: true });
  const live = await prisma.apiKey.count({ where: { appId, revokedAt: null } });
  if (live >= MAX_KEYS_PER_APP) throw new UserError("limit", `An app can have up to ${MAX_KEYS_PER_APP} keys. Revoke one first.`);
  const key = token(input.sandbox ? "kb_test_" : "kb_live_");
  const row = await prisma.apiKey.create({
    data: { appId, name: String(input.name ?? "").trim().slice(0, 40) || "Key", prefix: key.slice(0, 16), hash: sha(key), scopes: cleanScopes(input.scopes), sandbox: !!input.sandbox },
  });
  await devAudit(ownerId, "key.create", appId, { keyId: row.id, scopes: row.scopes, sandbox: row.sandbox });
  return { key, row };
}

export async function revokeKey(ownerId: string, appId: string, keyId: string) {
  await ownedApp(ownerId, appId);
  const r = await prisma.apiKey.updateMany({ where: { id: keyId, appId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (r.count) await devAudit(ownerId, "key.revoke", appId, { keyId });
}

/** Revokes a key and makes a new one with the same name and scopes. */
export async function rotateKey(ownerId: string, appId: string, keyId: string) {
  const old = await prisma.apiKey.findFirst({ where: { id: keyId, appId, revokedAt: null } });
  if (!old) throw new UserError("not_found", "That key doesn't exist or is already revoked.");
  await revokeKey(ownerId, appId, keyId);
  return createKey(ownerId, appId, { name: old.name, scopes: old.scopes, sandbox: old.sandbox });
}

// ---------------------------------------------------------------- request checks

export type ApiCaller = {
  appId: string;
  keyId: string | null;
  sandbox: boolean;
  scopes: string[];
  limit: number;
  /** Set for "Login with KOBA" tokens. */
  user?: { id: string; username: string; avatar: string | null };
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function appLimit(app: { boostGuildId: string | null }) {
  if (!app.boostGuildId) return RATE_LIMITS.free;
  const g = await prisma.guild.findUnique({ where: { id: app.boostGuildId }, select: { id: true, plan: true, planStatus: true, planLifetime: true } });
  if (!g || !hasPaidPlan(g)) return RATE_LIMITS.free;
  return effectivePlan(g) === "max" ? RATE_LIMITS.max : RATE_LIMITS.pro;
}

/** Checks a Bearer key or token. Throws ApiError with the status to send. */
export async function authenticate(authHeader: string | null): Promise<ApiCaller> {
  const m = /^Bearer\s+(\S+)$/i.exec(authHeader ?? "");
  if (!m) throw new ApiError(401, "no_key", "Send your API key as: Authorization: Bearer kb_live_…");
  const raw = m[1]!;
  if (raw.startsWith("kbo_")) {
    const t = await prisma.oAuthToken.findUnique({ where: { hash: sha(raw) }, include: { app: true } });
    if (!t || t.revokedAt || t.expiresAt < new Date()) throw new ApiError(401, "bad_token", "That access token is expired or revoked.");
    if (t.app.status !== "active") throw new ApiError(403, "app_suspended", "This app is suspended.");
    // A signed-in player may also read KOBA's public data (maps, rankings…) through the app they signed in with.
    return { appId: t.appId, keyId: null, sandbox: false, scopes: [...new Set([...t.scopes, ...PUBLIC_READ_SCOPES])], limit: await appLimit(t.app), user: { id: t.userId, username: t.username, avatar: t.avatar } };
  }
  const key = await prisma.apiKey.findUnique({ where: { hash: sha(raw) }, include: { app: true } });
  if (!key || key.revokedAt) throw new ApiError(401, "bad_key", "That API key is wrong or was revoked.");
  if (key.app.status !== "active") throw new ApiError(403, "app_suspended", "This app is suspended by KOBA staff.");
  // lastUsedAt at most once a minute, so busy keys don't write on every call.
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  return { appId: key.appId, keyId: key.id, sandbox: key.sandbox, scopes: key.scopes, limit: await appLimit(key.app) };
}

export function requireScope(caller: ApiCaller, scope: string) {
  if (!caller.scopes.includes(scope)) throw new ApiError(403, "scope", `This key needs the ${scope} scope.`);
}

// One process serves the API, so a per-minute window in memory is enough.
const windows = new Map<string, { n: number; reset: number }>();

/** Counts a call. Returns the headers to send; throws 429 when the app is over its limit. */
export function rateLimit(id: string, limit: number, now = Date.now()) {
  let w = windows.get(id);
  if (!w || w.reset <= now) {
    w = { n: 0, reset: now + 60_000 };
    windows.set(id, w);
    if (windows.size > 20_000) for (const [k, v] of windows) if (v.reset <= now) windows.delete(k);
  }
  w.n++;
  const headers = { "x-ratelimit-limit": String(limit), "x-ratelimit-remaining": String(Math.max(0, limit - w.n)), "x-ratelimit-reset": String(Math.ceil(w.reset / 1000)) };
  if (w.n > limit) throw new ApiError(429, "rate_limited", `Over ${limit} requests a minute. Try again shortly.`, { ...headers, "retry-after": String(Math.ceil((w.reset - now) / 1000)) });
  return headers;
}

/** Adds one call to the usage dashboard. Never throws: usage must not break the API. */
export async function recordUsage(appId: string, route: string, limited = false, now = new Date()) {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  await prisma.apiUsage
    .upsert({
      where: { appId_day_route: { appId, day, route } },
      create: { appId, day, route, count: limited ? 0 : 1, limited: limited ? 1 : 0 },
      update: limited ? { limited: { increment: 1 } } : { count: { increment: 1 } },
    })
    .catch(() => {});
}

export async function usageFor(appId: string, days = 14, now = new Date()) {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));
  const rows = await prisma.apiUsage.findMany({ where: { appId, day: { gte: since } } });
  const byDay = Array.from({ length: days }, (_, i) => {
    const d = new Date(since.getTime() + i * 86_400_000);
    const r = rows.filter((x) => x.day.getTime() === d.getTime());
    return { day: d.toISOString().slice(0, 10), count: r.reduce((a, b) => a + b.count, 0), limited: r.reduce((a, b) => a + b.limited, 0) };
  });
  const byRoute = new Map<string, number>();
  for (const r of rows) byRoute.set(r.route, (byRoute.get(r.route) ?? 0) + r.count);
  return { byDay, byRoute: [...byRoute].sort((a, b) => b[1] - a[1]), total: rows.reduce((a, b) => a + b.count, 0) };
}

// ---------------------------------------------------------------- owner grants

/** A developer asks a server to approve their app for servers:write and/or events. */
export async function requestGrant(ownerId: string, appId: string, guildId: string, scopes: unknown) {
  await ownedApp(ownerId, appId, { forChange: true });
  const want = cleanScopes(scopes).filter((s) => OWNER_SCOPES.includes(s));
  if (!want.length) throw new UserError("scopes", "Ask for Change a server, Server events, or both.");
  if (!/^\d{1,25}$/.test(guildId) || !(await prisma.guild.findUnique({ where: { id: guildId } }))) throw new UserError("guild", "No server with KOBAbot has that id.");
  const g = await prisma.appGrant.upsert({
    where: { appId_guildId: { appId, guildId } },
    create: { appId, guildId, scopes: want, requestedBy: ownerId },
    update: { scopes: want, status: "pending", requestedBy: ownerId, decidedBy: null, decidedAt: null },
  });
  await devAudit(ownerId, "grant.request", appId, { guildId, scopes: want });
  return g;
}

/** The server owner approves, denies or revokes an app. Also written to the server's own audit log. */
export async function decideGrant(actorId: string, guildId: string, grantId: string, decision: "approved" | "denied" | "revoked") {
  const g = await prisma.appGrant.findFirst({ where: { id: grantId, guildId } });
  if (!g) throw new UserError("not_found", "That request doesn't exist.");
  await prisma.appGrant.update({ where: { id: g.id }, data: { status: decision, decidedBy: actorId, decidedAt: new Date() } });
  await devAudit(actorId, `grant.${decision}`, g.appId, { guildId, scopes: g.scopes });
  await prisma.auditLog.create({ data: { guildId, actorId, action: `developer.app_${decision}`, target: g.appId, details: { scopes: g.scopes } } });
}

export async function grantsForGuild(guildId: string) {
  return prisma.appGrant.findMany({ where: { guildId }, include: { app: { select: { id: true, name: true, description: true, website: true, status: true } } }, orderBy: { createdAt: "desc" } });
}

/** True when the server owner approved this app for the scope. */
export async function hasGrant(appId: string, guildId: string, scope: ApiScope) {
  const g = await prisma.appGrant.findUnique({ where: { appId_guildId: { appId, guildId } } });
  return !!g && g.status === "approved" && g.scopes.includes(scope);
}

// ---------------------------------------------------------------- webhooks

export function cleanEvents(raw: unknown): WebhookEvent[] {
  const want = (Array.isArray(raw) ? raw : [raw]).map(String);
  const ok = WEBHOOK_EVENTS.map((e) => e.id).filter((e) => e !== "ping" && want.includes(e));
  if (!ok.length) throw new UserError("events", "Pick at least one event.");
  return ok;
}

/** Adds a webhook and returns its signing secret once. */
export async function createWebhook(ownerId: string, appId: string, input: { url: unknown; events: unknown }) {
  await ownedApp(ownerId, appId, { forChange: true });
  if ((await prisma.webhook.count({ where: { appId } })) >= MAX_WEBHOOKS_PER_APP) throw new UserError("limit", `An app can have up to ${MAX_WEBHOOKS_PER_APP} webhooks.`);
  const url = cleanUrl(input.url, "Webhook URL");
  if (!url) throw new UserError("url", "Add the URL KOBA should send events to.");
  const secret = token("whsec_", 24);
  const hook = await prisma.webhook.create({ data: { appId, url, events: cleanEvents(input.events), secretEnc: encryptSecret(secret) } });
  await devAudit(ownerId, "webhook.create", appId, { webhookId: hook.id, events: hook.events });
  return { hook, secret };
}

export async function deleteWebhook(ownerId: string, appId: string, webhookId: string) {
  await ownedApp(ownerId, appId);
  const r = await prisma.webhook.deleteMany({ where: { id: webhookId, appId } });
  if (r.count) await devAudit(ownerId, "webhook.delete", appId, { webhookId });
}

/** Queues a "ping" so a developer can check their endpoint. */
export async function testWebhook(ownerId: string, appId: string, webhookId: string) {
  await ownedApp(ownerId, appId, { forChange: true });
  const hook = await prisma.webhook.findFirst({ where: { id: webhookId, appId } });
  if (!hook) throw new UserError("not_found", "That webhook doesn't exist.");
  await prisma.webhookDelivery.create({ data: { webhookId, event: "ping", payload: payloadFor("ping", null, { hello: "from KOBA" }) } });
}

function payloadFor(event: WebhookEvent, guildId: string | null, data: Record<string, unknown>): Prisma.InputJsonValue {
  return { id: `evt_${randomBytes(9).toString("base64url")}`, type: event, guildId, createdAt: new Date().toISOString(), data } as Prisma.InputJsonValue;
}

/**
 * Sends a server's event to every app the owner approved for "events" that listens for it.
 * Called by core features (kills, purchases, …). Never throws, so it can't break the feature.
 */
export async function emitEvent(guildId: string, event: WebhookEvent, data: Record<string, unknown>) {
  try {
    const hooks = await prisma.webhook.findMany({
      where: { active: true, events: { has: event }, app: { status: "active", grants: { some: { guildId, status: "approved", scopes: { has: "events" } } } } },
      select: { id: true },
    });
    if (!hooks.length) return 0;
    const payload = payloadFor(event, guildId, data);
    await prisma.webhookDelivery.createMany({ data: hooks.map((h) => ({ webhookId: h.id, event, guildId, payload })) });
    return hooks.length;
  } catch {
    return 0;
  }
}

/** Marketplace events go to the seller's own apps (sellers aren't tied to one Discord server). */
export async function emitSellerEvent(sellerId: string, event: WebhookEvent, data: Record<string, unknown>) {
  try {
    const hooks = await prisma.webhook.findMany({ where: { active: true, events: { has: event }, app: { status: "active", ownerId: sellerId } }, select: { id: true } });
    if (!hooks.length) return 0;
    const payload = payloadFor(event, null, data);
    await prisma.webhookDelivery.createMany({ data: hooks.map((h) => ({ webhookId: h.id, event, payload })) });
    return hooks.length;
  } catch {
    return 0;
  }
}

/** KOBA-Signature: t=<unix>,v1=<hex hmac-sha256 of "<t>.<body>">. */
export function signWebhook(secret: string, body: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

/** What the SDKs do: checks a signature and that it's under 5 minutes old. */
export function verifyWebhook(secret: string, body: string, header: string, now = Math.floor(Date.now() / 1000)) {
  const t = Number(/t=(\d+)/.exec(header)?.[1]);
  const v = /v1=([0-9a-f]{64})/.exec(header)?.[1];
  if (!t || !v || Math.abs(now - t) > 300) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(`${t}.${body}`).digest("hex"));
  return timingSafeEqual(want, Buffer.from(v));
}

/** True for loopback, private, link-local and other addresses webhooks must never reach. */
export function isPrivateAddress(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
  }
  const [a = 0, b = 0] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

/** Webhooks go only to public addresses, so nobody can point one at KOBA's own network. */
export async function assertPublicUrl(url: string, resolve: (host: string) => Promise<{ address: string }[]> = (h) => lookup(h, { all: true })) {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new Error("Webhook URLs must use https");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await resolve(host);
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("Webhook URL points at a private address");
}

/** 30 s, 2 min, 10 min, 30 min, 1 h, 3 h, 6 h, 12 h, then give up. */
export const WEBHOOK_BACKOFF_SECONDS = [30, 120, 600, 1800, 3600, 10_800, 21_600, 43_200];

/** Sends due deliveries. The bot calls this every 30 seconds. */
export async function deliverWebhooks(opts: { limit?: number; fetcher?: typeof fetch; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const doFetch = opts.fetcher ?? fetch;
  const due = await prisma.webhookDelivery.findMany({
    where: { status: "pending", nextAttemptAt: { lte: now } },
    include: { webhook: { include: { app: { select: { status: true } } } } },
    orderBy: { nextAttemptAt: "asc" },
    take: opts.limit ?? 50,
  });
  let sent = 0;
  for (const d of due) {
    if (!d.webhook.active || d.webhook.app.status !== "active") {
      await prisma.webhookDelivery.update({ where: { id: d.id }, data: { status: "failed", lastError: "Webhook off or app suspended" } });
      continue;
    }
    const body = JSON.stringify(d.payload);
    let code: number | null = null;
    let error: string | null = null;
    try {
      if (!opts.fetcher) await assertPublicUrl(d.webhook.url);
      const res = await doFetch(d.webhook.url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: { "content-type": "application/json", "user-agent": "KOBA-Webhooks/1", "koba-event": d.event, "koba-delivery": d.id, "koba-signature": signWebhook(decryptSecret(d.webhook.secretEnc), body) },
        body,
      });
      code = res.status;
      if (res.status < 200 || res.status >= 300) error = `HTTP ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? e.message.slice(0, 200) : "Request failed";
    }
    const attempts = d.attempts + 1;
    if (!error) {
      sent++;
      await prisma.webhookDelivery.update({ where: { id: d.id }, data: { status: "ok", attempts, lastCode: code, lastError: null, deliveredAt: new Date() } });
    } else {
      const wait = WEBHOOK_BACKOFF_SECONDS[attempts - 1];
      await prisma.webhookDelivery.update({
        where: { id: d.id },
        data: wait === undefined ? { status: "failed", attempts, lastCode: code, lastError: error } : { attempts, lastCode: code, lastError: error, nextAttemptAt: new Date(now.getTime() + wait * 1000) },
      });
    }
  }
  return sent;
}

/** Deliveries older than 30 days are deleted. */
export function purgeWebhookLog(now = new Date()) {
  return prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
}

// ---------------------------------------------------------------- Login with KOBA (OAuth 2, code + PKCE)

export function cleanOAuthScopes(raw: string | null): string[] {
  const want = (raw ?? "identify").split(/[\s+]+/).filter(Boolean);
  const known = OAUTH_SCOPES.map((s) => s.id as string);
  const bad = want.filter((s) => !known.includes(s));
  if (bad.length) throw new UserError("scope", `Unknown scope: ${bad.join(", ")}`);
  return [...new Set(["identify", ...want])];
}

/** Read scopes anyone may use (no server owner approval), so Login with KOBA tokens get them too. */
export const PUBLIC_READ_SCOPES: ApiScope[] = API_SCOPES.filter((s) => !s.needsOwner && s.id.endsWith(":read")).map((s) => s.id);

/*
 * KOBA's own phone app (apps/mobile). It is a public client (PKCE, no secret) and exists on every install,
 * so nobody has to register it in the portal. Store builds come back on koba://auth. While the app is
 * previewed in Expo Go it comes back on exp://<dev server>/--/auth, which changes per computer, so any
 * Expo Go return address ending in /--/auth is allowed until KOBA_APP_EXPO_GO=off is set (do that once
 * the store apps ship).
 */
export const KOBA_APP_ID = "koba-app";
export const KOBA_APP_REDIRECT = "koba://auth";

export async function ensureKobaApp() {
  return prisma.devApp.upsert({
    where: { id: KOBA_APP_ID },
    create: { id: KOBA_APP_ID, ownerId: "koba", name: "KOBA", description: "The official KOBA app for iPhone and Android.", website: "https://koba.games", redirectUris: [KOBA_APP_REDIRECT] },
    update: {},
  });
}

/**
 * KOBA Rivals (koba.games) links a player's KOBA account once, so Rivals reads and writes the same Astro as the
 * KOBA app. Its server finishes the sign-in, so the return address is a koba.games page (RIVALS_LINK_REDIRECT overrides).
 */
export const RIVALS_APP_ID = "koba-rivals";
export const rivalsRedirect = (env: Record<string, string | undefined> = process.env) => env.RIVALS_LINK_REDIRECT ?? "https://koba.games/api/koba-link/callback";

export async function ensureRivalsApp() {
  const uris = [rivalsRedirect()];
  return prisma.devApp.upsert({
    where: { id: RIVALS_APP_ID },
    create: { id: RIVALS_APP_ID, ownerId: "koba", name: "KOBA Rivals", description: "KOBA Rivals, KOBA's own player-finder app.", website: "https://koba.games", redirectUris: uris },
    update: { redirectUris: uris },
  });
}

export function redirectAllowed(app: { id: string; redirectUris: string[] }, uri: string, env: Record<string, string | undefined> = process.env) {
  if (app.redirectUris.includes(uri)) return true;
  if (app.id !== KOBA_APP_ID || env.KOBA_APP_EXPO_GO === "off") return false;
  return /^exps?:\/\/[\w.-]+(:\d{2,5})?(\/[\w.-]+)*\/--\/auth$/.test(uri);
}

/** Checks an authorize request before the user sees the consent screen. */
export async function checkAuthorize(q: URLSearchParams) {
  const clientId = q.get("client_id") ?? "";
  const app = clientId === KOBA_APP_ID ? await ensureKobaApp() : clientId === RIVALS_APP_ID ? await ensureRivalsApp() : await prisma.devApp.findUnique({ where: { id: clientId } });
  if (!app || app.status !== "active") throw new UserError("client", "This app doesn't exist or is suspended.");
  const redirectUri = q.get("redirect_uri") ?? "";
  if (!redirectAllowed(app, redirectUri)) throw new UserError("redirect", "This redirect URL isn't on the app's list.");
  if (q.get("response_type") !== "code") throw new UserError("response_type", "response_type must be code.");
  const challenge = q.get("code_challenge") ?? "";
  if (q.get("code_challenge_method") !== "S256" || !/^[\w-]{43,128}$/.test(challenge)) throw new UserError("pkce", "Send a PKCE code_challenge with code_challenge_method=S256.");
  return { app, redirectUri, challenge, scopes: cleanOAuthScopes(q.get("scope")), state: (q.get("state") ?? "").slice(0, 200) };
}

export async function issueCode(o: { appId: string; user: { id: string; username: string; avatar: string | null }; scopes: string[]; redirectUri: string; challenge: string }) {
  const code = token("kbc_", 24);
  await prisma.oAuthCode.create({
    data: { hash: sha(code), appId: o.appId, userId: o.user.id, username: o.user.username, avatar: o.user.avatar, scopes: o.scopes, redirectUri: o.redirectUri, codeChallenge: o.challenge, expiresAt: new Date(Date.now() + 5 * 60_000) },
  });
  await devAudit(o.user.id, "oauth.authorize", o.appId, { scopes: o.scopes });
  return code;
}

/** POST /oauth/token. Returns an access token for one hour. */
export async function exchangeCode(form: URLSearchParams) {
  if (form.get("grant_type") !== "authorization_code") throw new ApiError(400, "unsupported_grant_type", "grant_type must be authorization_code.");
  const code = await prisma.oAuthCode.findUnique({ where: { hash: sha(form.get("code") ?? "") }, include: { app: true } });
  const fail = () => new ApiError(400, "invalid_grant", "The code is wrong, used or expired.");
  if (!code || code.usedAt || code.expiresAt < new Date()) throw fail();
  // Single use, even when the rest of the request is wrong.
  const used = await prisma.oAuthCode.updateMany({ where: { hash: code.hash, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) throw fail();
  if (form.get("client_id") !== code.appId || form.get("redirect_uri") !== code.redirectUri) throw fail();
  const verifier = form.get("code_verifier") ?? "";
  if (createHash("sha256").update(verifier).digest("base64url") !== code.codeChallenge) throw fail();
  // Confidential clients also prove the secret; public clients (no secret set) rely on PKCE alone.
  if (code.app.clientSecretHash) {
    const s = form.get("client_secret") ?? "";
    if (sha(s) !== code.app.clientSecretHash) throw new ApiError(401, "invalid_client", "Wrong client secret.");
  }
  if (code.app.status !== "active") throw new ApiError(403, "app_suspended", "This app is suspended.");
  const access = token("kbo_", 32);
  await prisma.oAuthToken.create({
    data: { hash: sha(access), appId: code.appId, userId: code.userId, username: code.username, avatar: code.avatar, scopes: code.scopes, expiresAt: new Date(Date.now() + 3600_000) },
  });
  return { access_token: access, token_type: "Bearer", expires_in: 3600, scope: code.scopes.join(" ") };
}

// ---------------------------------------------------------------- staff

export function isDevStaff(userId: string, env: Record<string, string | undefined> = process.env) {
  return (env.STAFF_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(userId);
}

export async function setAppSuspended(staffId: string, appId: string, suspend: boolean, reason = "") {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  if (suspend && reason.trim().length < 3) throw new UserError("reason", "Say why the app is suspended.");
  await prisma.devApp.update({
    where: { id: appId },
    data: suspend ? { status: "suspended", suspendedBy: staffId, suspendedAt: new Date(), suspendedReason: reason.trim().slice(0, 300) } : { status: "active", suspendedBy: null, suspendedAt: null, suspendedReason: null },
  });
  if (suspend) await prisma.oAuthToken.updateMany({ where: { appId, revokedAt: null }, data: { revokedAt: new Date() } });
  await devAudit(staffId, suspend ? "staff.suspend" : "staff.unsuspend", appId, { reason });
}
