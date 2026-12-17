import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { UserError, discordIdOfAccount, saveXboxLink, signInWithXbox, xboxProfileFromCode } from "@kobabot/core";
import { afterSignInUrl } from "@/lib/after-sign-in";
import { safeNext } from "@/lib/safe-next";
import { createSession, getSession } from "@/lib/session";

/** Microsoft sends the player back here after "Link Xbox" or "Sign in with Xbox". */
export async function GET(req: NextRequest) {
  const base = process.env.WEB_URL ?? "";
  const jar = await cookies();
  const expected = jar.get("kobabot_xbox_state")?.value;
  const login = jar.get("kobabot_xbox_mode")?.value === "login";
  const next = safeNext(jar.get("kobabot_xbox_next")?.value ?? null);
  for (const name of ["kobabot_xbox_state", "kobabot_xbox_mode", "kobabot_xbox_next"]) jar.delete({ name, path: "/api/xbox" });
  const back = (q: Record<string, string>) => NextResponse.redirect(login ? `${base}/login?${new URLSearchParams({ error: q.xbox_error ?? "failed" })}` : `${base}/me/profile?${new URLSearchParams(q)}`);

  const session = login ? null : await getSession();
  if (!login && !session) return NextResponse.redirect(`${base}/login?${new URLSearchParams({ next: "/me/profile" })}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  // The player pressed Cancel on Microsoft's page.
  if (req.nextUrl.searchParams.get("error")) return back({ xbox_error: "cancelled" });
  if (!code || !state || !expected || state !== expected) return back({ xbox_error: "expired" });
  try {
    const profile = await xboxProfileFromCode(code);
    if (login) {
      const { account } = await signInWithXbox(profile);
      // Keeps the gamertag current (and saves it for a new account).
      await saveXboxLink(account.id, profile);
      await createSession({ userId: account.id, username: account.name, avatar: account.avatar, discordId: await discordIdOfAccount(account.id), via: "xbox", guildIds: [] });
      return NextResponse.redirect(`${base}${afterSignInUrl(account, next)}`);
    }
    await saveXboxLink(session!.userId, profile);
    return back({ xbox: "linked" });
  } catch (err) {
    if (err instanceof UserError) return back({ xbox_error: err.code });
    console.error("Xbox sign-in failed", err);
    return back({ xbox_error: "failed" });
  }
}
