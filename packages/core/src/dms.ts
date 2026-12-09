/**
 * Direct messages: one-to-one chats between players on the KOBA site.
 *
 * - Players are Discord user ids (they sign in to the site with Discord). Names and pictures come from their KOBA page.
 * - Text up to 1,000 characters, or one GIF/sticker from KLIPY (only KLIPY picture links are accepted).
 * - Anyone signed in can start a chat, unless the other player set messages to "nobody" or either blocked the other.
 * - Limits stop spam: 20 messages a minute, 500 a day, and 20 new chats a day per player.
 * - DMs belong to the KOBA account, not Discord: the site, the KOBA app and the Rivals app share one inbox.
 *   Apps and the API see players by their KOBA @handle, never their Discord id.
 * - Reports go to KOBA staff with a copy of the message, so unsending doesn't hide it.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { isKlipyUrl, type KlipyKind } from "./klipy";

export const DM_MAX_LENGTH = 1000;
const PER_MINUTE = 20;
const PER_DAY = 500;
const NEW_CHATS_PER_DAY = 20;
const PAGE = 50;

export interface DmMedia {
  kind: KlipyKind;
  slug: string;
  url: string;
  width: number;
  height: number;
  title: string;
}

export interface DmPerson {
  userId: string;
  name: string;
  slug: string | null;
  /** Their KOBA page picture, or null. */
  avatar: string | null;
}

export const pairOf = (a: string, b: string) => (a < b ? { userA: a, userB: b } : { userA: b, userB: a });
const sideOf = (c: { userA: string }, userId: string) => (c.userA === userId ? "a" : "b");
const otherOf = (c: { userA: string; userB: string }, userId: string) => (c.userA === userId ? c.userB : c.userA);

/** Keeps line breaks, drops other control characters and runs of blank lines. */
export function cleanDmText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cleanDmMedia(raw: unknown): DmMedia | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  const kind = m.kind === "gif" || m.kind === "sticker" ? m.kind : null;
  const url = typeof m.url === "string" ? m.url : "";
  const slug = typeof m.slug === "string" ? m.slug.slice(0, 120) : "";
  if (!kind || !slug || !isKlipyUrl(url) || url.length > 500) throw new UserError("dm_media", "That picture can't be sent. Pick another.");
  const n = (v: unknown) => Math.max(1, Math.min(2000, Math.round(Number(v) || 200)));
  return { kind, slug, url, width: n(m.width), height: n(m.height), title: typeof m.title === "string" ? m.title.slice(0, 120) : "" };
}

// ── settings, blocks ───────────────────────────────────────────────────────────────────────────

export async function dmSettings(userId: string) {
  const s = await prisma.dmSettings.findUnique({ where: { userId } });
  return { allow: (s?.allow === "nobody" ? "nobody" : "everyone") as "everyone" | "nobody" };
}

export async function saveDmSettings(userId: string, v: { allow: string }) {
  const allow = v.allow === "nobody" ? "nobody" : "everyone";
  await prisma.dmSettings.upsert({ where: { userId }, update: { allow }, create: { userId, allow } });
}

export async function isBlockedEitherWay(a: string, b: string) {
  return (await prisma.dmBlock.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })) > 0;
}

export async function blockDmUser(userId: string, otherId: string) {
  if (userId === otherId) return;
  await prisma.dmBlock.upsert({ where: { blockerId_blockedId: { blockerId: userId, blockedId: otherId } }, update: {}, create: { blockerId: userId, blockedId: otherId } });
}

export async function unblockDmUser(userId: string, otherId: string) {
  await prisma.dmBlock.deleteMany({ where: { blockerId: userId, blockedId: otherId } });
}

export async function blockedDmUsers(userId: string): Promise<DmPerson[]> {
  const rows = await prisma.dmBlock.findMany({ where: { blockerId: userId }, orderBy: { createdAt: "desc" } });
  const people = await dmPeople(rows.map((r) => r.blockedId));
  return rows.map((r) => people.get(r.blockedId)!);
}

// ── people ─────────────────────────────────────────────────────────────────────────────────────

/** Names and page addresses for these players, from their KOBA pages. */
export async function dmPeople(ids: string[]): Promise<Map<string, DmPerson>> {
  const unique = [...new Set(ids)];
  const pages = unique.length
    ? await prisma.publicProfile.findMany({ where: { kind: "player", ownerKey: { in: unique } }, select: { id: true, ownerKey: true, name: true, slug: true, published: true, avatarSha: true } })
    : [];
  const by = new Map(pages.map((p) => [p.ownerKey, p]));
  return new Map(
    unique.map((id) => {
      const p = by.get(id);
      return [id, { userId: id, name: p?.name ?? "KOBA player", slug: p?.published ? p.slug : null, avatar: p?.published && p.avatarSha ? `/api/profile-media/${p.id}/avatar?v=${p.avatarSha}` : null }];
    }),
  );
}

// ── chats ──────────────────────────────────────────────────────────────────────────────────────

/** Opens the chat with this player (made on first use). Checks blocks and their "who can message me" setting. */
export async function openDmConversation(userId: string, otherId: string) {
  if (!otherId || otherId === userId) throw new UserError("dm_self", "You can't message yourself.");
  const pair = pairOf(userId, otherId);
  const found = await prisma.dmConversation.findUnique({ where: { userA_userB: pair } });
  if (await isBlockedEitherWay(userId, otherId)) throw new UserError("dm_blocked", "You can't message this player.");
  if (found) return found;
  if ((await dmSettings(otherId)).allow === "nobody") throw new UserError("dm_closed", "This player isn't taking new messages.");
  const since = new Date(Date.now() - 86_400_000);
  const started = await prisma.dmConversation.count({
    where: { createdAt: { gte: since }, OR: [{ userA: userId }, { userB: userId }], messages: { some: { senderId: userId } } },
  });
  if (started >= NEW_CHATS_PER_DAY) throw new UserError("dm_new_limit", "You've started a lot of new chats today. Try again tomorrow.");
  return prisma.dmConversation.upsert({ where: { userA_userB: pair }, update: {}, create: pair });
}

async function memberOf(userId: string, conversationId: string) {
  const c = await prisma.dmConversation.findUnique({ where: { id: conversationId } });
  if (!c || (c.userA !== userId && c.userB !== userId)) throw new UserError("dm_not_found", "That chat wasn't found.");
  return c;
}

/** Sends a message. */
export async function sendDm(userId: string, conversationId: string, input: { body?: string; media?: unknown }) {
  const c = await memberOf(userId, conversationId);
  const otherId = otherOf(c, userId);
  if (await isBlockedEitherWay(userId, otherId)) throw new UserError("dm_blocked", "You can't message this player.");
  const body = cleanDmText(input.body ?? "");
  const media = input.media ? cleanDmMedia(input.media) : null;
  if (!body && !media) throw new UserError("dm_empty", "Write a message or pick a GIF.");
  if (body.length > DM_MAX_LENGTH) throw new UserError("dm_long", `Messages are up to ${DM_MAX_LENGTH} characters.`);

  const now = Date.now();
  const [lastMinute, lastDay] = await Promise.all([
    prisma.dmMessage.count({ where: { senderId: userId, createdAt: { gte: new Date(now - 60_000) } } }),
    prisma.dmMessage.count({ where: { senderId: userId, createdAt: { gte: new Date(now - 86_400_000) } } }),
  ]);
  if (lastMinute >= PER_MINUTE) throw new UserError("dm_fast", "Slow down a little, then try again.");
  if (lastDay >= PER_DAY) throw new UserError("dm_day", "You've sent a lot of messages today. Try again tomorrow.");

  const side = sideOf(c, userId);
  return prisma.$transaction(async (tx) => {
    const msg = await tx.dmMessage.create({ data: { conversationId, senderId: userId, body, media: (media ?? undefined) as Prisma.InputJsonValue | undefined } });
    await tx.dmConversation.update({ where: { id: conversationId }, data: { lastMessageAt: msg.createdAt, [`${side}ReadAt`]: msg.createdAt } });
    return { message: msg };
  });
}

/** The player's chats, newest first, with the other player, the last message and whether it's unread. */
export async function listDmConversations(userId: string, take = 50) {
  const rows = await prisma.dmConversation.findMany({
    where: { OR: [{ userA: userId }, { userB: userId }], messages: { some: {} } },
    orderBy: { lastMessageAt: "desc" },
    take,
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  const people = await dmPeople(rows.map((r) => otherOf(r, userId)));
  return rows.map((r) => {
    const last = r.messages[0]!;
    const readAt = sideOf(r, userId) === "a" ? r.aReadAt : r.bReadAt;
    return {
      id: r.id,
      other: people.get(otherOf(r, userId))!,
      lastAt: r.lastMessageAt,
      lastFromMe: last.senderId === userId,
      preview: last.deletedAt ? "Message unsent" : last.body ? last.body.slice(0, 80) : (last.media as DmMedia | null)?.kind === "sticker" ? "Sticker" : "GIF",
      unread: last.senderId !== userId && last.createdAt > readAt,
    };
  });
}

/** How many chats have messages this player hasn't read. */
export async function unreadDmCount(userId: string) {
  const [a, b] = await Promise.all([
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "DmConversation" WHERE "userA" = ${userId} AND "lastMessageAt" > "aReadAt"`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "DmConversation" WHERE "userB" = ${userId} AND "lastMessageAt" > "bReadAt"`,
  ]);
  return Number(a[0]?.n ?? 0) + Number(b[0]?.n ?? 0);
}

/** One chat's messages (newest page, or older than `before`), oldest first. Marks it read. */
export async function readDmConversation(userId: string, conversationId: string, before?: Date) {
  const c = await memberOf(userId, conversationId);
  const otherId = otherOf(c, userId);
  const rows = await prisma.dmMessage.findMany({
    where: { conversationId, ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: "desc" },
    take: PAGE + 1,
  });
  if (!before) await prisma.dmConversation.update({ where: { id: c.id }, data: { [`${sideOf(c, userId)}ReadAt`]: new Date() } });
  const [people, blockedByMe, blockedMe, otherSettings] = await Promise.all([
    dmPeople([otherId]),
    prisma.dmBlock.count({ where: { blockerId: userId, blockedId: otherId } }),
    prisma.dmBlock.count({ where: { blockerId: otherId, blockedId: userId } }),
    dmSettings(otherId),
  ]);
  const otherReadAt = sideOf(c, userId) === "a" ? c.bReadAt : c.aReadAt;
  return {
    id: c.id,
    other: people.get(otherId)!,
    blockedByMe: blockedByMe > 0,
    canSend: blockedByMe === 0 && blockedMe === 0,
    otherAllows: otherSettings.allow,
    otherReadAt,
    hasOlder: rows.length > PAGE,
    messages: rows
      .slice(0, PAGE)
      .reverse()
      .map((m) => ({
        id: m.id,
        mine: m.senderId === userId,
        body: m.deletedAt ? "" : m.body,
        media: m.deletedAt ? null : (m.media as DmMedia | null),
        unsent: Boolean(m.deletedAt),
        at: m.createdAt,
      })),
  };
}

/** The sender takes a message back. Reports already made keep their copy. */
export async function unsendDm(userId: string, messageId: string) {
  const m = await prisma.dmMessage.findUnique({ where: { id: messageId } });
  if (!m || m.senderId !== userId) throw new UserError("dm_not_found", "That message wasn't found.");
  await prisma.dmMessage.update({ where: { id: m.id }, data: { deletedAt: new Date(), body: "", media: Prisma.DbNull } });
}

export const DM_REPORT_REASONS = ["Spam or scam", "Harassment or bullying", "Hate or threats", "Sexual content", "Cheating or selling accounts", "Something else"] as const;

export async function reportDm(userId: string, messageId: string, reason: string) {
  const m = await prisma.dmMessage.findUnique({ where: { id: messageId }, include: { conversation: true } });
  if (!m || (m.conversation.userA !== userId && m.conversation.userB !== userId) || m.senderId === userId) throw new UserError("dm_not_found", "That message wasn't found.");
  const why = (DM_REPORT_REASONS as readonly string[]).includes(reason) ? reason : "Something else";
  const media = m.media as DmMedia | null;
  const snapshot = [m.body, media ? `[${media.kind}] ${media.url}` : ""].filter(Boolean).join("\n").slice(0, 2000) || "(already unsent)";
  await prisma.dmReport.upsert({
    where: { messageId_reporterId: { messageId, reporterId: userId } },
    update: { reason: why },
    create: { messageId, reporterId: userId, reason: why, snapshot },
  });
  return { media };
}

// ── KOBA staff ─────────────────────────────────────────────────────────────────────────────────

export async function openDmReports(take = 50) {
  const rows = await prisma.dmReport.findMany({ where: { handledAt: null }, orderBy: { createdAt: "asc" }, take, include: { message: { select: { senderId: true, createdAt: true } } } });
  const people = await dmPeople(rows.flatMap((r) => [r.reporterId, r.message.senderId]));
  return rows.map((r) => ({ id: r.id, reason: r.reason, snapshot: r.snapshot, at: r.createdAt, sentAt: r.message.createdAt, reporter: people.get(r.reporterId)!, sender: people.get(r.message.senderId)! }));
}

export async function handleDmReport(staffId: string, reportId: string, outcome: string) {
  await prisma.dmReport.update({ where: { id: reportId }, data: { handledAt: new Date(), handledBy: staffId, outcome: outcome.slice(0, 40) } });
}

/** The player behind a published KOBA page address, for "Message" buttons and the new-chat box. */
export async function dmTargetBySlug(slug: string): Promise<string> {
  const p = await prisma.publicProfile.findFirst({ where: { kind: "player", slug: slug.trim().replace(/^@/, "").toLowerCase(), published: true }, select: { ownerKey: true } });
  if (!p) throw new UserError("dm_no_player", "No player has that page address. Check the @name on their KOBA page.");
  return p.ownerKey;
}

// ── The same inbox for the KOBA and Rivals apps (/v1/me/messages) ──────────────────────────────
// Apps see players by KOBA @handle, never by Discord id.

const abs = (base: string, path: string | null) => (path ? `${base.replace(/\/$/, "")}${path}` : null);
export const dmApiPerson = (p: DmPerson, base: string) => ({ handle: p.slug, name: p.name, avatar: abs(base, p.avatar) });

export async function dmApiList(userId: string, base: string) {
  const chats = await listDmConversations(userId);
  return chats.map((c) => ({ id: c.id, with: dmApiPerson(c.other, base), lastAt: c.lastAt.toISOString(), lastFromMe: c.lastFromMe, preview: c.preview, unread: c.unread }));
}

export async function dmApiRead(userId: string, chatId: string, base: string, before?: Date) {
  const c = await readDmConversation(userId, chatId, before);
  return {
    id: c.id,
    with: dmApiPerson(c.other, base),
    canSend: c.canSend,
    blockedByMe: c.blockedByMe,
    theyReadAt: c.otherReadAt.toISOString(),
    hasOlder: c.hasOlder,
    messages: c.messages.map((m) => ({ id: m.id, mine: m.mine, text: m.body, gif: m.media, unsent: m.unsent, at: m.at.toISOString() })),
  };
}

/** For block / unblock from an app: the other player in a chat the caller is in. */
export async function dmOtherInChat(userId: string, chatId: string) {
  return otherOf(await memberOf(userId, chatId), userId);
}
