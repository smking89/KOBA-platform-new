import { requireScope, unreadDmCount } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** Chats with unread messages, for app badges. */
export const GET = v1("/v1/me/messages/unread", "oauth", async ({ caller }) => {
  requireScope(caller, "messages");
  return json({ unread: await unreadDmCount(caller.user!.id) });
});
