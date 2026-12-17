"use server";

import { redirect } from "next/navigation";
import { UserError, dashboardFor, ensureAccount, setAccountType } from "@kobabot/core";
import { safeNext } from "@/lib/safe-next";
import { requireSession, sessionDiscordId } from "@/lib/session";

/** Saves Player or Business, then goes on: back to where sign-in was heading, or to the new dashboard. */
export async function chooseTypeAction(form: FormData) {
  const s = await requireSession("/welcome");
  const discordId = sessionDiscordId(s);
  await ensureAccount(s.userId, discordId ? { id: discordId, name: s.username, avatar: s.avatar } : undefined);
  let type;
  try {
    type = await setAccountType(s.userId, form.get("type"));
  } catch (e) {
    if (e instanceof UserError) redirect("/welcome");
    throw e;
  }
  const next = safeNext(String(form.get("next") ?? ""));
  redirect(next && next !== "/" ? next : dashboardFor(type));
}
