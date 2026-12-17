import { cookies } from "next/headers";
import { safeNext } from "@/lib/safe-next";
import { NextResponse, type NextRequest } from "next/server";
import { UserError, linkDiscord, signInWithDiscord } from "@kobabot/core";
import { afterSignInUrl } from "@/lib/after-sign-in";
import { createSession, getSession } from "@/lib/session";

const API = "https://discord.com/api/v10";
const MANAGE_GUILD = 0x20n;
const ADMINISTRATOR = 0x8n;

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const jar = await cookies();
  const expected = jar.get("kobabot_oauth_state")?.value;
  jar.delete("kobabot_oauth_state");
  if (!code || !state || state !== expected) return NextResponse.redirect(new URL("/?error=login", process.env.WEB_URL ?? req.url));

  const tokenRes = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID ?? "",
      client_secret: process.env.DISCORD_CLIENT_SECRET ?? "",
      grant_type: "authorization_code",
      code,
      redirect_uri: `${process.env.WEB_URL}/api/auth/callback`,
    }),
  });
  if (!tokenRes.ok) return NextResponse.redirect(new URL("/?error=login", process.env.WEB_URL ?? req.url));
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const auth = { Authorization: `Bearer ${access_token}` };

  const [userRes, guildsRes] = await Promise.all([
    fetch(`${API}/users/@me`, { headers: auth }),
    fetch(`${API}/users/@me/guilds`, { headers: auth }),
  ]);
  if (!userRes.ok || !guildsRes.ok) return NextResponse.redirect(new URL("/?error=login", process.env.WEB_URL ?? req.url));
  const user = (await userRes.json()) as { id: string; username: string; global_name?: string; avatar: string | null };
  const guilds = (await guildsRes.json()) as { id: string; owner: boolean; permissions: string }[];

  const guildIds = guilds
    .filter((g) => g.owner || (BigInt(g.permissions) & (MANAGE_GUILD | ADMINISTRATOR)) !== 0n)
    .map((g) => g.id);

  const discordUser = {
    id: user.id,
    name: user.global_name ?? user.username,
    avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64` : null,
  };
  const base = process.env.WEB_URL ?? req.url;

  // "Link Discord" from the account page: add it to the account that's signed in (Xbox or email).
  const linking = jar.get("kobabot_discord_link")?.value === "1";
  jar.delete("kobabot_discord_link");
  const current = linking ? await getSession() : null;
  if (current) {
    try {
      const a = await linkDiscord(current.userId, discordUser);
      await createSession({ ...current, discordId: a.discordId, guildIds });
      return NextResponse.redirect(new URL("/me/profile?discord=linked#sign-in", base));
    } catch (e) {
      if (e instanceof UserError) return NextResponse.redirect(new URL(`/me/profile?${new URLSearchParams({ discord_error: e.message })}#sign-in`, base));
      throw e;
    }
  }

  const account = await signInWithDiscord(discordUser);
  await createSession({ userId: account.id, username: account.name, avatar: account.avatar ?? discordUser.avatar, discordId: user.id, via: "discord", guildIds });
  const next = safeNext(jar.get("kobabot_next")?.value ?? null);
  jar.delete("kobabot_next");
  return NextResponse.redirect(new URL(afterSignInUrl(account, next), base));
}
