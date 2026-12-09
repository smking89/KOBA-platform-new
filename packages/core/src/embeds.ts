import { prisma } from "./db";
import { clanLeaderboard, REGIONS } from "./clans";
import { liveEvents, storedMonuments } from "./live-events";
import { rankCard } from "./ranking";
import { wipeViews, type WipeView } from "./wipes";

/**
 * Data behind KOBA's official apps (Live Map, Rankings and Wipe widgets) and the matching public API endpoints.
 * Everything here is already public on KOBA's own pages: no addresses, RCON details or player ids.
 */

export type BoardType = "players" | "clans" | "servers";
export const BOARD_TYPES: BoardType[] = ["players", "clans", "servers"];

export interface BoardRow {
  place: number;
  name: string;
  /** "Gold II", "[TAG] · NA · 12 members", "3 game servers" */
  sub: string;
  score: number;
  /** Path on the main site (/p/…, /c/…, /s/…), or null when the player or server has no public page. */
  href: string | null;
}

export function cleanBoardType(raw: string | null | undefined): BoardType {
  return BOARD_TYPES.includes(raw as BoardType) ? (raw as BoardType) : "players";
}

/** Top players (KOBA Score), clans (members' scores added up) or servers (KOBA's server rating). */
export async function publicRankings(type: BoardType, limit = 10, region?: string): Promise<BoardRow[]> {
  const take = Math.min(100, Math.max(1, Math.floor(limit)));
  if (type === "players") {
    const rows = await prisma.rankedPlayer.findMany({ where: { flagged: false, fights: { gt: 0 } }, orderBy: { score: "desc" }, take });
    return rows.map((p, i) => {
      const c = rankCard(p);
      return { place: i + 1, name: p.gamertag, sub: `${c.tier.label} · level ${c.level}`, score: c.score, href: null };
    });
  }
  if (type === "clans") {
    const board = await clanLeaderboard(region && (REGIONS as readonly string[]).includes(region) ? region : undefined, take);
    const pages = await prisma.publicProfile.findMany({ where: { kind: "clan", ownerKey: { in: board.map((c) => c.id) }, published: true }, select: { ownerKey: true, slug: true } });
    const slug = new Map(pages.map((p) => [p.ownerKey, p.slug]));
    return board.map((c) => ({ place: c.place, name: c.name, sub: `[${c.tag}] · ${c.region} · ${c.size} member${c.size === 1 ? "" : "s"}`, score: c.score, href: slug.has(c.id) ? `/c/${slug.get(c.id)}` : null }));
  }
  // Server ratings are kept per Discord server (and, for older rows, per game server): fold both into the Discord server.
  const ratings = await prisma.rankScore.findMany({ where: { entityType: "server", held: false }, orderBy: { score: "desc" }, take: take * 3 });
  const games = await prisma.gameServer.findMany({ where: { id: { in: ratings.map((r) => r.entityId) } }, select: { id: true, guildId: true } });
  const guildOf = new Map(games.map((g) => [g.id, g.guildId]));
  const best = new Map<string, number>();
  for (const r of ratings) {
    const gid = guildOf.get(r.entityId) ?? r.entityId;
    if (!best.has(gid)) best.set(gid, r.score);
  }
  const ids = [...best.keys()];
  const [guilds, pages] = await Promise.all([
    prisma.guild.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, _count: { select: { servers: { where: { enabled: true } } } } } }),
    prisma.publicProfile.findMany({ where: { kind: "server", ownerKey: { in: ids }, published: true }, select: { ownerKey: true, slug: true, name: true } }),
  ]);
  const g = new Map(guilds.map((x) => [x.id, x]));
  const page = new Map(pages.map((p) => [p.ownerKey, p]));
  return ids
    .filter((id) => g.has(id))
    .slice(0, take)
    .map((id, i) => {
      const n = g.get(id)!._count.servers;
      const p = page.get(id);
      return { place: i + 1, name: p?.name || g.get(id)!.name, sub: `${n} game server${n === 1 ? "" : "s"}`, score: Math.round(best.get(id)!), href: p ? `/s/${p.slug}` : null };
    });
}

export interface ServerMapView {
  serverId: string;
  guildId: string;
  name: string;
  community: string;
  /** "picture" = the owner's uploaded, calibrated map with real monument positions and live events.
   *  "drawn" = KOBA's drawing of the seed with this wipe's monuments marked (approximate). "none" = nothing yet. */
  kind: "picture" | "drawn" | "none";
  /** Path on the main site to the map picture, or null. */
  image: string | null;
  width: number;
  height: number;
  worldSize: number;
  border: number;
  monuments: { label: string; x: number; z: number }[];
  events: Awaited<ReturnType<typeof liveEvents>>;
  wipe: WipeView | null;
}

/** One game server's map for the Live Map widget and /v1/maps/servers/{serverId}. Null when it isn't public. */
export async function serverMapView(serverId: string): Promise<ServerMapView | null> {
  if (!/^[a-z0-9]{10,40}$/.test(serverId)) return null;
  const s = await prisma.gameServer.findFirst({
    where: { id: serverId, enabled: true },
    select: { id: true, guildId: true, name: true, ranked: true, mapSha: true, mapWidth: true, mapHeight: true, mapWorldSize: true, mapBorder: true, monuments: true, lastSyncAt: true, guild: { select: { name: true } } },
  });
  if (!s || (!s.mapSha && !s.lastSyncAt)) return null;
  const [wipe] = await wipeViews([s.id]);
  const base = { serverId: s.id, guildId: s.guildId, name: s.name, community: s.guild.name, wipe: wipe ?? null };
  // The uploaded picture is public only for ranked servers (same rule as /maps/servers and its picture route).
  if (s.mapSha && s.ranked) {
    const events = (await liveEvents(s.id)).filter((e) => e.live || e.source === "custom");
    return {
      ...base,
      kind: "picture",
      image: `/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}`,
      width: s.mapWidth ?? 1024,
      height: s.mapHeight ?? 1024,
      worldSize: s.mapWorldSize,
      border: s.mapBorder,
      monuments: storedMonuments(s.monuments).map(({ label, x, z }) => ({ label, x, z })),
      events,
    };
  }
  const latest = await prisma.serverWipe.findFirst({ where: { serverId: s.id, seed: { not: null }, worldSize: { not: null } }, orderBy: { detectedAt: "desc" }, select: { id: true, seed: true, worldSize: true } });
  const current = latest && wipe?.seed === latest.seed && wipe?.size === latest.worldSize;
  return {
    ...base,
    kind: current ? "drawn" : "none",
    image: current ? `/api/maps/wipe/${latest.id}` : null,
    width: 768,
    height: 768,
    worldSize: wipe?.size ?? s.mapWorldSize,
    border: 0,
    monuments: [],
    events: [],
  };
}

export interface FollowableServer {
  guildId: string;
  name: string;
  /** hasMap: an uploaded map picture or a seed KOBA can draw. */
  servers: { id: string; name: string; hasMap: boolean }[];
}

/** Discord servers running KOBAbot that KOBA reads, for the Wipe Alerts and widget pickers. */
export async function followableServers(): Promise<FollowableServer[]> {
  const rows = await prisma.gameServer.findMany({
    where: { enabled: true, OR: [{ lastSyncAt: { not: null } }, { mapSha: { not: null } }] },
    select: { id: true, name: true, guildId: true, mapSha: true, seed: true, guild: { select: { name: true } } },
    orderBy: { name: "asc" },
    take: 500,
  });
  const out = new Map<string, FollowableServer>();
  for (const r of rows) {
    const g = out.get(r.guildId) ?? { guildId: r.guildId, name: r.guild.name, servers: [] };
    g.servers.push({ id: r.id, name: r.name, hasMap: Boolean(r.mapSha || r.seed) });
    out.set(r.guildId, g);
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Each game server's current wipe and the last few wipes, for /v1/servers/{guildId}/wipes and the wipe card. */
export async function serverWipes(guildId: string, history = 5) {
  const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true }, select: { id: true } });
  const current = await wipeViews(servers.map((s) => s.id));
  const past = await prisma.serverWipe.findMany({
    where: { serverId: { in: servers.map((s) => s.id) }, announcedAt: { not: null } },
    orderBy: { detectedAt: "desc" },
    take: Math.min(20, Math.max(0, history)) * Math.max(1, servers.length),
    select: { serverId: true, saveCreated: true, seed: true, worldSize: true, detectedAt: true },
  });
  return { current, past };
}
