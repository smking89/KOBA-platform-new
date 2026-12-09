import { createHash } from "node:crypto";
import { prisma } from "./db";

/**
 * One ranking engine for everything that can be ranked: marketplace listings, servers, Rivals posts,
 * LFG posts, clans and partner listings. KOBA Score (ranking.ts) is separate: it ranks players by fights.
 *
 * score = (engagement + quality) × freshness
 * - engagement: unique people only (one signal per person, thing, kind and day), log-scaled per kind;
 * - quality: Wilson lower bound of ratings, minus refunds and reports;
 * - freshness: exponential decay with a half-life per kind of thing.
 * Anti-gaming: owners' own actions don't count, new accounts and anonymous visitors count less,
 * each person and network has an hourly cap, bursts from a few networks are damped, and things with
 * many reports are held until staff look.
 */

export type EntityType = "listing" | "server" | "rivals" | "lfg" | "clan" | "partner";
export type SignalKind = "view" | "click" | "save" | "purchase" | "join" | "rating" | "report" | "refund";

export const ENTITY_RULES: Record<EntityType, { halfLifeHours: number; weights: Partial<Record<SignalKind, number>> }> = {
  listing: { halfLifeHours: 24 * 5, weights: { view: 0.2, click: 1, save: 3, purchase: 12 } },
  server: { halfLifeHours: 24 * 14, weights: { view: 0.2, click: 1, save: 3, join: 8 } },
  rivals: { halfLifeHours: 24 * 2, weights: { view: 0.3, click: 1, save: 4 } },
  lfg: { halfLifeHours: 24, weights: { view: 0.3, click: 1.5, join: 6 } },
  clan: { halfLifeHours: 24 * 10, weights: { view: 0.2, click: 1, save: 3, join: 8 } },
  partner: { halfLifeHours: 24 * 7, weights: { view: 0.2, click: 1, save: 3, join: 10 } },
};

/** Per person per hour, across everything: past this, signals are kept but weigh nothing. */
const HOURLY_CAP = 60;
/** A share above this from one network inside an hour is treated as a burst. */
const BURST_SHARE = 0.5;
/** Reports from this many different people hold the thing for staff. */
const HOLD_REPORTS = 5;

const h = (s: string) => createHash("sha256").update(`koba-rank:${s}`).digest("hex").slice(0, 32);
/** The hashed key a signed-in user's signals are stored under. */
export const hashActor = (userId: string) => h(`u:${userId}`);

/** /24 for IPv4, /48 for IPv6: one household or one cheap VPS range counts as one network. */
export function networkOf(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.\d+$/.exec(ip.trim());
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  const parts = ip.trim().toLowerCase().split(":");
  return `${parts.slice(0, 3).join(":")}::/48`;
}

export interface Actor {
  /** Signed-in user id, if any. */
  userId?: string | null;
  ip: string;
  /** Account age in days (new accounts count less). Unknown = treated as a visitor. */
  accountAgeDays?: number | null;
}

/** Weight of one actor's signal before caps: visitors 0.3, accounts ramp from 0.4 to 1 over 30 days. */
export function actorWeight(a: Actor): number {
  if (!a.userId) return 0.3;
  const age = Math.max(0, a.accountAgeDays ?? 0);
  return Math.min(1, 0.4 + (0.6 * age) / 30);
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Records one signal. Owners' own signals and repeats (same person, thing, kind, day) are ignored.
 * Returns false when nothing was recorded.
 */
export async function recordSignal(input: { type: EntityType; id: string; kind: SignalKind; actor: Actor; ownerIds?: string[]; value?: number; now?: Date }): Promise<boolean> {
  const now = input.now ?? new Date();
  if (input.actor.userId && input.ownerIds?.includes(input.actor.userId)) return false;
  const actorKey = h(input.actor.userId ? `u:${input.actor.userId}` : `ip:${input.actor.ip}`);
  const netKey = h(`n:${networkOf(input.actor.ip)}`);
  const hourAgo = new Date(now.getTime() - 3600_000);
  const lastHour = await prisma.rankSignal.count({ where: { actorKey, createdAt: { gt: hourAgo } } });
  const weight = lastHour >= HOURLY_CAP ? 0 : actorWeight(input.actor);
  const value = input.kind === "rating" ? Math.min(5, Math.max(1, Math.round(input.value ?? 0))) : 1;
  try {
    await prisma.rankSignal.create({ data: { entityType: input.type, entityId: input.id, actorKey, netKey, kind: input.kind, value, weight, day: day(now), createdAt: now } });
    return true;
  } catch {
    // Unique (thing, person, kind, day): a repeat. Ratings may be changed, so update those.
    if (input.kind === "rating") {
      await prisma.rankSignal.updateMany({ where: { entityType: input.type, entityId: input.id, actorKey, kind: "rating", day: day(now) }, data: { value } });
      return true;
    }
    return false;
  }
}

/** Lower bound of the Wilson score interval (95%) for a share of positives out of n. */
export function wilson(positive: number, n: number, z = 1.96): number {
  if (n <= 0) return 0;
  const p = positive / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / (1 + (z * z) / n);
}

/** 1–5 stars → Wilson lower bound with each star worth (stars-1)/4 of a positive. */
export function ratingQuality(stars: number[]): number {
  if (!stars.length) return 0;
  const positive = stars.reduce((s, v) => s + (Math.min(5, Math.max(1, v)) - 1) / 4, 0);
  return wilson(positive, stars.length);
}

export interface ScoreParts {
  engagement: number;
  quality: number;
  freshness: number;
  score: number;
  held: boolean;
}

export interface SignalRow {
  kind: string;
  value: number;
  weight: number;
  netKey: string;
  actorKey: string;
  createdAt: Date;
}

/** The pure scoring step, so it can be tested without a database. */
export function scoreFrom(type: EntityType, createdAt: Date, signals: SignalRow[], now = new Date()): ScoreParts {
  const rules = ENTITY_RULES[type];
  // Burst damping: inside any one hour, signals beyond half from a single network count at a quarter.
  const byHour = new Map<string, SignalRow[]>();
  for (const s of signals) {
    const k = String(Math.floor(s.createdAt.getTime() / 3600_000));
    byHour.set(k, [...(byHour.get(k) ?? []), s]);
  }
  const damp = new Map<SignalRow, number>();
  for (const rows of byHour.values()) {
    if (rows.length < 8) continue;
    const perNet = new Map<string, number>();
    for (const r of rows) perNet.set(r.netKey, (perNet.get(r.netKey) ?? 0) + 1);
    for (const [net, n] of perNet) if (n / rows.length > BURST_SHARE) for (const r of rows) if (r.netKey === net) damp.set(r, 0.25);
  }
  const totals = new Map<string, number>();
  for (const s of signals) {
    const w = s.weight * (damp.get(s) ?? 1);
    totals.set(s.kind, (totals.get(s.kind) ?? 0) + w);
  }
  let engagement = 0;
  for (const [kind, weight] of Object.entries(rules.weights)) engagement += weight * Math.log1p(totals.get(kind) ?? 0);

  const stars = signals.filter((s) => s.kind === "rating" && s.weight > 0).map((s) => s.value);
  const reporters = new Set(signals.filter((s) => s.kind === "report").map((s) => s.actorKey)).size;
  const refunds = totals.get("refund") ?? 0;
  const quality = 10 * ratingQuality(stars) - 2 * Math.log1p(refunds) - 1.5 * Math.log1p(reporters);

  const ageHours = Math.max(0, (now.getTime() - createdAt.getTime()) / 3600_000);
  // Freshness decays with age, but engagement in the last day keeps active things up.
  const lastActive = signals.reduce((m, s) => Math.max(m, s.createdAt.getTime()), createdAt.getTime());
  const idleHours = Math.max(0, (now.getTime() - lastActive) / 3600_000);
  const freshness = Math.pow(0.5, Math.min(ageHours, idleHours * 2 + ageHours / 4) / rules.halfLifeHours);
  const held = reporters >= HOLD_REPORTS;
  return { engagement, quality, freshness, score: held ? 0 : Math.max(0, engagement + quality + 1) * freshness, held };
}

/** Recomputes the stored score for every thing of one type that changed or decayed. */
export async function recomputeScores(type: EntityType, items: { id: string; createdAt: Date }[], now = new Date()) {
  const since = new Date(now.getTime() - 60 * 86_400_000);
  for (const item of items) {
    const signals = await prisma.rankSignal.findMany({
      where: { entityType: type, entityId: item.id, createdAt: { gt: since } },
      select: { kind: true, value: true, weight: true, netKey: true, actorKey: true, createdAt: true },
    });
    const s = scoreFrom(type, item.createdAt, signals, now);
    await prisma.rankScore.upsert({
      where: { entityType_entityId: { entityType: type, entityId: item.id } },
      create: { entityType: type, entityId: item.id, score: s.score, quality: s.quality, engagement: s.engagement, held: s.held },
      update: { score: s.score, quality: s.quality, engagement: s.engagement, held: s.held },
    });
  }
}

/** The job the bot runs every few minutes: listings now; servers, LFG, clans and Rivals plug in as they ship. */
export async function rankTick(now = new Date()) {
  const listings = await prisma.marketListing.findMany({ where: { status: "live" }, select: { id: true, createdAt: true } });
  await recomputeScores("listing", listings, now);
  // Signals older than 60 days no longer count.
  await prisma.rankSignal.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 60 * 86_400_000) } } });
}

/** Staff clear a hold after review: drops the reports so the item can rank again. */
export async function clearHold(type: EntityType, id: string) {
  await prisma.rankSignal.deleteMany({ where: { entityType: type, entityId: id, kind: "report" } });
  await prisma.rankScore.updateMany({ where: { entityType: type, entityId: id }, data: { held: false } });
}
