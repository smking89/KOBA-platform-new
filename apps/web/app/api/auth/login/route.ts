import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";

export async function GET(req: NextRequest) {
  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  jar.set("kobabot_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  if (next) jar.set("kobabot_next", next, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID ?? "",
    redirect_uri: `${process.env.WEB_URL}/api/auth/callback`,
    response_type: "code",
    scope: "identify guilds",
    state,
    prompt: "none",
  });
  return NextResponse.redirect(`https://discord.com/oauth2/authorize?${params}`);
}
