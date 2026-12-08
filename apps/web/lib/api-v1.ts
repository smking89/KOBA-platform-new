import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import { ApiError, type ApiCaller, UserError, authenticate, rateLimit, recordUsage, requireScope } from "@kobabot/core";

/** CORS: the public API can be called from any site with a key; keys never sit in cookies. */
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
};

export function preflight() {
  return new Response(null, { status: 204, headers: CORS });
}

export function apiError(status: number, code: string, message: string, headers: Record<string, string> = {}) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { ...CORS, ...headers } });
}

type Ctx<P> = { req: NextRequest; caller: ApiCaller; params: P; headers: Record<string, string> };

/**
 * Every /v1 endpoint: key or token check, scope, per-app rate limit, usage count, JSON errors.
 * `route` is the documented path, so usage groups /v1/rankings/{gamertag} as one line.
 */
export function v1<P = Record<string, string>>(route: string, scope: string, handler: (ctx: Ctx<P>) => Promise<Response>) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    let caller: ApiCaller;
    try {
      caller = await authenticate(req.headers.get("authorization"));
    } catch (e) {
      if (e instanceof ApiError) return apiError(e.status, e.code, e.message, e.headers);
      throw e;
    }
    let headers: Record<string, string>;
    try {
      headers = rateLimit(caller.appId, caller.limit);
    } catch (e) {
      void recordUsage(caller.appId, route, true);
      if (e instanceof ApiError) return apiError(e.status, e.code, e.message, e.headers);
      throw e;
    }
    void recordUsage(caller.appId, route);
    try {
      if (scope !== "oauth") requireScope(caller, scope);
      else if (!caller.user) throw new ApiError(403, "needs_user", "This endpoint needs a Login with KOBA access token, not an API key.");
      const res = await handler({ req, caller, params: await ctx.params, headers });
      for (const [k, v] of Object.entries({ ...CORS, ...headers, ...(caller.sandbox ? { "koba-sandbox": "1" } : {}) })) res.headers.set(k, v);
      return res;
    } catch (e) {
      if (e instanceof ApiError) return apiError(e.status, e.code, e.message, { ...headers, ...e.headers });
      if (e instanceof UserError) return apiError(400, e.code, e.message, headers);
      console.error("API error", route, e);
      return apiError(500, "server_error", "Something went wrong on our side.", headers);
    }
  };
}

export function json(data: unknown, init: { status?: number; cache?: string } = {}) {
  return NextResponse.json(data, { status: init.status ?? 200, headers: { "cache-control": init.cache ?? "no-store" } });
}

export function intParam(q: URLSearchParams, name: string, def: number, min: number, max: number) {
  const raw = q.get(name);
  if (raw == null || raw === "") return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new ApiError(400, "bad_param", `${name} must be a whole number from ${min} to ${max}.`);
  return n;
}

/** Test data for sandbox keys (kb_test_…): same shapes as live data, never real players or servers. */
export const SANDBOX = {
  rankings: [
    { rank: 1, gamertag: "Sandbox_Alpha", score: 2410, tier: "Diamond I", fights: 412, level: 38 },
    { rank: 2, gamertag: "Sandbox_Bravo", score: 2188, tier: "Platinum II", fights: 377, level: 31 },
    { rank: 3, gamertag: "Sandbox_Charlie", score: 1975, tier: "Gold I", fights: 250, level: 24 },
  ],
  server: {
    id: "sandbox",
    name: "KOBA Sandbox Server",
    iconUrl: null,
    plan: "pro",
    servers: [{ id: "srv_sandbox_1", name: "Sandbox EU 2x", worldSize: 4000, ranked: true }],
  },
  listings: [
    { id: "lst_sandbox_1", title: "Sandbox Raider kit", kitName: "Raider", priceCents: 499, currency: "usd", hashtags: ["pvp", "raid"], seller: { handle: "sandboxshop", name: "Sandbox Shop" }, server: "KOBA Sandbox Server", sales: 12, items: [{ shortname: "rifle.ak", amount: 1 }] },
  ],
};
