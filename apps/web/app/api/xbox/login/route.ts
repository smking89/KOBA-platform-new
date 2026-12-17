import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { xboxAuthorizeUrl, xboxConfigured } from "@kobabot/core";
import { safeNext } from "@/lib/safe-next";

/**
 * "Sign in with Xbox": no Discord needed. Uses the same Microsoft app and the same redirect URI as Link Xbox
 * (/api/xbox/callback), so nothing new has to be registered in Azure.
 */
export async function GET(req: NextRequest) {
  const base = process.env.WEB_URL ?? "";
  if (!xboxConfigured()) return NextResponse.redirect(`${base}/login?error=xbox_off`);
  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/api/xbox", maxAge: 600 };
  jar.set("kobabot_xbox_state", state, opts);
  jar.set("kobabot_xbox_mode", "login", opts);
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  if (next) jar.set("kobabot_xbox_next", next, opts);
  else jar.delete({ name: "kobabot_xbox_next", path: "/api/xbox" });
  return NextResponse.redirect(xboxAuthorizeUrl(state));
}
