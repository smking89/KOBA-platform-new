import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { notify } from "./messages";
import { type SpawnedMonument, spawnedSummary, storedSpawned } from "./live-events";
import { emitEvent } from "./developer";

/**
 * Wipe sync. serverinfo's SaveCreatedTime changes when a server wipes. KOBA records the wipe, the next monument
 * check fills in the seed, size and the monuments that spawned, then the "wipe.detected" message goes out with
 * KOBA's map picture. The first save KOBA ever sees for a server is only a starting point and is never posted.
 */

/** How long a wipe waits for the seed and monuments before it is posted with what KOBA has. */
export const WIPE_WAIT_MS = 30 * 60_000;
/** A wipe found more than this long after it happened (bot was down) is recorded but not posted. */
export const WIPE_STALE_MS = 12 * 3600_000;

/** Records the save time. Returns "new" for a fresh wipe, "first" for the first save seen, or null when known. */
export async function recordWipe(serverId: string, saveCreated: string, now = new Date()): Promise<"new" | "first" | null> {
  const known = await prisma.serverWipe.findUnique({ where: { serverId_saveCreated: { serverId, saveCreated } }, select: { id: true } });
  if (known) return null;
  const first = (await prisma.serverWipe.count({ where: { serverId } })) === 0;
  try {
    await prisma.serverWipe.create({ data: { serverId, saveCreated, detectedAt: now, announcedAt: first ? now : null } });
  } catch (err) {
    // Two sensors racing on the same save: the other one recorded it.
    if ((err as { code?: string }).code === "P2002") return null;
    throw err;
  }
  if (!first) {
    // The old map's monuments and seed are wrong now: clear them so pages don't show last wipe's list.
    await prisma.gameServer.update({ where: { id: serverId }, data: { monumentsAt: null, spawned: Prisma.DbNull, seed: null } }).catch(() => undefined);
  }
  return first ? "first" : "new";
}

/** Called after a monument check: fills the newest wipe that is still waiting. */
export async function fillWipe(serverId: string, data: { seed: number | null; worldSize: number | null; spawned: SpawnedMonument[] }) {
  const w = await prisma.serverWipe.findFirst({ where: { serverId, announcedAt: null }, orderBy: { detectedAt: "desc" }, select: { id: true } });
  if (!w) return null;
  return prisma.serverWipe.update({
    where: { id: w.id },
    data: {
      ...(data.seed !== null ? { seed: data.seed } : {}),
      ...(data.worldSize !== null ? { worldSize: data.worldSize } : {}),
      ...(data.spawned.length ? { spawned: data.spawned as unknown as Prisma.InputJsonValue } : {}),
    },
  });
}

export function wipeMapUrl(wipeId: string, base = process.env.WEB_URL) {
  return base ? `${base.replace(/\/$/, "")}/api/maps/wipe/${wipeId}` : null;
}

export function wipeMapLink(seed: number | null, size: number | null, serverId: string, base = process.env.WEB_URL) {
  if (!base) return "";
  const root = base.replace(/\/$/, "");
  return seed && size ? `${root}/maps?seed=${seed}&size=${size}&server=${serverId}` : `${root}/maps`;
}

/**
 * Queues wipe posts that are ready: the monuments are in, or the wait ran out. Each wipe is claimed once, so two
 * bots never post it twice.
 */
export async function announceDueWipes(now = new Date()) {
  const due = await prisma.serverWipe.findMany({
    where: { announcedAt: null, OR: [{ spawned: { not: Prisma.AnyNull } }, { detectedAt: { lt: new Date(now.getTime() - WIPE_WAIT_MS) } }] },
    include: { server: { select: { id: true, guildId: true, name: true, enabled: true } } },
    take: 20,
  });
  let sent = 0;
  for (const w of due) {
    const claim = await prisma.serverWipe.updateMany({ where: { id: w.id, announcedAt: null }, data: { announcedAt: now } });
    if (!claim.count || !w.server.enabled) continue;
    if (now.getTime() - w.detectedAt.getTime() > WIPE_STALE_MS) continue;
    const spawned = storedSpawned(w.spawned);
    const summary = spawnedSummary(spawned);
    await notify(
      w.server.guildId,
      "wipe.detected",
      {
        ServerName: w.server.name,
        Seed: w.seed ? String(w.seed) : "unknown",
        Size: w.worldSize ? String(w.worldSize) : "unknown",
        Monuments: summary.length ? summary.join(", ").slice(0, 1000) : "KOBA couldn't read them this time.",
        MonumentCount: String(spawned.filter((m) => m.label !== "Junkyard").length),
        MapLink: wipeMapLink(w.seed, w.worldSize, w.server.id),
      },
      { serverIds: [w.server.id], wipeMapUrl: w.seed && w.worldSize ? wipeMapUrl(w.id) : null },
    ).catch(() => null);
    // Wipe Alerts: apps and Discord webhooks following this server get the same news (never throws).
    const wipedAt = parseSaveCreated(w.saveCreated);
    await emitEvent(w.server.guildId, "server.wipe", {
      serverId: w.server.id,
      serverName: w.server.name,
      seed: w.seed,
      size: w.worldSize,
      wipedAt: (wipedAt ?? w.detectedAt).toISOString(),
      monuments: summary,
      mapImageUrl: w.seed && w.worldSize ? wipeMapUrl(w.id) : null,
      mapLink: wipeMapLink(w.seed, w.worldSize, w.server.id) || null,
    });
    sent++;
  }
  return sent;
}

/** "just now", "2m ago", "3h ago", "4d ago". */
export function agoLabel(at: Date, now = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - at.getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** serverinfo SaveCreatedTime ("12/08/2026 06:44:17", month first, UTC) as a date, or null. */
export function parseSaveCreated(s: string | null | undefined): Date | null {
  const m = s?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  let [a, b] = [Number(m[1]), Number(m[2])];
  if (a > 12 && b <= 12) [a, b] = [b, a];
  const d = new Date(Date.UTC(Number(m[3]), a - 1, b, Number(m[4]), Number(m[5]), Number(m[6] ?? 0)));
  return Number.isNaN(d.getTime()) || a > 12 || b > 31 ? null : d;
}

export interface WipeView {
  serverId: string;
  name: string;
  /** "2m ago", or null when KOBA has never read the server. */
  synced: string | null;
  /** "3h ago" from the save time, or null. */
  wiped: string | null;
  seed: number | null;
  size: number | null;
  monuments: string[];
}

/** What public pages show about each server's current wipe. Servers KOBA has never read are left out. */
export async function wipeViews(serverIds: string[], now = new Date()): Promise<WipeView[]> {
  if (!serverIds.length) return [];
  const servers = await prisma.gameServer.findMany({ where: { id: { in: serverIds }, lastSyncAt: { not: null } }, select: { id: true, name: true, lastSyncAt: true, seed: true, worldSize: true, spawned: true }, orderBy: { name: "asc" } });
  const wipes = await Promise.all(servers.map((s) => prisma.serverWipe.findFirst({ where: { serverId: s.id }, orderBy: { detectedAt: "desc" }, select: { saveCreated: true } })));
  return servers.map((s, i) => {
    const at = parseSaveCreated(wipes[i]?.saveCreated);
    return {
      serverId: s.id,
      name: s.name,
      synced: s.lastSyncAt ? agoLabel(s.lastSyncAt, now) : null,
      wiped: at && at <= now ? agoLabel(at, now) : null,
      seed: s.seed,
      size: s.worldSize,
      monuments: spawnedSummary(storedSpawned(s.spawned).filter((m) => m.label !== "Junkyard")),
    };
  });
}
