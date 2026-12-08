import type { NextRequest } from "next/server";
import { clearPulseVisibility, setPulseVisibility, setPulseWeights, type Visibility } from "@kobabot/core";
import { pulseWrite } from "@/lib/pulse-api";

/**
 * KOBA staff only (STAFF_USER_IDS; checked again in core):
 * { action: "visibility", key, visibility: "allow" | "hold" | "drop", note } · { action: "clear", key } · { action: "weights", weights }.
 */
export function POST(req: NextRequest) {
  return pulseWrite(req, async (session, body) => {
    const key = String(body.key ?? "");
    if (body.action === "visibility") return setPulseVisibility(session.userId, key, String(body.visibility) as Visibility, String(body.note ?? ""));
    if (body.action === "clear") return clearPulseVisibility(session.userId, key);
    if (body.action === "weights") return { weights: await setPulseWeights(session.userId, body.weights) };
    return { error: "unknown_action" };
  });
}
