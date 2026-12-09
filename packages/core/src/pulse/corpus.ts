/**
 * Builds Pulse's inputs from the real database: candidates (server pages, clans, player pages, marketplace kits), the
 * player graph, and each player's playstyle. The old site's Pulse ran on generated sample players; this replaces that
 * with KOBA's own RCE data (kills, presence, clans, KOBA Score, ranking scores).
 *
 * The corpus is the same for every viewer, so it is cached for a few minutes; the viewer is read per request.
 */
import { prisma } from "../db";
import { clamp01, mean } from "./math";
import type { Candidate, Corpus, Edge, NodeId, Viewer } from "./types";
import { DIM, PRIOR_VECTOR } from "./types";

/** Every candidate today is Rust Console Edition. Live brings more games through the game catalog. */
export const RCE_GAME = "rce";
const DAY = 86_400_000;
const WINDOW_DAYS = 30;
const CACHE_MS = 5 * 60_000;

const keyOf = (gamertag: string) => gamertag.trim().toLowerCase();
const pNode = (key: string): NodeId => `p:${key}`;
const gNode = (guildId: string): NodeId => `g:${guildId}`;
const cNode = (clanId: string): NodeId => `c:${clanId}`;

export interface PlayerFacts {
  key: string;
  score: number;
  fights: number;
  lastFightAt: Date | null;
  pvpKills: number;
  pvpDeaths: number;
  pveKills: number;
  bestStreak: number;
  /** Average distance of PvP kills in the window, meters. */
  avgDistance: number | null;
  /** Servers (Discords) seen on in the window. */
  servers: number;
}

/** Playstyle vector, in AXES order. Pure, so it can be tested. */
export function playstyle(p: Omit<PlayerFacts, "key" | "score" | "fights" | "lastFightAt">): number[] {
  const kills = p.pvpKills + p.pveKills;
  const kd = p.pvpKills / (p.pvpDeaths + 1);
  return [
    kills ? p.pvpKills / kills : PRIOR_VECTOR[0]!,
    kills ? p.pveKills / kills : PRIOR_VECTOR[1]!,
    p.pvpKills + p.pvpDeaths ? kd / (kd + 1) : PRIOR_VECTOR[2]!,
    clamp01(p.bestStreak / 15),
    p.avgDistance == null ? PRIOR_VECTOR[4]! : clamp01(p.avgDistance / 200),
    p.servers ? 1 - 1 / p.servers : 0,
  ];
}

export interface PulseWorld {
  corpus: Corpus;
  players: Map<string, PlayerFacts & { vector: number[] }>;
  /** Discord id → gamertag keys (any server). */
  keysByUser: Map<string, string[]>;
  /** Discord id → clan. */
  clanOf: Map<string, { id: string; region: string }>;
  clanMembers: Map<string, string[]>;
  /** PvP encounters (either way) per pair "a|b" in the window. */
  fights: Map<string, number>;
  builtAt: number;
}

let cache: PulseWorld | null = null;

export function clearPulseCache() {
  cache = null;
}

export async function loadWorld(now = new Date()): Promise<PulseWorld> {
  if (cache && now.getTime() - cache.builtAt < CACHE_MS) return cache;
  cache = await buildWorld(now);
  return cache;
}

export async function buildWorld(now = new Date()): Promise<PulseWorld> {
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY);
  const [ranked, stats, kills, presence, links, members, clans, profiles, servers, listings, scores] = await Promise.all([
    prisma.rankedPlayer.findMany({ select: { key: true, score: true, fights: true, lastFightAt: true } }),
    prisma.playerStat.findMany({ select: { gamertag: true, pvpKills: true, pvpDeaths: true, pveKills: true, bestStreak: true } }),
    prisma.killEvent.findMany({ where: { createdAt: { gt: since }, pve: false }, select: { guildId: true, killer: true, victim: true, distance: true, createdAt: true } }),
    prisma.playerPresence.findMany({ where: { lastSeen: { gt: since } }, select: { key: true, online: true, lastSeen: true, server: { select: { guildId: true, enabled: true } } } }),
    prisma.playerLink.findMany({ select: { discordId: true, gamertag: true } }),
    prisma.clanMember.findMany({ select: { userId: true, clanId: true } }),
    prisma.clan.findMany({ select: { id: true, name: true, tag: true, about: true, region: true, cap: true, leaderId: true, updatedAt: true } }),
    prisma.publicProfile.findMany({ where: { published: true }, select: { kind: true, ownerKey: true, slug: true, name: true, about: true, updatedAt: true } }),
    prisma.gameServer.findMany({ where: { enabled: true }, select: { guildId: true } }),
    prisma.marketListing.findMany({
      where: { status: "live" },
      select: { id: true, title: true, description: true, kitName: true, priceCents: true, currency: true, hashtags: true, sales: true, sellerId: true, createdAt: true, updatedAt: true, claim: { select: { verifiedAt: true } } },
    }),
    prisma.rankScore.findMany({ select: { entityType: true, entityId: true, score: true, held: true } }),
  ]);

  // ---- Players and their playstyle
  const facts = new Map<string, PlayerFacts>();
  const fact = (key: string) => {
    let f = facts.get(key);
    if (!f) {
      f = { key, score: 1000, fights: 0, lastFightAt: null, pvpKills: 0, pvpDeaths: 0, pveKills: 0, bestStreak: 0, avgDistance: null, servers: 0 };
      facts.set(key, f);
    }
    return f;
  };
  for (const r of ranked) Object.assign(fact(r.key), { score: r.score, fights: r.fights, lastFightAt: r.lastFightAt });
  for (const s of stats) {
    const f = fact(keyOf(s.gamertag));
    f.pvpKills += s.pvpKills;
    f.pvpDeaths += s.pvpDeaths;
    f.pveKills += s.pveKills;
    f.bestStreak = Math.max(f.bestStreak, s.bestStreak);
  }
  const dist = new Map<string, number[]>();
  const fights = new Map<string, number>();
  const kills24 = new Map<string, number>();
  for (const k of kills) {
    const a = keyOf(k.killer);
    const b = keyOf(k.victim);
    if (k.distance != null) dist.set(a, [...(dist.get(a) ?? []), k.distance]);
    if (a !== b) {
      const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
      fights.set(pair, (fights.get(pair) ?? 0) + 1);
    }
    if (now.getTime() - k.createdAt.getTime() < DAY) kills24.set(k.guildId, (kills24.get(k.guildId) ?? 0) + 1);
  }
  for (const [key, ds] of dist) fact(key).avgDistance = ds.reduce((s, d) => s + d, 0) / ds.length;

  // ---- Presence: who plays on which Discord's servers
  const seenOn = new Map<string, Map<string, Date>>(); // guild → key → last seen
  const online = new Map<string, number>();
  for (const p of presence) {
    if (!p.server.enabled) continue;
    const g = p.server.guildId;
    const m = seenOn.get(g) ?? new Map<string, Date>();
    const prev = m.get(p.key);
    if (!prev || prev < p.lastSeen) m.set(p.key, p.lastSeen);
    seenOn.set(g, m);
    if (p.online) online.set(g, (online.get(g) ?? 0) + 1);
  }
  const serversOf = new Map<string, number>();
  for (const m of seenOn.values()) for (const key of m.keys()) serversOf.set(key, (serversOf.get(key) ?? 0) + 1);
  for (const [key, n] of serversOf) fact(key).servers = n;

  const players = new Map<string, PlayerFacts & { vector: number[] }>();
  for (const f of facts.values()) players.set(f.key, { ...f, vector: playstyle(f) });
  const vecOf = (key: string) => players.get(key)?.vector;
  const meanVec = (keys: string[]) => {
    const vs = keys.map(vecOf).filter((v): v is number[] => !!v);
    return vs.length ? mean(vs, DIM) : PRIOR_VECTOR.slice();
  };
  const meanScore = (keys: string[]) => {
    const ss = keys.map((k) => players.get(k)?.score).filter((s): s is number => s != null);
    return ss.length ? ss.reduce((a, b) => a + b, 0) / ss.length : undefined;
  };

  // ---- Identity: Discord id ↔ gamertag keys, clans
  const keysByUser = new Map<string, string[]>();
  for (const l of links) {
    const ks = keysByUser.get(l.discordId) ?? [];
    const k = keyOf(l.gamertag);
    if (!ks.includes(k)) ks.push(k);
    keysByUser.set(l.discordId, ks);
  }
  const mainKey = (userId: string) => (keysByUser.get(userId) ?? []).slice().sort((a, b) => (players.get(b)?.fights ?? 0) - (players.get(a)?.fights ?? 0))[0];
  const clanById = new Map(clans.map((c) => [c.id, c]));
  const clanOf = new Map<string, { id: string; region: string }>();
  const clanMembers = new Map<string, string[]>();
  for (const m of members) {
    const c = clanById.get(m.clanId);
    if (!c) continue;
    clanOf.set(m.userId, { id: c.id, region: c.region });
    clanMembers.set(c.id, [...(clanMembers.get(c.id) ?? []), m.userId]);
  }

  // ---- Graph
  const edges: Edge[] = [];
  for (const [g, m] of seenOn) for (const [key, last] of m) edges.push({ a: pNode(key), b: gNode(g), w: now.getTime() - last.getTime() < 7 * DAY ? 1 : 0.5 });
  for (const [clanId, users] of clanMembers) for (const u of users) for (const k of keysByUser.get(u) ?? []) edges.push({ a: pNode(k), b: cNode(clanId), w: 1.5 });
  for (const [pair, n] of fights) {
    if (n < 2) continue;
    const [a, b] = pair.split("|") as [string, string];
    edges.push({ a: pNode(a), b: pNode(b), w: 0.45 * Math.min(3, n / 2) });
  }

  // ---- Candidates
  const scoreOf = new Map(scores.map((s) => [`${s.entityType}:${s.entityId}`, s]));
  const rankHeat = (type: string, id: string) => {
    const s = scoreOf.get(`${type}:${id}`)?.score ?? 0;
    return s / (s + 10);
  };
  const heldNote = (type: string, id: string) => (scoreOf.get(`${type}:${id}`)?.held ? "Held after reports, waiting for staff." : "");
  const ageMin = (d: Date) => Math.max(0, (now.getTime() - d.getTime()) / 60_000);
  const liveGuilds = new Set(servers.map((s) => s.guildId));
  const candidates: Candidate[] = [];

  for (const p of profiles) {
    if (p.kind === "server" && liveGuilds.has(p.ownerKey)) {
      const seen = [...(seenOn.get(p.ownerKey)?.keys() ?? [])];
      const recent = seen.slice(0, 200);
      const n = online.get(p.ownerKey) ?? 0;
      const k24 = kills24.get(p.ownerKey) ?? 0;
      const held = heldNote("server", p.ownerKey);
      candidates.push({
        id: `server:${p.ownerKey}`,
        kind: "server",
        title: p.name,
        detail: p.about,
        meta: `${n} online · ${seen.length} players this month`,
        href: `/s/${p.slug}`,
        gameId: RCE_GAME,
        node: gNode(p.ownerKey),
        anchors: recent.map(pNode),
        vector: meanVec(recent),
        ageMin: n > 0 ? 0 : ageMin(p.updatedAt),
        heat: clamp01(0.7 * (1 - Math.exp(-(n / 15 + k24 / 150))) + 0.3 * rankHeat("server", p.ownerKey)),
        skillCenter: meanScore(recent),
        verified: true,
        owners: [],
        visibility: held ? "hold" : "allow",
        visibilityNote: held,
        sampleCount: seen.length,
      });
    } else if (p.kind === "clan") {
      const c = clanById.get(p.ownerKey);
      if (!c) continue;
      const users = clanMembers.get(c.id) ?? [];
      const keys = users.flatMap((u) => keysByUser.get(u) ?? []);
      const held = heldNote("clan", c.id);
      candidates.push({
        id: `clan:${c.id}`,
        kind: "clan",
        title: `[${c.tag}] ${c.name}`,
        detail: c.about,
        meta: `${users.length}/${c.cap} members`,
        href: `/c/${p.slug}`,
        gameId: RCE_GAME,
        region: c.region,
        node: cNode(c.id),
        anchors: keys.map(pNode),
        vector: meanVec(keys),
        ageMin: ageMin(c.updatedAt),
        heat: clamp01(0.6 * (users.length / Math.max(1, c.cap)) + 0.4 * rankHeat("clan", c.id)),
        skillCenter: meanScore(keys),
        verified: users.length >= 3,
        owners: [c.leaderId],
        visibility: held ? "hold" : "allow",
        visibilityNote: held,
      });
    } else if (p.kind === "player") {
      const key = mainKey(p.ownerKey);
      if (!key) continue; // only players with a linked gamertag: their stats are real
      const f = players.get(key);
      const clan = clanOf.get(p.ownerKey);
      candidates.push({
        id: `player:${p.ownerKey}`,
        kind: "player",
        title: p.name,
        detail: p.about,
        meta: f ? `KOBA Score ${f.score}` : "",
        href: `/p/${p.slug}`,
        gameId: RCE_GAME,
        region: clan?.region,
        node: pNode(key),
        anchors: [],
        vector: f?.vector ?? PRIOR_VECTOR.slice(),
        ageMin: f?.lastFightAt ? ageMin(f.lastFightAt) : ageMin(p.updatedAt),
        heat: f?.lastFightAt ? Math.exp(-ageMin(f.lastFightAt) / (60 * 24)) : 0,
        skillCenter: f?.score,
        verified: true,
        owners: [p.ownerKey],
        visibility: "allow",
        visibilityNote: "",
      });
    }
  }

  for (const l of listings) {
    const held = heldNote("listing", l.id);
    const price = `${(l.priceCents / 100).toFixed(2)} ${l.currency.toUpperCase()}`;
    candidates.push({
      id: `listing:${l.id}`,
      kind: "listing",
      title: l.title,
      detail: `${l.kitName} ${l.description}`,
      meta: [price, ...l.hashtags.map((t) => `#${t}`)].join(" "),
      href: `/market/${l.id}`,
      gameId: RCE_GAME,
      anchors: (keysByUser.get(l.sellerId) ?? []).map(pNode),
      vector: meanVec(keysByUser.get(l.sellerId) ?? []),
      ageMin: ageMin(l.updatedAt > l.createdAt ? l.updatedAt : l.createdAt),
      heat: clamp01(0.7 * rankHeat("listing", l.id) + 0.3 * (1 - Math.exp(-l.sales / 20))),
      verified: !!l.claim.verifiedAt,
      owners: [l.sellerId],
      visibility: held ? "hold" : "allow",
      visibilityNote: held,
    });
  }

  return {
    corpus: { candidates, edges, players: [...players.values()].map((p) => ({ node: pNode(p.key), vector: p.vector })) },
    players,
    keysByUser,
    clanOf,
    clanMembers,
    fights,
    builtAt: now.getTime(),
  };
}

/** The viewer as Pulse sees them. A visitor, or someone with no linked gamertag, is a cold start. */
export function viewerFrom(world: PulseWorld, userId: string | null, astro = false): Viewer {
  const keys = userId ? world.keysByUser.get(userId) ?? [] : [];
  const main = keys.slice().sort((a, b) => (world.players.get(b)?.fights ?? 0) - (world.players.get(a)?.fights ?? 0))[0];
  const p = main ? world.players.get(main) : undefined;
  const clan = userId ? world.clanOf.get(userId) : undefined;
  const mine = new Set(keys);
  const rivals: NodeId[] = [];
  for (const [pair, n] of world.fights) {
    if (n < 3) continue;
    const [a, b] = pair.split("|") as [string, string];
    if (mine.has(a) && !mine.has(b)) rivals.push(pNode(b));
    else if (mine.has(b) && !mine.has(a)) rivals.push(pNode(a));
  }
  const friends = clan ? (world.clanMembers.get(clan.id) ?? []).filter((u) => u !== userId).flatMap((u) => (world.keysByUser.get(u) ?? []).map(pNode)) : [];
  return {
    userId: userId ?? "",
    node: main ? pNode(main) : undefined,
    vector: p?.vector ?? PRIOR_VECTOR.slice(),
    activity: p ? p.fights + p.pveKills : 0,
    score: p?.score ?? 1000,
    region: clan?.region,
    clanId: clan?.id,
    friends,
    rivals,
    games: { [RCE_GAME]: 1 },
    astro,
  };
}
