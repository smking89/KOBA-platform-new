import type { VipItem, VipPurchase, VipStoreSettings } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { createStripe, stripeConfigured, vipFeeCents } from "./stripe";

/**
 * VIP store (ASTRObot parity). Owners sell Discord roles (VIP, priority queue...) for real money.
 * Payments are Stripe only: the buyer pays on Stripe Checkout and the money goes to the owner's own
 * Stripe connected account (the same Stripe Connect setup as the marketplace). When Stripe's webhook
 * confirms the payment the purchase is "paid" and the bot adds the role within a minute. Roles with days
 * run out by themselves; members get a reminder 3 days before. Refunds go back through Stripe.
 * Sell cosmetic or convenience perks only (Facepunch's rules for console servers).
 */

export type { VipItem, VipPurchase, VipStoreSettings };

export const MAX_VIP_ITEMS = 25;
const REMIND_MS = 3 * 86_400_000;
/** Stripe Checkout links last 24 hours; an unpaid purchase is cancelled after that. */
const UNPAID_MS = 24 * 3_600_000;

export const VIP_CURRENCIES = [
  { id: "usd", sign: "$" },
  { id: "gbp", sign: "£" },
  { id: "eur", sign: "€" },
  { id: "cad", sign: "CA$" },
  { id: "aud", sign: "A$" },
] as const;
const signOf = (currency: string) => VIP_CURRENCIES.find((c) => c.id === currency)?.sign ?? "$";

export async function getVipSettings(guildId: string): Promise<VipStoreSettings> {
  return (await prisma.vipStoreSettings.findUnique({ where: { guildId } })) ?? { guildId, enabled: false, sellerId: null, currency: "usd", payUrl: null, payNote: "", currencySign: "$", updatedAt: new Date(0) };
}

export function formatPrice(cents: number, sign = "$") {
  return `${sign}${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

/** Whose Stripe account is paid, and whether Stripe has finished setting it up. */
export async function vipPayee(settings: Pick<VipStoreSettings, "sellerId">) {
  if (!settings.sellerId) return null;
  const seller = await prisma.marketSeller.findUnique({ where: { id: settings.sellerId } });
  if (!seller?.stripeAccountId) return null;
  return { id: seller.id, name: seller.name, account: seller.stripeAccountId, ready: seller.payoutsEnabled };
}

export async function saveVipSettings(guildId: string, input: { enabled: boolean; currency: string }) {
  const currency = VIP_CURRENCIES.find((c) => c.id === input.currency)?.id ?? "usd";
  const current = await getVipSettings(guildId);
  if (input.enabled) {
    if (!stripeConfigured()) throw new UserError("stripe", "Payments aren't set up on KOBA yet.");
    const payee = await vipPayee(current);
    if (!payee) throw new UserError("stripe", "Connect your Stripe account before opening the store.");
    if (!payee.ready) throw new UserError("stripe", "Stripe still needs a few details. Tap Finish Stripe setup first.");
  }
  const data = { enabled: input.enabled, currency, currencySign: signOf(currency) };
  return prisma.vipStoreSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** The dashboard user who connected Stripe becomes the payee. */
export const setVipPayee = (guildId: string, sellerId: string) =>
  prisma.vipStoreSettings.upsert({ where: { guildId }, create: { guildId, sellerId }, update: { sellerId } });

export async function saveVipItem(guildId: string, input: { name: string; description: string; price: number; roleId: string; days: number; stock: number | null; enabled: boolean }, id?: string) {
  const name = input.name.trim().slice(0, 60);
  if (name.length < 2) throw new UserError("name", "Give the item a name.");
  const priceCents = Math.round(Number(input.price) * 100);
  if (!Number.isFinite(priceCents) || priceCents < 50 || priceCents > 100_000_00) throw new UserError("price", "Set a price from 0.50 to 100,000.");
  if (!/^\d{5,25}$/.test(input.roleId)) throw new UserError("role", "Pick the role the item gives.");
  const data = {
    name,
    description: input.description.trim().slice(0, 300),
    priceCents,
    roleId: input.roleId,
    days: Math.max(0, Math.min(3650, Math.round(Number(input.days) || 0))),
    stock: input.stock == null || !Number.isFinite(input.stock) ? null : Math.max(0, Math.min(100_000, Math.round(input.stock))),
    enabled: input.enabled,
  };
  if (id) {
    const it = await prisma.vipItem.findFirst({ where: { id, guildId } });
    if (!it) throw new UserError("gone", "That item is gone.");
    return prisma.vipItem.update({ where: { id }, data });
  }
  if ((await prisma.vipItem.count({ where: { guildId } })) >= MAX_VIP_ITEMS) throw new UserError("too_many", `Up to ${MAX_VIP_ITEMS} VIP items.`);
  return prisma.vipItem.create({ data: { guildId, ...data } });
}

export const vipItems = (guildId: string, all = false) => prisma.vipItem.findMany({ where: { guildId, ...(all ? {} : { enabled: true }) }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });

/**
 * Starts a purchase and makes its Stripe Checkout link. Pressing Buy again while one is waiting gives
 * the same link back (Stripe's idempotency key is the purchase id).
 */
export async function startVipPurchase(guildId: string, itemId: string, buyerId: string, urls: { base: string }, stripe = createStripe()) {
  const s = await getVipSettings(guildId);
  if (!s.enabled) throw new UserError("off", "The VIP store is closed.");
  const payee = await vipPayee(s);
  if (!payee?.ready) throw new UserError("stripe", "The VIP store can't take payments right now. Ask the owner to finish Stripe setup.");
  const item = await prisma.vipItem.findFirst({ where: { id: itemId, guildId, enabled: true } });
  if (!item) throw new UserError("gone", "That item isn't for sale any more.");
  if (item.stock !== null && item.stock <= 0) throw new UserError("sold_out", `${item.name} is sold out.`);
  if (item.priceCents < 50) throw new UserError("price", "This item is too cheap for card payments. Ask the owner to raise the price.");
  const cutoff = new Date(Date.now() - UNPAID_MS + 3_600_000);
  const purchase =
    (await prisma.vipPurchase.findFirst({ where: { guildId, buyerId, itemId, status: "pending", createdAt: { gt: cutoff } } })) ??
    (await prisma.vipPurchase.create({ data: { guildId, itemId, itemName: item.name, priceCents: item.priceCents, roleId: item.roleId, days: item.days, buyerId } }));
  const session = await stripe.vipCheckout({
    name: `${item.name} (Discord role)`,
    description: item.description || undefined,
    amountCents: purchase.priceCents,
    currency: s.currency,
    feeCents: vipFeeCents(purchase.priceCents),
    destination: payee.account,
    purchaseId: purchase.id,
    successUrl: `${urls.base}/vip/${purchase.id}`,
    cancelUrl: `${urls.base}/vip/${purchase.id}?cancelled=1`,
  });
  if (purchase.checkoutId !== session.id) await prisma.vipPurchase.update({ where: { id: purchase.id }, data: { checkoutId: session.id } });
  return { purchase, item, settings: s, url: session.url };
}

/**
 * Stripe's webhook confirmed the payment. Moves the purchase to "paid" once, whatever Stripe retries;
 * the bot then adds the role. A payment for the wrong amount is kept pending for staff to look at.
 */
export async function markVipPaid(input: { purchaseId: string; sessionId: string; paymentIntent: string | null; amountTotal?: number | null }, now = new Date()) {
  const p = await prisma.vipPurchase.findUnique({ where: { id: input.purchaseId } });
  if (!p) return null;
  if (input.amountTotal != null && input.amountTotal !== p.priceCents) {
    console.warn(`vip: purchase ${p.id} paid ${input.amountTotal}, expected ${p.priceCents}`);
    return null;
  }
  const done = await prisma.vipPurchase.updateMany({
    where: { id: p.id, status: { in: ["pending", "cancelled"] } },
    data: { status: "paid", paidAt: now, checkoutId: input.sessionId, paymentIntent: input.paymentIntent },
  });
  if (!done.count) return null;
  await prisma.auditLog.create({ data: { guildId: p.guildId, actorId: p.buyerId, action: "vip.paid", target: p.buyerId, details: { purchaseId: p.id, item: p.itemName, priceCents: p.priceCents } } });
  return p;
}

/** Paid purchases whose role the bot still has to add. */
export const vipPaidToDeliver = () => prisma.vipPurchase.findMany({ where: { status: "paid" }, orderBy: { paidAt: "asc" }, take: 50 });

/** The bot added the role: marks it delivered, starts the clock and takes one from stock. */
export async function deliverVipPurchase(id: string, now = new Date()) {
  const p = await prisma.vipPurchase.findUnique({ where: { id } });
  if (!p) throw new UserError("gone", "That purchase is gone.");
  const claimed = await prisma.vipPurchase.updateMany({
    where: { id, status: "paid" },
    data: { status: "delivered", deliveredBy: "stripe", deliveredAt: now, expiresAt: p.days > 0 ? new Date(now.getTime() + p.days * 86_400_000) : null },
  });
  if (!claimed.count) return null;
  await prisma.vipItem.updateMany({ where: { id: p.itemId, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
  return prisma.vipPurchase.findUniqueOrThrow({ where: { id } });
}

/** Unpaid purchases older than a day: the Stripe link has run out. */
export async function cancelUnpaidVip(now = new Date()) {
  return (await prisma.vipPurchase.updateMany({ where: { status: "pending", createdAt: { lt: new Date(now.getTime() - UNPAID_MS) } }, data: { status: "cancelled" } })).count;
}

/** Refunds a paid or delivered purchase through Stripe, puts the stock back, and the bot takes the role. */
export async function refundVipPurchase(guildId: string, id: string, actorId: string, stripe = createStripe()) {
  const p = await prisma.vipPurchase.findFirst({ where: { id, guildId } });
  if (!p) throw new UserError("gone", "That purchase is gone.");
  if (p.status !== "delivered" && p.status !== "paid" && p.status !== "expired") throw new UserError("not_paid", "Only a paid purchase can be refunded.");
  if (!p.paymentIntent) throw new UserError("no_payment", "Stripe has no payment for this purchase.");
  await stripe.refund(p.paymentIntent, `koba-vip-refund-${p.id}`);
  const done = await prisma.vipPurchase.updateMany({ where: { id, status: p.status }, data: { status: "refunded", remindedAt: null } });
  if (!done.count) throw new UserError("done", "This purchase changed while refunding. Reload the page.");
  if (p.status === "delivered") await prisma.vipItem.updateMany({ where: { id: p.itemId, stock: { not: null } }, data: { stock: { increment: 1 } } });
  await prisma.auditLog.create({ data: { guildId, actorId, action: "vip.refund", target: p.buyerId, details: { purchaseId: id, priceCents: p.priceCents } } });
  return p;
}

/** Roles ending within 3 days that haven't had a reminder. */
export async function vipRemindersDue(now = new Date()) {
  return prisma.vipPurchase.findMany({ where: { status: "delivered", remindedAt: null, expiresAt: { gt: now, lte: new Date(now.getTime() + REMIND_MS) } }, take: 100 });
}
export const markVipReminded = (id: string, now = new Date()) => prisma.vipPurchase.update({ where: { id }, data: { remindedAt: now } });

/** Delivered roles whose time is up: marks them expired and returns them (the bot removes the role). */
export async function expireVipPurchases(now = new Date()) {
  const due = await prisma.vipPurchase.findMany({ where: { status: "delivered", expiresAt: { lte: now } }, take: 100 });
  const out = [];
  for (const p of due) if ((await prisma.vipPurchase.updateMany({ where: { id: p.id, status: "delivered" }, data: { status: "expired" } })).count) out.push(p);
  return out;
}

/** Refunded purchases whose role the bot still has to take away. Dashboard refunds land here. */
export const vipRefundsToClean = () => prisma.vipPurchase.findMany({ where: { status: "refunded", remindedAt: null }, take: 100 });
