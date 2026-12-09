import { randomInt } from "node:crypto";
import type { Currency, GroupEntry, GroupGame, Prisma } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { applyChange } from "./economy";
import { UserError } from "./errors";
import { settle, withEdge } from "./casino";
import { RETURN } from "./arcade";
import { checkBetRules, checkPlayerLimits, getGameRules, loadCurrency } from "./games";

/**
 * Games many players join in one channel: jackpot, raffle, heist and trivia. Every entry is held when
 * it is made. A round with fewer than two players gives everyone their coins back.
 */
export const GROUP_GAMES = ["jackpot", "raffle", "heist", "trivia"] as const;
export type GroupGameId = (typeof GROUP_GAMES)[number];
export const isGroupGame = (g: string): g is GroupGameId => (GROUP_GAMES as readonly string[]).includes(g);

export const JACKPOT_SECONDS = 90;
export const HEIST_SECONDS = 120;
export const TRIVIA_SECONDS = 30;
export const RAFFLE_MINUTES = [5, 15, 60] as const;
export const RAFFLE_MAX_TICKETS = 20;

// ---------- heist ----------

/**
 * Pick a target, gather a crew. The bigger the crew, the better the chance. If the job works,
 * everyone gets back their entry times 98% / chance, so every crew size is equally fair.
 */
export const HEIST_TARGETS = {
  outpost: { label: "Outpost", base: 0.5 },
  oilrig: { label: "Oil Rig", base: 0.35 },
  launch: { label: "Launch Site", base: 0.25 },
} as const;
export type HeistTarget = keyof typeof HEIST_TARGETS;
export const heistChance = (target: HeistTarget, crew: number) => Math.min(0.85, HEIST_TARGETS[target].base + 0.05 * Math.max(0, crew - 2));
export const heistMultiplier = (target: HeistTarget, crew: number) => Math.floor((RETURN / heistChance(target, crew)) * 100) / 100;

// ---------- trivia ----------

/** KOBA's own questions. The first player to pick the right answer takes the pot. */
export const TRIVIA: { q: string; a: string; wrong: [string, string, string] }[] = [
  { q: "What do you mix with charcoal to make gunpowder?", a: "Sulfur", wrong: ["Metal Fragments", "Cloth", "Stones"] },
  { q: "What is the money used at Outpost and Bandit Camp?", a: "Scrap", wrong: ["Cloth", "Sulfur", "Wood"] },
  { q: "What stops other players building near your base?", a: "Tool Cupboard", wrong: ["Sleeping Bag", "Large Box", "Furnace"] },
  { q: "Which workbench level do you need to craft an Assault Rifle?", a: "Level 3", wrong: ["Level 1", "Level 2", "No workbench"] },
  { q: "What do you put in a Research Table, along with the item, to learn its blueprint?", a: "Scrap", wrong: ["Sulfur", "Metal Fragments", "Low Grade Fuel"] },
  { q: "What does a Recycler turn items into?", a: "Components and resources", wrong: ["Blueprints", "Scrap only", "Ammo"] },
  { q: "Which item calls in an airdrop where it lands?", a: "Supply Signal", wrong: ["Flare", "Smoke Grenade", "Survey Charge"] },
  { q: "Which building tier is the strongest?", a: "Armoured", wrong: ["Stone", "Sheet Metal", "Wood"] },
  { q: "Which upgrade comes right after stone?", a: "Sheet Metal", wrong: ["Wood", "Armoured", "Twig"] },
  { q: "Where does the Bradley APC patrol?", a: "Launch Site", wrong: ["Outpost", "Airfield", "Harbor"] },
  { q: "Which keycard opens the highest-level puzzle doors?", a: "Red", wrong: ["Green", "Blue", "Yellow"] },
  { q: "Which keycard opens the first puzzle doors?", a: "Green", wrong: ["Red", "Blue", "Purple"] },
  { q: "What does a Sleeping Bag give you?", a: "A place to respawn", wrong: ["More health", "A storage slot", "Building privilege"] },
  { q: "What do you smelt to get High Quality Metal?", a: "High Quality Metal Ore", wrong: ["Metal Ore", "Sulfur Ore", "Stones"] },
  { q: "What fuel does a Furnace burn?", a: "Wood", wrong: ["Sulfur", "Cloth", "Scrap"] },
  { q: "Which two items make Low Grade Fuel?", a: "Animal Fat and Cloth", wrong: ["Wood and Stones", "Sulfur and Charcoal", "Scrap and Cloth"] },
  { q: "Which ship sails around the map loaded with crates and guards?", a: "Cargo Ship", wrong: ["Fishing Boat", "RHIB", "Tugboat"] },
  { q: "What drops the airdrop crates?", a: "A cargo plane", wrong: ["The Patrol Helicopter", "The Chinook", "A hot air balloon"] },
  { q: "Which helicopter drops the Locked Crate at monuments?", a: "Chinook", wrong: ["Patrol Helicopter", "Minicopter", "Scrap Transport Helicopter"] },
  { q: "What do you need to open a Locked Crate?", a: "Wait for its timer", wrong: ["A red keycard", "A fuse", "C4"] },
  { q: "Which explosive is also called C4?", a: "Timed Explosive Charge", wrong: ["Satchel Charge", "Beancan Grenade", "Rocket"] },
  { q: "What is the cheapest way to break a wooden door?", a: "Satchel Charges", wrong: ["Rockets", "Timed Explosive Charges", "Incendiary Rockets"] },
  { q: "Which tool gathers stone fastest of these?", a: "Jackhammer", wrong: ["Stone Pickaxe", "Rock", "Hatchet"] },
  { q: "What powers a Recycler at a monument?", a: "Nothing, it just needs to be turned on", wrong: ["Low Grade Fuel", "A battery", "Scrap"] },
  { q: "What do you craft a Code Lock from?", a: "Metal Fragments", wrong: ["Wood", "Cloth", "Sulfur"] },
  { q: "What keeps your base from decaying?", a: "Resources in the Tool Cupboard", wrong: ["A Sleeping Bag", "Code Locks", "Turrets"] },
  { q: "Which animal can you NOT find on a normal Rust map?", a: "Lion", wrong: ["Bear", "Wolf", "Boar"] },
  { q: "What does a Fuse open at monuments?", a: "Puzzle room doors with a power switch", wrong: ["Locked Crates", "Elite Crates", "Vending machines"] },
];

export function triviaRound() {
  const t = TRIVIA[randomInt(TRIVIA.length)]!;
  const options = [t.a, ...t.wrong];
  for (let i = options.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [options[i], options[j]] = [options[j]!, options[i]!];
  }
  return { q: t.q, options, answer: options.indexOf(t.a) };
}

// ---------- rounds ----------

export type GroupView = GroupGame & { entries: GroupEntry[]; currency: Currency };

const secondsFor = (game: GroupGameId, minutes?: number) =>
  game === "jackpot" ? JACKPOT_SECONDS : game === "heist" ? HEIST_SECONDS : game === "trivia" ? TRIVIA_SECONDS : (RAFFLE_MINUTES as readonly number[]).includes(minutes ?? 0) ? minutes! * 60 : 15 * 60;

export async function loadGroup(id: string): Promise<GroupView> {
  const g = await prisma.groupGame.findUnique({ where: { id }, include: { entries: { orderBy: { createdAt: "asc" } } } });
  if (!g) throw new UserError("no_round", "That round no longer exists.");
  return { ...g, currency: await prisma.currency.findUniqueOrThrow({ where: { id: g.currencyId } }) };
}

async function hold(tx: Tx, g: Pick<GroupGame, "guildId" | "game" | "channelId" | "id">, currency: Currency, discordId: string, amount: number, now: Date) {
  const rules = await getGameRules(g.guildId, g.game as GroupGameId);
  await checkPlayerLimits(tx, g.guildId, g.game as GroupGameId, discordId, currency.id, amount, { ...rules, cooldownSeconds: 0 }, now);
  await applyChange(tx, currency, discordId, -amount, "game_bet", { refId: g.id, note: g.game });
}

/**
 * Opens a round. Jackpot and heist put the host in straight away with `entry`. Raffle `entry` is the
 * ticket price, trivia `entry` is what every answer costs.
 */
export async function startGroup(opts: {
  game: GroupGameId;
  guildId: string;
  channelId: string;
  hostId: string;
  currencyId: string;
  entry: number;
  minutes?: number;
  target?: HeistTarget;
  now?: Date;
}): Promise<GroupView> {
  const now = opts.now ?? new Date();
  const rules = await getGameRules(opts.guildId, opts.game);
  checkBetRules(rules, { amount: opts.entry, currencyId: opts.currencyId, channelId: opts.channelId });
  if (opts.game === "heist" && !(opts.target && opts.target in HEIST_TARGETS)) throw new UserError("bad_pick", "Pick a target.");
  const id = await prisma.$transaction(async (tx) => {
    const currency = await loadCurrency(tx, opts.guildId, opts.currencyId);
    const open = await tx.groupGame.findFirst({ where: { guildId: opts.guildId, channelId: opts.channelId, game: opts.game, status: "OPEN" } });
    if (open) throw new UserError("round_open", "There's already a round going in this channel. Join that one.");
    const state: Record<string, unknown> = opts.game === "trivia" ? triviaRound() : opts.game === "heist" ? { target: opts.target } : {};
    const g = await tx.groupGame.create({
      data: {
        guildId: opts.guildId,
        game: opts.game,
        channelId: opts.channelId,
        hostId: opts.hostId,
        currencyId: currency.id,
        entry: opts.game === "jackpot" ? 0 : opts.entry,
        state: state as Prisma.InputJsonValue,
        endsAt: new Date(now.getTime() + secondsFor(opts.game, opts.minutes) * 1000),
      },
    });
    if (opts.game === "jackpot" || opts.game === "heist") {
      await hold(tx, g, currency, opts.hostId, opts.entry, now);
      await tx.groupEntry.create({ data: { gameId: g.id, discordId: opts.hostId, amount: opts.entry } });
    }
    return g.id;
  });
  return loadGroup(id);
}

export async function setGroupMessage(id: string, messageId: string) {
  await prisma.groupGame.update({ where: { id }, data: { messageId } });
}

/** Jackpot: `amount` is added to what you already put in. Raffle: `amount` is tickets. Trivia: `pick` is the answer. */
export async function joinGroup(id: string, discordId: string, opts: { amount?: number; pick?: number }, now = new Date()): Promise<GroupView> {
  await prisma.$transaction(async (tx) => {
    const g = await tx.groupGame.findUnique({ where: { id } });
    if (!g || g.status !== "OPEN" || g.endsAt <= now) throw new UserError("round_over", "This round has closed.");
    const currency = await loadCurrency(tx, g.guildId, g.currencyId);
    const mine = await tx.groupEntry.findUnique({ where: { gameId_discordId: { gameId: id, discordId } } });
    const rules = await getGameRules(g.guildId, g.game as GroupGameId);
    if (g.game === "jackpot") {
      const amount = opts.amount ?? 0;
      checkBetRules(rules, { amount: (mine?.amount ?? 0) + amount, currencyId: currency.id, channelId: g.channelId });
      if (amount <= 0) throw new UserError("bad_bet", "Enter a whole number above 0.");
      await hold(tx, g, currency, discordId, amount, now);
      if (mine) await tx.groupEntry.update({ where: { id: mine.id }, data: { amount: { increment: amount } } });
      else await tx.groupEntry.create({ data: { gameId: id, discordId, amount } });
    } else if (g.game === "raffle") {
      const tickets = opts.amount ?? 1;
      const total = (mine?.pick ?? 0) + tickets;
      if (!Number.isInteger(tickets) || tickets < 1) throw new UserError("bad_bet", "Buy at least one ticket.");
      if (total > RAFFLE_MAX_TICKETS) throw new UserError("too_many", `You can hold up to ${RAFFLE_MAX_TICKETS} tickets in one raffle.`);
      await hold(tx, g, currency, discordId, tickets * g.entry, now);
      if (mine) await tx.groupEntry.update({ where: { id: mine.id }, data: { amount: { increment: tickets * g.entry }, pick: total } });
      else await tx.groupEntry.create({ data: { gameId: id, discordId, amount: tickets * g.entry, pick: tickets } });
    } else {
      if (mine) throw new UserError("joined", g.game === "trivia" ? "You've already answered." : "You're already in the crew.");
      const pick = g.game === "trivia" ? opts.pick ?? -1 : 0;
      if (g.game === "trivia" && !(pick >= 0 && pick <= 3)) throw new UserError("bad_pick", "Pick an answer.");
      await hold(tx, g, currency, discordId, g.entry, now);
      await tx.groupEntry.create({ data: { gameId: id, discordId, amount: g.entry, pick } });
    }
  });
  return loadGroup(id);
}

function drawWeighted(entries: GroupEntry[], roll = randomInt): GroupEntry {
  const total = entries.reduce((n, e) => n + e.amount, 0);
  let r = roll(total);
  for (const e of entries) {
    r -= e.amount;
    if (r < 0) return e;
  }
  return entries[0]!;
}

/** Closes a round whose time is up: draws the winner, pays out, or gives everything back. */
export async function resolveGroup(id: string, now = new Date(), roll = randomInt): Promise<GroupView> {
  await prisma.$transaction(async (tx) => {
    const g = await tx.groupGame.findUnique({ where: { id }, include: { entries: { orderBy: { createdAt: "asc" } } } });
    if (!g || g.status !== "OPEN") throw new UserError("round_over", "This round is already over.");
    const closed = await tx.groupGame.updateMany({ where: { id, status: "OPEN" }, data: { status: "DONE", resolvedAt: now } });
    if (closed.count === 0) throw new UserError("round_over", "This round is already over.");
    const currency = await tx.currency.findUniqueOrThrow({ where: { id: g.currencyId } });
    const rules = await getGameRules(g.guildId, g.game as GroupGameId);
    const pay = async (e: GroupEntry, gross: number) => {
      const payout = gross > 0 ? withEdge(e.amount, gross, rules.houseEdgePct) : 0;
      const { paid } = await settle(tx, currency, e.discordId, e.amount, payout, g.id, g.game);
      await tx.groupEntry.update({ where: { id: e.id }, data: { payout: paid } });
      await tx.gameRound.create({ data: { guildId: g.guildId, game: g.game, discordId: e.discordId, currencyId: currency.id, bet: e.amount, payout: paid, createdAt: now, outcome: { groupId: g.id } } });
      return paid;
    };
    const refundAll = async (reason: string) => {
      for (const e of g.entries) await pay(e, e.amount);
      await tx.groupGame.update({ where: { id }, data: { status: g.entries.length < 2 ? "CANCELLED" : "DONE", state: { ...(g.state as object), result: reason } } });
    };
    if (g.entries.length < 2) return refundAll("not_enough");
    const pot = g.entries.reduce((n, e) => n + e.amount, 0);

    if (g.game === "jackpot" || g.game === "raffle") {
      const winner = drawWeighted(g.entries, roll);
      let won = 0;
      for (const e of g.entries) {
        const paid = await pay(e, e.id === winner.id ? pot : 0);
        if (e.id === winner.id) won = paid;
      }
      await tx.groupGame.update({ where: { id }, data: { winnerId: winner.discordId, payout: won } });
    } else if (g.game === "trivia") {
      const { answer } = g.state as { answer: number };
      const winner = g.entries.find((e) => e.pick === answer);
      if (!winner) return refundAll("nobody_right");
      let won = 0;
      for (const e of g.entries) {
        const paid = await pay(e, e.id === winner.id ? pot : 0);
        if (e.id === winner.id) won = paid;
      }
      await tx.groupGame.update({ where: { id }, data: { winnerId: winner.discordId, payout: won } });
    } else {
      const target = (g.state as { target: HeistTarget }).target;
      const chance = heistChance(target, g.entries.length);
      const success = roll(1_000_000) < chance * 1_000_000;
      const mult = heistMultiplier(target, g.entries.length);
      for (const e of g.entries) await pay(e, success ? Math.floor(e.amount * mult + 1e-6) : 0);
      await tx.groupGame.update({ where: { id }, data: { state: { target, success, chance, mult } } });
    }
  });
  return loadGroup(id);
}

/** Every round whose time is up. The bot calls this every few seconds and edits the messages. */
export async function resolveDueGroups(now = new Date()): Promise<GroupView[]> {
  const due = await prisma.groupGame.findMany({ where: { status: "OPEN", endsAt: { lte: now } }, select: { id: true }, take: 25 });
  const out: GroupView[] = [];
  for (const { id } of due) {
    try {
      out.push(await resolveGroup(id, now));
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
    }
  }
  return out;
}
