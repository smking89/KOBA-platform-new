import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { xboxAuthorizeUrl, xboxConfigured } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** Starts "Link Xbox": sends the signed-in player to Microsoft. */
export async function GET() {
  const base = process.env.WEB_URL ?? "";
  if (!(await getSession())) return NextResponse.redirect(`${base}/login?${new URLSearchParams({ next: "/me/profile" })}`);
  if (!xboxConfigured()) return NextResponse.redirect(`${base}/me/profile?xbox_error=off`);
  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  jar.set("kobabot_xbox_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/xbox", maxAge: 600 });
  jar.delete({ name: "kobabot_xbox_mode", path: "/api/xbox" });
  return NextResponse.redirect(xboxAuthorizeUrl(state));
}
