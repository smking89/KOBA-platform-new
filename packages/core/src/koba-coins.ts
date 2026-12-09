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
