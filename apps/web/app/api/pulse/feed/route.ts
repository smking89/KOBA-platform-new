import type { NextRequest } from "next/server";
import { isDevStaff, pulseFeed } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { overLimit } from "@/lib/map-api";
import { json } from "@/lib/pulse-api";
import { getSession } from "@/lib/session";

/**
 * The signed-in player's KOBA Pulse feed (visitors get a starter feed). ?q= searches, ?limit= up to 30.
 * KOBA staff can add ?trace=1 to see every ranking stage and what the visibility gate held or dropped.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (overLimit(`pulse-feed:${session?.userId ?? clientIp(req.headers)}`)) return json({ error: "slow_down" }, 429);
  const p = req.nextUrl.searchParams;
  const staff = !!session && p.get("trace") === "1" && isDevStaff(session.userId);
  return json(await pulseFeed({ userId: session?.userId ?? null, query: p.get("q") ?? "", limit: Number(p.get("limit")) || 12, staff }));
}
