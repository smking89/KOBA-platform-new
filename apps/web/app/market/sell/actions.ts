"use server";

import { redirect } from "next/navigation";
import { UserError, createListing, setListingCover, createStripe, decodeKit, ensureSeller, prisma, startClaim, verifyClaim } from "@kobabot/core";
import { requireSession } from "@/lib/session";

function back(p: Record<string, string>): never {
  redirect(`/market/sell?${new URLSearchParams(p)}`);
}
const err = (e: unknown) => (e instanceof UserError ? e.message : "Something went wrong. Try again.");

export async function connectStripeAction(fd: FormData) {
  const session = await requireSession("/market/sell");
  const seller = await ensureSeller(session.userId, session.username);
  const email = String(fd.get("email") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back({ error: "Enter a valid email." });
  const base = process.env.WEB_URL ?? "";
  let url = "";
  try {
    const stripe = createStripe();
    const account = seller.stripeAccountId ?? (await stripe.createSellerAccount({ email, name: seller.name })).id;
    if (!seller.stripeAccountId) await prisma.marketSeller.update({ where: { id: seller.id }, data: { stripeAccountId: account } });
    url = (await stripe.onboardingLink(account, `${base}/market/sell/stripe`, `${base}/market/sell/stripe?refresh=1`)).url;
  } catch (e) {
    back({ error: e instanceof Error ? e.message : "Stripe couldn't start." });
  }
  redirect(url);
}

export async function claimAction(fd: FormData) {
  const session = await requireSession("/market/sell");
  let id = "";
  try {
    const c = await startClaim({ ownerId: session.userId, host: String(fd.get("host") ?? ""), port: Number(fd.get("port")), password: String(fd.get("password") ?? "") });
    id = c.id;
  } catch (e) {
    back({ error: err(e) });
  }
  back({ saved: "code", claim: id });
}

export async function verifyAction(claimId: string, fd: FormData) {
  const session = await requireSession("/market/sell");
  try {
    await verifyClaim(session.userId, claimId, String(fd.get("code") ?? ""));
  } catch (e) {
    back({ error: err(e), claim: claimId });
  }
  back({ saved: "claim" });
}

export async function listAction(kitCode: string, fd: FormData) {
  const session = await requireSession("/market/sell");
  await ensureSeller(session.userId, session.username);
  const kit = decodeKit(kitCode);
  if (!kit) back({ error: "That kit link is broken. Open the kit builder again." });
  const priceCents = Math.round(Number(String(fd.get("price") ?? "").replace(",", ".")) * 100);
  let id = "";
  try {
    const l = await createListing(session.userId, {
      claimId: String(fd.get("claimId") ?? ""),
      title: String(fd.get("title") ?? ""),
      description: String(fd.get("description") ?? ""),
      kit,
      priceCents,
      hashtags: String(fd.get("hashtags") ?? ""),
      tags: fd.getAll("tags").map(String),
    });
    id = l.id;
  } catch (e) {
    back({ error: err(e), kit: kitCode });
  }
  redirect(id ? `/market/sell?saved=listing` : "/market/sell");
}

export async function coverAction(listingId: string, fd: FormData) {
  const session = await requireSession("/market/sell");
  const file = fd.get("cover");
  if (!(file instanceof File) || file.size === 0) back({ error: "Pick a picture first." });
  if (file.size > 8 * 1024 * 1024) back({ error: "Pictures can be up to 8 MB." });
  try {
    await setListingCover(session.userId, listingId, new Uint8Array(await file.arrayBuffer()), file.name);
  } catch (e) {
    back({ error: err(e) });
  }
  back({ saved: "cover" });
}
