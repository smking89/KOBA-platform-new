import type { NextRequest } from "next/server";
import { startBoost } from "@kobabot/core";
import { pulseWrite } from "@/lib/pulse-api";

/** A KOBA Boost on your own server, kit, clan or page: +2.5% exposure (+5% verified) for 10 minutes, stackable, paid with KOBA coins: { key }. Server managers are read from the sign-in. */
export function POST(req: NextRequest) {
  return pulseWrite(req, async (session, body) => {
    const boost = await startBoost({ userId: session.userId, key: String(body.key ?? ""), managedGuildIds: session.guildIds });
    return { ok: true, endsAt: boost.endsAt, percent: boost.percent, stacked: boost.stacked, maxStack: boost.maxStack, stackPercent: boost.stackPercent, cost: boost.cost, balance: boost.balance };
  });
}
