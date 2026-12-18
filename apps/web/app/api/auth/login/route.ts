import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";

/**
 * Sign-in starts on /login, where the player picks Discord, Xbox or an email code. This route only runs the Discord
 * part (provider=discord). With link=1 it adds Discord to the signed-in account instead of signing in.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const next = safeNext(q.get("next"));
  const base = process.env.WEB_URL ?? req.url;
  if (q.get("provider") !== "discord") return NextResponse.redirect(new URL(`/login${next ? `?${new URLSearchParams({ next })}` : ""}`, base));
  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  jar.set("kobabot_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  if (next) jar.set("kobabot_next", next, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  if (q.get("link") === "1") jar.set("kobabot_discord_link", "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  else jar.delete("kobabot_discord_link");
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID ?? "",
    redirect_uri: `${process.env.WEB_URL}/api/auth/callback`,
    response_type: "code",
    scope: "identify guilds",
    state,
    // Skip Discord's Authorize screen for people who allowed KOBA before, except when an app (the KOBA phone app)
    // is signing in: the Authorize tap is what lets the phone's browser jump straight back into the app afterwards.
    ...(next?.startsWith("/developer/oauth/authorize") ? {} : { prompt: "none" }),
  });
  return NextResponse.redirect(`https://discord.com/oauth2/authorize?${params}`);
}
