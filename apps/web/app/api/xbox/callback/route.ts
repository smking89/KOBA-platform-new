import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { UserError, saveXboxLink, xboxProfileFromCode } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** Microsoft sends the player back here after "Link Xbox". */
export async function GET(req: NextRequest) {
  const base = process.env.WEB_URL ?? "";
  const back = (q: Record<string, string>) => NextResponse.redirect(`${base}/me/profile?${new URLSearchParams(q)}`);
  const jar = await cookies();
  const expected = jar.get("kobabot_xbox_state")?.value;
  jar.delete({ name: "kobabot_xbox_state", path: "/api/xbox" });
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${base}/api/auth/login?${new URLSearchParams({ next: "/me/profile" })}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  // The player pressed Cancel on Microsoft's page.
  if (req.nextUrl.searchParams.get("error")) return back({ xbox_error: "cancelled" });
  if (!code || !state || !expected || state !== expected) return back({ xbox_error: "expired" });
  try {
    const profile = await xboxProfileFromCode(code);
    await saveXboxLink(session.userId, profile);
    return back({ xbox: "linked" });
  } catch (err) {
    if (err instanceof UserError) return back({ xbox_error: err.code });
    console.error("Xbox link failed", err);
    return back({ xbox_error: "failed" });
  }
}
