import type { NextRequest } from "next/server";
import { boostStatus, startBoost } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { overLimit } from "@/lib/map-api";
import { json, pulseWrite } from "@/lib/pulse-api";
import { getSession } from "@/lib/session";

/** KOBA Boost state for the rocket button: GET ?key=listing:abc. Signed in, it adds your coins and your stack. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (overLimit(`boost-status:${session?.userId ?? clientIp(req.headers)}`)) return json({ error: "slow_down" }, 429);
  try {
    return json(await boostStatus(req.nextUrl.searchParams.get("key") ?? "", session?.userId ?? null));
  } catch {
    return json({ error: "key" }, 400);
  }
}

/** Start one KOBA Boost: { key }. Coins, eligibility and the stack limit are all checked on the server. */
export function POST(req: NextRequest) {
  return pulseWrite(req, async (session, body) => {
    const key = String(body.key ?? "");
    const boost = await startBoost({ userId: session.userId, key });
    return { ok: true, status: await boostStatus(key, session.userId), cost: boost.cost, balance: boost.balance };
  });
}
