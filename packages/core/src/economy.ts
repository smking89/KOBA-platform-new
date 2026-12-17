import type { Currency, Wallet } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { UserError } from "./errors";
import { addPassXp } from "./pass";

export type LedgerReason =
  | "starting"
  | "daily"
  | "purchase"
  | "refund"
  | "transfer_in"
  | "transfer_out"
  | "admin_give"
  | "admin_take"
  | "game_bet"
  | "game_win"
  | "game_refund"
  | "kill_stolen"
  | "kill_lost"
  | "kill_reward"
  | "referral"
  | "voucher"
  | "bounty_place"
  | "bounty_win"
  | "bounty_refund"
  | "teleport"
  | "battlepass"
  | "network_in"
  | "network_out"
  | "event_prize"
  | "bank_in"
  | "bank_out"
  | "death_penalty"
  | "playtime"
  | "streak"
  | "killstreak"
  | "race_prize";

export function isCurrencyActive(c: Pick<Currency, "archived" | "endsAt">, now = new Date()): boolean {
  return !c.archived && (!c.endsAt || c.endsAt > now);
}

/** A partner network copy keeps its balances on the network's own currency; anything else is itself. */
export async function walletCurrency(tx: Tx | typeof prisma, currency: Currency): Promise<Currency> {
  if (!currency.walletCurrencyId) return currency;
  return (await tx.currency.findUnique({ where: { id: currency.walletCurrencyId } })) ?? currency;
}

/** The currency ids wallets are stored under, for a list of currencies (network copies map to the network). */
export const walletIdOf = (c: Pick<Currency, "id" | "walletCurrencyId">) => c.walletCurrencyId ?? c.id;

/** Gets a member's wallet, creating it with the starting balance on first use. */
export async function getOrCreateWallet(tx: Tx, shown: Currency, discordId: string): Promise<Wallet> {
  const currency = await walletCurrency(tx, shown);
  const existing = await tx.wallet.findUnique({
    where: { currencyId_discordId: { currencyId: currency.id, discordId } },
  });
  if (existing) return existing;
  // skipDuplicates makes this safe when two requests create the same wallet at once.
  const created = await tx.wallet.createMany({
    data: [{ currencyId: currency.id, discordId, balance: currency.startingBalance }],
    skipDuplicates: true,
  });
  const wallet = await tx.wallet.findUniqueOrThrow({
    where: { currencyId_discordId: { currencyId: currency.id, discordId } },
  });
  if (created.count === 1 && currency.startingBalance > 0) {
    await tx.ledgerEntry.create({
      data: { walletId: wallet.id, amount: currency.startingBalance, balanceAfter: wallet.balance, reason: "starting" },
    });
  }
  return wallet;
}

/**
 * Adds (positive) or removes (negative) money in one step and writes a ledger entry.
 * A removal never takes a balance below zero; an addition never passes the currency's max.
 */
export async function applyChange(
  tx: Tx,
  currency: Currency,
  discordId: string,
  amount: number,
  reason: LedgerReason,
  opts: { refId?: string; actorId?: string; note?: string } = {},
): Promise<Wallet> {
  if (!Number.isInteger(amount) || amount === 0) throw new UserError("bad_amount", "Amount must be a whole number.");
  // Minted currencies only come from play: staff can't create them.
  if (currency.minted && amount > 0 && (reason === "admin_give" || reason === "voucher")) {
    throw new UserError("minted", `${currency.name} is minted: it can only be earned, not given by staff.`);
  }
  const shown = currency;
  currency = await walletCurrency(tx, shown);
  const wallet = await getOrCreateWallet(tx, currency, discordId);

  if (amount < 0) {
    // Conditional update: only succeeds if the balance still covers it (safe against double-spend).
    const res = await tx.wallet.updateMany({
      where: { id: wallet.id, balance: { gte: -amount } },
      data: { balance: { decrement: -amount } },
    });
    if (res.count === 0) {
      throw new UserError("insufficient_funds", `Not enough ${currency.emoji} ${currency.name}.`);
    }
  } else {
    if (currency.maxBalance != null) {
      const res = await tx.wallet.updateMany({
        where: { id: wallet.id, balance: { lte: currency.maxBalance - amount } },
        data: { balance: { increment: amount } },
      });
      if (res.count === 0) {
        throw new UserError("max_balance", `That would go over the ${currency.name} limit of ${currency.maxBalance}.`);
      }
    } else {
      await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: amount } } });
    }
  }

  const updated = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
  await tx.ledgerEntry.create({
    data: {
      walletId: wallet.id,
      amount,
      balanceAfter: updated.balance,
      reason,
      refId: opts.refId,
      actorId: opts.actorId,
      note: opts.note,
    },
  });
  // Network coins gained or spent in a member server, so they can convert back if it leaves.
  if (shown.networkId) {
    await tx.networkEarning.upsert({
      where: { networkId_guildId_discordId: { networkId: shown.networkId, guildId: shown.guildId, discordId } },
      create: { networkId: shown.networkId, guildId: shown.guildId, discordId, net: amount },
      update: { net: { increment: amount } },
    });
  }
  // Every game played earns battle pass XP (a no-op when the pass is off).
  if (reason === "game_bet") await addPassXp(shown.guildId, discordId, "game", tx);
  return updated;
}

/** All of a member's balances in a guild, one per active currency. */
export async function getBalances(guildId: string, discordId: string) {
  const currencies = await prisma.currency.findMany({
    where: { guildId, archived: false },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const active = currencies.filter((c) => isCurrencyActive(c));
  const wallets = await prisma.wallet.findMany({ where: { discordId, currencyId: { in: active.map(walletIdOf) } } });
  const homes = await prisma.currency.findMany({ where: { id: { in: active.filter((c) => c.walletCurrencyId).map(walletIdOf) } } });
  return active.map((c) => ({ currency: c, balance: wallets.find((w) => w.currencyId === walletIdOf(c))?.balance ?? (homes.find((h) => h.id === c.walletCurrencyId) ?? c).startingBalance }));
}

/** Picks a daily reward between min and max (inclusive). */
export function rollDaily(min: number, max: number, rand: () => number = Math.random): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + Math.floor(rand() * (hi - lo + 1));
}

/** Claims the daily reward for every currency that has one. Returns what was paid and what is on cooldown. */
export async function claimDaily(guildId: string, discordId: string, now = new Date()) {
  const currencies = await prisma.currency.findMany({
    where: { guildId, archived: false, dailyMax: { gt: 0 } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const paid: { currency: Currency; amount: number; balance: number }[] = [];
  const waiting: { currency: Currency; readyAt: Date }[] = [];
  const full: Currency[] = [];

  for (const currency of currencies.filter((c) => isCurrencyActive(c, now))) {
    await prisma.$transaction(async (tx) => {
      const wallet = await getOrCreateWallet(tx, currency, discordId);
      const cooldownMs = currency.dailyCooldownHours * 3_600_000;
      const cutoff = new Date(now.getTime() - cooldownMs);
      // Claim the slot first so two clicks at once can't both pay out.
      const slot = await tx.wallet.updateMany({
        where: { id: wallet.id, OR: [{ lastDailyAt: null }, { lastDailyAt: { lte: cutoff } }] },
        data: { lastDailyAt: now },
      });
      if (slot.count === 0) {
        waiting.push({ currency, readyAt: new Date((wallet.lastDailyAt ?? now).getTime() + cooldownMs) });
        return;
      }
      const amount = rollDaily(currency.dailyMin, currency.dailyMax);
      if (amount <= 0) return;
      try {
        const w = await applyChange(tx, currency, discordId, amount, "daily");
        paid.push({ currency, amount, balance: w.balance });
      } catch (e) {
        // At the balance limit: roll back the claimed slot so they can claim later.
        throw e;
      }
    }).catch((e) => {
      if (!(e instanceof UserError)) throw e;
      full.push(currency);
    });
  }
  if (paid.length) await addPassXp(guildId, discordId, "daily").catch(() => null);
  return { paid, waiting, full };
}

/** Sends money from one member to another in the same currency. */
export async function transfer(
  currencyId: string,
  fromId: string,
  toId: string,
  amount: number,
): Promise<{ from: Wallet; to: Wallet }> {
  if (fromId === toId) throw new UserError("self_transfer", "You can't pay yourself.");
  if (!Number.isInteger(amount) || amount <= 0) throw new UserError("bad_amount", "Amount must be a whole number above 0.");
  return prisma.$transaction(async (tx) => {
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: currencyId } });
    if (!currency.transferable) throw new UserError("not_transferable", `${currency.name} can't be sent to other players.`);
    if (!isCurrencyActive(currency)) throw new UserError("inactive", `${currency.name} is no longer active.`);
    const from = await applyChange(tx, currency, fromId, -amount, "transfer_out", { refId: toId });
    const to = await applyChange(tx, currency, toId, amount, "transfer_in", { refId: fromId });
    return { from, to };
  });
}

/** Staff give (positive) or take (negative) money. */
export async function adminAdjust(currencyId: string, discordId: string, amount: number, actorId: string, note?: string) {
  return prisma.$transaction(async (tx) => {
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: currencyId } });
    const wallet = await applyChange(tx, currency, discordId, amount, amount > 0 ? "admin_give" : "admin_take", {
      actorId,
      note,
    });
    await tx.auditLog.create({
      data: {
        guildId: currency.guildId,
        actorId,
        action: amount > 0 ? "currency.give" : "currency.take",
        target: discordId,
        details: { currencyId, amount, note: note ?? null },
      },
    });
    return wallet;
  });
}

/** The richest members in one currency, highest first. Members with nothing are left out. */
async function storedId(currencyId: string) {
  const c = await prisma.currency.findUnique({ where: { id: currencyId }, select: { id: true, walletCurrencyId: true } });
  return c ? walletIdOf(c) : currencyId;
}

export async function leaderboard(currencyId: string, limit = 10) {
  currencyId = await storedId(currencyId);
  return prisma.wallet.findMany({
    where: { currencyId, balance: { gt: 0 } },
    orderBy: [{ balance: "desc" }, { updatedAt: "asc" }],
    take: Math.min(Math.max(limit, 1), 50),
    select: { discordId: true, balance: true },
  });
}

/** A member's place in a currency's leaderboard (1 = top), or null if they have nothing. */
export async function leaderboardRank(currencyId: string, discordId: string): Promise<number | null> {
  currencyId = await storedId(currencyId);
  const wallet = await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId, discordId } } });
  if (!wallet || wallet.balance <= 0) return null;
  const ahead = await prisma.wallet.count({ where: { currencyId, balance: { gt: wallet.balance } } });
  return ahead + 1;
}
