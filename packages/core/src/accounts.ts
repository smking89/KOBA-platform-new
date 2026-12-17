/**
 * KOBA accounts without Discord (koba, 2026-12-17). The site, dashboards, the KOBA app and Rivals each work on their
 * own, and stay in sync through one central KOBA account. A player can sign in with:
 *  - Discord (optional; still needed to run a Discord server's dashboard, because Discord says who manages it),
 *  - Xbox (Microsoft sign-in, which also proves their gamertag),
 *  - an email code (sent with Resend).
 * Any of them can be added to the account later, so the same person lands on the same account whichever they use.
 *
 * Ids: an account first made with Discord keeps the Discord user id as its id, so all older data (keyed by Discord id)
 * still matches. An account made with Xbox or email gets "k" + random letters, which can never be a Discord id.
 * Discord-side code (the bot) maps a Discord user to their account with accountIdOfDiscord().
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { sendEmail } from "./email";
import { UserError } from "./errors";

const isSnowflake = (id: string) => /^\d{15,22}$/.test(id);
const newId = () => `k${randomBytes(12).toString("base64url").replace(/[-_]/g, "x")}`;

export interface AccountView {
  id: string;
  name: string;
  avatar: string | null;
  discordId: string | null;
  email: string | null;
  /** Null until the player picks one on first sign-in (/welcome). */
  accountType: AccountType | null;
}

const show = (a: { id: string; name: string; avatar: string | null; discordId: string | null; email: string | null; accountType: string | null }): AccountView => ({
  id: a.id,
  name: a.name,
  avatar: a.avatar,
  discordId: a.discordId,
  email: a.email,
  accountType: isAccountType(a.accountType) ? a.accountType : null,
});

// ─── Account type ──────────────────────────────────────────────────────────────────────────────────────

/** koba 2026-12-17: everyone picks Player or Business once, the first time they sign in (Xbox, Discord or email). */
export type AccountType = "player" | "business";
export const ACCOUNT_TYPES: { id: AccountType; label: string; hint: string }[] = [
  { id: "player", label: "Player", hint: "I play on Rust Console servers: rankings, kits, clans, the market, messages and my linked gamertag." },
  { id: "business", label: "Business", hint: "I run servers or a community: the KOBAbot dashboard, shops, staff, events and selling on KOBA." },
];
export const isAccountType = (v: unknown): v is AccountType => v === "player" || v === "business";

/** Where an account lands after signing in: its own dashboard. */
export const dashboardFor = (type: AccountType | null) => (type === "business" ? "/dashboard" : "/me");

export async function setAccountType(accountId: string, type: unknown) {
  if (!isAccountType(type)) throw new UserError("account_type", "Pick Player or Business.");
  await prisma.kobaAccount.update({ where: { id: accountId }, data: { accountType: type } });
  return type;
}

/** The KOBA account a Discord user uses. Unlinked Discord users are their own account (id = Discord id). */
export async function accountIdOfDiscord(discordId: string): Promise<string> {
  const a = await prisma.kobaAccount.findUnique({ where: { discordId }, select: { id: true } });
  return a?.id ?? discordId;
}

/** The Discord user linked to a KOBA account, if any. */
export async function discordIdOfAccount(accountId: string): Promise<string | null> {
  const a = await prisma.kobaAccount.findUnique({ where: { id: accountId }, select: { discordId: true } });
  if (a) return a.discordId;
  return isSnowflake(accountId) ? accountId : null;
}

export async function accountOf(accountId: string): Promise<AccountView | null> {
  const a = await prisma.kobaAccount.findUnique({ where: { id: accountId } });
  return a ? show(a) : null;
}

// ─── Discord ───────────────────────────────────────────────────────────────────────────────────────────

export interface DiscordUser {
  id: string;
  name: string;
  avatar: string | null;
}

/** Sign in with Discord: the account that has this Discord linked, or a new one with the Discord id as its id. */
export async function signInWithDiscord(user: DiscordUser, now = new Date()): Promise<AccountView> {
  const linked = await prisma.kobaAccount.findUnique({ where: { discordId: user.id } });
  if (linked) {
    const a = await prisma.kobaAccount.update({ where: { id: linked.id }, data: { lastLoginAt: now, ...(linked.id === user.id ? { name: user.name, avatar: user.avatar } : {}) } });
    return show(a);
  }
  const a = await prisma.kobaAccount.upsert({
    where: { id: user.id },
    create: { id: user.id, name: user.name, avatar: user.avatar, discordId: user.id, createdAt: now, lastLoginAt: now },
    update: { discordId: user.id, name: user.name, avatar: user.avatar, lastLoginAt: now },
  });
  return show(a);
}

/**
 * Does this Discord user already have KOBA data of their own (from signing in with Discord before, or from KOBA
 * features that use their Discord id)? Then it can't be added to another account: they'd lose that data.
 */
async function discordHasOwnData(discordId: string) {
  const [acct, profile, xbox, ident, clan, seller, wallet, dm] = await Promise.all([
    prisma.kobaAccount.findUnique({ where: { id: discordId }, select: { id: true } }),
    prisma.publicProfile.findFirst({ where: { kind: "player", ownerKey: discordId }, select: { id: true } }),
    prisma.xboxAccount.findUnique({ where: { userId: discordId }, select: { userId: true } }),
    prisma.gameIdentity.findFirst({ where: { userId: discordId }, select: { id: true } }),
    prisma.clanMember.findUnique({ where: { userId: discordId }, select: { userId: true } }),
    prisma.marketSeller.findUnique({ where: { id: discordId }, select: { id: true } }),
    prisma.kobaCoinWallet.findUnique({ where: { userId: discordId }, select: { userId: true } }),
    prisma.dmConversation.findFirst({ where: { OR: [{ userA: discordId }, { userB: discordId }] }, select: { id: true } }),
  ]);
  return !!(acct || profile || xbox || ident || clan || seller || wallet || dm);
}

/** Adds Discord to an account made with Xbox or email. */
export async function linkDiscord(accountId: string, user: DiscordUser) {
  const me = await prisma.kobaAccount.findUnique({ where: { id: accountId } });
  if (!me) throw new UserError("account", "Sign in again first.");
  if (me.discordId === user.id) return show(me);
  if (me.discordId) throw new UserError("discord_other", "Another Discord account is already linked. Unlink it first.");
  const other = await prisma.kobaAccount.findUnique({ where: { discordId: user.id }, select: { id: true } });
  if (other || (await discordHasOwnData(user.id))) {
    throw new UserError("discord_taken", "That Discord already has its own KOBA account. Sign out and sign in with Discord to use it, or add your email or Xbox to that account instead.");
  }
  return show(await prisma.kobaAccount.update({ where: { id: accountId }, data: { discordId: user.id, avatar: me.avatar ?? user.avatar } }));
}

/** Removes Discord from an account that can still sign in another way. Accounts made with Discord keep it. */
export async function unlinkDiscord(accountId: string) {
  const me = await prisma.kobaAccount.findUnique({ where: { id: accountId } });
  if (!me?.discordId) return;
  if (me.id === me.discordId) throw new UserError("discord_main", "This account was made with Discord, so Discord stays linked.");
  if (!(await canSignInWithout(me.id, "discord"))) throw new UserError("last_method", "Add an email or Xbox first, so you can still sign in.");
  await prisma.kobaAccount.update({ where: { id: accountId }, data: { discordId: null } });
}

async function canSignInWithout(accountId: string, method: "discord" | "email" | "xbox") {
  const [a, xbox] = await Promise.all([prisma.kobaAccount.findUnique({ where: { id: accountId } }), prisma.xboxAccount.findUnique({ where: { userId: accountId } })]);
  const left = [method !== "discord" && a?.discordId, method !== "email" && a?.email, method !== "xbox" && xbox].filter(Boolean);
  return left.length > 0;
}

// ─── Xbox ──────────────────────────────────────────────────────────────────────────────────────────────

/** Sign in with Xbox: the account that linked this Xbox (by XUID), or a new account. The caller saves the Xbox link. */
export async function signInWithXbox(profile: { xuid: string; gamertag: string }, now = new Date()): Promise<{ account: AccountView; isNew: boolean }> {
  const linked = await prisma.xboxAccount.findUnique({ where: { xuid: profile.xuid }, select: { userId: true } });
  if (linked) {
    const a = await prisma.kobaAccount.upsert({
      where: { id: linked.userId },
      create: { id: linked.userId, name: profile.gamertag, discordId: isSnowflake(linked.userId) ? linked.userId : null, createdAt: now, lastLoginAt: now },
      update: { lastLoginAt: now },
    });
    return { account: show(a), isNew: false };
  }
  const a = await prisma.kobaAccount.create({ data: { id: newId(), name: profile.gamertag.slice(0, 32), createdAt: now, lastLoginAt: now } });
  return { account: show(a), isNew: true };
}

// ─── Email codes ───────────────────────────────────────────────────────────────────────────────────────

const CODE_MINUTES = 10;
const CODES_PER_HOUR = 5;
const MAX_TRIES = 5;

export function cleanEmail(raw: unknown) {
  const email = String(raw ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new UserError("email", "That email address doesn't look right.");
  return email;
}

const hashCode = (email: string, code: string) => createHash("sha256").update(`${email}:${code}:${process.env.SESSION_SECRET ?? ""}`).digest("hex");

/** Emails a 6-digit sign-in code. Same answer whether or not the email has an account. */
export async function sendLoginCode(rawEmail: unknown, now = new Date(), send: typeof sendEmail = sendEmail) {
  const email = cleanEmail(rawEmail);
  const recent = await prisma.loginCode.count({ where: { email, createdAt: { gte: new Date(now.getTime() - 3600_000) } } });
  if (recent >= CODES_PER_HOUR) throw new UserError("slow_down", "We've sent a few codes already. Check your inbox (and spam), or try again in an hour.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.loginCode.create({ data: { email, hash: hashCode(email, code), expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000), createdAt: now } });
  await send({
    to: email,
    subject: `Your KOBA code: ${code}`,
    text: `Hi,\n\nYour KOBA sign-in code is ${code}. It works for ${CODE_MINUTES} minutes.\n\nIf you didn't ask for it, you can ignore this email. Nobody can sign in without the code.\n\nKOBA`,
  });
  return { email };
}

/** Checks a code. Returns the email once it's proven; the code can't be used again. */
export async function checkLoginCode(rawEmail: unknown, rawCode: unknown, now = new Date()): Promise<string> {
  const email = cleanEmail(rawEmail);
  const code = String(rawCode ?? "").replace(/\D/g, "");
  const row = await prisma.loginCode.findFirst({ where: { email, usedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
  const wrong = new UserError("code", "That code isn't right, or it ran out. Ask for a new one.");
  if (!row || row.attempts >= MAX_TRIES || code.length !== 6) {
    if (row) await prisma.loginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    throw wrong;
  }
  const ok = timingSafeEqual(Buffer.from(row.hash), Buffer.from(hashCode(email, code)));
  if (!ok) {
    await prisma.loginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    throw wrong;
  }
  await prisma.loginCode.update({ where: { id: row.id }, data: { usedAt: now } });
  return email;
}

/** Sign in with a proven email: its account, or a new one. */
export async function signInWithEmail(email: string, now = new Date()): Promise<{ account: AccountView; isNew: boolean }> {
  const found = await prisma.kobaAccount.findUnique({ where: { email } });
  if (found) return { account: show(await prisma.kobaAccount.update({ where: { id: found.id }, data: { lastLoginAt: now } })), isNew: false };
  const a = await prisma.kobaAccount.create({ data: { id: newId(), name: email.split("@")[0]!.slice(0, 32) || "Player", email, createdAt: now, lastLoginAt: now } });
  return { account: show(a), isNew: true };
}

/** Adds a proven email to the signed-in account. */
export async function addEmail(accountId: string, email: string, fallback?: DiscordUser) {
  const other = await prisma.kobaAccount.findUnique({ where: { email }, select: { id: true } });
  if (other && other.id !== accountId) throw new UserError("email_taken", "That email already signs in to another KOBA account.");
  await ensureAccount(accountId, fallback);
  await prisma.kobaAccount.update({ where: { id: accountId }, data: { email } });
}

export async function removeEmail(accountId: string) {
  if (!(await canSignInWithout(accountId, "email"))) throw new UserError("last_method", "Add Discord or Xbox first, so you can still sign in.");
  await prisma.kobaAccount.update({ where: { id: accountId }, data: { email: null } });
}

/** Sessions made before accounts existed belong to Discord users: give them their account row. */
export async function ensureAccount(accountId: string, fallback?: DiscordUser) {
  const a = await prisma.kobaAccount.findUnique({ where: { id: accountId } });
  if (a) return show(a);
  if (!isSnowflake(accountId)) throw new UserError("account", "Sign in again first.");
  return signInWithDiscord(fallback ?? { id: accountId, name: "Player", avatar: null });
}

export function renameAccount(accountId: string, raw: unknown) {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
  if (name.length < 2) throw new UserError("name", "Pick a name with at least 2 characters.");
  return prisma.kobaAccount.update({ where: { id: accountId }, data: { name } });
}
