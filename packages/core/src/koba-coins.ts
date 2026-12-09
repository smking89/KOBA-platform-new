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
import { prisma } from "./db";
import { isDevStaff } from "./developer";
import { UserError } from "./errors";

export type KobaCoinSpend = "boost" | "ad";
export type KobaCoinCredit = "purchase" | "staff_grant";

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
