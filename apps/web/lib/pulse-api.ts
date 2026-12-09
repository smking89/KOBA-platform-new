import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { UserError } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { overLimit } from "@/lib/map-api";
import { getSession, type Session } from "@/lib/session";

const NO_STORE = { "cache-control": "no-store" };

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/**
 * Pulse writes use the sign-in cookie, so they only accept JSON from koba.games itself: a cross-site form can't send
 * JSON without a preflight, and the Origin check catches the rest.
 */
export async function pulseWrite(req: NextRequest, handle: (session: Session, body: Record<string, unknown>) => Promise<unknown>) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return json({ error: "origin" }, 403);
  if (!req.headers.get("content-type")?.includes("application/json")) return json({ error: "json_only" }, 415);
  const session = await getSession();
  if (!session) return json({ error: "sign_in" }, 401);
  if (overLimit(`pulse:${session.userId}:${clientIp(req.headers)}`)) return json({ error: "slow_down" }, 429);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return json((await handle(session, body)) ?? { ok: true });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.code, message: e.message }, 400);
    throw e;
  }
}
