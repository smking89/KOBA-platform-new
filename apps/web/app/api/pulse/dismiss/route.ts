import type { NextRequest } from "next/server";
import { dismissPulse, undismissPulse } from "@kobabot/core";
import { pulseWrite } from "@/lib/pulse-api";

/** "Not interested" on a Pulse card: { key }, or { key, undo: true } to bring it back. */
export function POST(req: NextRequest) {
  return pulseWrite(req, async (session, body) => {
    const key = String(body.key ?? "");
    if (body.undo === true) await undismissPulse(session.userId, key);
    else await dismissPulse(session.userId, key);
  });
}
