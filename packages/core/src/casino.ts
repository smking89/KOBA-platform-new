import { randomInt } from "node:crypto";
import type { BlackjackHand, Currency } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { applyChange, getOrCreateWallet } from "./economy";
import { UserError } from "./errors";
import { afterEdge, checkBetRules, checkPlayerLimits, getGameRules, loadCurrency, payOut, type GameId } from "./games";

/**
 * Dice, slots and blackjack, ported from the old bot with the odds checked.
 * Multipliers are whole hundredths (240 = 2.4x) and always mean the total paid back, stake included.
 * The owner's house edge only comes off the profit, as with every other game.
 */

export interface BetInput {
  guildId: string;
  discordId: string;
  currencyId: string;
  bet: number;
  channelId: string | null;
  now?: Date;
}

/** Total paid back after the house edge. Pushes and part refunds are never cut. */
export function withEdge(bet: number, gross: number, houseEdgePct: number): number {
  return gross <= bet ? gross : bet + afterEdge(gross - bet, houseEdgePct);
}

/** Stake back without the max-balance cap: a player must always get their own bet back. */
async function returnStake(tx: Tx, currency: Currency, discordId: string, amount: number, refId: string, note: string) {
  const wallet = await getOrCreateWallet(tx, currency, discordId);
  const updated = await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: amount } } });
  await tx.ledgerEntry.create({ data: { walletId: wallet.id, amount, balanceAfter: updated.balance, reason: "game_refund", refId, note } });
  return updated;
}

/** Pays a finished round: the stake part directly, the profit through the max-balance cap. */
export async function settle(tx: Tx, currency: Currency, discordId: string, bet: number, payout: number, refId: string, game: string) {
  let paid = 0;
  let wallet = await getOrCreateWallet(tx, currency, discordId);
  if (payout > 0) {
    const stake = Math.min(bet, payout);
    wallet = await returnStake(tx, currency, discordId, stake, refId, `${game} stake back`);
    paid = stake;
    if (payout > stake) {
      const res = await payOut(tx, currency, discordId, payout - stake, refId);
      paid += res.paid;
      wallet = res.wallet;
    }
  }
  return { paid, balance: wallet.balance };
}

export async function playInstant<O extends object>(game: GameId, opts: BetInput, resolve: () => { mult: number; outcome: O }) {
  const now = opts.now ?? new Date();
  const rules = await getGameRules(opts.guildId, game);
  checkBetRules(rules, { amount: opts.bet, currencyId: opts.currencyId, channelId: opts.channelId });
  return prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    await checkPlayerLimits(tx, opts.guildId, game, opts.discordId, currency.id, opts.bet, rules, now);
    await applyChange(tx, currency, opts.discordId, -opts.bet, "game_bet", { note: game });
    const { mult, outcome } = resolve();
    const gross = Math.floor((opts.bet * mult) / 100 + 1e-6);
    const payout = withEdge(opts.bet, gross, rules.houseEdgePct);
    const round = await tx.gameRound.create({
      data: { guildId: opts.guildId, game, discordId: opts.discordId, currencyId: currency.id, bet: opts.bet, payout: 0, outcome: { ...outcome, mult } },
    });
    const { paid, balance } = await settle(tx, currency, opts.discordId, opts.bet, payout, round.id, game);
    if (paid > 0) await tx.gameRound.update({ where: { id: round.id }, data: { payout: paid } });
    return { currency, outcome, mult, payout: paid, balance, won: paid > opts.bet, push: paid === opts.bet };
  });
}

// ---------- dice ----------

export type DicePick = "under" | "seven" | "over";

/**
 * Two dice. The old bot paid 2x on under/over and 5x on seven, which only gave back 83%.
 * These pay the true odds (15/36 and 6/36), so the game is fair before the owner's edge.
 */
export const DICE_BETS: Record<DicePick, { label: string; mult: number; wins: (total: number) => boolean }> = {
  under: { label: "Under 7", mult: 240, wins: (t) => t < 7 },
  seven: { label: "Exactly 7", mult: 600, wins: (t) => t === 7 },
  over: { label: "Over 7", mult: 240, wins: (t) => t > 7 },
};

export const rollDie = () => randomInt(1, 7);

export function playDice(opts: BetInput & { pick: DicePick; roll?: () => [number, number] }) {
  const bet = DICE_BETS[opts.pick];
  if (!bet) throw new UserError("bad_pick", "Pick under, seven or over.");
  return playInstant("dice", opts, () => {
    const dice = opts.roll ? opts.roll() : ([rollDie(), rollDie()] as [number, number]);
    const total = dice[0] + dice[1];
    return { mult: bet.wins(total) ? bet.mult : 0, outcome: { pick: opts.pick, dice, total } };
  });
}

// ---------- slots ----------

/**
 * Rust loot on the reels, rarest last. The old table gave back about 121% (players always came
 * out ahead), so the pays are retuned: about 98.5% comes back before the owner's edge.
 * A pair of the two most common symbols just returns the bet.
 */
export const SLOT_SYMBOLS = [
  { shortname: "scrap", name: "Scrap", weight: 30, triple: 350, pair: 100 },
  { shortname: "metal.fragments", name: "Metal Fragments", weight: 20, triple: 600, pair: 100 },
  { shortname: "sulfur", name: "Sulfur", weight: 15, triple: 1000, pair: 150 },
  { shortname: "metal.refined", name: "High Quality Metal", weight: 10, triple: 1500, pair: 200 },
  { shortname: "rifle.ak", name: "Assault Rifle", weight: 5, triple: 2500, pair: 300 },
  { shortname: "explosive.timed", name: "Timed Explosive Charge", weight: 2, triple: 10000, pair: 500 },
] as const;

export type SlotSymbol = (typeof SLOT_SYMBOLS)[number];
const SLOT_WEIGHT = SLOT_SYMBOLS.reduce((n, s) => n + s.weight, 0);

export function spinReel(): number {
  let r = randomInt(SLOT_WEIGHT);
  for (let i = 0; i < SLOT_SYMBOLS.length; i++) {
    r -= SLOT_SYMBOLS[i]!.weight;
    if (r < 0) return i;
  }
  return 0;
}

/** Multiplier for three reels (symbol indexes). */
export function slotsMultiplier(reels: readonly number[]): { mult: number; kind: "triple" | "pair" | "none"; symbol: number | null } {
  const counts = new Map<number, number>();
  for (const r of reels) counts.set(r, (counts.get(r) ?? 0) + 1);
  const [symbol, count] = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]!;
  const s = SLOT_SYMBOLS[symbol]!;
  if (count === 3) return { mult: s.triple, kind: "triple", symbol };
  if (count === 2) return { mult: s.pair, kind: "pair", symbol };
  return { mult: 0, kind: "none", symbol: null };
}

/** Exact share of bets paid back by the slots table, before any house edge. */
export function slotsReturnRate(): number {
  let sum = 0;
  for (let a = 0; a < SLOT_SYMBOLS.length; a++)
    for (let b = 0; b < SLOT_SYMBOLS.length; b++)
      for (let c = 0; c < SLOT_SYMBOLS.length; c++) {
        const p = (SLOT_SYMBOLS[a]!.weight * SLOT_SYMBOLS[b]!.weight * SLOT_SYMBOLS[c]!.weight) / SLOT_WEIGHT ** 3;
        sum += (p * slotsMultiplier([a, b, c]).mult) / 100;
      }
  return sum;
}

export function playSlots(opts: BetInput & { spin?: () => [number, number, number] }) {
  return playInstant("slots", opts, () => {
    const reels = opts.spin ? opts.spin() : ([spinReel(), spinReel(), spinReel()] as [number, number, number]);
    const r = slotsMultiplier(reels);
    return { mult: r.mult, outcome: { reels: reels.map((i) => SLOT_SYMBOLS[i]!.shortname), kind: r.kind } };
  });
}

// ---------- blackjack ----------

/**
 * Four-deck shoe, dealer stands on all 17s, blackjack pays 3:2, double on the first two cards,
 * no splits. With good play that gives back about 99% before the owner's edge. A hand idle for
 * BLACKJACK_IDLE_MINUTES stands on its own, so a bet is never stuck.
 */
export const BLACKJACK_IDLE_MINUTES = 10;
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["S", "H", "D", "C"];

export function newShoe(decks = 4): string[] {
  const cards: string[] = [];
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) cards.push(r + s);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return cards;
}

export const cardRank = (card: string) => card.slice(0, -1);
export const cardSuit = (card: string) => card.slice(-1);

export function handTotal(cards: readonly string[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    const r = cardRank(c);
    if (r === "A") {
      total += 11;
      aces++;
    } else total += ["J", "Q", "K"].includes(r) ? 10 : Number(r);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export const isNatural = (cards: readonly string[]) => cards.length === 2 && handTotal(cards).total === 21;

export type BlackjackResult = "blackjack" | "win" | "dealer_bust" | "push" | "loss" | "bust" | "dealer_blackjack";

/** Total paid back for each result, before the edge. */
export function blackjackGross(result: BlackjackResult, bet: number): number {
  if (result === "blackjack") return Math.floor(bet * 2.5);
  if (result === "win" || result === "dealer_bust") return bet * 2;
  if (result === "push") return bet;
  return 0;
}

/** Draw from the end of the shoe; a nearly empty shoe is replaced. */
function draw(shoe: string[]): string {
  if (shoe.length < 15) shoe.splice(0, shoe.length, ...newShoe());
  return shoe.pop()!;
}

function dealerPlays(shoe: string[], dealer: string[]) {
  while (handTotal(dealer).total < 17) dealer.push(draw(shoe));
}

function compare(player: string[], dealer: string[]): BlackjackResult {
  const p = handTotal(player).total;
  const d = handTotal(dealer).total;
  if (d > 21) return "dealer_bust";
  if (p > d) return "win";
  if (p < d) return "loss";
  return "push";
}

export interface HandView {
  hand: BlackjackHand;
  currency: Currency;
  balance: number | null;
}

async function finishHand(tx: Tx, hand: BlackjackHand, currency: Currency, result: BlackjackResult, now: Date) {
  const rules = await getGameRules(hand.guildId, "blackjack");
  const payout = withEdge(hand.bet, blackjackGross(result, hand.bet), rules.houseEdgePct);
  const { paid, balance } = await settle(tx, currency, hand.discordId, hand.bet, payout, hand.id, "blackjack");
  await tx.gameRound.create({
    data: {
      guildId: hand.guildId,
      game: "blackjack",
      discordId: hand.discordId,
      currencyId: currency.id,
      bet: hand.bet,
      payout: paid,
      createdAt: now,
      outcome: { handId: hand.id, result, player: hand.player, dealer: hand.dealer },
    },
  });
  return { result, payout: paid, balance };
}

export async function startBlackjack(opts: BetInput & { shoe?: string[] }): Promise<HandView> {
  const now = opts.now ?? new Date();
  const rules = await getGameRules(opts.guildId, "blackjack");
  checkBetRules(rules, { amount: opts.bet, currencyId: opts.currencyId, channelId: opts.channelId });
  return prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    const open = await tx.blackjackHand.findFirst({ where: { guildId: opts.guildId, discordId: opts.discordId, status: "PLAYING" } });
    if (open) throw new UserError("hand_open", "You already have a blackjack hand going. Finish it first.");
    await checkPlayerLimits(tx, opts.guildId, "blackjack", opts.discordId, currency.id, opts.bet, rules, now);
    await applyChange(tx, currency, opts.discordId, -opts.bet, "game_bet", { note: "blackjack" });
    const shoe = opts.shoe ? [...opts.shoe] : newShoe();
    const player = [draw(shoe), draw(shoe)];
    const dealer = [draw(shoe), draw(shoe)];
    let hand = await tx.blackjackHand.create({
      data: {
        guildId: opts.guildId,
        discordId: opts.discordId,
        channelId: opts.channelId,
        currencyId: currency.id,
        bet: opts.bet,
        shoe,
        player,
        dealer,
        expiresAt: new Date(now.getTime() + BLACKJACK_IDLE_MINUTES * 60_000),
      },
    });
    const pNat = isNatural(player);
    const dNat = isNatural(dealer);
    if (!pNat && !dNat) return { hand, currency, balance: null };
    const result: BlackjackResult = pNat && dNat ? "push" : pNat ? "blackjack" : "dealer_blackjack";
    const done = await finishHand(tx, hand, currency, result, now);
    hand = await tx.blackjackHand.update({ where: { id: hand.id }, data: { status: "DONE", result, payout: done.payout } });
    return { hand, currency, balance: done.balance };
  });
}

export type BlackjackMove = "hit" | "stand" | "double";

/**
 * One move. `version` is the version the player's buttons were drawn from, so a double click
 * or an old message can't move twice. Pass null to skip the check (the idle timer does).
 */
export async function blackjackMove(handId: string, userId: string | null, move: BlackjackMove, version: number | null, now = new Date()): Promise<HandView> {
  return prisma.$transaction(async (tx) => {
    const hand = await tx.blackjackHand.findUnique({ where: { id: handId } });
    if (!hand) throw new UserError("no_hand", "That hand no longer exists.");
    if (userId && hand.discordId !== userId) throw new UserError("not_yours", "This isn't your hand.");
    if (hand.status !== "PLAYING") throw new UserError("hand_over", "This hand is already over.");
    if (version != null && version !== hand.version) throw new UserError("stale", "That move was already made.");
    const claimed = await tx.blackjackHand.updateMany({ where: { id: hand.id, version: hand.version, status: "PLAYING" }, data: { version: { increment: 1 } } });
    if (claimed.count === 0) throw new UserError("stale", "That move was already made.");
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: hand.currencyId } });

    const shoe = [...hand.shoe];
    const player = [...hand.player];
    const dealer = [...hand.dealer];
    let bet = hand.bet;
    let result: BlackjackResult | null = null;

    if (move === "double") {
      if (player.length !== 2) throw new UserError("no_double", "You can only double on your first two cards.");
      const rules = await getGameRules(hand.guildId, "blackjack");
      await checkPlayerLimits(tx, hand.guildId, "blackjack", hand.discordId, currency.id, hand.bet, { ...rules, cooldownSeconds: 0 }, now);
      await applyChange(tx, currency, hand.discordId, -hand.bet, "game_bet", { refId: hand.id, note: "blackjack double" });
      bet = hand.bet * 2;
      player.push(draw(shoe));
      if (handTotal(player).total > 21) result = "bust";
      else {
        dealerPlays(shoe, dealer);
        result = compare(player, dealer);
      }
    } else if (move === "hit") {
      player.push(draw(shoe));
      const t = handTotal(player).total;
      if (t > 21) result = "bust";
      else if (t === 21) {
        dealerPlays(shoe, dealer);
        result = compare(player, dealer);
      }
    } else {
      dealerPlays(shoe, dealer);
      result = compare(player, dealer);
    }

    const data = { shoe, player, dealer, bet, doubled: move === "double", expiresAt: new Date(now.getTime() + BLACKJACK_IDLE_MINUTES * 60_000) };
    let updated = await tx.blackjackHand.update({ where: { id: hand.id }, data });
    if (!result) return { hand: updated, currency, balance: null };
    const done = await finishHand(tx, updated, currency, result, now);
    updated = await tx.blackjackHand.update({ where: { id: hand.id }, data: { status: "DONE", result, payout: done.payout } });
    return { hand: updated, currency, balance: done.balance };
  });
}

export async function getOpenHand(guildId: string, discordId: string) {
  return prisma.blackjackHand.findFirst({ where: { guildId, discordId, status: "PLAYING" } });
}

/** Stands every hand left idle too long, so nobody's bet is stuck. */
export async function expireHands(now = new Date()) {
  const stale = await prisma.blackjackHand.findMany({ where: { status: "PLAYING", expiresAt: { lte: now } }, take: 50 });
  const done: HandView[] = [];
  for (const h of stale) {
    try {
      done.push(await blackjackMove(h.id, null, "stand", null, now));
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
    }
  }
  return done;
}

/** What the player may see: the dealer's second card stays hidden until the hand ends. */
export function handForDisplay(hand: Pick<BlackjackHand, "player" | "dealer" | "status">) {
  const playing = hand.status === "PLAYING";
  const dealer = playing ? [hand.dealer[0]!] : hand.dealer;
  return {
    player: hand.player,
    playerTotal: handTotal(hand.player).total,
    dealer,
    dealerHidden: playing ? 1 : 0,
    dealerTotal: handTotal(dealer).total,
    canDouble: playing && hand.player.length === 2,
  };
}

// ---------- wheel ----------

/**
 * Weighted wheel. The old wheel gave back 114%, so the weights are retuned to give back 98%
 * before the owner's edge. Weights add up to 100, so each weight is the chance in percent.
 */
export const WHEEL_SEGMENTS = [
  { mult: 0, weight: 34 },
  { mult: 50, weight: 20 },
  { mult: 100, weight: 17 },
  { mult: 150, weight: 12 },
  { mult: 200, weight: 9 },
  { mult: 300, weight: 5 },
  { mult: 500, weight: 2 },
  { mult: 1000, weight: 1 },
] as const;
const WHEEL_WEIGHT = WHEEL_SEGMENTS.reduce((n, s) => n + s.weight, 0);

export function wheelReturnRate(): number {
  return WHEEL_SEGMENTS.reduce((n, s) => n + (s.mult / 100) * (s.weight / WHEEL_WEIGHT), 0);
}

export function spinWheelIndex(): number {
  let r = randomInt(WHEEL_WEIGHT);
  for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
    r -= WHEEL_SEGMENTS[i]!.weight;
    if (r < 0) return i;
  }
  return 0;
}

export function playWheel(opts: BetInput & { spin?: () => number }) {
  return playInstant("wheel", opts, () => {
    const segment = opts.spin ? opts.spin() : spinWheelIndex();
    return { mult: WHEEL_SEGMENTS[segment]!.mult, outcome: { segment } };
  });
}

// ---------- roulette ----------

/** European wheel, one zero: every bet gives back 36/37 (97.3%) before the owner's edge. */
export const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const rouletteColor = (n: number): "green" | "red" | "black" => (n === 0 ? "green" : RED_NUMBERS.has(n) ? "red" : "black");

export interface RouletteBet {
  key: string;
  label: string;
  mult: number;
  wins: (n: number) => boolean;
}

/** Bet keys: red, black, odd, even, low, high, d1/d2/d3 (dozens), n0..n36 (one number). */
export function rouletteBet(key: string): RouletteBet {
  const outside: Record<string, [string, (n: number) => boolean]> = {
    red: ["Red", (n) => rouletteColor(n) === "red"],
    black: ["Black", (n) => rouletteColor(n) === "black"],
    odd: ["Odd", (n) => n !== 0 && n % 2 === 1],
    even: ["Even", (n) => n !== 0 && n % 2 === 0],
    low: ["1 to 18", (n) => n >= 1 && n <= 18],
    high: ["19 to 36", (n) => n >= 19],
  };
  if (outside[key]) return { key, label: outside[key][0], mult: 200, wins: outside[key][1] };
  const dozen = /^d([123])$/.exec(key);
  if (dozen) {
    const start = (Number(dozen[1]) - 1) * 12 + 1;
    return { key, label: `${start} to ${start + 11}`, mult: 300, wins: (n) => n >= start && n <= start + 11 };
  }
  const num = /^n(\d{1,2})$/.exec(key);
  if (num && Number(num[1]) <= 36) {
    const v = Number(num[1]);
    return { key, label: `Number ${v}`, mult: 3600, wins: (n) => n === v };
  }
  throw new UserError("bad_pick", "Pick red, black, odd, even, a half, a dozen, or a number from 0 to 36.");
}

export function playRoulette(opts: BetInput & { pick: string; spin?: () => number }) {
  const bet = rouletteBet(opts.pick);
  return playInstant("roulette", opts, () => {
    const number = opts.spin ? opts.spin() : randomInt(37);
    return { mult: bet.wins(number) ? bet.mult : 0, outcome: { pick: bet.key, label: bet.label, number, color: rouletteColor(number) } };
  });
}

// ---------- plinko ----------

/** Eight rows, nine buckets. Same table as the old bot, which already gave back 98%. */
export const PLINKO_ROWS = 8;
export const PLINKO_MULTS = [1800, 450, 150, 40, 20, 40, 150, 450, 1800] as const;

export function plinkoReturnRate(): number {
  let r = 0;
  let c = 1;
  for (let k = 0; k <= PLINKO_ROWS; k++) {
    r += (PLINKO_MULTS[k]! / 100) * (c / 2 ** PLINKO_ROWS);
    c = (c * (PLINKO_ROWS - k)) / (k + 1);
  }
  return r;
}

export function playPlinko(opts: BetInput & { drop?: () => number[] }) {
  return playInstant("plinko", opts, () => {
    const path = opts.drop ? opts.drop() : Array.from({ length: PLINKO_ROWS }, () => randomInt(2));
    const bucket = path.reduce((a, b) => a + b, 0);
    return { mult: PLINKO_MULTS[bucket]!, outcome: { path, bucket } };
  });
}
