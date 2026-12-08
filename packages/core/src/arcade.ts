import { randomInt } from "node:crypto";
import type { Currency, GameSession, Prisma } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { applyChange } from "./economy";
import { UserError } from "./errors";
import { settle, withEdge, playInstant, type BetInput } from "./casino";
import { checkBetRules, checkPlayerLimits, getGameRules, loadCurrency, type GameId } from "./games";

/**
 * The rest of the solo games, ported from the old bot with every table checked.
 *
 * Unless a comment says otherwise, a game gives back about 98% of what is bet before the owner's
 * house edge, the same as wheel and plinko. Multipliers are plain numbers here (2.5 = 2.5x the bet,
 * stake included) and are always rounded down to the hundredth.
 *
 * Games with more than one move keep their board in a GameSession. The player only ever sees what
 * they revealed; the rest stays on the server until the game ends.
 */
export const RETURN = 0.98;
export const SESSION_IDLE_MINUTES = 10;
const floor2 = (n: number) => Math.floor(n * 100 + 1e-9) / 100;

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - Math.min(k, n - k) + i)) / i;
  return r;
}

function weighted<T extends { weight: number }>(list: readonly T[], roll = randomInt): T {
  const total = list.reduce((n, x) => n + x.weight, 0);
  let r = roll(total);
  for (const x of list) {
    r -= x.weight;
    if (r < 0) return x;
  }
  return list[0]!;
}

// =====================================================================================
// Instant games
// =====================================================================================

// ---------- range ----------

/**
 * The target range: pick a gun, fire five shots. Each hit pays the gun's share. The old table gave
 * back 86% to 89% depending on the gun; each share is now 98% / (5 x accuracy), so every gun is
 * equally fair and only the swing differs.
 */
export const RANGE_SHOTS = 5;
export const RANGE_GUNS = {
  revolver: { label: "Revolver", accuracy: 45 },
  thompson: { label: "Thompson", accuracy: 58 },
  ak: { label: "Assault Rifle", accuracy: 70 },
  bolt: { label: "Bolt Action Rifle", accuracy: 82 },
} as const;
export type RangeGun = keyof typeof RANGE_GUNS;
export const rangeShare = (gun: RangeGun) => Math.floor((RETURN / (RANGE_SHOTS * (RANGE_GUNS[gun].accuracy / 100))) * 1000) / 1000;
export const rangeReturnRate = (gun: RangeGun) => RANGE_SHOTS * (RANGE_GUNS[gun].accuracy / 100) * rangeShare(gun);

export function playRange(opts: BetInput & { gun: RangeGun; shots?: boolean[] }) {
  const gun = RANGE_GUNS[opts.gun];
  if (!gun) throw new UserError("bad_pick", "Pick a gun.");
  return playInstant("range", opts, () => {
    const shots = opts.shots ?? Array.from({ length: RANGE_SHOTS }, () => randomInt(100) < gun.accuracy);
    const hits = shots.filter(Boolean).length;
    const impacts = shuffle([...Array(25).keys()]).slice(0, hits);
    return { mult: hits * rangeShare(opts.gun) * 100, outcome: { gun: opts.gun, shots, hits, impacts } };
  });
}

// ---------- loot box ----------

/**
 * Eight crates from steady to all-or-nothing. Weights are per thousand. The old tables gave back
 * between 93% and 104%; the "empty" weight of each one is now tuned so every crate gives back 98%.
 */
type Prize = { key: string; label: string; mult: number; weight: number };
const crate = (label: string, blurb: string, prizes: Omit<Prize, "key">[]) => ({ label, blurb, prizes: prizes.map((p, i) => ({ ...p, key: `p${i}` })) });
export const LOOT_BOXES = {
  green: crate("Green Crate", "Steady wins, up to 5x", [
    { label: "Empty", mult: 0, weight: 27 },
    { label: "Scrap", mult: 0.5, weight: 480 },
    { label: "Supplies", mult: 1, weight: 253 },
    { label: "Cache", mult: 1.5, weight: 129 },
    { label: "Stash", mult: 2, weight: 87 },
    { label: "Top prize", mult: 5, weight: 24 },
  ]),
  blue: crate("Blue Crate", "Small wins, up to 10x", [
    { label: "Empty", mult: 0, weight: 224 },
    { label: "Scrap", mult: 0.5, weight: 380 },
    { label: "Supplies", mult: 1, weight: 234 },
    { label: "Cache", mult: 2, weight: 97 },
    { label: "Stash", mult: 4, weight: 48 },
    { label: "Top prize", mult: 10, weight: 17 },
  ]),
  gold: crate("Gold Crate", "Up to 20x", [
    { label: "Empty", mult: 0, weight: 118 },
    { label: "Scrap", mult: 0.5, weight: 485 },
    { label: "Supplies", mult: 1, weight: 263 },
    { label: "Cache", mult: 2, weight: 95 },
    { label: "Stash", mult: 5, weight: 33 },
    { label: "Top prize", mult: 20, weight: 6 },
  ]),
  red: crate("Red Crate", "Up to 50x", [
    { label: "Empty", mult: 0, weight: 375 },
    { label: "Scrap", mult: 0.5, weight: 340 },
    { label: "Supplies", mult: 1, weight: 204 },
    { label: "Cache", mult: 3, weight: 54 },
    { label: "Stash", mult: 8, weight: 18 },
    { label: "Hoard", mult: 25, weight: 6 },
    { label: "Top prize", mult: 50, weight: 3 },
  ]),
  elite: crate("Elite Crate", "Up to 100x", [
    { label: "Empty", mult: 0, weight: 337 },
    { label: "Scrap", mult: 0.5, weight: 515 },
    { label: "Supplies", mult: 2, weight: 104 },
    { label: "Cache", mult: 5, weight: 32 },
    { label: "Stash", mult: 15, weight: 9 },
    { label: "Hoard", mult: 60, weight: 2 },
    { label: "Top prize", mult: 100, weight: 1 },
  ]),
  locked: crate("Locked Crate", "Up to 250x", [
    { label: "Empty", mult: 0, weight: 643 },
    { label: "Scrap", mult: 1, weight: 283 },
    { label: "Supplies", mult: 3, weight: 59 },
    { label: "Cache", mult: 10, weight: 11 },
    { label: "Stash", mult: 30, weight: 2 },
    { label: "Hoard", mult: 100, weight: 1 },
    { label: "Top prize", mult: 250, weight: 1 },
  ]),
} as const;
export type LootBoxId = keyof typeof LOOT_BOXES;
export const lootBoxReturn = (id: LootBoxId) => {
  const p = LOOT_BOXES[id].prizes;
  return p.reduce((n, x) => n + x.mult * x.weight, 0) / p.reduce((n, x) => n + x.weight, 0);
};

export function playLootBox(opts: BetInput & { box: LootBoxId; roll?: (n: number) => number }) {
  const box = LOOT_BOXES[opts.box];
  if (!box) throw new UserError("bad_pick", "Pick a crate.");
  return playInstant("lootbox", opts, () => {
    const prize = weighted(box.prizes, opts.roll);
    return { mult: Math.round(prize.mult * 100), outcome: { box: opts.box, prize: prize.label } };
  });
}

// ---------- lucky ticket ----------

/** Pick a lucky number from 1 to 9, then the ticket shows three numbers. 1, 2 or 3 matches pay 2x, 10x, 90x (97.9%). */
export const TICKET_PAYS = [0, 2, 10, 90] as const;
export function ticketReturnRate(): number {
  let r = 0;
  for (let k = 0; k <= 3; k++) r += choose(3, k) * (1 / 9) ** k * (8 / 9) ** (3 - k) * TICKET_PAYS[k]!;
  return r;
}

export function playTicket(opts: BetInput & { lucky: number; draw?: () => number[] }) {
  if (!Number.isInteger(opts.lucky) || opts.lucky < 1 || opts.lucky > 9) throw new UserError("bad_pick", "Pick a lucky number from 1 to 9.");
  return playInstant("ticket", opts, () => {
    const numbers = opts.draw ? opts.draw() : [1, 2, 3].map(() => randomInt(1, 10));
    const matches = numbers.filter((n) => n === opts.lucky).length;
    return { mult: TICKET_PAYS[matches]! * 100, outcome: { lucky: opts.lucky, numbers, matches } };
  });
}

// ---------- item spin ----------

/**
 * Spin for a real Rust item instead of currency. The spin costs the game's smallest bet. The item
 * lands in the player's bag like a shop purchase, and they claim it to a server the usual way.
 * Explosives and tier 3 guns only drop when the owner switches them on.
 */
export const ITEM_TIERS = [
  { id: "common", label: "Common", weight: 580 },
  { id: "uncommon", label: "Uncommon", weight: 280 },
  { id: "rare", label: "Rare", weight: 100 },
  { id: "epic", label: "Epic", weight: 35 },
  { id: "legendary", label: "Legendary", weight: 5 },
] as const;
export type ItemTier = (typeof ITEM_TIERS)[number]["id"];
type PoolItem = { tier: ItemTier; shortname: string; quantity: number; group?: "explosives" | "tier3" };
export const ITEM_POOL: PoolItem[] = [
  { tier: "common", shortname: "wood", quantity: 500 },
  { tier: "common", shortname: "stones", quantity: 500 },
  { tier: "common", shortname: "metal.fragments", quantity: 200 },
  { tier: "common", shortname: "cloth", quantity: 100 },
  { tier: "common", shortname: "lowgradefuel", quantity: 50 },
  { tier: "common", shortname: "scrap", quantity: 40 },
  { tier: "common", shortname: "charcoal", quantity: 300 },
  { tier: "common", shortname: "bandage", quantity: 5 },
  { tier: "uncommon", shortname: "metal.refined", quantity: 25 },
  { tier: "uncommon", shortname: "ammo.rifle", quantity: 64 },
  { tier: "uncommon", shortname: "ammo.pistol", quantity: 64 },
  { tier: "uncommon", shortname: "syringe.medical", quantity: 5 },
  { tier: "uncommon", shortname: "sulfur", quantity: 200 },
  { tier: "uncommon", shortname: "gears", quantity: 10 },
  { tier: "uncommon", shortname: "ammo.shotgun", quantity: 32 },
  { tier: "uncommon", shortname: "shotgun.waterpipe", quantity: 1 },
  { tier: "uncommon", shortname: "pistol.revolver", quantity: 1 },
  { tier: "rare", shortname: "smg.thompson", quantity: 1 },
  { tier: "rare", shortname: "pistol.python", quantity: 1 },
  { tier: "rare", shortname: "shotgun.pump", quantity: 1 },
  { tier: "rare", shortname: "rifle.semiauto", quantity: 1 },
  { tier: "rare", shortname: "smg.2", quantity: 1 },
  { tier: "rare", shortname: "crossbow", quantity: 1 },
  { tier: "rare", shortname: "largemedkit", quantity: 3 },
  { tier: "rare", shortname: "techparts", quantity: 5 },
  { tier: "rare", shortname: "ammo.rifle.hv", quantity: 64 },
  { tier: "epic", shortname: "rifle.bolt", quantity: 1 },
  { tier: "epic", shortname: "supply.signal", quantity: 1 },
  { tier: "epic", shortname: "techparts", quantity: 20 },
  { tier: "epic", shortname: "metal.refined", quantity: 200 },
  { tier: "epic", shortname: "grenade.f1", quantity: 5, group: "explosives" },
  { tier: "epic", shortname: "explosive.satchel", quantity: 2, group: "explosives" },
  { tier: "epic", shortname: "ammo.rifle.explosive", quantity: 64, group: "explosives" },
  { tier: "epic", shortname: "smg.mp5", quantity: 1, group: "tier3" },
  { tier: "epic", shortname: "rifle.m39", quantity: 1, group: "tier3" },
  { tier: "legendary", shortname: "metal.refined", quantity: 500 },
  { tier: "legendary", shortname: "supply.signal", quantity: 3 },
  { tier: "legendary", shortname: "explosive.timed", quantity: 2, group: "explosives" },
  { tier: "legendary", shortname: "rocket.launcher", quantity: 1, group: "explosives" },
  { tier: "legendary", shortname: "ammo.rocket.basic", quantity: 4, group: "explosives" },
  { tier: "legendary", shortname: "rifle.ak", quantity: 1, group: "tier3" },
  { tier: "legendary", shortname: "rifle.lr300", quantity: 1, group: "tier3" },
  { tier: "legendary", shortname: "rifle.l96", quantity: 1, group: "tier3" },
  { tier: "legendary", shortname: "lmg.m249", quantity: 1, group: "tier3" },
];
export type ItemSpinOptions = { explosives: boolean; tier3: boolean };
export function itemSpinOptions(raw: unknown): ItemSpinOptions {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { explosives: o.explosives === true, tier3: o.tier3 === true };
}
export const itemSpinPool = (opt: ItemSpinOptions) => ITEM_POOL.filter((x) => !x.group || opt[x.group]);

export function spinForItem(opt: ItemSpinOptions, roll = randomInt) {
  const pool = itemSpinPool(opt);
  const tier = weighted(ITEM_TIERS, roll);
  const inTier = pool.filter((x) => x.tier === tier.id);
  const item = inTier[roll(inTier.length)]!;
  return { tier: tier.id, item, reel: Array.from({ length: 12 }, () => pool[roll(pool.length)]!) };
}

/** KOBA's hidden prize shop for this server, made the first time a prize is won. */
async function prizeItem(tx: Tx, guildId: string, shortname: string, quantity: number, name: string) {
  let shop = await tx.shop.findFirst({ where: { guildId, system: true } });
  if (!shop) shop = await tx.shop.create({ data: { guildId, name: "Game prizes", system: true, enabled: false } });
  const label = `${quantity > 1 ? `${quantity} x ` : ""}${name}`;
  const existing = await tx.shopItem.findFirst({ where: { shopId: shop.id, name: label } });
  if (existing) return existing;
  return tx.shopItem.create({ data: { shopId: shop.id, name: label, enabled: false, gameItems: { create: { shortname, quantity } } } });
}

export async function playItemSpin(opts: Omit<BetInput, "bet"> & { itemName: (shortname: string) => string; roll?: (n: number) => number }) {
  const now = opts.now ?? new Date();
  const rules = await getGameRules(opts.guildId, "itemspin");
  const bet = rules.minBet;
  checkBetRules(rules, { amount: bet, currencyId: opts.currencyId, channelId: opts.channelId });
  const spin = spinForItem(itemSpinOptions(rules.options), opts.roll);
  return prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    await checkPlayerLimits(tx, opts.guildId, "itemspin", opts.discordId, currency.id, bet, { ...rules, dailyLossLimit: null }, now);
    const wallet = await applyChange(tx, currency, opts.discordId, -bet, "game_bet", { note: "itemspin" });
    const name = opts.itemName(spin.item.shortname);
    const shopItem = await prizeItem(tx, opts.guildId, spin.item.shortname, spin.item.quantity, name);
    const prize = await tx.purchase.create({ data: { guildId: opts.guildId, shopItemId: shopItem.id, discordId: opts.discordId, currencyId: currency.id, price: 0 } });
    await tx.gameRound.create({
      data: { guildId: opts.guildId, game: "itemspin", discordId: opts.discordId, currencyId: currency.id, bet, payout: 0, outcome: { tier: spin.tier, shortname: spin.item.shortname, quantity: spin.item.quantity, purchaseId: prize.id } },
    });
    return { currency, bet, balance: wallet.balance, tier: spin.tier, item: spin.item, name, reel: spin.reel };
  });
}

// =====================================================================================
// Games with moves
// =====================================================================================

export interface SessionGame<S, M> {
  /** A new board. */
  start(input: Record<string, unknown>): S;
  /** One move. Returns the new state and, once the game is over, the multiplier it pays. */
  move(state: S, move: M): { state: S; done?: number };
  /** Left idle: finish it in the player's favour where the game allows (cash out, scratch the rest). */
  idle(state: S, now: number): { state: S; done: number };
}

// ---------- scratch card ----------

/**
 * A 3 x 3 card hides three scrap piles. Scratch until you find all three: the sooner the third one
 * shows, the more it pays. Where they hide is random, so the pay only depends on luck.
 * Chance the third shows on scratch n is C(n-1, 2) / 84, which gives back 97.6% with this ladder.
 */
export const SCRATCH_LADDER = [20, 7, 3, 1, 0.4, 0.2, 0.1] as const;
export const scratchReturnRate = () => SCRATCH_LADDER.reduce((r, m, i) => r + (m * choose(i + 2, 2)) / choose(9, 3), 0);
export type ScratchState = { targets: number[]; revealed: number[]; found: number };
export type ScratchMove = { cell: number };
export const Scratch: SessionGame<ScratchState, ScratchMove> = {
  start: () => ({ targets: shuffle([...Array(9).keys()]).slice(0, 3).sort((a, b) => a - b), revealed: [], found: 0 }),
  move(s, { cell }) {
    if (!Number.isInteger(cell) || cell < 0 || cell > 8 || s.revealed.includes(cell)) throw new UserError("bad_move", "Pick a square you haven't scratched.");
    const state = { ...s, revealed: [...s.revealed, cell], found: s.found + (s.targets.includes(cell) ? 1 : 0) };
    return state.found === 3 ? { state, done: SCRATCH_LADDER[state.revealed.length - 3]! } : { state };
  },
  idle(s) {
    let state = s;
    for (let c = 0; c < 9; c++) {
      if (state.revealed.includes(c)) continue;
      const r = Scratch.move(state, { cell: c });
      state = r.state;
      if (r.done != null) return { state, done: r.done };
    }
    return { state, done: 0 };
  },
};

// ---------- mines ----------

/** A 4 x 5 board (20 tiles, Discord's button limit) with 3, 5 or 10 mines. Reveal and cash out any time. */
export const MINES_TILES = 20;
export const MINES_CHOICES = [3, 5, 10] as const;
export const MINES_MAX = 100;
export const minesMultiplier = (safe: number, mines: number, tiles = MINES_TILES) =>
  safe === 0 ? 1 : Math.min(MINES_MAX, floor2((RETURN * choose(tiles, safe)) / choose(tiles - mines, safe)));
export type MinesState = { mines: number[]; count: number; revealed: number[]; hit: number | null };
export type MinesMove = { cell: number } | { cashout: true };
export const Mines: SessionGame<MinesState, MinesMove> = {
  start(input) {
    const count = Number(input.mines ?? 3);
    if (!(MINES_CHOICES as readonly number[]).includes(count)) throw new UserError("bad_pick", "Pick 3, 5 or 10 mines.");
    return { mines: shuffle([...Array(MINES_TILES).keys()]).slice(0, count), count, revealed: [], hit: null };
  },
  move(s, m) {
    if ("cashout" in m) {
      if (s.revealed.length === 0) throw new UserError("bad_move", "Reveal a tile first.");
      return { state: s, done: minesMultiplier(s.revealed.length, s.count) };
    }
    const { cell } = m;
    if (!Number.isInteger(cell) || cell < 0 || cell >= MINES_TILES || s.revealed.includes(cell)) throw new UserError("bad_move", "Pick a tile you haven't opened.");
    if (s.mines.includes(cell)) return { state: { ...s, hit: cell }, done: 0 };
    const state = { ...s, revealed: [...s.revealed, cell] };
    return state.revealed.length === MINES_TILES - s.count ? { state, done: minesMultiplier(state.revealed.length, s.count) } : { state };
  },
  idle: (s) => ({ state: s, done: minesMultiplier(s.revealed.length, s.count) }),
};

// ---------- minefield ----------

/** Cross 8 rows. Each row has 4 tiles and one hides a trap. Every safe step pays more; cash out any time. */
export const MINEFIELD_ROWS = 8;
export const MINEFIELD_LANES = 4;
export const minefieldMultiplier = (steps: number) => (steps === 0 ? 1 : floor2(RETURN * (MINEFIELD_LANES / (MINEFIELD_LANES - 1)) ** steps));
export type MinefieldState = { traps: number[]; path: number[]; hit: number | null };
export type MinefieldMove = { lane: number } | { cashout: true };
export const Minefield: SessionGame<MinefieldState, MinefieldMove> = {
  start: () => ({ traps: Array.from({ length: MINEFIELD_ROWS }, () => randomInt(MINEFIELD_LANES)), path: [], hit: null }),
  move(s, m) {
    if ("cashout" in m) {
      if (s.path.length === 0) throw new UserError("bad_move", "Take a step first.");
      return { state: s, done: minefieldMultiplier(s.path.length) };
    }
    if (!Number.isInteger(m.lane) || m.lane < 0 || m.lane >= MINEFIELD_LANES) throw new UserError("bad_move", "Pick a tile.");
    const row = s.path.length;
    if (s.traps[row] === m.lane) return { state: { ...s, hit: m.lane }, done: 0 };
    const state = { ...s, path: [...s.path, m.lane] };
    return state.path.length === MINEFIELD_ROWS ? { state, done: minefieldMultiplier(MINEFIELD_ROWS) } : { state };
  },
  idle: (s) => ({ state: s, done: minefieldMultiplier(s.path.length) }),
};

// ---------- defuse ----------

/** Six wires, one is live. Cut them one at a time; every safe cut pays more. Cut all five safe ones for the top prize. */
export const DEFUSE_WIRES = 6;
export const defuseMultiplier = (cuts: number) => (cuts === 0 ? 1 : floor2((RETURN * DEFUSE_WIRES) / (DEFUSE_WIRES - cuts)));
export type DefuseState = { live: number; cut: number[]; boom: boolean };
export type DefuseMove = { wire: number } | { cashout: true };
export const Defuse: SessionGame<DefuseState, DefuseMove> = {
  start: () => ({ live: randomInt(DEFUSE_WIRES), cut: [], boom: false }),
  move(s, m) {
    if ("cashout" in m) {
      if (s.cut.length === 0) throw new UserError("bad_move", "Cut a wire first.");
      return { state: s, done: defuseMultiplier(s.cut.length) };
    }
    if (!Number.isInteger(m.wire) || m.wire < 0 || m.wire >= DEFUSE_WIRES || s.cut.includes(m.wire)) throw new UserError("bad_move", "Pick a wire you haven't cut.");
    if (m.wire === s.live) return { state: { ...s, cut: [...s.cut, m.wire], boom: true }, done: 0 };
    const state = { ...s, cut: [...s.cut, m.wire] };
    return state.cut.length === DEFUSE_WIRES - 1 ? { state, done: defuseMultiplier(state.cut.length) } : { state };
  },
  idle: (s) => ({ state: s, done: defuseMultiplier(s.cut.length) }),
};

// ---------- tower ----------

/**
 * Climb eight floors. Each floor is a little riskier. The old tower paid 1.25x on a floor you
 * clear 88% of the time (110% back), so the pays now come from the chance of getting that high.
 */
export const TOWER_SURVIVAL = [0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5] as const;
export function towerMultiplier(floor: number): number {
  if (floor === 0) return 1;
  let p = 1;
  for (let f = 0; f < floor; f++) p *= TOWER_SURVIVAL[f]!;
  return floor2(RETURN / p);
}
export type TowerState = { floor: number; fell: boolean };
export type TowerMove = { climb: true } | { cashout: true };
export const Tower: SessionGame<TowerState, TowerMove> = {
  start: () => ({ floor: 0, fell: false }),
  move(s, m) {
    if ("cashout" in m) {
      if (s.floor === 0) throw new UserError("bad_move", "Climb a floor first.");
      return { state: s, done: towerMultiplier(s.floor) };
    }
    const chance = TOWER_SURVIVAL[s.floor]!;
    if (randomInt(1_000_000) >= chance * 1_000_000) return { state: { ...s, fell: true }, done: 0 };
    const state = { ...s, floor: s.floor + 1 };
    return state.floor === TOWER_SURVIVAL.length ? { state, done: towerMultiplier(state.floor) } : { state };
  },
  idle: (s) => ({ state: s, done: towerMultiplier(s.floor) }),
};

// ---------- crash ----------

/**
 * The multiplier climbs until it crashes. Cash out before it does. The crash point is drawn when the
 * round starts: the chance it gets past x is 98% / x, so cashing out at any target gives back 98%.
 * The climb is worked out from the clock, so a cash out is judged on when it was pressed.
 */
export const CRASH_MAX_SECONDS = 30;
export const crashAt = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return floor2(1 + s * 0.55 + s * s * 0.012);
};
export function drawCrashPoint(roll = randomInt): number {
  const u = roll(1_000_000) / 1_000_000;
  return Math.max(1, Math.min(crashAt(CRASH_MAX_SECONDS * 1000), floor2(RETURN / (1 - u))));
}
export type CrashState = { startedAt: number; point: number; auto: number | null; cashedAt?: number };
export type CrashMove = { cashout: true; at?: number };
export const Crash: SessionGame<CrashState, CrashMove> = {
  start: (input) => {
    const auto = input.auto == null ? null : floor2(Number(input.auto));
    return { startedAt: Number(input.now ?? Date.now()), point: drawCrashPoint(), auto: auto && auto > 1 ? auto : null };
  },
  move(s, m) {
    const now = m.at ?? Date.now();
    let x = crashAt(now - s.startedAt);
    if (s.auto && x >= s.auto) x = s.auto;
    if (x >= s.point) return { state: { ...s, cashedAt: 0 }, done: 0 };
    return { state: { ...s, cashedAt: x }, done: x };
  },
  idle(s) {
    // The ticker calls this once the round is over: an auto cash out below the crash point pays, anything else crashed.
    if (s.auto && s.auto < s.point) return { state: { ...s, cashedAt: s.auto }, done: s.auto };
    return { state: { ...s, cashedAt: 0 }, done: 0 };
  },
};
/** What the bot should show right now, without moving the game. */
export function crashNow(s: CrashState, now = Date.now()) {
  const x = crashAt(now - s.startedAt);
  if (s.auto && s.auto < s.point && x >= s.auto) return { x: s.auto, over: true, crashed: false };
  if (x >= s.point) return { x: s.point, over: true, crashed: true };
  return { x, over: now - s.startedAt >= CRASH_MAX_SECONDS * 1000, crashed: false };
}

// ---------- last card ----------

/**
 * Last Card: KOBA's own shedding game against the dealer. Four colours (scrap, metal, sulfur, cloth),
 * numbers 0 to 9, Skip and +2 in each colour, and wild Any Colour and +4 cards. Match the colour or the
 * value; first to play every card wins. The dealer plays the first card that fits and picks its most
 * common colour on a wild. Simulated against a player who also plays the first card that fits, the player wins about 51% of the
 * time, so a win pays 1.92x (98% back for an average player).
 */
export const LAST_CARD_COLOURS = ["scrap", "metal", "sulfur", "cloth"] as const;
export type LcColour = (typeof LAST_CARD_COLOURS)[number];
export type LcCard = { c: LcColour | "wild"; v: string };
export const LAST_CARD_WIN = 1.92;
export const LAST_CARD_HAND = 7;
export function lastCardDeck(): LcCard[] {
  const deck: LcCard[] = [];
  for (const c of LAST_CARD_COLOURS) {
    for (let n = 0; n <= 9; n++) for (let k = 0; k < (n === 0 ? 1 : 2); k++) deck.push({ c, v: String(n) });
    for (let k = 0; k < 2; k++) deck.push({ c, v: "skip" }, { c, v: "+2" });
  }
  for (let k = 0; k < 4; k++) deck.push({ c: "wild", v: "any" }, { c: "wild", v: "+4" });
  return shuffle(deck);
}
export type LastCardState = { deck: LcCard[]; pile: LcCard[]; colour: LcColour; player: LcCard[]; dealer: LcCard[]; log: string[]; winner?: "player" | "dealer" };
export type LastCardMove = { play: number; colour?: LcColour } | { draw: true };
export const lcFits = (card: LcCard, s: Pick<LastCardState, "pile" | "colour">) => card.c === "wild" || card.c === s.colour || card.v === s.pile[s.pile.length - 1]!.v;
export const lcName = (card: LcCard) => (card.c === "wild" ? (card.v === "+4" ? "Wild +4" : "Any Colour") : `${card.c[0]!.toUpperCase()}${card.c.slice(1)} ${card.v === "skip" ? "Skip" : card.v}`);

function lcDraw(s: LastCardState, n: number): LcCard[] {
  const out: LcCard[] = [];
  for (let k = 0; k < n; k++) {
    if (s.deck.length === 0) {
      const top = s.pile.pop()!;
      s.deck = shuffle(s.pile);
      s.pile = [top];
    }
    const card = s.deck.pop();
    if (card) out.push(card);
  }
  return out;
}

function lcMostColour(hand: LcCard[]): LcColour {
  const counts = new Map<LcColour, number>();
  for (const c of hand) if (c.c !== "wild") counts.set(c.c, (counts.get(c.c) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? LAST_CARD_COLOURS[randomInt(4)]!;
}

/** The dealer's turns. A Skip or +2/+4 from the dealer means it goes again after the player draws. */
function lcDealer(s: LastCardState) {
  for (let guard = 0; guard < 30; guard++) {
    const i = s.dealer.findIndex((c) => lcFits(c, s));
    if (i < 0) {
      const [card] = lcDraw(s, 1);
      if (card) s.dealer.push(card);
      s.log.push("The dealer drew a card.");
      return;
    }
    const [card] = s.dealer.splice(i, 1) as [LcCard];
    s.pile.push(card);
    s.colour = card.c === "wild" ? lcMostColour(s.dealer) : card.c;
    s.log.push(`The dealer played ${lcName(card)}${card.c === "wild" ? ` and chose ${s.colour}` : ""}.`);
    if (s.dealer.length === 0) {
      s.winner = "dealer";
      return;
    }
    if (card.v === "+2" || card.v === "+4") {
      s.player.push(...lcDraw(s, card.v === "+2" ? 2 : 4));
      s.log.push(`You draw ${card.v === "+2" ? 2 : 4} and lose your turn.`);
      continue;
    }
    if (card.v === "skip") {
      s.log.push("Your turn is skipped.");
      continue;
    }
    return;
  }
}

export const LastCard: SessionGame<LastCardState, LastCardMove> = {
  start() {
    const deck = lastCardDeck();
    const player = deck.splice(0, LAST_CARD_HAND);
    const dealer = deck.splice(0, LAST_CARD_HAND);
    const i = deck.findIndex((c) => c.c !== "wild" && /^\d$/.test(c.v));
    const [top] = deck.splice(i, 1) as [LcCard];
    return { deck, pile: [top], colour: top.c as LcColour, player, dealer, log: [] };
  },
  move(prev, m) {
    const s: LastCardState = structuredClone(prev);
    s.log = [];
    if ("draw" in m) {
      const [card] = lcDraw(s, 1);
      if (card) {
        s.player.push(card);
        s.log.push(`You drew ${lcName(card)}.`);
      }
    } else {
      const card = s.player[m.play];
      if (!card || !lcFits(card, s)) throw new UserError("bad_move", "That card doesn't fit. Match the colour or the value, or draw.");
      if (card.c === "wild" && !m.colour) throw new UserError("bad_move", "Pick a colour for the wild card.");
      s.player.splice(m.play, 1);
      s.pile.push(card);
      s.colour = card.c === "wild" ? m.colour! : card.c;
      s.log.push(`You played ${lcName(card)}.`);
      if (s.player.length === 0) {
        s.winner = "player";
        return { state: s, done: LAST_CARD_WIN };
      }
      if (card.v === "+2" || card.v === "+4") {
        s.dealer.push(...lcDraw(s, card.v === "+2" ? 2 : 4));
        s.log.push(`The dealer draws ${card.v === "+2" ? 2 : 4} and loses a turn. Go again.`);
        return { state: s };
      }
      if (card.v === "skip") {
        s.log.push("The dealer is skipped. Go again.");
        return { state: s };
      }
    }
    lcDealer(s);
    if (s.winner === "dealer") return { state: s, done: 0 };
    return { state: s };
  },
  idle: (s) => ({ state: { ...s, winner: "dealer" }, done: 0 }),
};

// ---------- sessions ----------

export const SESSION_GAMES = { scratch: Scratch, mines: Mines, minefield: Minefield, defuse: Defuse, tower: Tower, crash: Crash, lastcard: LastCard } as const;
export type SessionGameId = keyof typeof SESSION_GAMES;
export const isSessionGame = (g: string): g is SessionGameId => g in SESSION_GAMES;

export interface SessionView {
  session: GameSession;
  currency: Currency;
  balance: number | null;
}

async function finish(tx: Tx, session: GameSession, currency: Currency, mult: number, state: unknown, now: Date): Promise<SessionView> {
  const rules = await getGameRules(session.guildId, session.game as GameId);
  const payout = withEdge(session.bet, Math.floor(session.bet * mult + 1e-6), rules.houseEdgePct);
  const { paid, balance } = await settle(tx, currency, session.discordId, session.bet, payout, session.id, session.game);
  await tx.gameRound.create({
    data: { guildId: session.guildId, game: session.game, discordId: session.discordId, currencyId: currency.id, bet: session.bet, payout: paid, createdAt: now, outcome: { sessionId: session.id, mult } },
  });
  const updated = await tx.gameSession.update({ where: { id: session.id }, data: { state: state as Prisma.InputJsonValue, status: "DONE", payout: paid } });
  return { session: updated, currency, balance };
}

export async function startSession(game: SessionGameId, opts: BetInput & { input?: Record<string, unknown> }): Promise<SessionView> {
  const now = opts.now ?? new Date();
  const rules = await getGameRules(opts.guildId, game);
  checkBetRules(rules, { amount: opts.bet, currencyId: opts.currencyId, channelId: opts.channelId });
  const state = SESSION_GAMES[game].start({ ...opts.input, now: now.getTime() });
  return prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    const open = await tx.gameSession.findFirst({ where: { guildId: opts.guildId, discordId: opts.discordId, game, status: "PLAYING" } });
    if (open) throw new UserError("session_open", "You already have one of these going. Finish it first.");
    await checkPlayerLimits(tx, opts.guildId, game, opts.discordId, currency.id, opts.bet, rules, now);
    await applyChange(tx, currency, opts.discordId, -opts.bet, "game_bet", { note: game });
    const minutes = game === "crash" ? 1 : SESSION_IDLE_MINUTES;
    const session = await tx.gameSession.create({
      data: { guildId: opts.guildId, game, discordId: opts.discordId, channelId: opts.channelId, currencyId: currency.id, bet: opts.bet, state: state as Prisma.InputJsonValue, expiresAt: new Date(now.getTime() + minutes * 60_000) },
    });
    return { session, currency, balance: null };
  });
}

/** One move. `version` is the version the buttons were drawn from; null skips the check (the idle timer). */
export async function sessionMove(id: string, userId: string | null, version: number | null, move: unknown, now = new Date()): Promise<SessionView> {
  return prisma.$transaction(async (tx) => {
    const session = await tx.gameSession.findUnique({ where: { id } });
    if (!session) throw new UserError("no_session", "That game no longer exists.");
    if (userId && session.discordId !== userId) throw new UserError("not_yours", "This isn't your game.");
    if (session.status !== "PLAYING") throw new UserError("session_over", "This game is already over.");
    if (version != null && version !== session.version) throw new UserError("stale", "That move was already made.");
    const claimed = await tx.gameSession.updateMany({ where: { id, version: session.version, status: "PLAYING" }, data: { version: { increment: 1 } } });
    if (claimed.count === 0) throw new UserError("stale", "That move was already made.");
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: session.currencyId } });
    const game = SESSION_GAMES[session.game as SessionGameId] as SessionGame<unknown, unknown>;
    const r = move === "idle" ? game.idle(session.state, now.getTime()) : game.move(session.state, move);
    if (r.done != null) return finish(tx, { ...session, version: session.version + 1 }, currency, r.done, r.state, now);
    const minutes = session.game === "crash" ? 1 : SESSION_IDLE_MINUTES;
    const updated = await tx.gameSession.update({ where: { id }, data: { state: r.state as Prisma.InputJsonValue, expiresAt: new Date(now.getTime() + minutes * 60_000) } });
    return { session: updated, currency, balance: null };
  });
}

export function openSession(guildId: string, discordId: string, game: SessionGameId) {
  return prisma.gameSession.findFirst({ where: { guildId, discordId, game, status: "PLAYING" } });
}

/** Finishes games left idle, and crash rounds that have crashed or hit their auto cash out. */
export async function expireSessions(now = new Date()) {
  const crashing = await prisma.gameSession.findMany({ where: { status: "PLAYING", game: "crash" }, take: 100 });
  const due = crashing.filter((s) => crashNow(s.state as CrashState, now.getTime()).over).map((s) => s.id);
  const stale = await prisma.gameSession.findMany({ where: { status: "PLAYING", expiresAt: { lte: now } }, select: { id: true }, take: 50 });
  const done: SessionView[] = [];
  for (const id of new Set([...due, ...stale.map((s) => s.id)])) {
    try {
      done.push(await sessionMove(id, null, null, "idle", now));
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
    }
  }
  return done;
}
