"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  UserError,
  createApp,
  createKey,
  createWebhook,
  deleteApp,
  deleteWebhook,
  requestGrant,
  revokeKey,
  rotateClientSecret,
  rotateKey,
  setAppSuspended,
  testWebhook,
  updateApp,
} from "@kobabot/core";
import type { SecretState } from "@/components/dev/SecretForm";
import { devUrl } from "@/lib/dev-url";
import { requireDevSession } from "@/lib/dev-session";

const appPath = (id: string) => `/developer/apps/${id}`;
const msg = (e: unknown) => (e instanceof UserError ? e.message : "That didn't work. Try again.");
const back = (id: string, p: Record<string, string>): never => redirect(`${devUrl(`/apps/${id}`)}?${new URLSearchParams(p)}`);

export async function createAppAction(fd: FormData) {
  const s = await requireDevSession("/apps");
  let id: string;
  try {
    id = (await createApp(s.userId, { name: fd.get("name"), description: fd.get("description"), website: fd.get("website") })).id;
  } catch (e) {
    redirect(`${devUrl("/apps")}?${new URLSearchParams({ error: msg(e) })}`);
  }
  redirect(devUrl(`/apps/${id}`));
}

export async function updateAppAction(appId: string, fd: FormData) {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    await updateApp(s.userId, appId, { name: fd.get("name"), description: fd.get("description"), website: fd.get("website"), redirectUris: fd.get("redirectUris"), boostGuildId: fd.get("boostGuildId") }, s.guildIds);
  } catch (e) {
    back(appId, { error: msg(e) });
  }
  revalidatePath(appPath(appId));
  back(appId, { saved: "1" });
}

export async function deleteAppAction(appId: string) {
  const s = await requireDevSession(`/apps/${appId}`);
  await deleteApp(s.userId, appId);
  redirect(devUrl("/apps"));
}

export async function createKeyAction(appId: string, _prev: SecretState, fd: FormData): Promise<SecretState> {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    const { key } = await createKey(s.userId, appId, { name: fd.get("name"), scopes: fd.getAll("scopes"), sandbox: fd.get("sandbox") === "on" });
    revalidatePath(appPath(appId));
    return { secret: key, note: "Your new key. Copy it now: KOBA keeps only a hash, so you won't see it again." };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function rotateKeyAction(appId: string, keyId: string, _prev: SecretState): Promise<SecretState> {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    const { key } = await rotateKey(s.userId, appId, keyId);
    revalidatePath(appPath(appId));
    return { secret: key, note: "The old key stopped working. Here is its replacement; copy it now." };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function revokeKeyAction(appId: string, keyId: string) {
  const s = await requireDevSession(`/apps/${appId}`);
  await revokeKey(s.userId, appId, keyId);
  revalidatePath(appPath(appId));
  back(appId, { saved: "revoked" });
}

export async function requestGrantAction(appId: string, fd: FormData) {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    await requestGrant(s.userId, appId, String(fd.get("guildId") ?? "").trim(), fd.getAll("scopes"));
  } catch (e) {
    back(appId, { error: msg(e) });
  }
  revalidatePath(appPath(appId));
  back(appId, { saved: "requested" });
}

export async function createWebhookAction(appId: string, _prev: SecretState, fd: FormData): Promise<SecretState> {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    const { secret } = await createWebhook(s.userId, appId, { url: fd.get("url"), events: fd.getAll("events"), follow: fd.get("follow") });
    revalidatePath(appPath(appId));
    return { secret, note: "Signing secret for this webhook. Copy it now; you'll need it to check signatures." };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function deleteWebhookAction(appId: string, webhookId: string) {
  const s = await requireDevSession(`/apps/${appId}`);
  await deleteWebhook(s.userId, appId, webhookId);
  revalidatePath(appPath(appId));
  back(appId, { saved: "1" });
}

export async function testWebhookAction(appId: string, webhookId: string) {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    await testWebhook(s.userId, appId, webhookId);
  } catch (e) {
    back(appId, { error: msg(e) });
  }
  back(appId, { saved: "ping" });
}

export async function rotateSecretAction(appId: string, _prev: SecretState): Promise<SecretState> {
  const s = await requireDevSession(`/apps/${appId}`);
  try {
    return { secret: await rotateClientSecret(s.userId, appId), note: "Client secret for Login with KOBA. Keep it on your server; copy it now." };
  } catch (e) {
    return { error: msg(e) };
  }
}

export async function suspendAction(appId: string, fd: FormData) {
  const s = await requireDevSession("/staff");
  const suspend = fd.get("suspend") === "1";
  try {
    await setAppSuspended(s.userId, appId, suspend, String(fd.get("reason") ?? ""));
  } catch (e) {
    redirect(`${devUrl("/staff")}?${new URLSearchParams({ error: msg(e) })}`);
  }
  revalidatePath("/developer/staff");
  redirect(`${devUrl("/staff")}?saved=1`);
}
