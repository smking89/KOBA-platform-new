"use server";

import { redirect } from "next/navigation";
import { UserError, setAccountType, addEmail, checkLoginCode, discordIdOfAccount, removeEmail, renameAccount, sendLoginCode, signInWithEmail, unlinkDiscord } from "@kobabot/core";
import { revalidatePath } from "next/cache";
import { afterSignInUrl } from "./after-sign-in";
import { safeNext } from "./safe-next";
import { createSession, requireSession, sessionDiscordId } from "./session";

export interface CodeState {
  step: "email" | "code";
  email: string;
  error: string;
}

/**
 * Email sign-in, two steps on one form: send a 6-digit code, then check it. With mode=add, the proven email is added
 * to the signed-in account instead of signing in.
 */
export async function emailCodeAction(prev: CodeState, form: FormData): Promise<CodeState> {
  const mode = form.get("mode") === "add" ? "add" : "login";
  const next = safeNext(String(form.get("next") ?? ""));
  let go = "/me";
  try {
    if (form.get("intent") === "send" || prev.step === "email") {
      const { email } = await sendLoginCode(form.get("email"));
      return { step: "code", email, error: "" };
    }
    const email = await checkLoginCode(prev.email, form.get("code"));
    if (mode === "add") {
      const s = await requireSession("/me/profile");
      await addEmail(s.userId, email, sessionDiscordId(s) ? { id: sessionDiscordId(s)!, name: s.username, avatar: s.avatar } : undefined);
      revalidatePath("/me/profile");
      return { step: "email", email: "", error: "" };
    }
    const { account } = await signInWithEmail(email);
    await createSession({ userId: account.id, username: account.name, avatar: account.avatar, discordId: await discordIdOfAccount(account.id), via: "email", guildIds: [] });
    go = afterSignInUrl(account, next);
  } catch (e) {
    if (e instanceof UserError) return { ...prev, step: prev.step === "code" && e.code !== "slow_down" ? "code" : prev.step, error: e.message };
    throw e;
  }
  redirect(go);
}

export async function removeEmailAction() {
  const s = await requireSession("/me/profile");
  try {
    await removeEmail(s.userId);
  } catch (e) {
    if (e instanceof UserError) redirect(`/me/profile?${new URLSearchParams({ account_error: e.message })}#sign-in`);
    throw e;
  }
  revalidatePath("/me/profile");
}

export async function unlinkDiscordAction() {
  const s = await requireSession("/me/profile");
  try {
    await unlinkDiscord(s.userId);
  } catch (e) {
    if (e instanceof UserError) redirect(`/me/profile?${new URLSearchParams({ account_error: e.message })}#sign-in`);
    throw e;
  }
  await createSession({ ...s, discordId: null, guildIds: [] });
  revalidatePath("/me/profile");
}

export async function renameAccountAction(form: FormData) {
  const s = await requireSession("/me/profile");
  try {
    const a = await renameAccount(s.userId, form.get("name"));
    await createSession({ ...s, username: a.name });
  } catch (e) {
    if (e instanceof UserError) redirect(`/me/profile?${new URLSearchParams({ account_error: e.message })}#sign-in`);
    throw e;
  }
  revalidatePath("/me/profile");
}

export async function setAccountTypeAction(form: FormData) {
  const s = await requireSession("/me/profile");
  await setAccountType(s.userId, form.get("type")).catch(() => undefined);
  revalidatePath("/me/profile");
}
