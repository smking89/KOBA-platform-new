"use server";

import { revalidatePath } from "next/cache";
import { MAX_APPS_PER_DEV, UserError, createApp, createWebhook, deleteWebhook, isDiscordWebhook, prisma, testWebhook } from "@kobabot/core";
import { requireDevSession } from "@/lib/dev-session";

const PAGE = "/developer/official/wipe-alerts";
const WIPE_APP_NAME = "Wipe Alerts";

export type WipeAlertState = { ok?: string; secret?: string; error?: string } | null;

/**
 * Wipe Alerts in one step: KOBA makes (or reuses) the developer's "Wipe Alerts" app and adds a server.wipe webhook
 * that follows the servers they picked. Discord channel links need no secret; other sites get one to check signatures.
 */
export async function createWipeAlertAction(_prev: WipeAlertState, fd: FormData): Promise<WipeAlertState> {
  const s = await requireDevSession("/official/wipe-alerts");
  try {
    const follow = fd.getAll("follow").map(String);
    if (!follow.length) throw new UserError("follow", "Pick at least one server to follow.");
    let app = await prisma.devApp.findFirst({ where: { ownerId: s.userId, name: WIPE_APP_NAME }, orderBy: { createdAt: "asc" } });
    if (!app) {
      if ((await prisma.devApp.count({ where: { ownerId: s.userId } })) >= MAX_APPS_PER_DEV) throw new UserError("limit", `You have ${MAX_APPS_PER_DEV} apps already. Delete one, or add a server.wipe webhook to an app you have.`);
      app = await createApp(s.userId, { name: WIPE_APP_NAME, description: "Wipe alerts made with KOBA's official Wipe Alerts app." });
    }
    const url = String(fd.get("url") ?? "").trim();
    const { secret } = await createWebhook(s.userId, app.id, { url, events: ["server.wipe"], follow });
    revalidatePath(PAGE);
    return isDiscordWebhook(url)
      ? { ok: "Saved. The next wipe posts in that Discord channel. Tap Send test to see how it looks." }
      : { ok: "Saved. Copy the signing secret now so your site can check each alert is really from KOBA. You won't see it again.", secret };
  } catch (e) {
    return { error: e instanceof UserError ? e.message : "That didn't work. Try again." };
  }
}

async function ownHook(userId: string, hookId: string) {
  const h = await prisma.webhook.findFirst({ where: { id: hookId, app: { ownerId: userId } }, select: { id: true, appId: true } });
  if (!h) throw new UserError("not_found", "That alert doesn't exist.");
  return h;
}

export async function testWipeAlertAction(hookId: string) {
  const s = await requireDevSession("/official/wipe-alerts");
  const h = await ownHook(s.userId, hookId);
  await testWebhook(s.userId, h.appId, h.id);
  revalidatePath(PAGE);
}

export async function deleteWipeAlertAction(hookId: string) {
  const s = await requireDevSession("/official/wipe-alerts");
  const h = await ownHook(s.userId, hookId);
  await deleteWebhook(s.userId, h.appId, h.id);
  revalidatePath(PAGE);
}
