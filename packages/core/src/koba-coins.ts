/**
 * KOBA coins: KOBA's own prepaid balance for ads and boosts.
 *
 * Rules (koba, 2026-12-09), enforced by what this module offers:
 * - Bought with real money (Stripe, once coin packs ship) or granted by KOBA staff.
 * - Non-refundable: there is no refund path.
 * - Spent only on KOBA ads and boosts (Pulse boosts included): `spendKobaCoins` takes only those reasons.
 * - Never cashed out, never sent to another player, never used for Astro cosmetics (those are paid through Stripe).
 *   That keeps it a closed prepaid balance, not a currency. There is deliberately no transfer or payout function.
 * - Separate from every server currency (Wallet / LedgerEntry).
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { isDevStaff } from "./developer";
import { UserError } from "./errors";
import { createStripe, stripeConfigured } from "./stripe";

export type KobaCoinSpend = "boost" | "ad";
export type KobaCoinCredit = "purchase" | "staff_grant";

/** The wording shown wherever coins are bought (koba's rules). */
export const KOBA_COIN_TERMS =
  "KOBA coins are for KOBA ads and boosts only. They are non-refundable, have no cash value, and can't be cashed out, sent to other players or used for cosmetics.";

type Tx = Prisma.TransactionClient;

export async function kobaCoinBalance(userId: string): Promise<number> {
  return (await prisma.kobaCoinWallet.findUnique({ where: { userId } }))?.balance ?? 0;
}

/**
 * Takes coins inside the caller's transaction, so the coins and what they pay for commit together. The conditional
 * update means two spends can never take the same coins.
 */
export async function spendKobaCoins(tx: Tx, userId: string, amount: number, reason: KobaCoinSpend, refId: string) {
  if (!Number.isInteger(amount) || amount <= 0) throw new UserError("koba_coins_amount", "That amount isn't right.");
  if (reason !== "boost" && reason !== "ad") throw new UserError("koba_coins_use", "KOBA coins can only pay for ads and boosts.");
  const { count } = await tx.kobaCoinWallet.updateMany({ where: { userId, balance: { gte: amount } }, data: { balance: { decrement: amount } } });
  if (count === 0) throw new UserError("koba_coins_short", `You need ${amount.toLocaleString("en-US")} KOBA coins for that.`);
  const wallet = await tx.kobaCoinWallet.findUniqueOrThrow({ where: { userId } });
  await tx.kobaCoinEntry.create({ data: { userId, amount: -amount, balanceAfter: wallet.balance, reason, refId } });
  return wallet.balance;
}

/**
 * Adds coins. `refId` makes it idempotent: a Stripe payment id (or a staff note id) is credited once, however often
 * the webhook or the button fires.
 */
export async function creditKobaCoins(userId: string, amount: number, reason: KobaCoinCredit, refId: string, actorId?: string) {
  if (!Number.isInteger(amount) || amount <= 0) throw new UserError("koba_coins_amount", "That amount isn't right.");
  return prisma.$transaction(async (tx) => {
    const done = await tx.kobaCoinEntry.findUnique({ where: { reason_refId: { reason, refId } } });
    if (done) return done.balanceAfter;
    const wallet = await tx.kobaCoinWallet.upsert({ where: { userId }, create: { userId, balance: amount }, update: { balance: { increment: amount } } });
    await tx.kobaCoinEntry.create({ data: { userId, amount, balanceAfter: wallet.balance, reason, refId, actorId } });
    return wallet.balance;
  });
}

/** KOBA staff add coins (support, giveaways). Logged in the coin history and the staff audit. */
export async function grantKobaCoins(staffId: string, userId: string, amount: number, note: string) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  const refId = `staff:${staffId}:${Date.now()}`;
  const balance = await creditKobaCoins(userId, amount, "staff_grant", refId, staffId);
  await prisma.devAudit.create({ data: { actorId: staffId, action: "koba_coins.grant", details: { userId, amount, note: note.slice(0, 300) } } });
  return balance;
}

export function kobaCoinHistory(userId: string, take = 50) {
  return prisma.kobaCoinEntry.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: Math.min(200, take) });
}

// ---------------------------------------------------------------- settings (KOBA staff only)
// koba 2026-12-09: 100 coins = $1; packs $5 = 500, $10 = 1,100, $25 = 3,000; a boost is 50 coins for everyone;
// at most 1 boosted card in every 5. Only KOBA sells coins and boosts: server owners never sell or price them.

export interface KobaCoinPack {
  coins: number;
  priceCents: number;
}
export interface KobaCoinSettingsValue {
  packs: KobaCoinPack[];
  boostCost: number;
  boostFeedEvery: number;
}
export const DEFAULT_KOBA_COIN_SETTINGS: KobaCoinSettingsValue = {
  packs: [
    { coins: 500, priceCents: 500 },
    { coins: 1100, priceCents: 1000 },
    { coins: 3000, priceCents: 2500 },
  ],
  boostCost: 50,
  boostFeedEvery: 5,
};

const settingsSchema = z.object({
  packs: z.array(z.object({ coins: z.number().int().min(1).max(1_000_000), priceCents: z.number().int().min(50).max(100_000) })).min(1).max(8),
  boostCost: z.number().int().min(1).max(100_000),
  boostFeedEvery: z.number().int().min(2).max(50),
});

export async function kobaCoinSettings(): Promise<KobaCoinSettingsValue> {
  const row = await prisma.kobaCoinSettings.findUnique({ where: { id: "global" } });
  if (!row) return structuredClone(DEFAULT_KOBA_COIN_SETTINGS);
  const parsed = settingsSchema.safeParse({ packs: row.packs, boostCost: row.boostCost, boostFeedEvery: row.boostFeedEvery });
  return parsed.success ? parsed.data : structuredClone(DEFAULT_KOBA_COIN_SETTINGS);
}

/** KOBA staff change coin packs, the boost price or the feed limit. Logged. */
export async function setKobaCoinSettings(staffId: string, input: Partial<KobaCoinSettingsValue>) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  const parsed = settingsSchema.safeParse({ ...(await kobaCoinSettings()), ...input });
  if (!parsed.success) throw new UserError("koba_coins_settings", "Those settings don't work. Check the packs, the boost price and the feed limit.");
  const data = { packs: parsed.data.packs as unknown as Prisma.InputJsonValue, boostCost: parsed.data.boostCost, boostFeedEvery: parsed.data.boostFeedEvery, updatedBy: staffId };
  await prisma.kobaCoinSettings.upsert({ where: { id: "global" }, create: { id: "global", ...data }, update: data });
  await prisma.devAudit.create({ data: { actorId: staffId, action: "koba_coins.settings", details: parsed.data as unknown as Prisma.InputJsonValue } });
  return parsed.data;
}

// ---------------------------------------------------------------- buying coin packs (Stripe Checkout, KOBA's account)

/**
 * Coin packs run in Stripe test mode until koba says go: a live secret key is refused unless KOBA_COINS_LIVE=1 is
 * set on purpose.
 */
export function coinSalesReady(env: Record<string, string | undefined> = process.env): { ok: boolean; reason?: string } {
  if (!stripeConfigured()) return { ok: false, reason: "Coin packs aren't on sale yet." };
  if ((env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_") && env.KOBA_COINS_LIVE !== "1") return { ok: false, reason: "Coin packs aren't on sale yet." };
  return { ok: true };
}

type StripeLike = Pick<ReturnType<typeof createStripe>, "coinCheckout">;

/** Starts a Stripe Checkout for one pack. The coins are credited by the webhook, never here. */
export async function startCoinPurchase(userId: string, packIndex: number, urls: { success: string; cancel: string }, stripe: StripeLike = createStripe()) {
  const ready = coinSalesReady();
  if (!ready.ok) throw new UserError("koba_coins_sales", ready.reason!);
  const packs = (await kobaCoinSettings()).packs;
  const pack = packs[packIndex];
  if (!Number.isInteger(packIndex) || !pack) throw new UserError("koba_coins_pack", "Pick one of the coin packs.");
  const recent = await prisma.kobaCoinPurchase.count({ where: { userId, status: "pending", createdAt: { gt: new Date(Date.now() - 3600_000) } } });
  if (recent >= 10) throw new UserError("koba_coins_slow", "Finish or cancel your last checkout first.");
  const purchase = await prisma.kobaCoinPurchase.create({ data: { userId, coins: pack.coins, priceCents: pack.priceCents } });
  const session = await stripe.coinCheckout({
    coins: pack.coins,
    amountCents: pack.priceCents,
    currency: "usd",
    purchaseId: purchase.id,
    userId,
    successUrl: urls.success.replace("{PURCHASE}", purchase.id),
    cancelUrl: urls.cancel,
  });
  await prisma.kobaCoinPurchase.update({ where: { id: purchase.id }, data: { stripeSessionId: session.id } });
  return { url: session.url, purchaseId: purchase.id };
}

/**
 * From the Stripe webhook once a coin checkout is paid. Credits the pack exactly once, however often Stripe retries,
 * and only for the session this purchase started.
 */
export async function markCoinPurchasePaid(input: { purchaseId: string; sessionId: string; paymentIntent: string | null; amountTotal?: number | null; now?: Date }) {
  const purchase = await prisma.kobaCoinPurchase.findUnique({ where: { id: input.purchaseId } });
  if (!purchase || purchase.stripeSessionId !== input.sessionId) return null;
  if (input.amountTotal != null && input.amountTotal !== purchase.priceCents) return null;
  const balance = await creditKobaCoins(purchase.userId, purchase.coins, "purchase", purchase.id);
  await prisma.kobaCoinPurchase.updateMany({ where: { id: purchase.id, status: { not: "paid" } }, data: { status: "paid", paymentIntent: input.paymentIntent, paidAt: input.now ?? new Date() } });
  return { userId: purchase.userId, coins: purchase.coins, balance };
}

export function coinPurchase(userId: string, id: string) {
  return prisma.kobaCoinPurchase.findFirst({ where: { id, userId } });
}

/**
 * KOBA staff undo a wrong entry (a mistaken grant, a test purchase). Takes the coins back once per entry, logged.
 * It can't take more than the player still has: if they spent some, staff decide what to do with the rest.
 */
export async function reverseKobaCoinEntry(staffId: string, entryId: string, note: string) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  if (note.trim().length < 3) throw new UserError("koba_coins_note", "Say why you're reversing it.");
  return prisma.$transaction(async (tx) => {
    const entry = await tx.kobaCoinEntry.findUnique({ where: { id: entryId } });
    if (!entry || entry.amount <= 0) throw new UserError("koba_coins_entry", "Only coins that were added can be reversed.");
    const done = await tx.kobaCoinEntry.findUnique({ where: { reason_refId: { reason: "reversal", refId: entry.id } } });
    if (done) throw new UserError("koba_coins_reversed", "That entry was already reversed.");
    const { count } = await tx.kobaCoinWallet.updateMany({ where: { userId: entry.userId, balance: { gte: entry.amount } }, data: { balance: { decrement: entry.amount } } });
    if (count === 0) throw new UserError("koba_coins_spent", "They've already spent some of those coins, so the full amount can't be taken back.");
    const wallet = await tx.kobaCoinWallet.findUniqueOrThrow({ where: { userId: entry.userId } });
    await tx.kobaCoinEntry.create({ data: { userId: entry.userId, amount: -entry.amount, balanceAfter: wallet.balance, reason: "reversal", refId: entry.id, actorId: staffId } });
    await tx.devAudit.create({ data: { actorId: staffId, action: "koba_coins.reverse", details: { entryId, userId: entry.userId, amount: entry.amount, note: note.slice(0, 300) } } });
    return wallet.balance;
  });
}

/** Totals for staff: issued, spent, outstanding. */
export async function kobaCoinTotals() {
  const [issued, spent, outstanding] = await Promise.all([
    prisma.kobaCoinEntry.aggregate({ where: { amount: { gt: 0 } }, _sum: { amount: true } }),
    prisma.kobaCoinEntry.aggregate({ where: { reason: { in: ["boost", "ad"] } }, _sum: { amount: true } }),
    prisma.kobaCoinWallet.aggregate({ _sum: { balance: true } }),
  ]);
  return { issued: issued._sum.amount ?? 0, spent: -(spent._sum.amount ?? 0), outstanding: outstanding._sum.balance ?? 0 };
}
