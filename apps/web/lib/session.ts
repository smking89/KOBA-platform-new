import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@kobabot/core";
import { getBotGuildIds } from "./discord";
import { cookieDomain } from "./cookie-domain";

export interface Session {
  /** KOBA account id (accounts.ts). The Discord user id for accounts made with Discord. */
  userId: string;
  username: string;
  avatar: string | null;
  /** The linked Discord user, or null for an account signed in without Discord. Missing on older cookies. */
  discordId?: string | null;
  /** How this session signed in. */
  via?: "discord" | "xbox" | "email";
  /** Discord guilds where this user is owner or has Manage Server (only known after a Discord sign-in). */
  guildIds: string[];
}

/** The Discord user behind a session, for Discord-server pages. Older cookies only came from Discord sign-in. */
export function sessionDiscordId(s: Session): string | null {
  if (s.discordId !== undefined) return s.discordId;
  return /^\d{15,22}$/.test(s.userId) ? s.userId : null;
}

/** Pages about one Discord server need the player's Discord: send accounts without it to add it. */
export async function requireDiscordSession(next: string): Promise<Session & { discordId: string }> {
  const s = await requireSession(next);
  const discordId = sessionDiscordId(s);
  if (!discordId) redirect(`/me/profile?${new URLSearchParams({ need: "discord" })}#sign-in`);
  return { ...s, discordId };
}

const COOKIE = "kobabot_session";
// One day: Discord server permissions are read at sign-in, so a removed admin loses access within a day.
const MAX_AGE = 60 * 60 * 24;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(s);
}

export async function createSession(session: Session) {
  const jwt = await new SignJWT({ ...session })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
    ...(cookieDomain() ? { domain: cookieDomain() } : {}),
  });
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as Session;
  } catch {
    return null;
  }
}

export async function clearSession() {
  const jar = await cookies();
  const domain = cookieDomain();
  jar.delete({ name: COOKIE, path: "/", ...(domain ? { domain } : {}) });
}

export async function requireSession(next?: string): Promise<Session> {
  const s = await getSession();
  if (!s) redirect(next ? `/login?${new URLSearchParams({ next })}` : "/login");
  return s;
}

/** The user must manage this guild in Discord, and KOBAbot must be installed there. */
export async function requireGuild(guildId: string) {
  const session = await requireSession();
  if (!session.guildIds.includes(guildId)) redirect("/dashboard");
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) redirect("/dashboard");
  const botIn = await getBotGuildIds();
  if (botIn && !botIn.has(guildId)) redirect("/dashboard");
  // Inside a Discord server's dashboard the user acts as their Discord user (audit log, staff, links are Discord ids),
  // even when their KOBA account was first made with Xbox or email.
  return { session: { ...session, userId: sessionDiscordId(session) ?? session.userId }, guild };
}

/**
 * Discord servers this user owns or has Manage Server in (from their Discord sign-in) where KOBAbot is installed now.
 * Only people with that permission can add a bot, so this is how KOBA knows a game server is theirs.
 */
export async function managedBotGuildIds(session: Session): Promise<string[]> {
  if (!session.guildIds.length) return [];
  const botIn = await getBotGuildIds();
  return botIn ? session.guildIds.filter((id) => botIn.has(id)) : session.guildIds;
}
