import { randomInt } from "node:crypto";
import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * KOBAbot licence keys. KOBA staff make them (Pro or Max, for N days or lifetime). A key belongs to
 * the Discord account that activates it, gives its plan to one server at a time, can be moved to
 * another server, released, or handed to another account.
 */

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const block = () => Array.from({ length: 4 }, () => CHARS[randomInt(CHARS.length)]).join("");
export const cleanLicenseKey = (raw: string) => raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
const RANK = { basic: 0, pro: 1, max: 2 } as const;

export function licenseActive(l: { revokedAt: Date | null; expiresAt: Date | null }, now = new Date()) {
  return !l.revokedAt && (!l.expiresAt || l.expiresAt > now);
}

/** KOBA staff: make keys. */
export async function createLicenses(staffId: string, input: { tier: string; days: number | null; count: number; note?: string }) {
  if (input.tier !== "pro" && input.tier !== "max") throw new UserError("tier", "Pick Pro or Max.");
  const days = input.days == null || input.days <= 0 ? null : Math.min(3650, Math.round(input.days));
  const count = Math.max(1, Math.min(50, Math.round(input.count || 1)));
  const keys: string[] = [];
  for (let n = 0; n < count; n++) {
    const key = `KOBA-${block()}-${block()}-${block()}`;
    await prisma.license.create({ data: { key, tier: input.tier, days, note: input.note?.trim().slice(0, 200) || null, createdBy: staffId } });
    keys.push(key);
  }
  return keys;
}

/** Sets a server's plan from the best active licence on it, or back to Basic when none is left. */
export async function syncGuildPlan(guildId: string, now = new Date()) {
  const ls = (await prisma.license.findMany({ where: { guildId } })).filter((l) => licenseActive(l, now));
  const best = ls.sort((a, b) => RANK[b.tier as "pro"] - RANK[a.tier as "pro"] || (a.expiresAt ? 0 : -1) - (b.expiresAt ? 0 : -1))[0];
  const data = best ? { plan: best.tier, planStatus: "active", planLifetime: !best.expiresAt } : { plan: "basic", planStatus: "none", planLifetime: false };
  await prisma.guild.updateMany({ where: { id: guildId }, data });
  return data;
}

async function ownedKey(key: string, userId: string) {
  const l = await prisma.license.findUnique({ where: { key: cleanLicenseKey(key) } });
  if (!l || l.revokedAt) throw new UserError("key", "That licence key isn't valid.");
  if (l.ownerId && l.ownerId !== userId) throw new UserError("owner", "That key belongs to another Discord account.");
  return l;
}

/** Activates a key on a server (the caller must own the server). Also moves an already-used key here. */
export async function activateLicense(key: string, userId: string, guildId: string, now = new Date()) {
  const l = await ownedKey(key, userId);
  if (!licenseActive(l, now)) throw new UserError("expired", "That licence has run out.");
  if (l.guildId === guildId) throw new UserError("same", "That licence is already on this server.");
  const first = !l.ownerId;
  const moved = await prisma.license.updateMany({
    where: { id: l.id, ownerId: l.ownerId, guildId: l.guildId },
    data: { ownerId: userId, guildId, ...(first ? { activatedAt: now, expiresAt: l.days ? new Date(now.getTime() + l.days * 86_400_000) : null } : {}) },
  });
  if (moved.count === 0) throw new UserError("busy", "Try again.");
  if (l.guildId) await syncGuildPlan(l.guildId, now);
  await syncGuildPlan(guildId, now);
  return prisma.license.findUniqueOrThrow({ where: { id: l.id } });
}

/** Takes a key off its server; the key stays with the account. */
export async function releaseLicense(key: string, userId: string) {
  const l = await ownedKey(key, userId);
  if (!l.ownerId || !l.guildId) throw new UserError("free", "That licence isn't on a server.");
  await prisma.license.update({ where: { id: l.id }, data: { guildId: null } });
  await syncGuildPlan(l.guildId);
  return l;
}

/** Hands a key to another Discord account. It comes off its server. */
export async function transferLicense(key: string, userId: string, toUserId: string) {
  const l = await ownedKey(key, userId);
  if (!l.ownerId) throw new UserError("unused", "Activate the key first, or just give the key to them.");
  if (toUserId === userId) throw new UserError("self", "That's you.");
  await prisma.license.update({ where: { id: l.id }, data: { ownerId: toUserId, guildId: null } });
  if (l.guildId) await syncGuildPlan(l.guildId);
  return l;
}

export function myLicenses(userId: string) {
  return prisma.license.findMany({ where: { ownerId: userId, revokedAt: null }, orderBy: { createdAt: "desc" } });
}

/** KOBA staff: stop a key now. */
export async function revokeLicense(key: string) {
  const l = await prisma.license.findUnique({ where: { key: cleanLicenseKey(key) } });
  if (!l) throw new UserError("key", "No such key.");
  await prisma.license.update({ where: { id: l.id }, data: { revokedAt: new Date() } });
  if (l.guildId) await syncGuildPlan(l.guildId);
  return l;
}

/** Drops servers back to Basic when their licence runs out. Run every few minutes. */
export async function expireLicenses(now = new Date()) {
  const due = await prisma.license.findMany({ where: { guildId: { not: null }, revokedAt: null, expiresAt: { lte: now } }, take: 200 });
  for (const g of new Set(due.map((l) => l.guildId!))) await syncGuildPlan(g, now);
  if (due.length) await prisma.license.updateMany({ where: { id: { in: due.map((l) => l.id) } }, data: { guildId: null } });
  return due.length;
}
