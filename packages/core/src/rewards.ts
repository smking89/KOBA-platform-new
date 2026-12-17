import { randomInt } from "node:crypto";
import { prisma } from "./db";
import { applyChange, isCurrencyActive } from "./economy";
import { UserError } from "./errors";

/** Referrals, redeem codes (vouchers), bounties and rivals. */

const snowflake = (v: string | null | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);
const key = (gamertag: string) => gamertag.trim().toLowerCase();
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = (len = 6) => Array.from({ length: len }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
export const cleanCode = (raw: string) => raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);

async function activeCurrency(guildId: string, currencyId: string | null | undefined) {
  if (!currencyId) return null;
  const c = await prisma.currency.findFirst({ where: { id: currencyId, guildId } });
  return c && isCurrencyActive(c) ? c : null;
}

// ── Referrals ──

export type ReferralSettingsInput = { enabled: boolean; currencyId: string | null; ownerReward: number; newReward: number; maxAgeDays: number; requireLink: boolean };

export async function getReferralSettings(guildId: string) {
  return (await prisma.referralSettings.findUnique({ where: { guildId } })) ?? { guildId, enabled: false, currencyId: null, ownerReward: 0, newReward: 0, maxAgeDays: 14, requireLink: true, updatedAt: new Date(0) };
}

export async function saveReferralSettings(guildId: string, input: ReferralSettingsInput) {
  const int = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(Number.isFinite(n) ? n : 0)));
  const data = { enabled: !!input.enabled, currencyId: input.currencyId || null, ownerReward: int(input.ownerReward, 1_000_000_000), newReward: int(input.newReward, 1_000_000_000), maxAgeDays: Math.max(1, int(input.maxAgeDays, 365)), requireLink: !!input.requireLink };
  if (data.currencyId && !(await prisma.currency.findFirst({ where: { id: data.currencyId, guildId } }))) throw new UserError("currency", "Pick a currency from this server.");
  return prisma.referralSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** A member's code, made the first time they ask. */
export async function myReferralCode(guildId: string, ownerId: string) {
  const existing = await prisma.referralCode.findUnique({ where: { guildId_ownerId: { guildId, ownerId } } });
  if (existing) return existing;
  for (let n = 0; n < 5; n++) {
    try {
      return await prisma.referralCode.create({ data: { guildId, ownerId, code: makeCode() } });
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
    }
  }
  throw new UserError("busy", "Try again in a moment.");
}

/** A new member redeems someone's code. `joinedAt` is when they joined the Discord. */
export async function redeemReferral(guildId: string, newUserId: string, rawCode: string, joinedAt: Date | null, now = new Date()) {
  const s = await getReferralSettings(guildId);
  if (!s.enabled) throw new UserError("off", "Referrals are off on this server.");
  const code = await prisma.referralCode.findUnique({ where: { guildId_code: { guildId, code: cleanCode(rawCode) } } });
  if (!code) throw new UserError("code", "That code doesn't exist.");
  if (code.ownerId === newUserId) throw new UserError("own", "You can't use your own code.");
  if (joinedAt && now.getTime() - joinedAt.getTime() > s.maxAgeDays * 86_400_000) throw new UserError("old", `Referral codes are for members who joined in the last ${s.maxAgeDays} days.`);
  if (s.requireLink && !(await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: newUserId } } }))) throw new UserError("link", "Link your gamertag first with /link.");
  const currency = await activeCurrency(guildId, s.currencyId);
  return prisma.$transaction(async (tx) => {
    const use = await tx.referralUse.create({ data: { guildId, codeId: code.id, ownerId: code.ownerId, newUserId } }).catch((err) => {
      if ((err as { code?: string }).code === "P2002") throw new UserError("used", "You've already used a referral code here.");
      throw err;
    });
    await tx.referralCode.update({ where: { id: code.id }, data: { uses: { increment: 1 } } });
    if (currency && s.ownerReward > 0) await applyChange(tx, currency, code.ownerId, s.ownerReward, "referral", { refId: use.id }).catch(() => null);
    if (currency && s.newReward > 0) await applyChange(tx, currency, newUserId, s.newReward, "referral", { refId: use.id });
    return { ownerId: code.ownerId, currency, ownerReward: currency ? s.ownerReward : 0, newReward: currency ? s.newReward : 0 };
  });
}

export function referralLeaderboard(guildId: string, take = 10) {
  return prisma.referralCode.findMany({ where: { guildId, uses: { gt: 0 } }, orderBy: { uses: "desc" }, take });
}

// ── Vouchers (redeem codes) ──

export type VoucherInput = { code?: string; currencyId?: string | null; amount?: number; roleId?: string | null; maxUses?: number; days?: number | null };

export async function createVoucher(guildId: string, createdBy: string, input: VoucherInput, now = new Date()) {
  const code = cleanCode(input.code || makeCode(8));
  if (code.length < 4) throw new UserError("code", "Codes need at least 4 letters or numbers.");
  const amount = Math.max(0, Math.round(input.amount ?? 0));
  const currencyId = amount > 0 ? input.currencyId || null : null;
  const cur = currencyId ? await prisma.currency.findFirst({ where: { id: currencyId, guildId } }) : null;
  if (currencyId && !cur) throw new UserError("currency", "Pick a currency from this server.");
  if (cur?.minted) throw new UserError("minted", `${cur.name} is minted: redeem codes can't give it.`);
  const roleId = snowflake(input.roleId);
  if (!currencyId && !roleId) throw new UserError("reward", "A code needs a reward: an amount of currency, a role, or both.");
  const maxUses = Math.max(1, Math.min(100_000, Math.round(input.maxUses ?? 1)));
  const days = input.days && input.days > 0 ? Math.min(365, input.days) : null;
  try {
    return await prisma.voucher.create({ data: { guildId, code, currencyId, amount: currencyId ? amount : 0, roleId, maxUses, expiresAt: days ? new Date(now.getTime() + days * 86_400_000) : null, createdBy } });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw new UserError("code", "That code already exists.");
    throw err;
  }
}

/** Uses a code. Returns the role to give (the bot gives it) and the currency paid. */
export async function redeemVoucher(guildId: string, userId: string, rawCode: string, now = new Date()) {
  const v = await prisma.voucher.findUnique({ where: { guildId_code: { guildId, code: cleanCode(rawCode) } } });
  if (!v || (v.expiresAt && v.expiresAt <= now)) throw new UserError("code", "That code doesn't exist or has expired.");
  const currency = await activeCurrency(guildId, v.currencyId);
  return prisma.$transaction(async (tx) => {
    const taken = await tx.voucher.updateMany({ where: { id: v.id, uses: { lt: v.maxUses } }, data: { uses: { increment: 1 } } });
    if (!taken.count) throw new UserError("used_up", "That code has been used up.");
    await tx.voucherUse.create({ data: { voucherId: v.id, userId } }).catch((err) => {
      if ((err as { code?: string }).code === "P2002") throw new UserError("used", "You've already used this code.");
      throw err;
    });
    if (currency && v.amount > 0) await applyChange(tx, currency, userId, v.amount, "voucher", { refId: v.id });
    return { roleId: v.roleId, currency, amount: currency ? v.amount : 0 };
  });
}

// ── Bounties ──

export async function getBountySettings(guildId: string) {
  return (await prisma.bountySettings.findUnique({ where: { guildId } })) ?? { guildId, enabled: true, minAmount: 100, expiryDays: 7, channelId: null, updatedAt: new Date(0) };
}

export async function saveBountySettings(guildId: string, input: { enabled: boolean; minAmount: number; expiryDays: number; channelId: string | null }) {
  const data = { enabled: !!input.enabled, minAmount: Math.max(1, Math.round(input.minAmount) || 1), expiryDays: Math.max(1, Math.min(60, Math.round(input.expiryDays) || 7)), channelId: snowflake(input.channelId) };
  return prisma.bountySettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** Takes the amount from the placer now; it goes to whoever kills the target, or back if it expires. */
export async function placeBounty(guildId: string, placerId: string, input: { gamertag: string; currencyId: string; amount: number }, now = new Date()) {
  const s = await getBountySettings(guildId);
  if (!s.enabled) throw new UserError("off", "Bounties are off on this server.");
  const target = input.gamertag.trim().slice(0, 32);
  if (target.length < 2) throw new UserError("target", "Type the player's gamertag.");
  const mine = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: placerId } } });
  if (mine && key(mine.gamertag) === key(target)) throw new UserError("self", "You can't put a bounty on yourself.");
  const amount = Math.round(input.amount);
  if (!(amount >= s.minAmount)) throw new UserError("amount", `The smallest bounty here is ${s.minAmount}.`);
  const currency = await activeCurrency(guildId, input.currencyId);
  if (!currency) throw new UserError("currency", "Pick a currency from this server.");
  return prisma.$transaction(async (tx) => {
    const b = await tx.bounty.create({ data: { guildId, placerId, targetKey: key(target), target, currencyId: currency.id, amount, createdAt: now, expiresAt: new Date(now.getTime() + s.expiryDays * 86_400_000) } });
    await applyChange(tx, currency, placerId, -amount, "bounty_place", { refId: b.id });
    return { bounty: b, currency };
  });
}

export function openBounties(guildId: string, take = 15) {
  return prisma.bounty.findMany({ where: { guildId, status: "open" }, orderBy: { amount: "desc" }, take });
}

/**
 * Pays every open bounty on the victim to the killer's linked Discord account. Kills by unlinked
 * players leave the bounty open. Returns what was paid, for the announcement.
 */
export async function claimBounties(guildId: string, killer: string, victim: string, now = new Date()) {
  if (key(killer) === key(victim)) return [];
  const open = await prisma.bounty.findMany({ where: { guildId, targetKey: key(victim), status: "open", expiresAt: { gt: now } } });
  if (!open.length) return [];
  const link = await prisma.playerLink.findFirst({ where: { guildId, gamertag: { equals: killer.trim(), mode: "insensitive" } } });
  if (!link) return [];
  const paid: { bountyId: string; currencyId: string; amount: number; placerId: string }[] = [];
  for (const b of open) {
    if (b.placerId === link.discordId) continue; // no claiming your own bounty
    const ok = await prisma.$transaction(async (tx) => {
      const res = await tx.bounty.updateMany({ where: { id: b.id, status: "open" }, data: { status: "claimed", claimedBy: link.discordId, killer: killer.trim(), closedAt: now } });
      if (!res.count) return false;
      const currency = await tx.currency.findUniqueOrThrow({ where: { id: b.currencyId } });
      await applyChange(tx, currency, link.discordId, b.amount, "bounty_win", { refId: b.id });
      return true;
    });
    if (ok) paid.push({ bountyId: b.id, currencyId: b.currencyId, amount: b.amount, placerId: b.placerId });
  }
  return paid.length ? [{ killerId: link.discordId, killer: killer.trim(), victim: victim.trim(), paid }] : [];
}

/** Gives expired bounties back to whoever placed them. */
export async function refundExpiredBounties(now = new Date()) {
  const due = await prisma.bounty.findMany({ where: { status: "open", expiresAt: { lte: now } }, take: 100 });
  for (const b of due) {
    await prisma.$transaction(async (tx) => {
      const res = await tx.bounty.updateMany({ where: { id: b.id, status: "open" }, data: { status: "expired", closedAt: now } });
      if (!res.count) return;
      const currency = await tx.currency.findUniqueOrThrow({ where: { id: b.currencyId } });
      await applyChange(tx, currency, b.placerId, b.amount, "bounty_refund", { refId: b.id }).catch(() => null);
    });
  }
  return due.length;
}

// ── Rivals ──

export const RIVAL_TARGETS = [3, 5, 10] as const;

async function linkedTag(guildId: string, discordId: string, who: string) {
  const l = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!l) throw new UserError("link", `${who} need${who === "You" ? "" : "s"} a linked gamertag first.`);
  return l.gamertag;
}

export async function challengeRival(guildId: string, challengerId: string, opponentId: string, target: number, now = new Date()) {
  if (challengerId === opponentId) throw new UserError("self", "Pick someone else.");
  if (!(RIVAL_TARGETS as readonly number[]).includes(target)) throw new UserError("target", "Race to 3, 5 or 10 kills.");
  const [challengerTag, opponentTag] = [await linkedTag(guildId, challengerId, "You"), await linkedTag(guildId, opponentId, "They")];
  const busy = await prisma.rival.findFirst({ where: { guildId, status: { in: ["pending", "active"] }, OR: [{ challengerId: { in: [challengerId, opponentId] } }, { opponentId: { in: [challengerId, opponentId] } }] } });
  if (busy) throw new UserError("busy", "One of you is already in a rivalry. Finish it first.");
  return prisma.rival.create({ data: { guildId, challengerId, opponentId, challengerTag, opponentTag, target, createdAt: now, expiresAt: new Date(now.getTime() + 15 * 60_000) } });
}

export async function answerRival(guildId: string, rivalId: string, userId: string, accept: boolean, now = new Date()) {
  const r = await prisma.rival.findFirst({ where: { id: rivalId, guildId } });
  if (!r || r.status !== "pending" || r.expiresAt <= now) throw new UserError("gone", "This challenge is no longer open.");
  if (r.opponentId !== userId) throw new UserError("not_you", "This challenge isn't for you.");
  return prisma.rival.update({ where: { id: r.id }, data: accept ? { status: "active", expiresAt: new Date(now.getTime() + 7 * 86_400_000) } : { status: "declined", endedAt: now } });
}

/** Counts a kill toward any active rivalry between the two players. Returns rivalries that changed. */
export async function recordRivalKill(guildId: string, killer: string, victim: string, now = new Date()) {
  const k = key(killer);
  const v = key(victim);
  const active = await prisma.rival.findMany({ where: { guildId, status: "active", expiresAt: { gt: now } } });
  const changed = [];
  for (const r of active) {
    const a = key(r.challengerTag);
    const b = key(r.opponentTag);
    let side: "challengerKills" | "opponentKills" | null = null;
    if (k === a && v === b) side = "challengerKills";
    else if (k === b && v === a) side = "opponentKills";
    if (!side) continue;
    const next = r[side] + 1;
    const done = next >= r.target;
    changed.push(
      await prisma.rival.update({
        where: { id: r.id },
        data: { [side]: next, ...(done ? { status: "done", winnerId: side === "challengerKills" ? r.challengerId : r.opponentId, endedAt: now } : {}) },
      }),
    );
  }
  return changed;
}

export function myRivals(guildId: string, userId: string) {
  return prisma.rival.findMany({ where: { guildId, status: { in: ["pending", "active"] }, OR: [{ challengerId: userId }, { opponentId: userId }] } });
}

export async function expireRivals(now = new Date()) {
  const due = await prisma.rival.findMany({ where: { status: { in: ["pending", "active"] }, expiresAt: { lte: now } }, take: 100 });
  if (due.length) await prisma.rival.updateMany({ where: { id: { in: due.map((r) => r.id) } }, data: { status: "expired", endedAt: now } });
  return due;
}
