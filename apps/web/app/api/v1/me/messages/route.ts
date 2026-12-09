import { dmApiList, dmTargetBySlug, openDmConversation, requireScope } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body, siteBase } from "@/lib/api-dm";

export const OPTIONS = preflight;

/** The player's chats: the same inbox as the KOBA site and the Rivals app. */
export const GET = v1("/v1/me/messages", "oauth", async ({ caller }) => {
  requireScope(caller, "messages");
  return json({ chats: await dmApiList(caller.user!.id, siteBase()) });
});

/** Open (or find) the chat with a player by their KOBA @handle. */
export const POST = v1("/v1/me/messages", "oauth", async ({ req, caller }) => {
  requireScope(caller, "messages");
  const b = await body(req);
  const c = await openDmConversation(caller.user!.id, await dmTargetBySlug(String(b.to ?? "")));
  return json({ id: c.id });
});
