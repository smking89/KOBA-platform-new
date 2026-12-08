import type { Metadata } from "next";
import { levelFor, prisma, profileBySlug, profileSocials, type ProfileKind } from "@kobabot/core";
import type { ProfileCard, ProfileMeta, ProfileStat } from "./ProfileView";

/** Loads a published page by its address, shaped for ProfileView. */
export async function loadProfile(kind: ProfileKind, slug: string): Promise<ProfileCard | null> {
  const p = await profileBySlug(kind, slug);
  if (!p) return null;
  return { id: p.id, kind, slug: p.slug, name: p.name, about: p.about, avatarSha: p.avatarSha, bannerSha: p.bannerSha, socials: profileSocials(p), ownerKey: p.ownerKey };
}

export function profileMeta(p: ProfileCard | null, what: string): Metadata {
  if (!p) return { title: `No ${what} here` };
  const image = p.bannerSha ? `/api/profile-media/${p.id}/banner?v=${p.bannerSha}` : undefined;
  return { title: `${p.name} · KOBA`, description: p.about.slice(0, 160) || `${p.name} on KOBA.`, openGraph: image ? { images: [image] } : undefined };
}

export type ProfileExtras = { chip?: string; meta: ProfileMeta; stats: [ProfileStat, ProfileStat]; hint?: string };
const n = (v: number) => v.toLocaleString("en-US");

/** The numbers on the card: players get KOBA Score and K/D, servers players online and rating, clans members and score. */
export async function profileExtras(kind: ProfileKind, ownerKey: string): Promise<ProfileExtras> {
  if (kind === "player") {
    const links = await prisma.playerLink.findMany({ where: { discordId: ownerKey }, select: { gamertag: true } });
    const keys = [...new Set(links.map((l) => l.gamertag.toLowerCase()))];
    const ranked = keys.length ? await prisma.rankedPlayer.findMany({ where: { key: { in: keys } }, orderBy: { score: "desc" }, take: 1 }) : [];
    const stat = links.length ? await prisma.playerStat.aggregate({ where: { gamertag: { in: links.map((l) => l.gamertag) } }, _sum: { kills: true, deaths: true } }) : null;
    const kills = stat?._sum.kills ?? 0;
    const deaths = stat?._sum.deaths ?? 0;
    const r = ranked[0];
    return {
      meta: [{ label: "LVL", value: n(r ? levelFor(r.xp) : 1) }, { label: "EXP", value: n(r?.xp ?? 0) }, { value: links[0]?.gamertag ?? "No gamertag linked" }],
      stats: [{ label: "KOBA Score", value: n(r?.score ?? 0) }, { label: "K/D", value: (deaths ? kills / deaths : kills).toFixed(2) }],
      hint: kills || deaths ? undefined : "Stats show up as you play.",
    };
  }
  if (kind === "server") {
    const servers = await prisma.gameServer.findMany({ where: { guildId: ownerKey, enabled: true }, select: { id: true } });
    const ids = servers.map((s) => s.id);
    const since = new Date(Date.now() - 10 * 60_000);
    const [online, players, rating] = await Promise.all([
      ids.length ? prisma.playerPresence.count({ where: { serverId: { in: ids }, online: true, lastSeen: { gte: since } } }) : 0,
      ids.length ? prisma.playerPresence.count({ where: { serverId: { in: ids } } }) : 0,
      prisma.rankScore.findFirst({ where: { entityType: "server", entityId: { in: [ownerKey, ...ids] }, held: false }, orderBy: { score: "desc" } }),
    ]);
    return {
      chip: "Server",
      meta: [{ value: "Rust Console" }, { label: "Servers", value: n(ids.length) }, { label: "Players", value: n(players) }],
      stats: [{ label: "Online now", value: n(online) }, { label: "Rating", value: rating ? n(Math.round(rating.score)) : "New" }],
      hint: rating ? undefined : "The rating shows up as players join and rate.",
    };
  }
  const rating = await prisma.rankScore.findFirst({ where: { entityType: "clan", entityId: ownerKey } });
  return { chip: "Clan", meta: [], stats: [{ label: "Members", value: "0" }, { label: "Score", value: rating ? n(Math.round(rating.score)) : "New" }], hint: "Clan stats show up when clans arrive." };
}
