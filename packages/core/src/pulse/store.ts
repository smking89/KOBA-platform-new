/**
 * Pulse on the server: builds a player's feed, and stores what players and staff change (not interested, boosts,
 * visibility labels, action weights). The weights never leave the server, unlike the old site's in-browser engine.
 */
import { z } from "zod";
import { prisma } from "../db";
import { isDevStaff } from "../developer";
import { UserError } from "../errors";
import { loadWorld, viewerFrom } from "./corpus";
import { runPulse } from "./engine";
import type { PulseAction, PulseResult, Visibility } from "./types";
import { DEFAULT_WEIGHTS, KIND_LABEL } from "./types";

export const BOOST_MINUTES = 10;
/** Boosts an owner may start per UTC day. Astro members get more, as in the old Pulse (4 against 1). */
export const boostCredits = (astro: boolean) => (astro ? 4 : 1);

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
  boosted: boolean;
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
    prisma.pulseBoost.findMany({ where: { endsAt: { gt: now } }, select: { entityKey: true, endsAt: true } }),
    prisma.pulseOverride.findMany(),
    opts.userId ? prisma.pulseDismiss.findMany({ where: { userId: opts.userId }, select: { entityKey: true } }) : Promise.resolve([]),
  ]);
  const result = runPulse({
    viewer: viewerFrom(world, opts.userId, opts.astro ?? false),
    corpus: world.corpus,
    query: (opts.query ?? "").slice(0, 100),
    weights,
    boosts: Object.fromEntries(boosts.map((b) => [b.entityKey, b.endsAt.getTime()])),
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
 * Starts a 10-minute boost. One running boost per thing; credits reset each UTC day. A boost triples how often the card
 * can be shown; it never moves it up the list, and the card is labelled Boosted.
 */
export async function startBoost(opts: { userId: string; key: string; managedGuildIds: string[]; astro?: boolean; now?: Date }) {
  const now = opts.now ?? new Date();
  if (!(await canBoost(opts.userId, opts.key, opts.managedGuildIds))) throw new UserError("pulse_boost_owner", "You can only boost your own server, kit, clan or page.");
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return prisma.$transaction(async (tx) => {
    // Serialise this user's boosts so two clicks can't spend one credit twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pulse-boost:${opts.userId}`}))`;
    const running = await tx.pulseBoost.findFirst({ where: { entityKey: opts.key, endsAt: { gt: now } } });
    if (running) throw new UserError("pulse_boost_running", "A boost is already running on this.");
    const used = await tx.pulseBoost.count({ where: { userId: opts.userId, startsAt: { gte: dayStart } } });
    if (used >= boostCredits(opts.astro ?? false)) throw new UserError("pulse_boost_credits", "No boosts left today. They reset at midnight UTC.");
    return tx.pulseBoost.create({ data: { entityKey: opts.key, userId: opts.userId, startsAt: now, endsAt: new Date(now.getTime() + BOOST_MINUTES * 60_000) } });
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
