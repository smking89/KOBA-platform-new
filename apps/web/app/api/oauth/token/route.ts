import { type NextRequest, NextResponse } from "next/server";
import { ApiError, exchangeCode } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { CORS, preflight } from "@/lib/api-v1";
import { overLimit } from "@/lib/map-api";

export const OPTIONS = preflight;

/** "Login with KOBA" token endpoint (authorization code + PKCE). */
export async function POST(req: NextRequest) {
  const headers = { ...CORS, "cache-control": "no-store" };
  if (overLimit(`oauth:${clientIp(req.headers)}`)) return NextResponse.json({ error: "slow_down" }, { status: 429, headers });
  try {
    const form = new URLSearchParams(await req.text());
    return NextResponse.json(await exchangeCode(form), { headers });
  } catch (e) {
    if (e instanceof ApiError) return NextResponse.json({ error: e.code, error_description: e.message }, { status: e.status, headers });
    throw e;
  }
}
