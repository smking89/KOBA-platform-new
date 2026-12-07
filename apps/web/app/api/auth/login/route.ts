import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET() {
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("kobabot_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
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
