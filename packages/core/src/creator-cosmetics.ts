/**
 * Creator cosmetics in the KOBA shop (koba chose "Both", 2026-12-18): looks made by KOBA creators, sold next to KOBA's
 * own bundles for real money through Stripe.
 *
 * - What a creator can make: an avatar decoration (a square picture drawn over the avatar, transparent around it) or a
 *   card background (a 3:1 picture behind the card). Animated GIF / WebP stay animated.
 * - Every upload goes through uploads.ts (type check, virus scan, redrawn as WebP with metadata stripped), then waits
 *   for KOBA staff review. Only approved ("live") cosmetics are shown or sold, and staff can take one down any time.
 * - Payment: the buyer pays KOBA (Checkout on KOBA's account), then the creator gets a Stripe transfer to their
 *   connected account (the same one the marketplace uses, set up on /market/sell). KOBA keeps 2.5% from verified
 *   creators and 3.5% from everyone else (koba's creator fee), on top of nothing else.
 * - Bought cosmetics are kept for good on the central KOBA account (AstroState.creator), so they show in the KOBA app,
 *   on the site and in Rivals. KOBA coins are never used. Closed until the shop is live (astroShopSalesReady).
 */
import { CREATOR_KINDS, type CreatorKind, changeAstro, getAstro } from "./astro";
import { astroShopSalesReady } from "./astro-shop";
import { prisma } from "./db";
import { isDevStaff } from "./developer";
import { UserError } from "./errors";
import { createStripe } from "./stripe";
import { checkUpload } from "./uploads";
import { verificationStatus } from "./verified-accounts";

export const CREATOR_PRICE = { minCents: 99, maxCents: 1999 } as const;
/** KOBA's cut of a creator sale, in basis points: verified creators 2.5%, everyone else 3.5%. */
export const CREATOR_FEE_BPS = { verified: 250, unverified: 350 } as const;

/** What each kind is, for the upload form (sizes come from uploads.ts PROFILE_MEDIA: avatar / banner). */
export const CREATOR_SPECS: Record<CreatorKind, { label: string; upload: "avatar" | "banner"; size: string; tips: string[] }> = {
  decoration: {
    label: "Avatar decoration",
    upload: "avatar",
    size: "Square, at least 128 x 128 (512 x 512 is best). PNG, GIF or WebP, up to 4 MB, up to 200 frames.",
    tips: [
      "Keep the middle clear: the avatar shows through a circle about two thirds of the picture wide.",
      "Use a transparent background, so only your art sits on the avatar.",
      "Let the art spill past the avatar's edge: that's what makes a decoration stand out.",
    ],
  },
  background: {
    label: "Card background",
    upload: "banner",
    size: "Wide 3:1, at least 960 x 240 (1500 x 500 is best). JPEG, PNG, GIF or WebP, up to 8 MB.",
    tips: ["Keep it dark or soft in the middle, so names and numbers stay readable.", "Slow, gentle motion looks best behind a card."],
  },
};

/** The rules every creator agrees to; staff review against these. */
export const CREATOR_RULES = [
  "Your own original art only. No logos, characters or art from other games, brands, films or people.",
  "Nothing sexual, hateful, violent to real people, or about drugs or gambling.",
  "No text that advertises, links somewhere, or impersonates KOBA or staff.",
  "No flashing faster than 3 times a second.",
  "Staff review every upload before it goes on sale, and can take any look down.",
] as const;

const clean = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** KOBA's fee on one sale for this creator. */
export async function creatorFeeCents(creatorId: string, amountCents: number) {
  const verified = await verificationStatus(creatorId).then((s) => s.verified).catch(() => false);
  return Math.round((amountCents * (verified ? CREATOR_FEE_BPS.verified : CREATOR_FEE_BPS.unverified)) / 10_000);
}

/** A creator uploads a cosmetic. It waits for staff review before anyone can see or buy it. */
export async function submitCosmetic(creatorId: string, input: { kind: unknown; name: unknown; description?: unknown; priceCents: unknown }, bytes: Uint8Array, filename: string) {
  const kind = String(input.kind) as CreatorKind;
  if (!CREATOR_KINDS.includes(kind)) throw new UserError("kind", "Pick an avatar decoration or a card background.");
  const name = clean(input.name, 40);
  if (name.length < 3) throw new UserError("name", "Give it a name (3 to 40 characters).");
  const price = Math.round(Number(input.priceCents));
  if (!Number.isFinite(price) || price < CREATOR_PRICE.minCents || price > CREATOR_PRICE.maxCents) throw new UserError("price", `Pick a price from $${(CREATOR_PRICE.minCents / 100).toFixed(2)} to $${(CREATOR_PRICE.maxCents / 100).toFixed(2)}.`);
  const pending = await prisma.creatorCosmetic.count({ where: { creatorId, status: "review" } });
  if (pending >= 10) throw new UserError("busy", "You have 10 looks waiting for review. Wait for those first.");
  const checked = await checkUpload({ guildId: null, userId: creatorId, source: "web", purpose: `cosmetic-${kind}`, filename }, bytes, CREATOR_SPECS[kind].upload);
  if (checked.kind !== "avatar" && checked.kind !== "banner") throw new UserError("upload", "That picture couldn't be used.");
  return prisma.creatorCosmetic.create({
    data: { creatorId, kind, name, description: clean(input.description, 200), image: new Uint8Array(checked.webp), imageSha: checked.sha256, animated: checked.animated, priceCents: price },
    select: { id: true, status: true },
  });
}

const card = { id: true, creatorId: true, kind: true, name: true, description: true, animated: true, priceCents: true, status: true, reviewNote: true, sales: true, createdAt: true } as const;

export const myCosmetics = (creatorId: string) => prisma.creatorCosmetic.findMany({ where: { creatorId, status: { not: "removed" } }, orderBy: { createdAt: "desc" }, select: card });
export const liveCosmetics = (take = 60) => prisma.creatorCosmetic.findMany({ where: { status: "live" }, orderBy: [{ sales: "desc" }, { createdAt: "desc" }], take, select: card });
export const cosmeticsByIds = (ids: string[]) => (ids.length ? prisma.creatorCosmetic.findMany({ where: { id: { in: ids.slice(0, 500) } }, select: card }) : Promise.resolve([]));

/** The picture, for /api/cosmetics/[id]/image: live ones for anyone, others only for their creator and staff. */
export async function cosmeticImage(id: string, viewerId?: string | null) {
  const row = await prisma.creatorCosmetic.findUnique({ where: { id: String(id).slice(0, 64) }, select: { image: true, status: true, creatorId: true } });
  if (!row) return null;
  if (row.status === "live" || (viewerId && (viewerId === row.creatorId || isDevStaff(viewerId)))) return row.image;
  return null;
}

// ── Staff review ──

export const reviewQueue = () => prisma.creatorCosmetic.findMany({ where: { status: "review" }, orderBy: { createdAt: "asc" }, take: 50, select: card });

/** Staff approve (live), reject (with a note the creator sees) or take down (removed) a cosmetic. */
export async function reviewCosmetic(staffId: string, id: string, decision: "live" | "rejected" | "removed", note = "") {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can review cosmetics.");
  if (!["live", "rejected", "removed"].includes(decision)) throw new UserError("decision", "Pick approve, reject or take down.");
  if (decision === "rejected" && clean(note, 300).length < 3) throw new UserError("note", "Say why, so the creator can fix it.");
  return prisma.creatorCosmetic.update({ where: { id }, data: { status: decision, reviewNote: clean(note, 300), reviewedBy: staffId, reviewedAt: new Date() }, select: card });
}

/** A creator takes their own cosmetic off sale. Buyers keep it. */
export async function withdrawCosmetic(creatorId: string, id: string) {
  const r = await prisma.creatorCosmetic.updateMany({ where: { id, creatorId, status: { in: ["review", "live", "rejected"] } }, data: { status: "removed" } });
  if (!r.count) throw new UserError("cosmetic", "That isn't one of your looks.");
}

// ── Buying ──

type StripeLike = Pick<ReturnType<typeof createStripe>, "astroShopCheckout" | "chargeOf" | "transfer">;

/** Starts Stripe Checkout for a creator cosmetic. It's added (and the creator paid) once Stripe says it's paid. */
export async function startCreatorCheckout(accountId: string, cosmeticId: string, urls: { success: string; cancel: string }, stripe: StripeLike = createStripe()) {
  const ready = astroShopSalesReady();
  if (!ready.ok) throw new UserError("astro_shop_sales", ready.reason!);
  const c = await prisma.creatorCosmetic.findUnique({ where: { id: String(cosmeticId) }, select: { ...card } });
  if (!c || c.status !== "live") throw new UserError("cosmetic", "That look isn't for sale.");
  if (c.creatorId === accountId) throw new UserError("cosmetic", "That's your own look: it's already yours to wear.");
  const astro = await getAstro(accountId);
  if (astro.creator.includes(c.id)) throw new UserError("cosmetic", "You already own this.");
  const seller = await prisma.marketSeller.findUnique({ where: { id: c.creatorId } });
  if (!seller?.stripeAccountId || !seller.payoutsEnabled) throw new UserError("cosmetic", "This creator can't take payments yet.");
  const [account, feeCents] = await Promise.all([prisma.kobaAccount.findUnique({ where: { id: accountId }, select: { email: true } }), creatorFeeCents(c.creatorId, c.priceCents)]);
  const purchase = await prisma.astroPurchase.create({ data: { accountId, itemId: `creator:${c.id}`, lookIds: [], amountCents: c.priceCents, feeCents, creatorId: c.creatorId } });
  const session = await stripe.astroShopCheckout({
    purchaseId: purchase.id,
    accountId,
    name: c.name,
    description: `${CREATOR_SPECS[c.kind as CreatorKind]?.label ?? "Look"} by ${seller.name}, for your KOBA card. Kept for good, in the KOBA app, on the site and in KOBA Rivals.`,
    amountCents: c.priceCents,
    currency: "usd",
    email: account?.email,
    successUrl: `${urls.success}${urls.success.includes("?") ? "&" : "?"}bought=${encodeURIComponent(purchase.id)}`,
    cancelUrl: urls.cancel,
  });
  await prisma.astroPurchase.update({ where: { id: purchase.id }, data: { checkoutSessionId: session.id } });
  return { url: session.url };
}

/** After a paid creator purchase (astro-shop.ts markAstroPurchasePaid): the buyer gets the look. */
export async function giveCreatorCosmetic(accountId: string, cosmeticId: string, now = Date.now()) {
  const c = await prisma.creatorCosmetic.update({ where: { id: cosmeticId }, data: { sales: { increment: 1 } }, select: { name: true } }).catch(() => null);
  await changeAstro(accountId, (a) => {
    if (!a.creator.includes(cosmeticId)) a.creator.push(cosmeticId);
    a.history = [{ at: now, label: `Bought: ${c?.name ?? "a creator look"}` }, ...a.history].slice(0, 10);
  });
}

/** Pays the creator their share of one paid sale. Safe to retry (keyed by purchase); the bot retries unpaid ones. */
export async function payOutCreatorSale(purchaseId: string, stripe: StripeLike = createStripe()) {
  const p = await prisma.astroPurchase.findUnique({ where: { id: purchaseId } });
  if (!p || p.status !== "paid" || !p.creatorId || p.transferId || !p.paymentIntent) return p;
  const seller = await prisma.marketSeller.findUnique({ where: { id: p.creatorId } });
  if (!seller?.stripeAccountId) throw new Error("The creator has no Stripe account.");
  const charge = await stripe.chargeOf(p.paymentIntent);
  if (!charge) throw new Error("No charge yet.");
  const t = await stripe.transfer({ amountCents: p.amountCents - p.feeCents, currency: p.currency, destination: seller.stripeAccountId, sourceCharge: charge, group: `cosmetic-${p.id}`, orderId: `cosmetic-${p.id}` });
  return prisma.astroPurchase.update({ where: { id: p.id }, data: { transferId: t.id } });
}

/** Paid creator sales whose creator hasn't been paid yet (for the bot's payout job). */
export const creatorSalesToPayOut = (limit = 20) => prisma.astroPurchase.findMany({ where: { status: "paid", creatorId: { not: null }, transferId: null }, take: limit, select: { id: true } });

/** A creator's earnings: paid sales, what they got, and what's still on its way. */
export async function creatorEarnings(creatorId: string) {
  const rows = await prisma.astroPurchase.findMany({ where: { creatorId, status: "paid" }, select: { amountCents: true, feeCents: true, transferId: true } });
  return {
    sales: rows.length,
    earnedCents: rows.reduce((s, r) => s + r.amountCents - r.feeCents, 0),
    pendingCents: rows.filter((r) => !r.transferId).reduce((s, r) => s + r.amountCents - r.feeCents, 0),
  };
}
