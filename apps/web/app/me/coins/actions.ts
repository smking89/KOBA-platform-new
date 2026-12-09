"use server";

import { redirect } from "next/navigation";
import { UserError, grantKobaCoins, reverseKobaCoinEntry, startCoinPurchase } from "@kobabot/core";
import { requireSession } from "@/lib/session";

/** Buy one coin pack: Stripe Checkout. The coins arrive from the webhook once Stripe says it's paid. */
export async function buyCoinsAction(packIndex: number, fd: FormData) {
  const s = await requireSession("/me/coins");
  if (fd.get("agree") !== "on") redirect(`/me/coins?${new URLSearchParams({ error: "Tick the box to say you understand coins are non-refundable." })}`);
  const base = process.env.WEB_URL ?? "";
  let url: string;
  try {
    url = (await startCoinPurchase(s.userId, packIndex, { success: `${base}/me/coins?bought={PURCHASE}`, cancel: `${base}/me/coins?cancelled=1` })).url;
  } catch (e) {
    redirect(`/me/coins?${new URLSearchParams({ error: e instanceof UserError ? e.message : "Checkout couldn't start. Try again." })}`);
  }
  redirect(url);
}

export async function grantCoinsAction(fd: FormData) {
  const s = await requireSession("/me/coins/staff");
  const userId = String(fd.get("userId") ?? "").trim();
  try {
    await grantKobaCoins(s.userId, userId, Number(fd.get("amount")), String(fd.get("note") ?? ""));
  } catch (e) {
    redirect(`/me/coins/staff?${new URLSearchParams({ user: userId, error: e instanceof UserError ? e.message : "That didn't work." })}`);
  }
  redirect(`/me/coins/staff?${new URLSearchParams({ user: userId, saved: "1" })}`);
}

export async function reverseCoinsAction(entryId: string, userId: string, fd: FormData) {
  const s = await requireSession("/me/coins/staff");
  try {
    await reverseKobaCoinEntry(s.userId, entryId, String(fd.get("note") ?? ""));
  } catch (e) {
    redirect(`/me/coins/staff?${new URLSearchParams({ user: userId, error: e instanceof UserError ? e.message : "That didn't work." })}`);
  }
  redirect(`/me/coins/staff?${new URLSearchParams({ user: userId, saved: "1" })}`);
}
