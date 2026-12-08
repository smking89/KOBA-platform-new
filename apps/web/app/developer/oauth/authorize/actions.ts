"use server";

import { redirect } from "next/navigation";
import { checkAuthorize, issueCode } from "@kobabot/core";
import { requireSession } from "@/lib/session";

/** The player allowed or cancelled. Everything is checked again: the form's values come from the browser. */
export async function answerAuthorize(fd: FormData) {
  const session = await requireSession();
  const q = new URLSearchParams(String(fd.get("q") ?? ""));
  const check = await checkAuthorize(q);
  const back = new URL(check.redirectUri);
  if (fd.get("answer") === "allow") {
    const code = await issueCode({ appId: check.app.id, user: { id: session.userId, username: session.username, avatar: session.avatar }, scopes: check.scopes, redirectUri: check.redirectUri, challenge: check.challenge });
    back.searchParams.set("code", code);
  } else {
    back.searchParams.set("error", "access_denied");
  }
  if (check.state) back.searchParams.set("state", check.state);
  redirect(back.toString());
}
