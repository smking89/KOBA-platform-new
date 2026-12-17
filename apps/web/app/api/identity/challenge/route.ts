import { NextResponse } from "next/server";
import { currentIdentityChallenge } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** The signed-in player's newest challenge, polled by the Linked accounts card while it's running. */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "signed_out" }, { status: 401 });
  return NextResponse.json({ challenge: await currentIdentityChallenge(s.userId) }, { headers: { "cache-control": "no-store" } });
}
