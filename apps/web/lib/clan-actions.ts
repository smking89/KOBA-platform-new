"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  PERMS, PROFILE_PATH, UserError, answerClanInvite, answerClanRequest, closeClan, createClan, inviteToClan, joinClanWithCode, leaveClan,
  manageClanMember, newClanCode, prisma, requestToJoinClan, setClanRanks, transferClanLeader, updateClan,
} from "@kobabot/core";
import { requireSession } from "@/lib/session";

const BACK = "/me/clan";
const go = (q: Record<string, string>): never => redirect(`${BACK}?${new URLSearchParams(q)}`);

/** Clears the clan's public page from the cache, so new members and scores show. */
async function refresh(clanId: string) {
  const page = await prisma.publicProfile.findFirst({ where: { kind: "clan", ownerKey: clanId }, select: { slug: true } });
  if (page) revalidatePath(`${PROFILE_PATH.clan}${page.slug}`);
  revalidatePath(BACK);
}

/** Runs one clan change for the signed-in player, then comes back to My clan with a message. */
async function run(work: (me: string) => Promise<unknown>, done: string, clanId?: string) {
  const s = await requireSession(BACK);
  try {
    await work(s.userId);
    if (clanId) await refresh(clanId);
  } catch (e) {
    go({ error: e instanceof UserError ? e.message : "That didn't work. Try again." });
  }
  go({ ok: done });
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

// 4-digit codes are guessable, so each player gets 10 tries an hour (one web process, so memory is enough).
const tries = new Map<string, { n: number; reset: number }>();
function codeTry(userId: string) {
  const now = Date.now();
  let t = tries.get(userId);
  if (!t || t.reset <= now) tries.set(userId, (t = { n: 0, reset: now + 3_600_000 }));
  if (++t.n > 10) throw new UserError("rate_limited", "Too many code tries. Wait an hour, or ask the clan for an invite.");
}

/** A player picked by gamertag or by their public page address (koba.games/p/name). */
async function findPlayer(raw: string) {
  const q = raw.trim().replace(/^.*\/p\//, "").replace(/^@/, "");
  if (!q) throw new UserError("no_player", "Type their gamertag or page address.");
  const link = await prisma.playerLink.findFirst({ where: { gamertag: { equals: q, mode: "insensitive" } }, select: { discordId: true } });
  if (link) return link.discordId;
  const page = await prisma.publicProfile.findFirst({ where: { kind: "player", slug: q.toLowerCase() }, select: { ownerKey: true } });
  if (page) return page.ownerKey;
  throw new UserError("no_player", "No KOBA player has that gamertag or page. They need to sign in and link their gamertag first.");
}

export async function createClanAction(fd: FormData) {
  await run((me) => createClan(me, { name: str(fd, "name"), tag: str(fd, "tag"), about: str(fd, "about"), region: str(fd, "region"), cap: str(fd, "cap") }), "Clan made. Share the join code with your squad.");
}

export async function joinWithCodeAction(fd: FormData) {
  await run(async (me) => {
    codeTry(me);
    const c = await joinClanWithCode(me, str(fd, "code"));
    await refresh(c.id);
  }, "You're in.");
}

export async function requestToJoinAction(fd: FormData) {
  const clanId = str(fd, "clanId");
  await run((me) => requestToJoinClan(clanId, me), "Request sent. A leader or officer will answer it.", clanId);
}

export async function answerRequestAction(clanId: string, accountId: string, accept: boolean) {
  await run((me) => answerClanRequest(clanId, me, accountId, accept), accept ? "They're in." : "Request turned down.", clanId);
}

export async function inviteAction(clanId: string, fd: FormData) {
  await run(async (me) => inviteToClan(clanId, me, await findPlayer(str(fd, "who"))), "Invite sent. It shows on their My clan page.", clanId);
}

export async function answerInviteAction(clanId: string, accept: boolean) {
  await run((me) => answerClanInvite(clanId, me, accept), accept ? "You're in." : "Invite turned down.", clanId);
}

export async function manageMemberAction(clanId: string, accountId: string, action: "promote" | "demote" | "remove") {
  await run((me) => manageClanMember(clanId, me, accountId, action), action === "remove" ? "Member removed." : "Rank changed.", clanId);
}

export async function updateClanAction(clanId: string, fd: FormData) {
  await run((me) => updateClan(clanId, me, { name: str(fd, "name"), tag: str(fd, "tag"), about: str(fd, "about"), region: str(fd, "region"), cap: str(fd, "cap") }), "Clan saved.", clanId);
}

export async function newCodeAction(clanId: string) {
  await run((me) => newClanCode(clanId, me), "New code made. The old one stops working.", clanId);
}

export async function setRanksAction(clanId: string, fd: FormData) {
  const count = Math.min(10, Number(fd.get("rank_count")) || 0);
  const rows = Array.from({ length: count }, (_, i) => ({
    id: str(fd, `rank_id_${i}`) || undefined,
    name: str(fd, `rank_name_${i}`),
    icon: str(fd, `rank_icon_${i}`),
    perms: PERMS.filter((p) => fd.get(`rank_perm_${i}_${p}`) === "on"),
    drop: fd.get(`rank_drop_${i}`) === "on",
  }));
  await run((me) => setClanRanks(clanId, me, rows.filter((r) => !r.drop && (r.id || r.name.trim()))), "Ranks saved.", clanId);
}

export async function leaveClanAction(clanId: string) {
  await run((me) => leaveClan(clanId, me), "You left the clan.", clanId);
}

export async function transferLeaderAction(clanId: string, fd: FormData) {
  await run((me) => transferClanLeader(clanId, me, str(fd, "to")), "Leadership passed on.", clanId);
}

export async function closeClanAction(clanId: string, fd: FormData) {
  if (str(fd, "confirm").trim().toUpperCase() !== "CLOSE") go({ error: "Type CLOSE to close the clan." });
  await run((me) => closeClan(clanId, me), "Clan closed.", clanId);
}
