import type { Metadata } from "next";
import { earnedBadges, levelProgress, prisma, profileBySlug, profileLinks, profileSocials, type ProfileKind } from "@kobabot/core";
import type { ProfileCard, ProfileExtrasView } from "./ProfileView";

/** Loads a published page by its address, shaped for ProfileView. */
export async function loadProfile(kind: ProfileKind, slug: string): Promise<ProfileCard | null> {
  const p = await profileBySlug(kind, slug);
  if (!p) return null;
  return { id: p.id, kind, slug: p.slug, name: p.name, about: p.about, avatarSha: p.avatarSha, bannerSha: p.bannerSha, socials: profileSocials(p), links: profileLinks(p), ownerKey: p.ownerKey };
}

export function profileMeta(p: ProfileCard | null, what: string): Metadata {
  if (!p) return { title: `No ${what} here` };
  const image = p.bannerSha ? `/api/profile-media/${p.id}/banner?v=${p.bannerSha}` : undefined;
  return { title: `${p.name} · KOBA`, description: p.about.slice(0, 160) || `${p.name} on KOBA.`, openGraph: image ? { images: [image] } : undefined };
}

export type ProfileExtras = ProfileExtrasView;
const n = (v: number) => v.toLocaleString("en-US");

/**
 * What sits under the name. Players: KOBA Score, level and XP (with a bar to the next level) and earned badges.
 * Servers: players online, players seen and rating, plus a live-map button per game server. Clans: members and score.
 */
export async function profileExtras(kind: ProfileKind, ownerKey: string): Promise<ProfileExtras> {
  if (kind === "player") {
    const links = await prisma.playerLink.findMany({ where: { discordId: ownerKey }, select: { gamertag: true } });
    const tags = [...new Set(links.map((l) => l.gamertag))];
    const keys = [...new Set(tags.map((t) => t.toLowerCase()))];
    const ranked = keys.length ? await prisma.rankedPlayer.findFirst({ where: { key: { in: keys } }, orderBy: { score: "desc" } }) : null;
    const stat = tags.length ? await prisma.playerStat.aggregate({ where: { gamertag: { in: tags } }, _sum: { kills: true }, _max: { bestStreak: true } }) : null;
    const xp = ranked?.xp ?? 0;
    const lv = levelProgress(xp);
    return {
      meta: tags.length ? `Gamertag ${tags[0]}` : "No gamertag linked yet",
      stats: [{ label: "KOBA Score", value: n(ranked?.score ?? 1000) }, { label: "Level", value: n(lv.level) }, { label: "XP", value: n(xp) }],
      xpBar: { pct: lv.pct, text: `${n(lv.need - lv.into)} XP to level ${lv.level + 1}` },
      badges: earnedBadges({ peakScore: ranked?.peakScore ?? 0, fights: ranked?.fights ?? 0, xp, kills: stat?._sum.kills ?? 0, bestStreak: stat?._max.bestStreak ?? 0 }),
      badgeHint: "Badges unlock as you play: ranks, kills, streaks and levels.",
    };
  }
  if (kind === "server") {
    const servers = await prisma.gameServer.findMany({ where: { guildId: ownerKey, enabled: true }, select: { id: true, name: true, mapWorldSize: true }, orderBy: { name: "asc" }, take: 20 });
    const ids = servers.map((s) => s.id);
    const since = new Date(Date.now() - 10 * 60_000);
    const [online, players, rating] = await Promise.all([
      ids.length ? prisma.playerPresence.count({ where: { serverId: { in: ids }, online: true, lastSeen: { gte: since } } }) : 0,
      ids.length ? prisma.playerPresence.count({ where: { serverId: { in: ids } } }) : 0,
      prisma.rankScore.findFirst({ where: { entityType: "server", entityId: { in: [ownerKey, ...ids] }, held: false }, orderBy: { score: "desc" } }),
    ]);
    return {
      meta: `Rust Console · ${servers.length} server${servers.length === 1 ? "" : "s"}`,
      stats: [{ label: "Online now", value: n(online) }, { label: "Players", value: n(players) }, { label: "Rating", value: rating ? n(Math.round(rating.score)) : "New" }],
      autoLinks: servers.map((s) => ({ label: s.name, sub: `Live map · ${s.mapWorldSize / 1000}k`, href: `/maps/servers/${s.id}`, icon: "map" as const })),
    };
  }
  const rating = await prisma.rankScore.findFirst({ where: { entityType: "clan", entityId: ownerKey } });
  return { stats: [{ label: "Score", value: rating ? n(Math.round(rating.score)) : "New" }, { label: "Members", value: "0" }], badges: [], badgeHint: "Clan badges arrive with clans." };
}
