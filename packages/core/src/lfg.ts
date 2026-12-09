import { prisma } from "./db";
import { UserError } from "./errors";

/** Looking for group: players post what they're doing and others join with a button. */

export const LFG_LIMITS = { minSize: 2, maxSize: 25, maxHours: 72, title: 80, note: 300 } as const;

export type LfgSettingsInput = { enabled: boolean; channelId: string | null; pingRoleId: string | null; maxSize: number; expiryHours: number };

export async function getLfgSettings(guildId: string) {
  return (
    (await prisma.lfgSettings.findUnique({ where: { guildId } })) ?? {
      guildId,
      enabled: true,
      channelId: null,
      pingRoleId: null,
      maxSize: 8,
      expiryHours: 4,
      updatedAt: new Date(0),
    }
  );
}

const clampInt = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));
const snowflake = (v: string | null | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);

export function cleanLfgSettings(input: LfgSettingsInput): LfgSettingsInput {
  return {
    enabled: !!input.enabled,
    channelId: snowflake(input.channelId),
    pingRoleId: snowflake(input.pingRoleId),
    maxSize: clampInt(input.maxSize, LFG_LIMITS.minSize, LFG_LIMITS.maxSize),
    expiryHours: clampInt(input.expiryHours, 1, LFG_LIMITS.maxHours),
  };
}

export async function saveLfgSettings(guildId: string, input: LfgSettingsInput) {
  const data = cleanLfgSettings(input);
  return prisma.lfgSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** Checks a new post. Size counts the owner. */
export function checkLfgPost(input: { title: string; note?: string; size: number }, maxSize: number) {
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, LFG_LIMITS.title);
  if (title.length < 3) throw new UserError("lfg_title", "Say what you're doing, like \"Raid night on Main\".");
  const note = (input.note ?? "").trim().slice(0, LFG_LIMITS.note);
  const size = Math.round(input.size);
  if (!Number.isFinite(size) || size < LFG_LIMITS.minSize) throw new UserError("lfg_size", "A group needs at least 2 players.");
  if (size > maxSize) throw new UserError("lfg_size", `Groups here can have up to ${maxSize} players.`);
  return { title, note, size };
}

export async function createLfgPost(guildId: string, ownerId: string, input: { title: string; note?: string; size: number }, now = new Date()) {
  const settings = await getLfgSettings(guildId);
  if (!settings.enabled) throw new UserError("lfg_off", "Looking for group is off on this server.");
  const post = checkLfgPost(input, settings.maxSize);
  const open = await prisma.lfgPost.count({ where: { guildId, ownerId, status: { in: ["open", "full"] } } });
  if (open >= 2) throw new UserError("lfg_many", "You already have 2 open posts. Close one first.");
  return prisma.lfgPost.create({
    data: { guildId, ownerId, ...post, members: [ownerId], createdAt: now, expiresAt: new Date(now.getTime() + settings.expiryHours * 3600_000) },
  });
}

export async function setLfgMessage(postId: string, channelId: string, messageId: string) {
  return prisma.lfgPost.update({ where: { id: postId }, data: { channelId, messageId } });
}

async function openPost(guildId: string, postId: string) {
  const post = await prisma.lfgPost.findFirst({ where: { id: postId, guildId } });
  if (!post || post.status === "closed") throw new UserError("lfg_closed", "This group is closed.");
  return post;
}

export async function joinLfgPost(guildId: string, postId: string, userId: string) {
  const post = await openPost(guildId, postId);
  if (post.members.includes(userId)) throw new UserError("lfg_in", "You're already in this group.");
  if (post.members.length >= post.size) throw new UserError("lfg_full", "This group is full.");
  const members = [...post.members, userId];
  return prisma.lfgPost.update({ where: { id: post.id }, data: { members, status: members.length >= post.size ? "full" : "open" } });
}

export async function leaveLfgPost(guildId: string, postId: string, userId: string) {
  const post = await openPost(guildId, postId);
  if (post.ownerId === userId) throw new UserError("lfg_owner", "You made this group. Use Close instead.");
  if (!post.members.includes(userId)) throw new UserError("lfg_not_in", "You're not in this group.");
  return prisma.lfgPost.update({ where: { id: post.id }, data: { members: post.members.filter((m) => m !== userId), status: "open" } });
}

/** The owner, or staff (`force`), closes a post. */
export async function closeLfgPost(guildId: string, postId: string, userId: string, force = false) {
  const post = await openPost(guildId, postId);
  if (post.ownerId !== userId && !force) throw new UserError("lfg_not_owner", "Only the player who made this group can close it.");
  return prisma.lfgPost.update({ where: { id: post.id }, data: { status: "closed" } });
}

export function openLfgPosts(guildId: string, take = 10) {
  return prisma.lfgPost.findMany({ where: { guildId, status: { in: ["open", "full"] } }, orderBy: { createdAt: "desc" }, take });
}

export function myLfgPosts(guildId: string, userId: string) {
  return prisma.lfgPost.findMany({ where: { guildId, ownerId: userId, status: { in: ["open", "full"] } }, orderBy: { createdAt: "desc" } });
}

/** Closes posts past their time and returns them, so the bot can update their messages. */
export async function expireLfgPosts(now = new Date()) {
  const due = await prisma.lfgPost.findMany({ where: { status: { in: ["open", "full"] }, expiresAt: { lte: now } }, take: 100 });
  if (due.length) await prisma.lfgPost.updateMany({ where: { id: { in: due.map((p) => p.id) } }, data: { status: "closed" } });
  return due.map((p) => ({ ...p, status: "closed" }));
}
