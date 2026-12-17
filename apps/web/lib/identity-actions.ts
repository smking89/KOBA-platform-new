"use server";

import { revalidatePath } from "next/cache";
import { UserError, cancelIdentityChallenge, isPlatform, startIdentityChallenge, unlinkIdentity } from "@kobabot/core";
import { requireSession } from "@/lib/session";

/** Starts KOBA's random in-game challenge. Returns an error text the player can act on, or "" when it started. */
export async function startIdentityAction(_prev: string, form: FormData): Promise<string> {
  const s = await requireSession("/me/profile");
  try {
    await startIdentityChallenge(s.userId, { platform: form.get("platform"), name: form.get("name"), serverId: form.get("server"), source: "web" });
  } catch (e) {
    if (e instanceof UserError) return e.message;
    throw e;
  }
  revalidatePath("/me/profile");
  return "";
}

export async function cancelIdentityAction() {
  const s = await requireSession("/me/profile");
  await cancelIdentityChallenge(s.userId);
  revalidatePath("/me/profile");
}

export async function unlinkIdentityAction(form: FormData) {
  const s = await requireSession("/me/profile");
  const platform = form.get("platform");
  if (isPlatform(platform)) await unlinkIdentity(s.userId, platform);
  revalidatePath("/me/profile");
}
