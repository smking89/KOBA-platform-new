/**
 * Central gaming identity (koba, 2026-12-17). One KOBA account holds at most one Xbox gamertag and one PlayStation
 * name. The player proves it once, on any KOBA platform (site, KOBA app, Rivals, KOBAbot), and every platform reads
 * the same row (GameIdentity).
 *
 * Two ways to prove it:
 *  - Xbox: sign in with Microsoft (xbox.ts). Strongest, because Xbox Live itself says who they are.
 *  - Xbox or PlayStation: KOBA's random in-game challenge, below.
 *
 * The challenge. RCE's console does NOT print gestures such as wave (rce.js 4.6 has no emote event), so KOBA can't
 * honestly check one. It does print every Quick Chat message with the sender's name:
 *   [CHAT LOCAL] Bob : d11_quick_chat_responses_slot_5
 * So KOBA picks 3 random Quick Chat messages (from 3 different wheel groups) and the player sends them in that order,
 * on the server they chose, within 10 minutes. A wrong Quick Chat in between starts the sequence again. KOBA picks the
 * steps; the player can't choose them, and a stranger with that name won't send that exact sequence by chance.
 *
 * Platform check: when a player spawns, the console prints "Name [SCARLETT] has entered the game" for Xbox and no
 * tag for PlayStation (rce.js reads it the same way). If KOBA saw that line for the name, it must match the platform
 * the player chose. Both line shapes come from rce.js and still need checking on koba's beta server.
 */
import { randomInt } from "node:crypto";
import { accountIdOfDiscord, discordIdOfAccount } from "./accounts";
import { prisma } from "./db";
import { EMOTES, emoteLabel, type QuickChat } from "./emotes";
import { UserError } from "./errors";

export type Platform = "xbox" | "psn";
export const GAME_PLATFORMS: { id: Platform; label: string; nameLabel: string }[] = [
  { id: "xbox", label: "Xbox", nameLabel: "Gamertag" },
  { id: "psn", label: "PlayStation", nameLabel: "PSN name" },
];
export const isPlatform = (v: unknown): v is Platform => v === "xbox" || v === "psn";
export const platformLabel = (p: string) => (p === "psn" ? "PlayStation" : "Xbox");

export const CHALLENGE_STEPS = 3;
export const CHALLENGE_MINUTES = 10;
/** New challenges a player can start per hour. */
export const CHALLENGES_PER_HOUR = 5;
/** A server counts as connected when KOBA read its console this recently. */
const LIVE_MS = 30 * 60_000;

/** Xbox: letters, numbers, spaces and the new #1234 suffix. PSN: 3–16, starts with a letter, letters/numbers/-/_. */
export function cleanGameName(platform: Platform, raw: unknown): string {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (platform === "psn") {
    if (!/^[A-Za-z][A-Za-z0-9_-]{2,15}$/.test(name)) throw new UserError("bad_name", "That doesn't look like a PSN name. It's 3 to 16 letters, numbers, - or _, starting with a letter.");
  } else if (!/^[\p{L}\p{N}][\p{L}\p{N} _.\-]{0,15}(#\d{1,4})?$/u.test(name)) {
    throw new UserError("bad_name", "That doesn't look like an Xbox gamertag. Use letters, numbers and spaces (and the #1234 ending if yours has one).");
  }
  return name;
}

const key = (name: string) => name.trim().toLowerCase();

// ─── Reading the central identity ──────────────────────────────────────────────────────────────────────

export interface IdentityView {
  platform: Platform;
  name: string;
  method: "microsoft" | "ingame";
  verifiedAt: Date;
}

export async function identitiesOf(userId: string): Promise<IdentityView[]> {
  const rows = await prisma.gameIdentity.findMany({ where: { userId }, orderBy: { verifiedAt: "desc" } });
  return rows.map((r) => ({ platform: r.platform as Platform, name: r.name, method: r.method as IdentityView["method"], verifiedAt: r.verifiedAt }));
}

/** The name KOBA uses for this player everywhere: the most recently verified one. */
export async function primaryIdentity(userId: string) {
  return prisma.gameIdentity.findFirst({ where: { userId }, orderBy: { verifiedAt: "desc" }, select: { platform: true, name: true } });
}

/** The KOBA account that verified this name on any platform, if one did. */
export async function identityOwnerOf(name: string): Promise<string | null> {
  const row = await prisma.gameIdentity.findFirst({ where: { nameKey: key(name) }, orderBy: { verifiedAt: "desc" }, select: { userId: true } });
  return row?.userId ?? null;
}

/** Servers a player can verify on: connected now. Names only, never addresses. */
export async function verificationServers() {
  const rows = await prisma.gameServer.findMany({
    where: { enabled: true, lastSyncAt: { gte: new Date(Date.now() - LIVE_MS) } },
    select: { id: true, name: true, guild: { select: { name: true } } },
    orderBy: { name: "asc" },
    take: 200,
  });
  return rows.map((r) => ({ id: r.id, name: r.name, community: r.guild.name }));
}

// ─── Saving ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Saves a proven name on the player's central account. Anyone else who typed it on a server loses that link, and
 * this player's existing server links move to it. Microsoft sign-in beats an in-game claim by someone else.
 */
export async function saveIdentity(userId: string, platform: Platform, name: string, method: "microsoft" | "ingame", now = new Date()) {
  const nameKey = key(name);
  const other = await prisma.gameIdentity.findUnique({ where: { platform_nameKey: { platform, nameKey } } });
  if (other && other.userId !== userId) {
    if (method === "ingame" || other.method === "microsoft") throw new UserError("identity_taken", "That name is already verified on another KOBA account. Contact support if it's yours.");
  }
  const discordId = await discordIdOfAccount(userId);
  await prisma.$transaction([
    prisma.gameIdentity.deleteMany({ where: { platform, nameKey, NOT: { userId } } }),
    prisma.gameIdentity.upsert({
      where: { userId_platform: { userId, platform } },
      create: { userId, platform, name, nameKey, method, verifiedAt: now },
      update: { name, nameKey, method, verifiedAt: now },
    }),
    // Server links are per Discord user: the account's linked Discord (none for an account without Discord).
    prisma.playerLink.deleteMany({ where: { gamertag: { equals: name, mode: "insensitive" }, ...(discordId ? { NOT: { discordId } } : {}) } }),
    ...(discordId ? [prisma.playerLink.updateMany({ where: { discordId }, data: { gamertag: name, linkedAt: now } })] : []),
  ]);
  return { platform, name };
}

export async function unlinkIdentity(userId: string, platform: Platform) {
  await prisma.gameIdentity.deleteMany({ where: { userId, platform } });
  if (platform === "xbox") await prisma.xboxAccount.deleteMany({ where: { userId } });
}

/** Xbox accounts linked before the central table existed get their GameIdentity row. Safe to run every start. */
export async function backfillXboxIdentities() {
  const rows = await prisma.xboxAccount.findMany({ where: {}, select: { userId: true, gamertag: true, checkedAt: true } });
  let n = 0;
  for (const r of rows) {
    const has = await prisma.gameIdentity.findUnique({ where: { userId_platform: { userId: r.userId, platform: "xbox" } } });
    if (has) continue;
    await saveIdentity(r.userId, "xbox", r.gamertag, "microsoft", r.checkedAt).then(
      () => n++,
      (e) => console.warn("[identity] backfill", r.userId, e instanceof Error ? e.message : e),
    );
  }
  return n;
}

/**
 * Links a member's verified name in one Discord server, so no /link is needed there. Returns the name, or null when
 * they have no verified identity or already have a link here.
 */
export async function autoLinkGuild(guildId: string, discordId: string): Promise<string | null> {
  const id = await primaryIdentity(await accountIdOfDiscord(discordId));
  if (!id) return null;
  const mine = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (mine && key(mine.gamertag) === key(id.name)) return null;
  await prisma.$transaction([
    prisma.playerLink.deleteMany({ where: { guildId, gamertag: { equals: id.name, mode: "insensitive" }, NOT: { discordId } } }),
    prisma.playerLink.upsert({
      where: { guildId_discordId: { guildId, discordId } },
      create: { guildId, discordId, gamertag: id.name },
      update: { gamertag: id.name, linkedAt: new Date() },
    }),
  ]);
  return id.name;
}

/** Identities verified since a moment (the bot links them in every Discord server they're in). */
export async function identitiesVerifiedSince(since: Date) {
  const rows = await prisma.gameIdentity.findMany({ where: { verifiedAt: { gt: since } }, select: { userId: true, name: true, verifiedAt: true }, orderBy: { verifiedAt: "asc" }, take: 500 });
  return Promise.all(rows.map(async (r) => ({ ...r, discordId: await discordIdOfAccount(r.userId) })));
}

// ─── The in-game challenge ─────────────────────────────────────────────────────────────────────────────

/** 3 random Quick Chat messages, each from a different wheel group, in a random order. */
export function pickChallengeSteps(n = CHALLENGE_STEPS, rand: (max: number) => number = randomInt): string[] {
  const groups = [...new Set(EMOTES.map((e) => e.group))];
  for (let i = groups.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [groups[i], groups[j]] = [groups[j]!, groups[i]!];
  }
  return groups.slice(0, n).map((g) => {
    const list = EMOTES.filter((e) => e.group === g);
    return list[rand(list.length)]!.id;
  });
}

export interface IdentityChallengeView {
  id: string;
  platform: Platform;
  name: string;
  server: string;
  status: "pending" | "verified" | "expired" | "cancelled" | "failed";
  reason: string | null;
  steps: { id: string; label: string; group: string; done: boolean }[];
  progress: number;
  expiresAt: Date;
  createdAt: Date;
}

const GROUP_OF = new Map(EMOTES.map((e) => [e.id, e.group]));

function view(c: { id: string; platform: string; name: string; status: string; reason: string | null; steps: unknown; progress: number; expiresAt: Date; createdAt: Date }, server: string, now = new Date()): IdentityChallengeView {
  const steps = (Array.isArray(c.steps) ? c.steps : []) as string[];
  const status = (c.status === "pending" && c.expiresAt <= now ? "expired" : c.status) as IdentityChallengeView["status"];
  return {
    id: c.id,
    platform: c.platform as Platform,
    name: c.name,
    server,
    status,
    reason: status === "expired" && !c.reason ? "Time ran out. Start a new challenge." : c.reason,
    steps: steps.map((s, i) => ({ id: s, label: emoteLabel(s), group: GROUP_OF.get(s) ?? "", done: i < c.progress })),
    progress: c.progress,
    expiresAt: c.expiresAt,
    createdAt: c.createdAt,
  };
}

async function serverName(serverId: string) {
  return (await prisma.gameServer.findUnique({ where: { id: serverId }, select: { name: true } }))?.name ?? "Server";
}

/** Starts a challenge. Any pending one of the player's is cancelled first. */
export async function startIdentityChallenge(userId: string, input: { platform: unknown; name: unknown; serverId: unknown; source?: string }, now = new Date()): Promise<IdentityChallengeView> {
  if (!isPlatform(input.platform)) throw new UserError("platform", "Choose Xbox or PlayStation.");
  const platform = input.platform;
  const name = cleanGameName(platform, input.name);
  const nameKey = key(name);

  if (platform === "xbox" && (await prisma.xboxAccount.findUnique({ where: { userId } }))) {
    throw new UserError("xbox_linked", "Your Xbox is already linked with Microsoft sign-in. Unlink it first to verify a different gamertag.");
  }
  const mine = await prisma.gameIdentity.findUnique({ where: { userId_platform: { userId, platform } } });
  if (mine && mine.nameKey === nameKey) throw new UserError("already", `${name} is already verified on your KOBA account.`);
  const owner = await prisma.gameIdentity.findUnique({ where: { platform_nameKey: { platform, nameKey } } });
  if (owner && owner.userId !== userId) throw new UserError("identity_taken", "That name is already verified on another KOBA account. Contact support if it's yours.");

  const server = await prisma.gameServer.findFirst({
    where: { id: String(input.serverId ?? ""), enabled: true, lastSyncAt: { gte: new Date(now.getTime() - LIVE_MS) } },
    select: { id: true, name: true },
  });
  if (!server) throw new UserError("server", "Pick a server that's online with KOBA right now.");

  const recent = await prisma.identityChallenge.count({ where: { userId, createdAt: { gte: new Date(now.getTime() - 3600_000) } } });
  if (recent >= CHALLENGES_PER_HOUR) throw new UserError("slow_down", "That's a lot of tries. Wait a little and start again.");

  await prisma.identityChallenge.updateMany({ where: { userId, status: "pending" }, data: { status: "cancelled", doneAt: now } });
  const c = await prisma.identityChallenge.create({
    data: {
      userId,
      platform,
      name,
      nameKey,
      serverId: server.id,
      steps: pickChallengeSteps(),
      source: ["web", "app", "rivals", "discord"].includes(String(input.source)) ? String(input.source) : "web",
      expiresAt: new Date(now.getTime() + CHALLENGE_MINUTES * 60_000),
      createdAt: now,
    },
  });
  return view(c, server.name, now);
}

/** The player's newest challenge (any status), for the status card. */
export async function currentIdentityChallenge(userId: string, now = new Date()): Promise<IdentityChallengeView | null> {
  const c = await prisma.identityChallenge.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });
  return c ? view(c, await serverName(c.serverId), now) : null;
}

export async function cancelIdentityChallenge(userId: string, now = new Date()) {
  await prisma.identityChallenge.updateMany({ where: { userId, status: "pending" }, data: { status: "cancelled", doneAt: now } });
}

/** Verification history for the account page (newest first). */
export async function challengeHistory(userId: string, take = 10) {
  const rows = await prisma.identityChallenge.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take, select: { platform: true, name: true, status: true, source: true, createdAt: true, doneAt: true, expiresAt: true } });
  const now = new Date();
  return rows.map((r) => ({ ...r, status: r.status === "pending" && r.expiresAt <= now ? "expired" : r.status }));
}

/** Pure step logic: the right next message moves on; the first step restarts; anything else resets. */
export function advanceChallenge(steps: string[], progress: number, emote: string) {
  if (steps[progress] === emote) return progress + 1;
  if (steps[0] === emote) return 1;
  return 0;
}

export type IdentityChallengeResult = { kind: "none" } | { kind: "progress"; userId: string; done: number } | { kind: "verified"; userId: string; discordId: string | null; name: string; platform: Platform } | { kind: "failed"; userId: string; reason: string };

/**
 * Called for every Quick Chat line the bot reads. `seenPlatform` is the platform KOBA saw this name spawn on (from the
 * [SCARLETT] tag), when it saw one. Never takes the message away from other features.
 */
export async function identityOnChat(serverId: string, chat: QuickChat, seenPlatform?: Platform | null, now = new Date()): Promise<IdentityChallengeResult> {
  const c = await prisma.identityChallenge.findFirst({
    where: { serverId, nameKey: key(chat.player), status: "pending", expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  if (!c) return { kind: "none" };
  const steps = (c.steps as string[]) ?? [];
  const progress = advanceChallenge(steps, c.progress, chat.emote);

  if (progress >= steps.length) {
    if (seenPlatform && seenPlatform !== c.platform) {
      const reason = `KOBA saw ${c.name} playing on ${platformLabel(seenPlatform)}, not ${platformLabel(c.platform)}. Pick the right platform and try again.`;
      await prisma.identityChallenge.update({ where: { id: c.id }, data: { status: "failed", reason, progress, doneAt: now } });
      return { kind: "failed", userId: c.userId, reason };
    }
    try {
      await saveIdentity(c.userId, c.platform as Platform, chat.player.trim() || c.name, "ingame", now);
    } catch (e) {
      const reason = e instanceof UserError ? e.message : "Something went wrong saving it. Please try again.";
      await prisma.identityChallenge.update({ where: { id: c.id }, data: { status: "failed", reason, progress, doneAt: now } });
      return { kind: "failed", userId: c.userId, reason };
    }
    await prisma.identityChallenge.update({ where: { id: c.id }, data: { status: "verified", progress, doneAt: now } });
    return { kind: "verified", userId: c.userId, discordId: await discordIdOfAccount(c.userId), name: chat.player.trim() || c.name, platform: c.platform as Platform };
  }
  if (progress !== c.progress) await prisma.identityChallenge.update({ where: { id: c.id }, data: { progress } });
  return { kind: "progress", userId: c.userId, done: progress };
}

/** "Bob [SCARLETT] has entered the game" → Xbox; without the tag → PlayStation. */
export function parseSpawnPlatform(raw: string): { player: string; platform: Platform } | null {
  const line = raw.replaceAll("\u0000", "").trim();
  if (line.length > 200 || !line.endsWith("has entered the game")) return null;
  const m = /^(.+?)\s*(\[[^\]]+\])?\s+has entered the game$/.exec(line);
  if (!m) return null;
  return { player: m[1]!.trim(), platform: m[2] === "[SCARLETT]" ? "xbox" : "psn" };
}
