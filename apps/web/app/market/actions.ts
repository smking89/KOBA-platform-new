"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { UserError, recordSignal, startCheckout, startOrder } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { getSession } from "@/lib/session";

/** Buy one kit from its page. */
export async function buyAction(listingId: string, fd: FormData) {
  const base = process.env.WEB_URL ?? "";
  let url: string;
  try {
    const r = await startOrder(listingId, String(fd.get("gamertag") ?? ""), { success: `${base}/market/checkout/{CHECKOUT}`, cancel: `${base}/market/${listingId}` });
    url = r.url;
    const session = await getSession();
    await recordSignal({ type: "listing", id: listingId, kind: "click", actor: { userId: session?.userId, ip: clientIp(await headers()) } }).catch(() => false);
  } catch (e) {
    redirect(`/market/${listingId}?${new URLSearchParams({ error: e instanceof UserError ? e.message : "Checkout couldn't start. Try again." })}`);
  }
  redirect(url);
}

/** Pay for the cart (or Buy now on one kit): one Stripe Checkout, each seller paid after delivery. */
export async function checkoutAction(listingIds: string[], from: "cart" | "buy", fd: FormData) {
  const base = process.env.WEB_URL ?? "";
  const ids = Array.isArray(listingIds) ? listingIds.filter((x) => typeof x === "string").slice(0, 10) : [];
  const back = from === "buy" && ids[0] ? `/market/cart?only=${encodeURIComponent(ids[0])}` : "/market/cart";
  let url: string;
  try {
    const r = await startCheckout(ids, String(fd.get("gamertag") ?? ""), { success: `${base}/market/checkout/{CHECKOUT}?from=${from}`, cancel: `${base}${back}` });
    url = r.url;
    const session = await getSession();
    const ip = clientIp(await headers());
    for (const id of ids) await recordSignal({ type: "listing", id, kind: "click", actor: { userId: session?.userId, ip } }).catch(() => false);
  } catch (e) {
    const msg = e instanceof UserError ? e.message : "Checkout couldn't start. Try again.";
    redirect(`${back}${back.includes("?") ? "&" : "?"}${new URLSearchParams({ error: msg })}`);
  }
  redirect(url);
}
