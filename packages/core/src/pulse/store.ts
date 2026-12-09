/**
 * Pulse on the server: builds a player's feed, and stores what players and staff change (not interested, boosts,
 * visibility labels, action weights). The weights never leave the server, unlike the old site's in-browser engine.
 */
import { z } from "zod";
import { prisma } from "../db";
import { isDevStaff } from "../developer";
import { UserError } from "../errors";
import { spendKobaCoins } from "../koba-coins";
import { isVerifiedAccount } from "../verified-accounts";
import { loadWorld, viewerFrom } from "./corpus";
import { runPulse } from "./engine";
import type { PulseAction, PulseResult, Visibility } from "./types";
import { DEFAULT_WEIGHTS, KIND_LABEL } from "./types";

export const BOOST_MINUTES = 10;
/** KOBA Boost rules (koba): what one boost adds, and how many one account can stack on one thing at once. */
export const BOOST_RULES = {
  unverified: { percent: 2.5, maxStack: 3 },
  verified: { percent: 5, maxStack: 10 },
} as const;
/**
 * What one 10-minute boost costs in KOBA coins. Only KOBA sells boosts (koba): server owners never sell or price them,
 * so the price is a platform setting, not a per-server one. Placeholder until koba sets it.
 */
export const BOOST_COST_COINS = Number(process.env.PULSE_BOOST_COST_COINS) || 100;

const ENTITY_KEY = /^(server|listing|clan|player|stream|creator|drop|program|campaign):[A-Za-z0-9_-]{1,64}$/;
function checkKey(key: string) {
  if (!ENTITY_KEY.test(key)) throw new UserError("pulse_key", "That isn't something Pulse shows.");
  return key;
}

export async function pulseWeights(): Promise<Record<PulseAction, number>> {
  const row = await prisma.pulseConfig.findUnique({ where: { id: "global" } });
  const parsed = weightsSchema.partial().safeParse(row?.weights ?? {});
  return { ...DEFAULT_WEIGHTS, ...(parsed.success ? parsed.data : {}) };
}

export interface PulseCard {
  key: string;
  kind: string;
  kindLabel: string;
  title: string;
  detail: string;
  meta: string;
  href: string | null;
  why: string;
  /** Labelled "Boosted" on the card. */
  boosted: boolean;
  /** Total extra exposure from active boosts, e.g. 7.5. */
  boostPercent: number;
  sponsored: boolean;
  rank: number;
}

export interface PulseFeed {
  cards: PulseCard[];
  group: string;
  coldStart: boolean;
  /** Only for KOBA staff: every stage, held and dropped cards. */
  trace?: PulseResult["trace"];
  held?: PulseCard[];
  dropped?: PulseCard[];
}

/** One player's feed. `userId` null = a visitor. `staff` adds the trace (callers check isDevStaff first). */
export async function pulseFeed(opts: { userId: string | null; query?: string; limit?: number; astro?: boolean; staff?: boolean; now?: Date }): Promise<PulseFeed> {
  const now = opts.now ?? new Date();
  const [world, weights, boosts, overrides, dismissed] = await Promise.all([
    loadWorld(now),
    pulseWeights(),
    prisma.pulseBoost.findMany({ where: { endsAt: { gt: now } }, select: { entityKey: true, endsAt: true, percent: true } }),
    prisma.pulseOverride.findMany(),
    opts.userId ? prisma.pulseDismiss.findMany({ where: { userId: opts.userId }, select: { entityKey: true } }) : Promise.resolve([]),
  ]);
  const result = runPulse({
    viewer: viewerFrom(world, opts.userId, opts.astro ?? false),
    corpus: world.corpus,
    query: (opts.query ?? "").slice(0, 100),
    weights,
    boosts: boosts.reduce<Record<string, { percent: number; endsAt: number }[]>>((m, b) => {
      (m[b.entityKey] ??= []).push({ percent: b.percent, endsAt: b.endsAt.getTime() });
      return m;
    }, {}),
    overrides: Object.fromEntries(overrides.map((o) => [o.entityKey, { visibility: o.visibility as Visibility, note: o.note }])),
    dismissed: dismissed.map((d) => d.entityKey),
    nowMs: now.getTime(),
    limit: Math.min(30, Math.max(1, opts.limit ?? 12)),
  });
  const card = (s: PulseResult["feed"][number]): PulseCard => ({
    key: s.candidate.id,
    kind: s.candidate.kind,
    kindLabel: KIND_LABEL[s.candidate.kind],
    title: s.candidate.title,
    detail: s.candidate.detail.slice(0, 200),
    meta: s.candidate.meta,
    href: s.candidate.href ?? null,
    why: s.why,
    boosted: s.boostMultiplier > 1,
    boostPercent: Math.round((s.boostMultiplier - 1) * 1000) / 10,
    sponsored: s.placed === "sponsor-slot",
    rank: s.rank,
  });
  return {
    cards: result.feed.map(card),
    group: result.clusterName,
    coldStart: result.coldStart.active,
    ...(opts.staff ? { trace: result.trace, held: result.held.map(card), dropped: result.dropped.map(card) } : {}),
  };
}

/** "Not interested". Idempotent. */
export async function dismissPulse(userId: string, key: string) {
  await prisma.pulseDismiss.upsert({ where: { userId_entityKey: { userId, entityKey: checkKey(key) } }, create: { userId, entityKey: key }, update: {} });
}

export async function undismissPulse(userId: string, key: string) {
  await prisma.pulseDismiss.deleteMany({ where: { userId, entityKey: checkKey(key) } });
}

/** May this user boost this thing? Only its owner: the server's managers, the kit's seller, the clan leader, yourself. */
export async function canBoost(userId: string, key: string, managedGuildIds: string[]): Promise<boolean> {
  const [kind, id] = checkKey(key).split(":") as [string, string];
  if (kind === "server") return managedGuildIds.includes(id) && !!(await prisma.gameServer.findFirst({ where: { guildId: id, enabled: true }, select: { id: true } }));
  if (kind === "listing") return !!(await prisma.marketListing.findFirst({ where: { id, sellerId: userId, status: "live" }, select: { id: true } }));
  if (kind === "clan") return !!(await prisma.clan.findFirst({ where: { id, leaderId: userId }, select: { id: true } }));
  if (kind === "player") return id === userId;
  return false;
}

/**
 * Starts one KOBA Boost, paid with KOBA coins (non-refundable). It adds 2.5% exposure (5% from a verified account)
 * for 10 minutes. Boosts stack: an account can have up to 3 running on one thing at once (10 if verified), each on
 * its own 10-minute timer. A boost never moves a card up the list, and the card is labelled Boosted.
 */
export async function startBoost(opts: { userId: string; key: string; managedGuildIds: string[]; now?: Date }) {
  const now = opts.now ?? new Date();
  if (!(await canBoost(opts.userId, opts.key, opts.managedGuildIds))) throw new UserError("pulse_boost_owner", "You can only boost your own server, kit, clan or page.");
  const verified = await isVerifiedAccount(opts.userId);
  const rule = verified ? BOOST_RULES.verified : BOOST_RULES.unverified;
  return prisma.$transaction(async (tx) => {
    // Two presses at once can't go past the stack limit.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`koba-boost:${opts.userId}:${opts.key}`}))`;
    const stacked = await tx.pulseBoost.count({ where: { entityKey: opts.key, userId: opts.userId, endsAt: { gt: now } } });
    if (stacked >= rule.maxStack)
      throw new UserError(
        "pulse_boost_stack",
        verified ? `You already have ${rule.maxStack} boosts running on this, the most a verified account can stack.` : `You already have ${rule.maxStack} boosts running on this. Verified accounts can stack up to ${BOOST_RULES.verified.maxStack}.`,
      );
    const boost = await tx.pulseBoost.create({ data: { entityKey: opts.key, userId: opts.userId, percent: rule.percent, startsAt: now, endsAt: new Date(now.getTime() + BOOST_MINUTES * 60_000) } });
    const balance = await spendKobaCoins(tx, opts.userId, BOOST_COST_COINS, "boost", boost.id);
    return { ...boost, cost: BOOST_COST_COINS, balance, verified, stacked: stacked + 1, maxStack: rule.maxStack, stackPercent: (stacked + 1) * rule.percent };
  });
}

/** Staff label: allow, hold or drop. Logged. */
export async function setPulseVisibility(staffId: string, key: string, visibility: Visibility, note = "") {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  if (!["allow", "hold", "drop"].includes(visibility)) throw new UserError("pulse_visibility", "Pick allow, hold or drop.");
  const entityKey = checkKey(key);
  const clean = note.slice(0, 300);
  await prisma.pulseOverride.upsert({ where: { entityKey }, create: { entityKey, visibility, note: clean, staffId }, update: { visibility, note: clean, staffId } });
  await prisma.devAudit.create({ data: { actorId: staffId, action: "pulse.visibility", details: { key: entityKey, visibility, note: clean } } });
}

/** Staff removes their label, so the thing goes back to its default (allowed, or held after reports). */
export async function clearPulseVisibility(staffId: string, key: string) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  await prisma.pulseOverride.deleteMany({ where: { entityKey: checkKey(key) } });
  await prisma.devAudit.create({ data: { actorId: staffId, action: "pulse.visibility.clear", details: { key } } });
}

const weight = z.number().min(0).max(3);
const weightsSchema = z.object(Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((k) => [k, weight])) as Record<PulseAction, typeof weight>);

/** Staff set what each action is worth (0 to 3). Logged. */
export async function setPulseWeights(staffId: string, input: unknown) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  const parsed = weightsSchema.partial().safeParse(input);
  if (!parsed.success) throw new UserError("pulse_weights", "Each weight must be a number from 0 to 3.");
  const weights = { ...(await pulseWeights()), ...parsed.data };
  await prisma.pulseConfig.upsert({ where: { id: "global" }, create: { id: "global", weights, updatedBy: staffId }, update: { weights, updatedBy: staffId } });
  await prisma.devAudit.create({ data: { actorId: staffId, action: "pulse.weights", details: weights } });
  return weights;
}
