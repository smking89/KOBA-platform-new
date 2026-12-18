import "server-only";
import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Server-to-server calls from KOBA's own apps that keep their own accounts (KOBA Rivals on koba.games).
 * The app's server sends KOBA_SYNC_SECRET (the same value in both servers' .env). Not part of the public API.
 */
export function syncAllowed(req: NextRequest) {
  const secret = process.env.KOBA_SYNC_SECRET ?? "";
  const sent = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (secret.length < 24 || sent.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(sent), Buffer.from(secret));
}

export const syncFail = (status: number, error: string, code?: string) =>
  NextResponse.json({ ok: false, error, ...(code ? { code } : {}) }, { status, headers: { "cache-control": "no-store" } });

export const syncOk = (data: Record<string, unknown>) => NextResponse.json({ ok: true, ...data }, { headers: { "cache-control": "no-store" } });
