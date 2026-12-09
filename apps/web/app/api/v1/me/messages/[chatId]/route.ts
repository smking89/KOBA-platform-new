import { ApiError, dmApiRead, requireScope, sendDm } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body, siteBase } from "@/lib/api-dm";
import { klipyShared } from "@kobabot/core";

export const OPTIONS = preflight;
type P = { chatId: string };

/** One chat, oldest first. The newest page marks it read on every device. */
export const GET = v1<P>("/v1/me/messages/{chatId}", "oauth", async ({ req, caller, params }) => {
  requireScope(caller, "messages");
  const raw = req.nextUrl.searchParams.get("before");
  const before = raw ? new Date(raw) : undefined;
  if (before && Number.isNaN(before.getTime())) throw new ApiError(400, "bad_param", "before must be an ISO time.");
  return json(await dmApiRead(caller.user!.id, params.chatId, siteBase(), before));
});

/** Send text and/or one GIF or sticker (an item from /v1/gifs). */
export const POST = v1<P>("/v1/me/messages/{chatId}", "oauth", async ({ req, caller, params }) => {
  requireScope(caller, "messages");
  const b = await body(req);
  const { message } = await sendDm(caller.user!.id, params.chatId, { body: typeof b.text === "string" ? b.text : "", media: b.gif ?? undefined });
  const media = message.media as { kind?: "gif" | "sticker"; slug?: string } | null;
  if (media?.kind && media.slug) void klipyShared(media.kind, media.slug, caller.user!.id);
  return json({ id: message.id, at: message.createdAt.toISOString() }, { status: 201 });
});
