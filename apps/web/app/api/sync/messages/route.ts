import type { NextRequest } from "next/server";
import {
  ApiError,
  UserError,
  blockDmUser,
  dmApiList,
  dmApiRead,
  dmOtherInChat,
  dmSettings,
  dmTargetBySlug,
  klipyReport,
  klipyShared,
  openDmConversation,
  reportDm,
  saveDmSettings,
  sendDm,
  unblockDmUser,
  unreadDmCount,
  unsendDm,
} from "@kobabot/core";
import { siteBase } from "@/lib/api-dm";
import { syncAllowed, syncFail, syncOk } from "@/lib/sync";

/**
 * Server-to-server DMs for KOBA Rivals (koba.games), so a linked Rivals player has the very same DM inbox as the
 * KOBA site and the KOBA app. Rivals' server sends KOBA_SYNC_SECRET and the KOBA account id it learned when the player
 * linked their KOBA account. Same answers as /v1/me/messages*, same limits, blocks and "who can message me".
 */
export async function POST(req: NextRequest) {
  if (!syncAllowed(req)) return syncFail(404, "Not found.");
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return syncFail(400, "Send a JSON body.");
  const me = String(b.accountId ?? "");
  if (!me || me.length > 64) return syncFail(400, "accountId is missing.");
  const chatId = String(b.chatId ?? "");
  const messageId = String(b.messageId ?? "");
  try {
    switch (b.action) {
      case "list":
        return syncOk({ chats: await dmApiList(me, siteBase()) });
      case "unread":
        return syncOk({ unread: await unreadDmCount(me) });
      case "open": {
        // By KOBA @handle (typed by the player) or by account id (a Rivals match who also linked KOBA).
        const other = typeof b.withAccountId === "string" && b.withAccountId ? b.withAccountId.slice(0, 64) : await dmTargetBySlug(String(b.to ?? ""));
        const c = await openDmConversation(me, other);
        return syncOk({ id: c.id });
      }
      case "read": {
        const before = typeof b.before === "string" && b.before ? new Date(b.before) : undefined;
        if (before && Number.isNaN(before.getTime())) return syncFail(400, "before must be an ISO time.");
        return syncOk(await dmApiRead(me, chatId, siteBase(), before));
      }
      case "send": {
        const { message } = await sendDm(me, chatId, { body: typeof b.text === "string" ? b.text : "", media: b.gif ?? undefined });
        const media = message.media as { kind?: "gif" | "sticker"; slug?: string } | null;
        if (media?.kind && media.slug) void klipyShared(media.kind, media.slug, me);
        return syncOk({ id: message.id, at: message.createdAt.toISOString() });
      }
      case "unsend":
        await dmOtherInChat(me, chatId);
        await unsendDm(me, messageId);
        return syncOk({});
      case "report": {
        await dmOtherInChat(me, chatId);
        const reason = String(b.reason ?? "");
        const { media } = await reportDm(me, messageId, reason);
        if (media) void klipyReport(media.kind, media.slug, me, reason);
        return syncOk({});
      }
      case "block":
        await blockDmUser(me, await dmOtherInChat(me, chatId));
        return syncOk({});
      case "unblock":
        await unblockDmUser(me, await dmOtherInChat(me, chatId));
        return syncOk({});
      case "settings":
        if (typeof b.allow === "string") await saveDmSettings(me, { allow: b.allow });
        return syncOk(await dmSettings(me));
      default:
        return syncFail(400, "Unknown action.");
    }
  } catch (e) {
    if (e instanceof UserError) return syncFail(400, e.message, e.code);
    if (e instanceof ApiError) return syncFail(e.status, e.message, e.code);
    console.error("dm sync", e);
    return syncFail(500, "Something went wrong on KOBA.");
  }
}
