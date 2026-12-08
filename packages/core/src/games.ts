import { randomInt } from "node:crypto";
import type { Currency, Duel, GameSetting, Wallet } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { applyChange, getOrCreateWallet, isCurrencyActive } from "./economy";
import { UserError } from "./errors";

/**
 * Games, all under /play. Virtual currency only: nothing can be bought with real money and
 * nothing can be cashed out. Every bet and payout is a ledger entry like any other change.
 */
export const GAMES = [
  { id: "coinflip", name: "Coin flip", kind: "solo", ready: true, blurb: "Call heads or tails. Win and get your bet back doubled." },
  { id: "duel", name: "Duel", kind: "multi", ready: true, blurb: "Challenge a player. Both bets are held; the winner takes the pot." },
  { id: "dice", name: "Dice", kind: "solo", ready: true, blurb: "Bet on the total of two dice: under 7, over 7, or exactly 7." },
  { id: "slots", name: "Slots", kind: "solo", ready: true, blurb: "Three reels of Rust loot. Match two or three to win." },
  { id: "blackjack", name: "Blackjack", kind: "solo", ready: true, blurb: "Beat the dealer to 21. Hit, stand or double." },
  { id: "crash", name: "Crash", kind: "solo", ready: true, blurb: "Cash out before it crashes." },
  { id: "mines", name: "Mines", kind: "solo", ready: true, blurb: "Pick safe tiles, avoid the mines." },
  { id: "scratch", name: "Scratch card", kind: "solo", ready: true, blurb: "Scratch three tiles for a prize." },
  { id: "wheel", name: "Wheel", kind: "solo", ready: true, blurb: "Spin for a multiplier, up to 10x." },
  { id: "roulette", name: "Roulette", kind: "solo", ready: true, blurb: "Red, black, odd, even, a dozen, or one number for 36x." },
  { id: "plinko", name: "Peg Drop", kind: "solo", ready: true, blurb: "Drop the ball through eight rows, up to 18x." },
  { id: "lastcard", name: "Last Card", kind: "solo", ready: true, blurb: "Match colour or number against the dealer. First to empty their hand wins." },
  { id: "tower", name: "Tower", kind: "solo", ready: true, blurb: "Climb floor by floor, cash out any time." },
  { id: "minefield", name: "Minefield", kind: "solo", ready: true, blurb: "Cross the field one step at a time." },
  { id: "defuse", name: "Defuse", kind: "solo", ready: true, blurb: "Cut the right wire." },
  { id: "range", name: "Range", kind: "solo", ready: true, blurb: "Guess where the number lands." },
  { id: "lootbox", name: "Loot box", kind: "solo", ready: true, blurb: "Open a crate for currency or items." },
  { id: "itemspin", name: "Item spin", kind: "solo", ready: true, blurb: "Spin for a Rust item." },
  { id: "ticket", name: "Lucky ticket", kind: "solo", ready: true, blurb: "Pull a ticket, match to win." },
  { id: "jackpot", name: "Jackpot", kind: "multi", ready: true, blurb: "Everyone adds to the pot. Bigger share, better odds." },
  { id: "raffle", name: "Raffle", kind: "multi", ready: true, blurb: "Buy tickets, one winner is drawn." },
  { id: "trivia", name: "Trivia", kind: "multi", ready: true, blurb: "First right answer wins." },
  { id: "heist", name: "Heist", kind: "multi", ready: true, blurb: "Team up for a raid with shared payouts." },
] as const;

export type GameId = (typeof GAMES)[number]["id"];

export function isGameId(v: string): v is GameId {
  return GAMES.some((g) => g.id === v);
}

export const GAME_DEFAULTS = {
  enabled: true,
  currencyIds: [] as string[],
  minBet: 10,
  maxBet: 10_000,
  houseEdgePct: 0,
  cooldownSeconds: 5,
  channelIds: [] as string[],
  dailyLossLimit: null as number | null,
  options: {} as unknown,
};

export type GameRules = typeof GAME_DEFAULTS;

export async function getGameRules(guildId: string, game: GameId): Promise<GameRules & { id?: string }> {
  const row = await prisma.gameSetting.findUnique({ where: { guildId_game: { guildId, game } } });
  return row ?? { ...GAME_DEFAULTS };
}

/** Currencies a game accepts in this server. */
export async function gameCurrencies(guildId: string, rules: Pick<GameSetting, "currencyIds">): Promise<Currency[]> {
  const all = await prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return all.filter((c) => isCurrencyActive(c) && (rules.currencyIds.length === 0 || rules.currencyIds.includes(c.id)));
}

/** Winnings after the house edge. The edge only ever comes off winnings, never the stake. */
export function afterEdge(winnings: number, houseEdgePct: number): number {
  const pct = Math.min(Math.max(Math.trunc(houseEdgePct), 0), 20);
  return winnings - Math.floor((winnings * pct) / 100);
}

/** The checks that need no database: is this bet allowed by the rules? */
export function checkBetRules(rules: GameRules, bet: { amount: number; currencyId: string; channelId: string | null }) {
  if (!rules.enabled) throw new UserError("game_off", "This game is switched off here.");
  if (rules.channelIds.length > 0 && (!bet.channelId || !rules.channelIds.includes(bet.channelId))) {
    throw new UserError("game_channel", `This game can only be played in ${rules.channelIds.map((c) => `<#${c}>`).join(", ")}.`);
  }
  if (rules.currencyIds.length > 0 && !rules.currencyIds.includes(bet.currencyId)) {
    throw new UserError("game_currency", "You can't bet that currency in this game.");
  }
  if (!Number.isInteger(bet.amount) || bet.amount < rules.minBet) throw new UserError("bet_low", `The smallest bet is ${rules.minBet.toLocaleString("en-US")}.`);
  if (bet.amount > rules.maxBet) throw new UserError("bet_high", `The biggest bet is ${rules.maxBet.toLocaleString("en-US")}.`);
}

/** Cooldown and the 24-hour loss limit, read inside the betting transaction. */
export async function checkPlayerLimits(tx: Tx, guildId: string, game: GameId, discordId: string, currencyId: string, bet: number, rules: GameRules, now: Date) {
  if (rules.cooldownSeconds > 0) {
    const last = await tx.gameRound.findFirst({ where: { guildId, game, discordId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    const ready = last ? last.createdAt.getTime() + rules.cooldownSeconds * 1000 : 0;
    if (ready > now.getTime()) throw new UserError("cooldown", `Slow down. You can play again <t:${Math.ceil(ready / 1000)}:R>.`);
  }
  if (rules.dailyLossLimit != null) {
    const since = new Date(now.getTime() - 24 * 3600_000);
    const sum = await tx.gameRound.aggregate({ where: { guildId, game, discordId, currencyId, createdAt: { gte: since } }, _sum: { bet: true, payout: true } });
    const lost = (sum._sum.bet ?? 0) - (sum._sum.payout ?? 0);
    if (lost + bet > rules.dailyLossLimit) {
      const left = Math.max(0, rules.dailyLossLimit - lost);
      throw new UserError("loss_limit", left > 0 ? `You can only risk ${left.toLocaleString("en-US")} more today in this game.` : "You've hit today's loss limit for this game. Try again tomorrow.");
    }
  }
}

export async function loadCurrency(tx: Tx, guildId: string, currencyId: string): Promise<Currency> {
  const currency = await tx.currency.findFirst({ where: { id: currencyId, guildId } });
  if (!currency || !isCurrencyActive(currency)) throw new UserError("no_currency", "That currency can't be used right now.");
  return currency;
}

/**
 * Pays out winnings. If the currency has a max balance, the payout stops at the max rather
 * than failing, so a big win can never undo the round.
 */
export async function payOut(tx: Tx, currency: Currency, discordId: string, amount: number, refId: string): Promise<{ wallet: Wallet; paid: number }> {
  let paid = amount;
  if (currency.maxBalance != null) {
    const w = await getOrCreateWallet(tx, currency, discordId);
    paid = Math.max(0, Math.min(amount, currency.maxBalance - w.balance));
  }
  if (paid === 0) return { wallet: await getOrCreateWallet(tx, currency, discordId), paid };
  const wallet = await applyChange(tx, currency, discordId, paid, "game_win", { refId, note: paid < amount ? "capped at max balance" : undefined });
  return { wallet, paid };
}

export type CoinSide = "heads" | "tails";

/** Fair 50/50 by default. Tests pass their own coin. */
export const flipCoin = (): CoinSide => (randomInt(2) === 0 ? "heads" : "tails");

export async function playCoinflip(opts: {
  guildId: string;
  discordId: string;
  currencyId: string;
  bet: number;
  pick: CoinSide;
  channelId: string | null;
  flip?: () => CoinSide;
  now?: Date;
}) {
  const now = opts.now ?? new Date();
  const rules = await getGameRules(opts.guildId, "coinflip");
  checkBetRules(rules, { amount: opts.bet, currencyId: opts.currencyId, channelId: opts.channelId });
  return prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    await checkPlayerLimits(tx, opts.guildId, "coinflip", opts.discordId, currency.id, opts.bet, rules, now);
    let wallet = await applyChange(tx, currency, opts.discordId, -opts.bet, "game_bet", { note: "coinflip" });
    const result = (opts.flip ?? flipCoin)();
    const won = result === opts.pick;
    const round = await tx.gameRound.create({
      data: { guildId: opts.guildId, game: "coinflip", discordId: opts.discordId, currencyId: currency.id, bet: opts.bet, payout: 0, outcome: { pick: opts.pick, result } },
    });
    let payout = 0;
    if (won) {
      const res = await payOut(tx, currency, opts.discordId, opts.bet + afterEdge(opts.bet, rules.houseEdgePct), round.id);
      payout = res.paid;
      wallet = res.wallet;
      await tx.gameRound.update({ where: { id: round.id }, data: { payout } });
    }
    return { currency, result, won, payout, balance: wallet.balance };
  });
}

// ---------- duels ----------

export const DUEL_MINUTES = 5;

export async function createDuel(opts: {
  guildId: string;
  channelId: string;
  challengerId: string;
  opponentId: string;
  currencyId: string;
  bet: number;
  now?: Date;
}): Promise<Duel & { currency: Currency }> {
  const now = opts.now ?? new Date();
  if (opts.challengerId === opts.opponentId) throw new UserError("self", "You can't duel yourself.");
  const rules = await getGameRules(opts.guildId, "duel");
  checkBetRules(rules, { amount: opts.bet, currencyId: opts.currencyId, channelId: opts.channelId });
  return prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    await checkPlayerLimits(tx, opts.guildId, "duel", opts.challengerId, currency.id, opts.bet, rules, now);
    const open = await tx.duel.count({ where: { guildId: opts.guildId, challengerId: opts.challengerId, status: "OPEN" } });
    if (open >= 3) throw new UserError("too_many", "You already have 3 open duels. Wait for them to finish.");
    const duel = await tx.duel.create({
      data: {
        guildId: opts.guildId,
        channelId: opts.channelId,
        challengerId: opts.challengerId,
        opponentId: opts.opponentId,
        currencyId: currency.id,
        bet: opts.bet,
        expiresAt: new Date(now.getTime() + DUEL_MINUTES * 60_000),
      },
    });
    // The challenger's bet is held now, so they can't spend it before the duel ends.
    await applyChange(tx, currency, opts.challengerId, -opts.bet, "game_bet", { refId: duel.id, note: "duel stake" });
    return { ...duel, currency };
  });
}

export async function setDuelMessage(duelId: string, messageId: string) {
  await prisma.duel.update({ where: { id: duelId }, data: { messageId } });
}

export interface DuelResult {
  duel: Duel;
  currency: Currency;
  winnerId: string;
  loserId: string;
  payout: number;
}

/** The opponent accepts: their bet is taken, a winner is drawn, the winner gets the pot. */
export async function acceptDuel(duelId: string, userId: string, opts: { pickWinner?: (a: string, b: string) => string; now?: Date } = {}): Promise<DuelResult> {
  const now = opts.now ?? new Date();
  return prisma.$transaction(async (tx) => {
    const duel = await tx.duel.findUnique({ where: { id: duelId } });
    if (!duel) throw new UserError("no_duel", "That duel no longer exists.");
    if (duel.opponentId !== userId) throw new UserError("not_yours", "This duel isn't for you.");
    if (duel.status !== "OPEN") throw new UserError("closed", "This duel is already over.");
    if (duel.expiresAt <= now) throw new UserError("expired", "This duel expired. The bet was returned.");
    // Only one accept can ever win this update.
    const claimed = await tx.duel.updateMany({ where: { id: duel.id, status: "OPEN" }, data: { status: "DONE", resolvedAt: now } });
    if (claimed.count === 0) throw new UserError("closed", "This duel is already over.");
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: duel.currencyId } });
    if (!isCurrencyActive(currency)) throw new UserError("no_currency", "That currency can't be used any more. Ask the challenger to cancel.");
    const rules = await getGameRules(duel.guildId, "duel");
    await checkPlayerLimits(tx, duel.guildId, "duel", userId, currency.id, duel.bet, { ...rules, cooldownSeconds: 0 }, now);
    await applyChange(tx, currency, userId, -duel.bet, "game_bet", { refId: duel.id, note: "duel stake" });

    const pick = opts.pickWinner ?? ((a: string, b: string) => (randomInt(2) === 0 ? a : b));
    const winnerId = pick(duel.challengerId, duel.opponentId);
    const loserId = winnerId === duel.challengerId ? duel.opponentId : duel.challengerId;
    const { paid } = await payOut(tx, currency, winnerId, duel.bet + afterEdge(duel.bet, rules.houseEdgePct), duel.id);
    await tx.duel.update({ where: { id: duel.id }, data: { winnerId } });
    await tx.gameRound.createMany({
      data: [
        { guildId: duel.guildId, game: "duel", discordId: winnerId, currencyId: currency.id, bet: duel.bet, payout: paid, outcome: { duelId: duel.id, won: true } },
        { guildId: duel.guildId, game: "duel", discordId: loserId, currencyId: currency.id, bet: duel.bet, payout: 0, outcome: { duelId: duel.id, won: false } },
      ],
    });
    return { duel: { ...duel, status: "DONE", winnerId }, currency, winnerId, loserId, payout: paid };
  });
}

/** Returns the challenger's held bet and closes the duel. */
async function closeDuel(duelId: string, status: "DECLINED" | "CANCELLED" | "EXPIRED", now: Date) {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.duel.updateMany({ where: { id: duelId, status: "OPEN" }, data: { status, resolvedAt: now } });
    if (claimed.count === 0) return null;
    const duel = await tx.duel.findUniqueOrThrow({ where: { id: duelId } });
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: duel.currencyId } });
    // A refund must never fail: skip the max-balance check by crediting directly.
    const wallet = await getOrCreateWallet(tx, currency, duel.challengerId);
    const updated = await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: duel.bet } } });
    await tx.ledgerEntry.create({ data: { walletId: wallet.id, amount: duel.bet, balanceAfter: updated.balance, reason: "game_refund", refId: duel.id, note: `duel ${status.toLowerCase()}` } });
    return { ...duel, currency };
  });
}

/** The opponent says no, or the challenger takes it back. */
export async function declineDuel(duelId: string, userId: string, now = new Date()) {
  const duel = await prisma.duel.findUnique({ where: { id: duelId } });
  if (!duel) throw new UserError("no_duel", "That duel no longer exists.");
  if (userId !== duel.opponentId && userId !== duel.challengerId) throw new UserError("not_yours", "This duel isn't for you.");
  const closed = await closeDuel(duelId, userId === duel.challengerId ? "CANCELLED" : "DECLINED", now);
  if (!closed) throw new UserError("closed", "This duel is already over.");
  return closed;
}

/** Closes duels nobody accepted in time and returns the challengers' bets. */
export async function expireDuels(now = new Date()) {
  const stale = await prisma.duel.findMany({ where: { status: "OPEN", expiresAt: { lte: now } }, take: 50 });
  const closed = [];
  for (const d of stale) {
    const c = await closeDuel(d.id, "EXPIRED", now);
    if (c) closed.push(c);
  }
  return closed;
}
