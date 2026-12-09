import { ApiError, blockDmUser, dmOtherInChat, klipyReport, reportDm, requireScope, unblockDmUser, unsendDm } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body } from "@/lib/api-dm";

export const OPTIONS = preflight;
type P = { chatId: string; action: string };

/** unsend / report a message, or block / unblock the other player in the chat. */
export const POST = v1<P>("/v1/me/messages/{chatId}/{action}", "oauth", async ({ req, caller, params }) => {
  requireScope(caller, "messages");
  const me = caller.user!.id;
  const b = await body(req);
  const messageId = String(b.messageId ?? "");
  switch (params.action) {
    case "unsend":
      await dmOtherInChat(me, params.chatId);
      await unsendDm(me, messageId);
      break;
    case "report": {
      await dmOtherInChat(me, params.chatId);
      const reason = String(b.reason ?? "");
      const { media } = await reportDm(me, messageId, reason);
      if (media) void klipyReport(media.kind, media.slug, me, reason);
      break;
    }
    case "block":
      await blockDmUser(me, await dmOtherInChat(me, params.chatId));
      break;
    case "unblock":
      await unblockDmUser(me, await dmOtherInChat(me, params.chatId));
      break;
    default:
      throw new ApiError(404, "not_found", "Actions are unsend, report, block and unblock.");
  }
  return json({ ok: true });
});
