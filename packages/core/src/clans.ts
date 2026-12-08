/**
 * Clans, ported from KOBA Rivals (clans.ts there). Same rules:
 *
 * - The leader creates the clan: name (3-24), tag (2-5 letters/numbers), region, size cap (up to 50).
 * - Joining: a 4-digit code joins straight away (if there's room); without a code a player sends a join request that
 *   the leader or a rank allowed to answer requests approves; ranks allowed to invite can invite a player.
 * - Ranks: named, each with one of 25 rank badges, a level and permissions the leader turns on or off per rank. The
 *   leader always has all of them. Members can only act on members below their own rank.
 * - Clan score: the members' KOBA Scores added up.
 *
 * Players are Discord user ids. Teams, following and blocking from Rivals are not ported yet.
 */
import { randomInt, randomUUID } from "node:crypto";
import type { Clan } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { ensureProfile } from "./profiles";

export const CLAN_CAP = 50;
export const PERMS = ["invite", "requests", "remove", "promote", "code", "edit"] as const;
export type Perm = (typeof PERMS)[number];
export const PERM_LABEL: Record<Perm, string> = { invite: "Invite players", requests: "Answer join requests", remove: "Remove members", promote: "Promote and demote", code: "Make a new code", edit: "Edit the clan and its page" };
export const RANK_ICONS = 25;
const MAX_RANKS = 10;
export const REGIONS = ["na", "eu", "oce", "asia-sa"] as const;
export const REGION_LABEL: Record<string, string> = { na: "NA", eu: "EU", oce: "OCE", "asia-sa": "Asia / SA" };

/**
 * The 25 rank badges, lowest to highest. Rivals used the Space Rank pack; until its licence is confirmed KOBA uses the
 * CC0 rank art in /ranks/free instead.
 */
export const RANK_BADGES = [
  "wood-1", "wood-4", "wood-8", "stone-2", "stone-6", "bronze-2", "bronze-6", "bronze-10", "silver-3", "silver-7", "silver-11", "gold-3", "gold-7",
  "gold-11", "platinum-4", "platinum-8", "platinum-12", "sapphire-4", "sapphire-8", "amethyst-6", "amethyst-10", "ruby-6", "ruby-12", "master-8", "master-12",
].map((n) => (n.startsWith("stone") ? n.replace("stone", "onyx") : n));
export const rankBadge = (icon: number) => `/ranks/free/${RANK_BADGES[Math.min(RANK_ICONS, Math.max(1, icon)) - 1]}.svg`;

export type ClanRank = { id: string; name: string; icon: number; level: number; perms: Perm[] };
export type ClanMemberRow = { accountId: string; rankId: string; joinedAt: number };
export type ClanState = {
  id: string; name: string; tag: string; about: string; region: string; cap: number; code: string; leaderId: string;
  ranks: ClanRank[]; members: ClanMemberRow[]; requests: { accountId: string; at: number }[]; invites: { accountId: string; by: string; at: number }[];
};

const fail = (message: string): never => {
  throw new UserError("clan", message);
};
const newId = () => randomUUID().slice(0, 12);
const memberOf = (c: ClanState, id: string) => c.members.find((m) => m.accountId === id);
const rankOf = (c: ClanState, rankId: string) => c.ranks.find((r) => r.id === rankId);
const levelOf = (c: ClanState, id: string) => {
  const m = memberOf(c, id);
  return m ? rankOf(c, m.rankId)?.level ?? 0 : -1;
};
const leaderRank = (c: ClanState) => [...c.ranks].sort((a, b) => b.level - a.level)[0]!;
const lowestRank = (c: ClanState) => [...c.ranks].sort((a, b) => a.level - b.level)[0]!;

/** The leader can do everything; anyone else needs the permission on their rank. */
export const can = (c: ClanState, id: string, perm: Perm) => c.leaderId === id || Boolean(rankOf(c, memberOf(c, id)?.rankId ?? "")?.perms.includes(perm));
export const permsOf = (c: ClanState, id: string): Perm[] => (!memberOf(c, id) ? [] : c.leaderId === id ? [...PERMS] : [...(rankOf(c, memberOf(c, id)!.rankId)?.perms ?? [])]);
const NO_PERM: Record<Perm, string> = {
  invite: "Your rank can't invite players.",
  requests: "Your rank can't answer join requests.",
  remove: "Your rank can't remove members.",
  promote: "Your rank can't promote or demote.",
  code: "Your rank can't make a new code.",
  edit: "Your rank can't edit this.",
};

export function defaultRanks(): ClanRank[] {
  return [
    { id: newId(), name: "Leader", icon: 25, level: 100, perms: [...PERMS] },
    { id: newId(), name: "Officer", icon: 17, level: 70, perms: ["invite", "requests", "remove", "promote"] },
    { id: newId(), name: "Member", icon: 9, level: 40, perms: ["invite"] },
    { id: newId(), name: "Recruit", icon: 1, level: 10, perms: [] },
  ];
}

export function cleanClanName(raw: unknown) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 24) fail("Use 3 to 24 characters for the name.");
  return name;
}
export function cleanClanTag(raw: unknown) {
  const tag = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,5}$/.test(tag)) fail("The tag is 2 to 5 letters or numbers.");
  return tag;
}
const cleanRegion = (raw: unknown) => ((REGIONS as readonly string[]).includes(String(raw)) ? String(raw) : "na");
const cleanCap = (raw: unknown, members = 1) => Math.max(Math.max(2, members), Math.min(CLAN_CAP, Math.round(Number(raw) || CLAN_CAP)));

const toState = (c: Clan): ClanState => ({
  id: c.id, name: c.name, tag: c.tag, about: c.about, region: c.region, cap: c.cap, code: c.code, leaderId: c.leaderId,
  ranks: c.ranks as ClanRank[], members: c.members as ClanMemberRow[], requests: c.requests as ClanState["requests"], invites: c.invites as ClanState["invites"],
});

async function freshCode(): Promise<string> {
  for (let i = 0; i < 200; i++) {
    const code = String(randomInt(0, 10_000)).padStart(4, "0");
    if (!(await prisma.clan.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  return fail("Couldn't make a code. Try again.");
}

export async function clanOfPlayer(userId: string) {
  const row = await prisma.clanMember.findUnique({ where: { userId }, include: { clan: true } });
  return row ? toState(row.clan) : null;
}
/** Clans that have invited this player and are waiting for an answer. */
export async function clanInvitesFor(userId: string) {
  const rows = await prisma.clan.findMany({ where: { invites: { array_contains: [{ accountId: userId }] } }, take: 20 });
  return rows.map(toState);
}
export async function getClan(id: string) {
  const c = await prisma.clan.findUnique({ where: { id } });
  return c ? toState(c) : null;
}

/**
 * Loads a clan, lets `change` edit it, and saves it in one go. If someone else saved in between, it tries again on the
 * fresh copy. Membership rows follow the members list, so a player can't end up in two clans.
 */
async function mutate<T>(clanId: string, change: (c: ClanState) => T | Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await prisma.clan.findUnique({ where: { id: clanId } });
    if (!row) return fail("That clan is gone.");
    const c = toState(row);
    const before = new Set(c.members.map((m) => m.accountId));
    const out = await change(c);
    const after = new Set(c.members.map((m) => m.accountId));
    try {
      const saved = await prisma.$transaction(async (tx) => {
        const n = await tx.clan.updateMany({
          where: { id: clanId, version: row.version },
          data: { name: c.name, nameKey: c.name.toLowerCase(), tag: c.tag, about: c.about, region: c.region, cap: c.cap, code: c.code, leaderId: c.leaderId, ranks: c.ranks, members: c.members, requests: c.requests, invites: c.invites, version: { increment: 1 } },
        });
        if (n.count === 0) return false;
        const gone = [...before].filter((id) => !after.has(id));
        const added = [...after].filter((id) => !before.has(id));
        if (gone.length) await tx.clanMember.deleteMany({ where: { clanId, userId: { in: gone } } });
        for (const userId of added) await tx.clanMember.create({ data: { userId, clanId } });
        return true;
      });
      if (saved) return out;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        const t = (e as { meta?: { target?: string[] } }).meta?.target?.join(",") ?? "";
        if (t.includes("userId")) fail("They're already in a clan.");
        if (t.includes("tag")) fail("A clan already has that tag.");
        if (t.includes("nameKey")) fail("A clan already has that name.");
      }
      throw e;
    }
  }
  return fail("The clan was busy. Try again.");
}

function addMember(c: ClanState, accountId: string, now: number) {
  c.requests = c.requests.filter((r) => r.accountId !== accountId);
  c.invites = c.invites.filter((i) => i.accountId !== accountId);
  c.members.push({ accountId, rankId: lowestRank(c).id, joinedAt: now });
}
async function canJoin(c: ClanState, accountId: string, you = true): Promise<string | null> {
  const w = you ? "You're" : "They're";
  if (memberOf(c, accountId)) return `${w} already in this clan.`;
  if (await prisma.clanMember.findUnique({ where: { userId: accountId } })) return you ? "You're already in a clan. Leave it first." : "They're already in a clan.";
  if (c.members.length >= c.cap) return "This clan is full.";
  return null;
}

export async function createClan(me: string, body: { name?: unknown; tag?: unknown; about?: unknown; region?: unknown; cap?: unknown }, now = Date.now()) {
  if (await prisma.clanMember.findUnique({ where: { userId: me } })) fail("You're already in a clan. Leave it first.");
  const name = cleanClanName(body.name);
  const tag = cleanClanTag(body.tag);
  if (await prisma.clan.findUnique({ where: { nameKey: name.toLowerCase() } })) fail("A clan already has that name.");
  if (await prisma.clan.findUnique({ where: { tag } })) fail("A clan already has that tag.");
  const ranks = defaultRanks();
  try {
    const clan = await prisma.clan.create({
      data: {
        name, nameKey: name.toLowerCase(), tag, about: String(body.about ?? "").trim().slice(0, 200), region: cleanRegion(body.region), cap: cleanCap(body.cap),
        code: await freshCode(), leaderId: me, ranks, members: [{ accountId: me, rankId: ranks[0]!.id, joinedAt: now }], roster: { create: { userId: me } },
      },
    });
    await ensureProfile("clan", clan.id, `[${tag}] ${name}`);
    return toState(clan);
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") fail("That name, tag or player is already taken. Try again.");
    throw e;
  }
}

export const updateClan = (clanId: string, me: string, body: { name?: unknown; tag?: unknown; about?: unknown; region?: unknown; cap?: unknown }) =>
  mutate(clanId, (c) => {
    if (!can(c, me, "edit")) fail(NO_PERM.edit);
    if (body.name !== undefined) c.name = cleanClanName(body.name);
    if (body.tag !== undefined) c.tag = cleanClanTag(body.tag);
    if (body.about !== undefined) c.about = String(body.about ?? "").trim().slice(0, 200);
    if (body.region !== undefined) c.region = cleanRegion(body.region);
    if (body.cap !== undefined) {
      if (Math.round(Number(body.cap)) < c.members.length) fail(`There are ${c.members.length} members, so the size can't be lower than that.`);
      c.cap = cleanCap(body.cap, c.members.length);
    }
    return c;
  });

export async function newClanCode(clanId: string, me: string) {
  const code = await freshCode();
  return mutate(clanId, (c) => {
    if (!can(c, me, "code")) fail(NO_PERM.code);
    c.code = code;
    return code;
  });
}

/** Tries a 4-digit code. Callers limit how often a player can try (4 digits are guessable). */
export async function joinClanWithCode(me: string, code: unknown, now = Date.now()) {
  const clean = String(code ?? "").trim();
  if (!/^\d{4}$/.test(clean)) fail("Codes are 4 digits.");
  const row = await prisma.clan.findUnique({ where: { code: clean } });
  if (!row) fail("No clan has that code.");
  return mutate(row!.id, async (c) => {
    const why = await canJoin(c, me);
    if (why) fail(why);
    addMember(c, me, now);
    return c;
  });
}

export const requestToJoinClan = (clanId: string, me: string, now = Date.now()) =>
  mutate(clanId, async (c) => {
    const why = await canJoin(c, me);
    if (why) fail(why);
    if (c.requests.some((r) => r.accountId === me)) fail("Your request is already waiting.");
    // An invite already waiting for them: asking is the same as saying yes.
    if (c.invites.some((i) => i.accountId === me)) addMember(c, me, now);
    else c.requests.push({ accountId: me, at: now });
    return c;
  });

export const answerClanRequest = (clanId: string, me: string, accountId: string, accept: boolean, now = Date.now()) =>
  mutate(clanId, async (c) => {
    if (!can(c, me, "requests")) fail(NO_PERM.requests);
    if (!c.requests.some((r) => r.accountId === accountId)) fail("That request is gone.");
    c.requests = c.requests.filter((r) => r.accountId !== accountId);
    if (accept) {
      const why = await canJoin(c, accountId, false);
      if (why) fail(why);
      addMember(c, accountId, now);
    }
    return c;
  });

export const inviteToClan = (clanId: string, me: string, target: string, now = Date.now()) =>
  mutate(clanId, async (c) => {
    if (!can(c, me, "invite")) fail(NO_PERM.invite);
    if (target === me) fail("You're already in.");
    if (memberOf(c, target)) fail("They're already in.");
    if (c.members.length >= c.cap) fail("Your clan is full.");
    if (c.invites.some((i) => i.accountId === target)) fail("They already have an invite.");
    // They already asked to join: inviting them is the same as saying yes.
    if (c.requests.some((r) => r.accountId === target)) {
      const why = await canJoin(c, target, false);
      if (why) fail(why);
      addMember(c, target, now);
    } else c.invites.push({ accountId: target, by: me, at: now });
    return c;
  });

export const answerClanInvite = (clanId: string, me: string, accept: boolean, now = Date.now()) =>
  mutate(clanId, async (c) => {
    if (!c.invites.some((i) => i.accountId === me)) fail("That invite is gone.");
    if (!accept) c.invites = c.invites.filter((i) => i.accountId !== me);
    else {
      const why = await canJoin(c, me);
      if (why) fail(why);
      addMember(c, me, now);
    }
    return c;
  });

/** Promote/demote one step, set a rank, or remove a member. Only on members below your own rank. */
export const manageClanMember = (clanId: string, me: string, accountId: string, action: "promote" | "demote" | "rank" | "remove", rankId?: string) =>
  mutate(clanId, (c) => {
    const target = memberOf(c, accountId);
    if (!target) fail("They aren't in this clan.");
    if (accountId === me) fail("You can't do that to yourself.");
    const mine = c.leaderId === me ? Infinity : levelOf(c, me);
    if (!can(c, me, action === "remove" ? "remove" : "promote")) fail(NO_PERM[action === "remove" ? "remove" : "promote"]);
    if (levelOf(c, accountId) >= mine || accountId === c.leaderId) fail("You can only manage members below your rank.");
    if (action === "remove") {
      c.members = c.members.filter((m) => m.accountId !== accountId);
      return c;
    }
    const ordered = c.ranks.filter((r) => r.id !== leaderRank(c).id).sort((a, b) => a.level - b.level);
    const at = ordered.findIndex((r) => r.id === target!.rankId);
    const next = action === "rank" ? ordered.find((r) => r.id === rankId) : ordered[at + (action === "promote" ? 1 : -1)];
    if (!next) fail(action === "promote" ? "They're already at the top rank you can give." : action === "demote" ? "They're already at the lowest rank." : "Pick a rank.");
    if (next!.level >= mine) fail("You can only give ranks below your own.");
    target!.rankId = next!.id;
    return c;
  });

/** The leader edits the ranks: names, badges (1-25), permissions. Order sets the level, top first. */
export const setClanRanks = (clanId: string, me: string, raw: { id?: string; name?: unknown; icon?: unknown; perms?: unknown }[]) =>
  mutate(clanId, (c) => {
    if (c.leaderId !== me) fail("Only the leader can edit ranks.");
    const list = raw.slice(0, MAX_RANKS);
    if (list.length < 2) fail("Keep at least two ranks.");
    const ranks: ClanRank[] = [];
    for (const [i, r] of list.entries()) {
      const name = String(r.name ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
      if (!name) fail("Every rank needs a name.");
      const icon = Math.round(Number(r.icon));
      if (!(icon >= 1 && icon <= RANK_ICONS)) fail(`Pick a badge from 1 to ${RANK_ICONS}.`);
      const existing = c.ranks.find((x) => x.id === r.id);
      const asked = Array.isArray(r.perms) ? r.perms.map(String) : [];
      const perms = i === 0 ? [...PERMS] : PERMS.filter((p) => asked.includes(p));
      ranks.push({ id: existing?.id ?? newId(), name, icon, level: (list.length - i) * 10, perms });
    }
    // Members on a deleted rank drop to the lowest one; the leader stays on the top rank.
    const lowest = ranks[ranks.length - 1]!;
    for (const m of c.members) {
      if (m.accountId === c.leaderId) m.rankId = ranks[0]!.id;
      else if (!ranks.some((r) => r.id === m.rankId) || m.rankId === ranks[0]!.id) m.rankId = lowest.id;
    }
    c.ranks = ranks;
    return c;
  });

export async function leaveClan(clanId: string, me: string) {
  const c = await getClan(clanId);
  if (!c || !memberOf(c, me)) fail("You're not in this clan.");
  if (c!.leaderId === me) {
    if (c!.members.length > 1) fail("Pass leadership to someone else first, or close the clan.");
    return closeClan(clanId, me);
  }
  await mutate(clanId, (x) => {
    x.members = x.members.filter((m) => m.accountId !== me);
  });
}

export const transferClanLeader = (clanId: string, me: string, accountId: string) =>
  mutate(clanId, (c) => {
    if (c.leaderId !== me) fail("Only the leader can pass leadership.");
    const target = memberOf(c, accountId);
    if (!target || accountId === me) fail("Pick a member.");
    const top = leaderRank(c);
    const second = [...c.ranks].sort((a, b) => b.level - a.level)[1] ?? lowestRank(c);
    memberOf(c, me)!.rankId = second.id;
    target!.rankId = top.id;
    c.leaderId = accountId;
    return c;
  });

export async function closeClan(clanId: string, me: string) {
  const c = await getClan(clanId);
  if (!c) return;
  if (c.leaderId !== me) fail("Only the leader can close it.");
  await prisma.$transaction([prisma.publicProfile.deleteMany({ where: { kind: "clan", ownerKey: clanId } }), prisma.clan.delete({ where: { id: clanId } })]);
}

/** Each member's KOBA Score: the best ranked score among the gamertags they linked. */
export async function memberScores(userIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!userIds.length) return out;
  const links = await prisma.playerLink.findMany({ where: { discordId: { in: userIds } }, select: { discordId: true, gamertag: true } });
  const ranked = links.length ? await prisma.rankedPlayer.findMany({ where: { key: { in: links.map((l) => l.gamertag.toLowerCase()) } }, select: { key: true, score: true } }) : [];
  const byKey = new Map(ranked.map((r) => [r.key, r.score]));
  for (const l of links) out.set(l.discordId, Math.max(out.get(l.discordId) ?? 0, byKey.get(l.gamertag.toLowerCase()) ?? 0));
  return out;
}

/** Clan score = the members' KOBA Scores added up (as in Rivals). */
export async function clanScore(c: ClanState) {
  const scores = await memberScores(c.members.map((m) => m.accountId));
  return [...scores.values()].reduce((a, b) => a + b, 0);
}

/** Clans by score, for the leaderboard. */
export async function clanLeaderboard(region?: string, take = 100) {
  const rows = await prisma.clan.findMany({ where: region && (REGIONS as readonly string[]).includes(region) ? { region } : {}, take: 500 });
  const states = rows.map(toState);
  const all = await memberScores([...new Set(states.flatMap((c) => c.members.map((m) => m.accountId)))]);
  return states
    .map((c) => ({ id: c.id, name: c.name, tag: c.tag, region: REGION_LABEL[c.region] ?? c.region, size: c.members.length, cap: c.cap, score: c.members.reduce((s, m) => s + (all.get(m.accountId) ?? 0), 0) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, take)
    .map((r, i) => ({ place: i + 1, ...r }));
}

export const clanRankOf = (c: ClanState, accountId: string) => rankOf(c, memberOf(c, accountId)?.rankId ?? "");
export const isClanMember = (c: ClanState, accountId: string) => Boolean(memberOf(c, accountId));
