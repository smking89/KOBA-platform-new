"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  UserError,
  blockDmUser,
  dmTargetBySlug,
  handleDmReport,
  isDevStaff,
  klipyReport,
  klipyShared,
  openDmConversation,
  prisma,
  reportDm,
  saveDmSettings,
  sendDm,
  unblockDmUser,
  unsendDm,
} from "@kobabot/core";
import { requireSession } from "@/lib/session";

const msg = (e: unknown, fallback: string) => (e instanceof UserError ? e.message : fallback);
const go = (path: string, q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q)}`);

/** "Message" on a player's page, or the @name box in the inbox. */
export async function openChatAction(fd: FormData) {
  const slug = String(fd.get("slug") ?? "");
  const s = await requireSession(`/me/messages?${new URLSearchParams({ to: slug })}`);
  let id: string;
  try {
    id = (await openDmConversation(s.userId, await dmTargetBySlug(slug))).id;
  } catch (e) {
    go("/me/messages", { error: msg(e, "That chat couldn't be opened. Try again."), to: slug });
  }
  redirect(`/me/messages/${id!}`);
}

/** Called from the message box. Returns an error to show instead of throwing. */
export async function sendDmAction(conversationId: string, input: { body?: string; media?: unknown }): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await requireSession("/me/messages");
  try {
    const { message } = await sendDm(s.userId, conversationId, input);
    const media = message.media as { kind?: "gif" | "sticker"; slug?: string } | null;
    if (media?.kind && media.slug) void klipyShared(media.kind, media.slug, s.userId);
  } catch (e) {
    return { ok: false, error: msg(e, "That message wasn't sent. Try again.") };
  }
  revalidatePath(`/me/messages/${conversationId}`);
  return { ok: true };
}

export async function unsendDmAction(conversationId: string, messageId: string) {
  const s = await requireSession("/me/messages");
  try {
    await unsendDm(s.userId, messageId);
  } catch (e) {
    go(`/me/messages/${conversationId}`, { error: msg(e, "That message couldn't be unsent.") });
  }
  revalidatePath(`/me/messages/${conversationId}`);
}

export async function reportDmAction(conversationId: string, messageId: string, fd: FormData) {
  const s = await requireSession("/me/messages");
  try {
    const { media } = await reportDm(s.userId, messageId, String(fd.get("reason") ?? ""));
    if (media) void klipyReport(media.kind, media.slug, s.userId, String(fd.get("reason") ?? ""));
  } catch (e) {
    go(`/me/messages/${conversationId}`, { error: msg(e, "That report wasn't sent. Try again.") });
  }
  go(`/me/messages/${conversationId}`, { reported: "1" });
}

/** Block or unblock the other player in this chat. */
export async function blockFromChatAction(conversationId: string, block: boolean) {
  const s = await requireSession("/me/messages");
  const c = await prisma.dmConversation.findUnique({ where: { id: conversationId } });
  if (!c || (c.userA !== s.userId && c.userB !== s.userId)) redirect("/me/messages");
  const other = c.userA === s.userId ? c.userB : c.userA;
  if (block) await blockDmUser(s.userId, other);
  else await unblockDmUser(s.userId, other);
  revalidatePath(`/me/messages/${conversationId}`);
}

export async function unblockAction(otherId: string) {
  const s = await requireSession("/me/messages/settings");
  await unblockDmUser(s.userId, otherId);
  revalidatePath("/me/messages/settings");
}

export async function saveDmSettingsAction(fd: FormData) {
  const s = await requireSession("/me/messages/settings");
  await saveDmSettings(s.userId, { allow: String(fd.get("allow") ?? "everyone") });
  go("/me/messages/settings", { saved: "1" });
}

export async function handleDmReportAction(reportId: string, fd: FormData) {
  const s = await requireSession("/me/messages/reports");
  if (!isDevStaff(s.userId)) redirect("/me/messages");
  await handleDmReport(s.userId, reportId, String(fd.get("outcome") ?? "dismissed"));
  revalidatePath("/me/messages/reports");
}
