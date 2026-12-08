"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { UserError, recordSignal, startOrder } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { getSession } from "@/lib/session";

export async function buyAction(listingId: string, fd: FormData) {
  const base = process.env.WEB_URL ?? "";
  let url: string;
  try {
    const r = await startOrder(listingId, String(fd.get("gamertag") ?? ""), { success: `${base}/market/order/{ORDER}`, cancel: `${base}/market/${listingId}` });
    url = r.url;
    const session = await getSession();
    await recordSignal({ type: "listing", id: listingId, kind: "click", actor: { userId: session?.userId, ip: clientIp(await headers()) } }).catch(() => false);
  } catch (e) {
    redirect(`/market/${listingId}?${new URLSearchParams({ error: e instanceof UserError ? e.message : "Checkout couldn't start. Try again." })}`);
  }
  redirect(url);
}
