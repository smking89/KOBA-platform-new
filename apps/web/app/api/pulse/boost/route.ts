import type { NextRequest } from "next/server";
import { startBoost } from "@kobabot/core";
import { pulseWrite } from "@/lib/pulse-api";

/** Boost your own server, kit, clan or page for 10 minutes, paid with KOBA coins: { key }. Server managers are read from the sign-in. */
export function POST(req: NextRequest) {
  return pulseWrite(req, async (session, body) => {
    const boost = await startBoost({ userId: session.userId, key: String(body.key ?? ""), managedGuildIds: session.guildIds });
    return { ok: true, endsAt: boost.endsAt, cost: boost.cost, balance: boost.balance };
  });
}
