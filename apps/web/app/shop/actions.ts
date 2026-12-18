"use server";

import { redirect } from "next/navigation";
import { UserError, ensureSeller, reviewCosmetic, startAstroShopCheckout, startCreatorCheckout, submitCosmetic, withdrawCosmetic } from "@kobabot/core";
import { getSession, requireSession } from "@/lib/session";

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

const msg = (e: unknown, fallback: string) => (e instanceof UserError ? e.message : fallback);

/** Buy a creator's cosmetic: Stripe Checkout; the creator is paid by a transfer once it's paid. */
export async function buyCreatorAction(cosmeticId: string) {
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent("/shop#creators")}`);
  const base = process.env.WEB_URL ?? "";
  let url: string;
  try {
    url = (await startCreatorCheckout(s.userId, cosmeticId, { success: `${base}/shop`, cancel: `${base}/shop?cancelled=1` })).url;
  } catch (e) {
    redirect(`/shop?${new URLSearchParams({ error: msg(e, "Checkout couldn't start. Try again.") })}#creators`);
  }
  redirect(url);
}

/** A creator uploads a cosmetic for review. */
export async function submitCosmeticAction(fd: FormData) {
  const s = await requireSession("/shop/create");
  const file = fd.get("image");
  const back = (q: Record<string, string>) => redirect(`/shop/create?${new URLSearchParams(q)}`);
  if (!(file instanceof File) || file.size === 0) back({ error: "Pick a picture first." });
  const f = file as File;
  if (f.size > 8 * 1024 * 1024) back({ error: "Pictures can be up to 8 MB." });
  if (fd.get("rules") !== "on") back({ error: "Tick the box to agree to the creator rules." });
  try {
    await ensureSeller(s.userId, s.username);
    await submitCosmetic(s.userId, { kind: fd.get("kind"), name: fd.get("name"), description: fd.get("description"), priceCents: Math.round(Number(fd.get("price")) * 100) }, new Uint8Array(await f.arrayBuffer()), f.name);
  } catch (e) {
    back({ error: msg(e, "That upload didn't work. Try again.") });
  }
  back({ saved: "1" });
}

export async function withdrawCosmeticAction(id: string) {
  const s = await requireSession("/shop/create");
  try {
    await withdrawCosmetic(s.userId, id);
  } catch (e) {
    redirect(`/shop/create?${new URLSearchParams({ error: msg(e, "That didn't work.") })}`);
  }
  redirect("/shop/create?removed=1");
}

/** KOBA staff: approve, reject (with a note) or take down a creator cosmetic. */
export async function reviewCosmeticAction(id: string, fd: FormData) {
  const s = await requireSession("/shop/review");
  try {
    await reviewCosmetic(s.userId, id, String(fd.get("decision")) as "live" | "rejected" | "removed", String(fd.get("note") ?? ""));
  } catch (e) {
    redirect(`/shop/review?${new URLSearchParams({ error: msg(e, "That didn't work.") })}`);
  }
  redirect("/shop/review?done=1");
}
