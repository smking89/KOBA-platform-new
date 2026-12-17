import { prisma } from "./db";

/**
 * Server analytics (ASTRObot parity): players, sessions, retention, busy hours, kills, sales and support,
 * for a time frame with the change against the frame before it. Built from rows KOBA already keeps:
 * PlayerSession (join/leave lines), PlayerPresence (first seen), ServerMetric (serverinfo every 5 min),
 * KillEvent, Purchase, VipPurchase, PlayerLink and Ticket. All times are UTC.
 */

const DAY = 86_400_000;
/** A session with no leave line counts for at most this long. */
const MAX_OPEN_MS = 12 * 3_600_000;

export const TIMEFRAMES = [
  { id: "1d", label: "24 hours", days: 1 },
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
] as const;
export type TimeframeId = (typeof TIMEFRAMES)[number]["id"];

export interface SessionRow {
  key: string;
  startedAt: Date;
  endedAt: Date | null;
}

export interface SessionSummary {
  players: number;
  sessions: number;
  avgMinutes: number;
  totalHours: number;
}

/** Players, sessions and time played for sessions that started in [start, end). */
export function summarizeSessions(rows: SessionRow[], start: Date, end: Date, now = new Date()): SessionSummary {
  const inside = rows.filter((r) => r.startedAt >= start && r.startedAt < end);
  const lengths = inside.map((r) => {
    const stop = r.endedAt ?? new Date(Math.min(now.getTime(), r.startedAt.getTime() + MAX_OPEN_MS));
    return Math.max(0, Math.min(MAX_OPEN_MS, stop.getTime() - r.startedAt.getTime()));
  });
  const total = lengths.reduce((a, b) => a + b, 0);
  return {
    players: new Set(inside.map((r) => r.key)).size,
    sessions: inside.length,
    avgMinutes: inside.length ? Math.round(total / inside.length / 60_000) : 0,
    totalHours: Math.round(total / 3_600_000),
  };
}

/** Percent of last frame's players who came back this frame. */
export function retention(rows: SessionRow[], prevStart: Date, start: Date, end: Date): { returning: number; percent: number } {
  const before = new Set(rows.filter((r) => r.startedAt >= prevStart && r.startedAt < start).map((r) => r.key));
  const now = new Set(rows.filter((r) => r.startedAt >= start && r.startedAt < end).map((r) => r.key));
  const returning = [...now].filter((k) => before.has(k)).length;
  return { returning, percent: before.size ? Math.round((returning / before.size) * 100) : 0 };
}

/** Average players online by UTC weekday (0 = Sunday) and hour, from serverinfo readings. */
export function hourHeatmap(metrics: { createdAt: Date; players: number | null }[]): number[][] {
  const sum = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const count = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const m of metrics) {
    if (m.players == null) continue;
    const d = m.createdAt.getUTCDay();
    const h = m.createdAt.getUTCHours();
    sum[d]![h]! += m.players;
    count[d]![h]! += 1;
  }
  return sum.map((row, d) => row.map((v, h) => (count[d]![h]! ? Math.round((v / count[d]![h]!) * 10) / 10 : 0)));
}

export interface Delta {
  now: number;
  before: number;
}

export interface AnalyticsReport {
  timeframe: (typeof TIMEFRAMES)[number];
  start: Date;
  end: Date;
  players: Delta;
  newPlayers: Delta;
  sessions: Delta;
  avgMinutes: Delta;
  hoursPlayed: Delta;
  retentionPercent: number;
  returning: number;
  peakOnline: number;
  pvpKills: Delta;
  pveKills: Delta;
  shopSales: Delta;
  vipSales: Delta;
  vipRevenueCents: Delta;
  newLinks: Delta;
  linkedTotal: number;
  tickets: Delta;
  daily: { day: string; players: number; sessions: number; kills: number }[];
  heatmap: number[][];
  insights: string[];
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function analyticsInsights(r: Omit<AnalyticsReport, "insights">): string[] {
  const out: string[] = [];
  let best = { d: -1, h: -1, v: 0 };
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) if (r.heatmap[d]![h]! > best.v) best = { d, h, v: r.heatmap[d]![h]! };
  if (best.d >= 0) out.push(`Busiest time: ${DAYS[best.d]} ${String(best.h).padStart(2, "0")}:00 UTC, about ${best.v} players online.`);
  const change = (d: Delta) => (d.before ? Math.round(((d.now - d.before) / d.before) * 100) : null);
  const p = change(r.players);
  if (p !== null && Math.abs(p) >= 10) out.push(`Players ${p > 0 ? "up" : "down"} ${Math.abs(p)}% on the ${r.timeframe.label} before.`);
  if (r.players.before >= 5) out.push(`${r.retentionPercent}% of last period's players came back.`);
  if (r.players.now && r.newLinks.now === 0 && r.linkedTotal < r.players.now) out.push("Nobody linked a gamertag this period. Post the link panel or add a link reward.");
  if (r.tickets.now > r.tickets.before * 2 && r.tickets.now >= 5) out.push(`Support tickets more than doubled (${r.tickets.now}).`);
  return out;
}

export async function collectAnalytics(guildId: string, timeframeId: string, now = new Date()): Promise<AnalyticsReport> {
  const timeframe = TIMEFRAMES.find((t) => t.id === timeframeId) ?? TIMEFRAMES[1];
  const len = timeframe.days * DAY;
  const end = now;
  const start = new Date(now.getTime() - len);
  const prevStart = new Date(start.getTime() - len);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, select: { id: true } });
  const serverIds = servers.map((s) => s.id);
  const both = { gte: prevStart, lt: end };
  const [sessions, firstSeen, metrics, kills, purchases, vip, links, linkedTotal, tickets] = await Promise.all([
    prisma.playerSession.findMany({ where: { guildId, startedAt: both }, select: { key: true, startedAt: true, endedAt: true } }),
    prisma.playerPresence.findMany({ where: { serverId: { in: serverIds }, firstSeen: both }, select: { key: true, firstSeen: true } }),
    prisma.serverMetric.findMany({ where: { serverId: { in: serverIds }, createdAt: { gte: start, lt: end } }, select: { createdAt: true, players: true } }),
    prisma.killEvent.findMany({ where: { guildId, createdAt: both }, select: { createdAt: true, pve: true } }),
    prisma.purchase.findMany({ where: { guildId, createdAt: both, status: { not: "REFUNDED" } }, select: { createdAt: true } }),
    prisma.vipPurchase.findMany({ where: { guildId, paidAt: both, status: { in: ["paid", "delivered", "expired"] } }, select: { paidAt: true, priceCents: true } }),
    prisma.playerLink.findMany({ where: { guildId, linkedAt: both }, select: { linkedAt: true } }),
    prisma.playerLink.count({ where: { guildId } }),
    prisma.ticket.findMany({ where: { guildId, createdAt: both }, select: { createdAt: true } }),
  ]);
  const split = <T>(rows: T[], at: (r: T) => Date | null): Delta => {
    let n = 0;
    let b = 0;
    for (const r of rows) {
      const t = at(r);
      if (!t) continue;
      if (t >= start) n++;
      else if (t >= prevStart) b++;
    }
    return { now: n, before: b };
  };
  const cur = summarizeSessions(sessions, start, end, now);
  const prev = summarizeSessions(sessions, prevStart, start, now);
  const ret = retention(sessions, prevStart, start, end);
  // New players: first seen on any of this Discord's servers in the frame.
  const firstByKey = new Map<string, Date>();
  for (const f of firstSeen) {
    const was = firstByKey.get(f.key);
    if (!was || f.firstSeen < was) firstByKey.set(f.key, f.firstSeen);
  }
  const vipNow = vip.filter((v) => v.paidAt && v.paidAt >= start);
  const vipBefore = vip.filter((v) => v.paidAt && v.paidAt < start);

  const dayCount = timeframe.days === 1 ? 1 : timeframe.days;
  const daily: AnalyticsReport["daily"] = [];
  for (let i = dayCount - 1; i >= 0; i--) {
    const d0 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const d1 = new Date(d0.getTime() + DAY);
    const s = summarizeSessions(sessions, d0, d1, now);
    daily.push({ day: d0.toISOString().slice(0, 10), players: s.players, sessions: s.sessions, kills: kills.filter((k) => !k.pve && k.createdAt >= d0 && k.createdAt < d1).length });
  }

  const base = {
    timeframe,
    start,
    end,
    players: { now: cur.players, before: prev.players },
    newPlayers: split([...firstByKey.values()], (d) => d),
    sessions: { now: cur.sessions, before: prev.sessions },
    avgMinutes: { now: cur.avgMinutes, before: prev.avgMinutes },
    hoursPlayed: { now: cur.totalHours, before: prev.totalHours },
    retentionPercent: ret.percent,
    returning: ret.returning,
    peakOnline: metrics.reduce((m, r) => Math.max(m, r.players ?? 0), 0),
    pvpKills: split(kills.filter((k) => !k.pve), (k) => k.createdAt),
    pveKills: split(kills.filter((k) => k.pve), (k) => k.createdAt),
    shopSales: split(purchases, (p) => p.createdAt),
    vipSales: { now: vipNow.length, before: vipBefore.length },
    vipRevenueCents: { now: vipNow.reduce((a, v) => a + v.priceCents, 0), before: vipBefore.reduce((a, v) => a + v.priceCents, 0) },
    newLinks: split(links, (l) => l.linkedAt),
    linkedTotal,
    tickets: split(tickets, (t) => t.createdAt),
    daily,
    heatmap: hourHeatmap(metrics),
  };
  return { ...base, insights: analyticsInsights(base) };
}

/** The report as CSV: one row per measure, then one row per day. */
export function analyticsCsv(r: AnalyticsReport): string {
  const rows: (string | number)[][] = [["measure", "this period", "period before"]];
  const add = (label: string, d: Delta) => rows.push([label, d.now, d.before]);
  add("players", r.players);
  add("new players", r.newPlayers);
  add("sessions", r.sessions);
  add("average session minutes", r.avgMinutes);
  add("hours played", r.hoursPlayed);
  add("pvp kills", r.pvpKills);
  add("pve kills", r.pveKills);
  add("shop sales", r.shopSales);
  add("vip sales", r.vipSales);
  add("vip revenue cents", r.vipRevenueCents);
  add("new gamertag links", r.newLinks);
  add("support tickets", r.tickets);
  rows.push(["retention percent", r.retentionPercent, ""], ["peak online", r.peakOnline, ""], [], ["day (UTC)", "players", "sessions", "pvp kills"]);
  for (const d of r.daily) rows.push([d.day, d.players, d.sessions, d.kills]);
  return rows.map((row) => row.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))).join(",")).join("\n");
}
