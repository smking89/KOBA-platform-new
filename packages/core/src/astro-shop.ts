/**
 * The KOBA cosmetics shop: KOBA's own animated Astro looks, sold for real money through Stripe (Checkout on KOBA's own
 * account, an inline price, no Stripe product needed). KOBA coins are never used for cosmetics.
 *
 * What's for sale: each themed bundle (decoration + effect + card background) and each animated piece on its own.
 * Buying is a shortcut: every piece can still be won on the wheel. Not for sale: pass looks (Astro pass), streak looks
 * and jackpot looks (earned only, so they stay something to show off).
 *
 * Prices: bundles ASTRO_SHOP_BUNDLE_CENTS (default 499), pieces ASTRO_SHOP_PIECE_CENTS (default 199). A bundle never
 * costs more than its pieces you don't own yet. Bought looks are kept for good, on the central KOBA account, so they
 * show in the KOBA app, on the site and in Rivals.
 *
 * No live money until koba says go: with an sk_live_ key, sales stay closed unless ASTRO_SHOP_LIVE=1.
 * The phone apps never link to buying (App Store / Google Play rules): they only show what you own.
 */
import { ALL_LOOKS, LOOKS, LOOK_SETS, type Look, type LookSet, changeAstro, getAstro } from "./astro";
import { prisma } from "./db";
import { UserError } from "./errors";
import { giveCreatorCosmetic, payOutCreatorSale } from "./creator-cosmetics";
import { createStripe, stripeConfigured } from "./stripe";

const cents = (v: string | undefined, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 50 && n <= 100_000 ? n : fallback;
};
export const astroShopPrices = (env: Record<string, string | undefined> = process.env) => ({ bundle: cents(env.ASTRO_SHOP_BUNDLE_CENTS, 499), piece: cents(env.ASTRO_SHOP_PIECE_CENTS, 199) });

/** Looks the shop sells: earnable (not pass), not streak or jackpot rewards, and animated or part of a bundle. */
export const astroForSale = (l: Look) => !l.pass && !l.streak && !l.jackpot && Boolean(l.fx || l.set);
export const ASTRO_SHOP_LOOKS = LOOKS.filter(astroForSale);
/** Bundles with something for sale (Astro Nebula is the pass, Jackpot is earned). */
export const ASTRO_SHOP_SETS = LOOK_SETS.filter((s) => ASTRO_SHOP_LOOKS.some((l) => l.set === s.id));

export type AstroShopItem = {
  id: string;
  kind: "bundle" | "look";
  name: string;
  blurb: string;
  looks: Look[];
  /** Full price, and what this player pays (less when they already own some pieces). */
  priceCents: number;
  payCents: number;
  owned: boolean;
  ownedPieces: number;
};

/** The shop as one player sees it (owned = everything in it is already theirs). */
export function astroShopCatalogue(owned: string[], env: Record<string, string | undefined> = process.env): { bundles: AstroShopItem[]; looks: AstroShopItem[] } {
  const price = astroShopPrices(env);
  const has = new Set(owned);
  const bundles = ASTRO_SHOP_SETS.map((s: (typeof LOOK_SETS)[number]): AstroShopItem => {
    const looks = ASTRO_SHOP_LOOKS.filter((l) => l.set === s.id);
    const left = looks.filter((l) => !has.has(l.id)).length;
    return { id: `set:${s.id}`, kind: "bundle", name: `${s.name} bundle`, blurb: s.blurb, looks, priceCents: price.bundle, payCents: Math.min(price.bundle, left * price.piece), owned: left === 0, ownedPieces: looks.length - left };
  });
  const looks = ASTRO_SHOP_LOOKS.map((l): AstroShopItem => ({ id: `look:${l.id}`, kind: "look", name: l.name, blurb: ASTRO_SHOP_SETS.find((s) => s.id === l.set)?.name ?? "Animated look", looks: [l], priceCents: price.piece, payCents: price.piece, owned: has.has(l.id), ownedPieces: has.has(l.id) ? 1 : 0 }));
  return { bundles, looks };
}

export function astroShopItem(itemId: string, owned: string[], env: Record<string, string | undefined> = process.env) {
  const all = astroShopCatalogue(owned, env);
  return [...all.bundles, ...all.looks].find((i) => i.id === itemId) ?? null;
}

export function astroShopSalesReady(env: Record<string, string | undefined> = process.env): { ok: boolean; reason?: string } {
  if (!stripeConfigured()) return { ok: false, reason: "The shop isn't open for purchases yet. You can still win every look on the wheel." };
  if ((env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_") && env.ASTRO_SHOP_LIVE !== "1") return { ok: false, reason: "The shop isn't open for purchases yet. You can still win every look on the wheel." };
  return { ok: true };
}

type StripeLike = Pick<ReturnType<typeof createStripe>, "astroShopCheckout">;

/** Starts Stripe Checkout for a bundle or a look. The looks are given from the webhook, never here. */
export async function startAstroShopCheckout(accountId: string, itemId: string, urls: { success: string; cancel: string }, stripe: StripeLike = createStripe()) {
  const ready = astroShopSalesReady();
  if (!ready.ok) throw new UserError("astro_shop_sales", ready.reason!);
  const astro = await getAstro(accountId);
  const item = astroShopItem(String(itemId), astro.owned);
  if (!item) throw new UserError("astro_shop_item", "That isn't in the shop.");
  if (item.owned) throw new UserError("astro_shop_owned", "You already own this.");
  const lookIds = item.looks.filter((l) => !astro.owned.includes(l.id)).map((l) => l.id);
  const account = await prisma.kobaAccount.findUnique({ where: { id: accountId }, select: { email: true } });
  const purchase = await prisma.astroPurchase.create({ data: { accountId, itemId: item.id, lookIds, amountCents: item.payCents } });
  const session = await stripe.astroShopCheckout({
    purchaseId: purchase.id,
    accountId,
    name: `KOBA ${item.name}`,
    description: `${item.looks.map((l) => l.name).join(", ")}. Animated Astro looks for your KOBA card, kept for good, in the KOBA app, on the site and in KOBA Rivals.`,
    amountCents: item.payCents,
    currency: "usd",
    email: account?.email,
    successUrl: `${urls.success}${urls.success.includes("?") ? "&" : "?"}bought=${encodeURIComponent(purchase.id)}`,
    cancelUrl: urls.cancel,
  });
  await prisma.astroPurchase.update({ where: { id: purchase.id }, data: { checkoutSessionId: session.id } });
  return { url: session.url };
}

/**
 * From the Stripe webhook when a shop checkout is paid: marks it paid once (whatever Stripe retries) and adds the
 * looks to the player's central Astro store. Only the checkout session this purchase started, for its full amount.
 */
export async function markAstroPurchasePaid(input: { purchaseId: string; sessionId: string; paymentIntent: string | null; amountTotal: number | null | undefined }, now = Date.now()) {
  const row = await prisma.astroPurchase.findUnique({ where: { id: input.purchaseId } });
  if (!row || row.checkoutSessionId !== input.sessionId) return null;
  if (input.amountTotal != null && input.amountTotal < row.amountCents) return null;
  const won = await prisma.astroPurchase.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "paid", paidAt: new Date(now), paymentIntent: input.paymentIntent } });
  if (won.count !== 1) return row; // already given
  if (row.itemId.startsWith("creator:")) {
    // A creator cosmetic: the buyer gets it now, the creator is paid by a transfer (retried by the bot if it fails).
    await giveCreatorCosmetic(row.accountId, row.itemId.slice("creator:".length), now);
    await payOutCreatorSale(row.id).catch((e) => console.warn(`creator payout ${row.id}:`, e?.message ?? e));
    return { ...row, status: "paid" };
  }
  const known = new Set(ALL_LOOKS.map((l) => l.id));
  const looks = row.lookIds.filter((id) => known.has(id));
  await changeAstro(row.accountId, (a) => {
    a.owned = [...new Set([...a.owned, ...looks])];
    a.history = [{ at: now, label: `Bought: ${row.itemId.startsWith("set:") ? `${ASTRO_SHOP_SETS.find((s) => `set:${s.id}` === row.itemId)?.name ?? "a"} bundle` : ALL_LOOKS.find((l) => `look:${l.id}` === row.itemId)?.name ?? "a look"}` }, ...a.history].slice(0, 10);
  });
  return { ...row, status: "paid" };
}

/** A player's paid shop orders, newest first. */
export const astroPurchases = (accountId: string) => prisma.astroPurchase.findMany({ where: { accountId, status: "paid" }, orderBy: { paidAt: "desc" }, take: 20 });

export type { LookSet };
