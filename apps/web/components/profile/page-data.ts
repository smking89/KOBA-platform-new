import "server-only";
import { wipeViews, type WipeView, clanLeaderboard, effectivePlan, isOfficialGuild, clanOfPlayer, earnedBadges, getClan, levelProgress, memberScores, prisma, rankBadge, REGION_LABEL, type Badge, type ProfileKind } from "@kobabot/core";
import type { AutoLink } from "./ProfileView";

/**
 * The cards under a public page's Linktree header, built from real data (the template's sections, one column).
 * Cards with nothing true to show are left out rather than filled with made-up numbers.
 */
export type Row = { title: string; sub?: string; right?: string; href?: string; art?: string; initials?: string; tag?: string };
export type Card =
  | { type: "score"; label: string; value: string; sub?: string; rank?: string; delta?: string }
  | { type: "progress"; title: string; level: number; xp: number; pct: number; need: number; note?: string }
  | { type: "stats"; title: string; tag?: string; items: { label: string; value: string }[] }
  | { type: "badges"; title: string; badges: Badge[]; hint: string }
  | { type: "ranks"; title: string; tag?: string; rows: { label: string; value: string }[] }
  | { type: "bars"; title: string; tag?: string; bars: { label: string; value: number; text: string }[]; empty: string }
  | { type: "list"; title: string; tag?: string; rows: Row[]; empty?: string }
  | { type: "achievements"; title: string; items: { title: string; detail: string; pct: number }[] }
  | { type: "recruit"; title: string; text: string; clanId: string; canRequest: boolean; requested: boolean; member: boolean }
  | { type: "connect"; title: string; names: string[] }
  | { type: "wipe"; title: string; servers: WipeView[] }
  | { type: "note"; title: string; text: string };

export type PageModel = { meta?: string; autoLinks?: AutoLink[]; cards: Card[] };

const plural = (v: number, word: string) => `${v.toLocaleString("en-US")} ${word}${v === 1 ? "" : "s"}`;
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const kd = (k: number, d: number) => (d ? k / d : k).toFixed(2);
const pctOf = (have: number, need: number) => Math.min(1, have / Math.max(1, need));
const topShare = (place: number, total: number) => (total >= 20 ? `Top ${Math.max(1, Math.ceil((place / total) * 100))}% of ${total.toLocaleString("en-US")}` : undefined);
const initials = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Profile names and page addresses for Discord users, for rosters. */
async function playerNames(ids: string[]) {
  const pages = ids.length ? await prisma.publicProfile.findMany({ where: { kind: "player", ownerKey: { in: ids } }, select: { ownerKey: true, name: true, slug: true, published: true } }) : [];
  const links = ids.length ? await prisma.playerLink.findMany({ where: { discordId: { in: ids } }, select: { discordId: true, gamertag: true } }) : [];
  return (id: string) => {
    const p = pages.find((x) => x.ownerKey === id);
    const tag = links.find((l) => l.discordId === id)?.gamertag;
    return { name: p?.name ?? tag ?? "Player", href: p?.published ? `/p/${p.slug}` : undefined };
  };
}

/** Public server pages for these Discord servers. */
async function serverRows(guildIds: string[]): Promise<Row[]> {
  if (!guildIds.length) return [];
  const pages = await prisma.publicProfile.findMany({ where: { kind: "server", ownerKey: { in: guildIds }, published: true }, select: { name: true, slug: true, ownerKey: true } });
  const counts = await prisma.gameServer.groupBy({ by: ["guildId"], where: { guildId: { in: guildIds }, enabled: true }, _count: true });
  return pages.map((p) => ({ title: p.name, sub: plural(counts.find((c) => c.guildId === p.ownerKey)?._count ?? 0, "game server"), href: `/s/${p.slug}`, initials: initials(p.name), right: "Open" }));
}

async function killsByDay(where: { killer?: object; victim?: object; guildId?: string }, days = 7) {
  const since = new Date(Date.now() - days * 86_400_000);
  const [k, d] = await Promise.all([
    prisma.killEvent.findMany({ where: { ...(where.guildId ? { guildId: where.guildId } : { killer: where.killer }), pve: false, createdAt: { gte: since } }, select: { createdAt: true } }),
    where.guildId ? Promise.resolve([]) : prisma.killEvent.findMany({ where: { victim: where.victim, pve: false, createdAt: { gte: since } }, select: { createdAt: true } }),
  ]);
  const out: { label: string; kills: number; deaths: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000);
    const same = (t: Date) => t.toISOString().slice(0, 10) === day.toISOString().slice(0, 10);
    out.push({ label: day.toLocaleDateString("en-US", { weekday: "short" }), kills: k.filter((x) => same(x.createdAt)).length, deaths: d.filter((x) => same(x.createdAt)).length });
  }
  return out;
}

export async function playerPage(ownerKey: string): Promise<PageModel> {
  const [links, verified] = await Promise.all([
    prisma.playerLink.findMany({ where: { discordId: ownerKey }, select: { gamertag: true, guildId: true } }),
    prisma.gameIdentity.findMany({ where: { userId: ownerKey }, orderBy: { verifiedAt: "desc" }, select: { name: true, platform: true } }),
  ]);
  // Verified names (central KOBA identity, Xbox or PlayStation) come first, so one is shown at the top.
  const tags = [...new Set([...verified.map((v) => v.name), ...links.map((l) => l.gamertag)])];
  const keys = [...new Set(tags.map((t) => t.toLowerCase()))];
  const any = tags.length ? { in: tags, mode: "insensitive" as const } : { in: ["\u0000"] };
  const [ranked, stat, clan] = await Promise.all([
    keys.length ? prisma.rankedPlayer.findFirst({ where: { key: { in: keys } }, orderBy: { score: "desc" } }) : null,
    tags.length ? prisma.playerStat.aggregate({ where: { gamertag: any }, _sum: { kills: true, deaths: true, pvpKills: true, pveKills: true }, _max: { bestStreak: true } }) : null,
    clanOfPlayer(ownerKey),
  ]);
  const score = ranked?.score ?? 1000;
  const [above, total, gained, lost, recent] = await Promise.all([
    ranked ? prisma.rankedPlayer.count({ where: { score: { gt: score } } }) : 0,
    prisma.rankedPlayer.count(),
    keys.length ? prisma.rankChange.aggregate({ where: { killerKey: { in: keys }, held: false, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _sum: { points: true } }) : null,
    keys.length ? prisma.rankChange.aggregate({ where: { victimKey: { in: keys }, held: false, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _sum: { points: true } }) : null,
    keys.length ? prisma.rankChange.findMany({ where: { OR: [{ killerKey: { in: keys } }, { victimKey: { in: keys } }], held: false }, orderBy: { createdAt: "desc" }, take: 5 }) : [],
  ]);
  const kills = stat?._sum.kills ?? 0;
  const deaths = stat?._sum.deaths ?? 0;
  const best = stat?._max.bestStreak ?? 0;
  const lv = levelProgress(ranked?.xp ?? 0);
  const badges = earnedBadges({ peakScore: ranked?.peakScore ?? 0, fights: ranked?.fights ?? 0, xp: lv.xp, kills, bestStreak: best });
  const place = ranked ? above + 1 : 0;
  const delta = (gained?._sum.points ?? 0) - (lost?._sum.points ?? 0);
  const days = tags.length ? await killsByDay({ killer: any, victim: any }) : [];
  const others = [...new Set(recent.flatMap((r) => [r.killerKey, r.victimKey]))];
  const shown = new Map((others.length ? await prisma.rankedPlayer.findMany({ where: { key: { in: others } }, select: { key: true, gamertag: true } }) : []).map((r) => [r.key, r.gamertag]));
  const tagOf = (key: string) => shown.get(key) ?? key;
  const clanPage = clan ? await prisma.publicProfile.findFirst({ where: { kind: "clan", ownerKey: clan.id }, select: { slug: true } }) : null;
  const servers = await serverRows([...new Set(links.map((l) => l.guildId))]);

  const cards: Card[] = [
    { type: "score", label: "KOBA Score", value: n(score), sub: place ? topShare(place, total) : "Unranked until the first ranked fights", rank: place ? `#${n(place)}` : undefined, delta: keys.length ? `${delta >= 0 ? "+" : ""}${n(delta)} this month` : undefined },
    { type: "progress", title: "Player progression", level: lv.level, xp: lv.xp, pct: lv.pct, need: lv.need - lv.into, note: "XP comes from ranked PvP and PvE kills on KOBA servers." },
    { type: "stats", title: "Combat statistics", tag: tags.length ? "From KOBA servers" : undefined, items: [{ label: "K/D", value: kd(kills, deaths) }, { label: "Kills", value: n(kills) }, { label: "Deaths", value: n(deaths) }, { label: "PvP kills", value: n(stat?._sum.pvpKills ?? 0) }, { label: "PvE kills", value: n(stat?._sum.pveKills ?? 0) }, { label: "Best streak", value: n(best) }] },
    { type: "badges", title: "Badges earned", badges, hint: "Badges unlock as you play: ranks, kills, streaks and levels." },
    { type: "ranks", title: "Leaderboard rankings", rows: [{ label: "Global KOBA ranking", value: place ? `#${n(place)}` : "Unranked" }, { label: "Peak KOBA Score", value: n(ranked?.peakScore ?? score) }, { label: "Ranked fights this season", value: n(ranked?.fights ?? 0) }] },
    { type: "bars", title: "K/D history", tag: "Last 7 days", bars: days.map((d) => ({ label: d.label, value: d.deaths ? d.kills / d.deaths : d.kills, text: `${d.kills}/${d.deaths}` })), empty: "Daily K/D shows up after your first PvP fights." },
    { type: "list", title: "Recent ranked activity", rows: recent.map((r) => { const won = keys.includes(r.killerKey); return { title: won ? `Beat ${tagOf(r.victimKey)}` : `Lost to ${tagOf(r.killerKey)}`, sub: r.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric" }), right: `${won ? "+" : "-"}${n(r.points)}`, initials: won ? "W" : "L" }; }), empty: "Ranked kills and deaths show here." },
    {
      type: "achievements", title: "Achievements", items: [
        { title: "First blood", detail: "Get 10 kills on KOBA servers.", pct: pctOf(kills, 10) },
        { title: "Combat specialist", detail: "Reach 1,000 kills.", pct: pctOf(kills, 1000) },
        { title: "On fire", detail: "Get a 10-kill streak.", pct: pctOf(best, 10) },
        { title: "Veteran", detail: "Reach level 25.", pct: pctOf(lv.level, 25) },
        { title: "Gold standard", detail: "Reach a KOBA Score of 1,250 (Gold).", pct: pctOf(ranked?.peakScore ?? 0, 1250) },
      ],
    },
    { type: "list", title: "My clan", rows: clan ? [{ title: `[${clan.tag}] ${clan.name}`, sub: plural(clan.members.length, "member"), href: clanPage ? `/c/${clanPage.slug}` : undefined, initials: clan.tag }] : [], empty: "Not in a clan yet." },
    { type: "list", title: "My servers", rows: servers, empty: "Servers show here after you link your gamertag on one." },
    { type: "note", title: "Statistics source", text: "Kills, deaths and KOBA Score come from the console of KOBA servers you've linked your gamertag on. Nothing here is typed in by hand." },
  ];
  return { meta: tags.length ? `Gamertag ${tags[0]}${verified[0] ? ` · ${verified[0].platform === "psn" ? "PlayStation" : "Xbox"} verified` : ""} · Rust Console` : "No gamertag linked yet", cards };
}

export async function clanPage(clanId: string, viewer: string | null): Promise<PageModel> {
  const c = await getClan(clanId);
  if (!c) return { cards: [] };
  const ids = c.members.map((m) => m.accountId);
  const scores = await memberScores(ids);
  const score = [...scores.values()].reduce((a, b) => a + b, 0);
  const links = ids.length ? await prisma.playerLink.findMany({ where: { discordId: { in: ids } }, select: { gamertag: true, guildId: true } }) : [];
  const tags = [...new Set(links.map((l) => l.gamertag))];
  const [ranked, stat, board] = await Promise.all([
    tags.length ? prisma.rankedPlayer.findMany({ where: { key: { in: tags.map((t) => t.toLowerCase()) } }, select: { xp: true } }) : [],
    tags.length ? prisma.playerStat.aggregate({ where: { gamertag: { in: tags, mode: "insensitive" } }, _sum: { kills: true, deaths: true } }) : null,
    clanLeaderboard(undefined, 10_000),
  ]);
  const regional = await clanLeaderboard(c.region, 10_000);
  const xp = ranked.reduce((a, r) => a + r.xp, 0);
  const lv = levelProgress(Math.round(xp / 4));
  const kills = stat?._sum.kills ?? 0;
  const deaths = stat?._sum.deaths ?? 0;
  const guilds = [...new Set(links.map((l) => l.guildId))];
  const place = board.find((r) => r.id === c.id)?.place ?? 0;
  const rplace = regional.find((r) => r.id === c.id)?.place ?? 0;
  const name = await playerNames(ids);
  const roster = [...c.members]
    .map((m) => ({ m, r: c.ranks.find((x) => x.id === m.rankId) }))
    .sort((a, b) => (b.r?.level ?? 0) - (a.r?.level ?? 0) || a.m.joinedAt - b.m.joinedAt);
  const badges: Badge[] = [];
  for (const [need, art] of [[5, "bronze-6"], [10, "silver-7"], [25, "gold-9"], [50, "master-8"]] as const) if (c.members.length >= need) badges.push({ id: `m${need}`, label: `${need} members`, art });
  for (const [need, art] of [[100, "onyx-6"], [1000, "amethyst-9"], [10000, "ruby-10"]] as const) if (kills >= need) badges.push({ id: `k${need}`, label: `${n(need)} clan kills`, art });
  if (place && place <= 10) badges.push({ id: "top10", label: "Top 10 clan", art: "master-12" });
  const member = viewer ? c.members.some((m) => m.accountId === viewer) : false;
  const open = c.cap - c.members.length;
  return {
    meta: `Tag ${c.tag} · ${REGION_LABEL[c.region] ?? c.region} · ${c.members.length}/${c.cap} members`,
    cards: [
      { type: "score", label: "Clan KOBA Score", value: n(score), sub: place ? topShare(place, board.length) : undefined, rank: place ? `#${n(place)}` : undefined },
      { type: "progress", title: "Clan progression", level: lv.level, xp: lv.xp, pct: lv.pct, need: lv.need - lv.into, note: "Clan XP grows with the members' ranked play." },
      { type: "stats", title: "Clan performance", items: [{ label: "Members", value: `${c.members.length}/${c.cap}` }, { label: "Average K/D", value: kd(kills, deaths) }, { label: "Kills", value: n(kills) }, { label: "Deaths", value: n(deaths) }, { label: "Servers", value: n(guilds.length) }, { label: "Ranks", value: n(c.ranks.length) }] },
      { type: "badges", title: "Clan badges", badges, hint: "Clan badges unlock with members, kills and rankings." },
      { type: "list", title: "Clan roster", tag: `${c.members.length} members`, rows: roster.map(({ m, r }) => { const who = name(m.accountId); return { title: who.name, sub: r?.name ?? "Member", right: `${n(scores.get(m.accountId) ?? 0)} score`, href: who.href, art: r ? rankBadge(r.icon) : undefined, tag: m.accountId === c.leaderId ? "Leader" : undefined }; }) },
      {
        type: "achievements", title: "Clan achievements", items: [
          { title: "Squad up", detail: "Reach 5 members.", pct: pctOf(c.members.length, 5) },
          { title: "Full house", detail: `Fill all ${c.cap} places.`, pct: pctOf(c.members.length, c.cap) },
          { title: "War machine", detail: "Reach 1,000 clan kills.", pct: pctOf(kills, 1000) },
        ],
      },
      { type: "recruit", title: "Recruitment", text: open > 0 ? `${open} open place${open === 1 ? "" : "s"}. Ask to join and a leader or officer will answer, or join straight away with the clan's 4-digit code.` : "The clan is full right now.", clanId: c.id, canRequest: !member && open > 0, requested: Boolean(viewer && c.requests.some((r) => r.accountId === viewer)), member },
      { type: "list", title: "Associated servers", rows: await serverRows(guilds), empty: "Servers show here when members link their gamertags." },
      { type: "ranks", title: "Clan rankings", rows: [{ label: "Global clan rank", value: place ? `#${n(place)} of ${n(board.length)}` : "Unranked" }, { label: `${REGION_LABEL[c.region] ?? c.region} clan rank`, value: rplace ? `#${n(rplace)} of ${n(regional.length)}` : "Unranked" }] },
    ],
  };
}

export async function serverPage(guildId: string): Promise<PageModel> {
  const [guild, servers] = await Promise.all([
    prisma.guild.findUnique({ where: { id: guildId }, select: { id: true, name: true, plan: true, planStatus: true, planLifetime: true, createdAt: true } }),
    prisma.gameServer.findMany({ where: { guildId, enabled: true }, select: { id: true, name: true, mapWorldSize: true }, orderBy: { name: "asc" }, take: 20 }),
  ]);
  const ids = servers.map((s) => s.id);
  const since = new Date(Date.now() - 10 * 60_000);
  const [online, seen, linked, stat, rating, allRatings] = await Promise.all([
    ids.length ? prisma.playerPresence.count({ where: { serverId: { in: ids }, online: true, lastSeen: { gte: since } } }) : 0,
    ids.length ? prisma.playerPresence.count({ where: { serverId: { in: ids } } }) : 0,
    prisma.playerLink.count({ where: { guildId } }),
    prisma.playerStat.aggregate({ where: { guildId }, _sum: { kills: true, deaths: true } }),
    prisma.rankScore.findFirst({ where: { entityType: "server", entityId: { in: [guildId, ...ids] }, held: false }, orderBy: { score: "desc" } }),
    prisma.rankScore.count({ where: { entityType: "server", held: false } }),
  ]);
  const place = rating ? (await prisma.rankScore.count({ where: { entityType: "server", held: false, score: { gt: rating.score } } })) + 1 : 0;
  const wipes = await wipeViews(ids);
  const kills = stat._sum.kills ?? 0;
  const deaths = stat._sum.deaths ?? 0;
  const lv = levelProgress(kills * 2 + seen * 25 + linked * 50);
  const days = await killsByDay({ guildId });
  const badges: Badge[] = [{ id: "koba", label: "Runs KOBAbot", art: "bronze-4" }];
  for (const [need, art] of [[10, "silver-4"], [100, "gold-7"], [1000, "master-8"]] as const) if (seen >= need) badges.push({ id: `p${need}`, label: `${n(need)} players`, art });
  for (const [need, art] of [[1000, "onyx-6"], [10000, "ruby-10"]] as const) if (kills >= need) badges.push({ id: `k${need}`, label: `${n(need)} kills`, art });
  const plan = guild ? effectivePlan(guild) : "basic";
  if (isOfficialGuild(guildId)) badges.push({ id: "official", label: "Official KOBA server", art: "master-12" });
  if (plan !== "basic") badges.push({ id: "plan", label: `KOBA ${plan === "max" ? "Max" : "Pro"} server`, art: "sapphire-8" });
  return {
    meta: `Rust Console · ${servers.length} server${servers.length === 1 ? "" : "s"}`,
    autoLinks: servers.map((s) => ({ label: s.name, sub: `Live map · ${s.mapWorldSize / 1000}k`, href: `/maps/servers/${s.id}`, icon: "map" as const })),
    cards: [
      { type: "score", label: "Server rating", value: rating ? n(rating.score) : "New", sub: place ? topShare(place, allRatings) : "The rating builds as players join, play and rate.", rank: place ? `#${n(place)}` : undefined },
      { type: "progress", title: "Server progression", level: lv.level, xp: lv.xp, pct: lv.pct, need: lv.need - lv.into, note: "Server XP grows with kills, new players and linked gamertags." },
      { type: "stats", title: "Live server performance", tag: online ? "Online" : undefined, items: [{ label: "Online now", value: n(online) }, { label: "Players seen", value: n(seen) }, { label: "Linked players", value: n(linked) }, { label: "Kills", value: n(kills) }, { label: "Average K/D", value: kd(kills, deaths) }, { label: "Game servers", value: n(servers.length) }] },
      { type: "badges", title: "Server badges", badges, hint: "" },
      { type: "connect", title: "Connect to the server", names: servers.map((s) => s.name) },
      ...(wipes.length ? [{ type: "wipe" as const, title: "This wipe", servers: wipes }] : []),
      { type: "bars", title: "PvP kills", tag: "Last 7 days", bars: days.map((d) => ({ label: d.label, value: d.kills, text: String(d.kills) })), empty: "Daily kills show up once the killfeed is running." },
      {
        type: "achievements", title: "Server achievements", items: [
          { title: "Busy server", detail: "See 100 different players.", pct: pctOf(seen, 100) },
          { title: "Battleground", detail: "Reach 1,000 kills.", pct: pctOf(kills, 1000) },
          { title: "Community", detail: "50 players link their gamertag.", pct: pctOf(linked, 50) },
        ],
      },
      { type: "list", title: "Server details", rows: [...servers.map((s) => ({ title: s.name, sub: `Map ${s.mapWorldSize / 1000}k`, href: `/maps/servers/${s.id}`, right: "Live map", initials: "M" })), ...(guild ? [{ title: guild.name, sub: `On KOBA since ${guild.createdAt.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`, initials: initials(guild.name) }] : [])] },
      { type: "ranks", title: "Server rankings", rows: [{ label: "KOBA server rank", value: place ? `#${n(place)} of ${n(allRatings)}` : "Unranked" }] },
    ],
  };
}

export const pageFor = (kind: ProfileKind, ownerKey: string, viewer: string | null) => (kind === "player" ? playerPage(ownerKey) : kind === "server" ? serverPage(ownerKey) : clanPage(ownerKey, viewer));
