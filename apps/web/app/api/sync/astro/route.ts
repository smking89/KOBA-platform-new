import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { type AstroState, UserError, applyBoost, applyCheckIn, applyEquip, applySpin, astroCards, astroView, changeAstro, getAstro, mergeAstro } from "@kobabot/core";

/**
 * Server-to-server Astro for KOBA's own apps that keep their own accounts (KOBA Rivals on koba.games).
 * The app's server sends KOBA_SYNC_SECRET (the same value in both servers' .env) and the KOBA account id it learned
 * when the player linked their KOBA account with Login with KOBA. Not part of the public API.
 */
function allowed(req: NextRequest) {
  const secret = process.env.KOBA_SYNC_SECRET ?? "";
  const sent = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (secret.length < 24 || sent.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(sent), Buffer.from(secret));
}

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest) {
  if (!allowed(req)) return fail(404, "Not found.");
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return fail(400, "Send a JSON body.");
  const now = Date.now();
  const tz = typeof b.tz === "string" ? b.tz : undefined;
  try {
    if (b.action === "cards") {
      const ids = Array.isArray(b.accountIds) ? (b.accountIds as unknown[]).map(String) : [];
      return NextResponse.json({ ok: true, cards: await astroCards(ids) });
    }
    const accountId = String(b.accountId ?? "");
    if (!accountId || accountId.length > 64) return fail(400, "accountId is missing.");
    if (b.action === "get") {
      const a = await getAstro(accountId);
      return NextResponse.json({ ok: true, astro: astroView(a, now, tz), streakRaw: a.streak });
    }
    const runs: Record<string, (a: AstroState) => object> = {
      checkin: (a) => applyCheckIn(a, now, tz),
      spin: (a) => applySpin(a, now),
      equip: (a) => (applyEquip(a, b.kind, b.id), {}),
      boost: (a) => (applyBoost(a, now), {}),
      merge: (a) => ({ moved: mergeAstro(a, String(b.source ?? "rivals"), (b.state ?? {}) as Partial<AstroState>, now) }),
    };
    const run = typeof b.action === "string" && Object.hasOwn(runs, b.action) ? runs[b.action] : undefined;
    if (!run) return fail(400, "Unknown action.");
    const { state, result } = await changeAstro(accountId, run);
    return NextResponse.json({ ok: true, ...result, astro: astroView(state, now, tz), streakRaw: state.streak });
  } catch (e) {
    if (e instanceof UserError) return fail(400, e.message);
    console.error("astro sync", e);
    return fail(500, "Something went wrong on KOBA.");
  }
}
