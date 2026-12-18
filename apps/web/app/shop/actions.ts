"use server";

import { redirect } from "next/navigation";
import { UserError, startAstroShopCheckout } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** Buy a bundle or a look: Stripe Checkout. The looks are added once Stripe says it's paid (the webhook). */
export async function buyAction(itemId: string) {
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent("/shop")}`);
  const base = process.env.WEB_URL ?? "";
  let url: string;
  try {
    url = (await startAstroShopCheckout(s.userId, itemId, { success: `${base}/shop`, cancel: `${base}/shop?cancelled=1` })).url;
  } catch (e) {
    redirect(`/shop?${new URLSearchParams({ error: e instanceof UserError ? e.message : "Checkout couldn't start. Try again." })}`);
  }
  redirect(url);
}
