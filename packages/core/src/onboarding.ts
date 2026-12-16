import { randomInt } from "node:crypto";
import sharp, { type OverlayOptions } from "sharp";
import type { OnboardingSettings } from "@prisma/client";
import { prisma } from "./db";
import { BRAND } from "./brand";

/**
 * Onboarding: welcome and leave messages, the welcome card picture, auto roles, captcha verify,
 * time roles, temp voice channels and invite tracking. The Discord side lives in the bot; this
 * file holds settings, text, pictures and the database work so the dashboard can share it.
 */

export type { OnboardingSettings };

export async function getOnboarding(guildId: string): Promise<OnboardingSettings> {
  const row = await prisma.onboardingSettings.findUnique({ where: { guildId } });
  if (row) return row;
  return prisma.onboardingSettings.create({ data: { guildId } });
}

export type OnboardingInput = Partial<Omit<OnboardingSettings, "guildId" | "updatedAt" | "timeRoles">> & { timeRoles?: TimeRole[] };

export async function saveOnboarding(guildId: string, data: OnboardingInput) {
  const clean = { ...data };
  if (clean.timeRoles !== undefined) clean.timeRoles = parseTimeRoles(clean.timeRoles);
  if (clean.autoRoleDelaySec !== undefined) clean.autoRoleDelaySec = clamp(clean.autoRoleDelaySec, 0, 3600);
  if (clean.verifyTimeoutMin !== undefined) clean.verifyTimeoutMin = clamp(clean.verifyTimeoutMin, 0, 10080);
  if (clean.tempLimit !== undefined) clean.tempLimit = clamp(clean.tempLimit, 0, 99);
  if (clean.cardPreset !== undefined && !CARD_PRESETS[clean.cardPreset]) clean.cardPreset = "ember";
  for (const k of ["welcomeMessage", "dmMessage", "leaveMessage", "cardGreeting", "tempName"] as const) {
    if (typeof clean[k] === "string") clean[k] = clean[k].slice(0, k === "cardGreeting" || k === "tempName" ? 60 : 1500);
  }
  const { timeRoles, ...rest } = clean;
  const data2 = { ...rest, ...(timeRoles ? { timeRoles: timeRoles as unknown as object[] } : {}) };
  return prisma.onboardingSettings.upsert({ where: { guildId }, create: { guildId, ...data2 }, update: data2 });
}

/** The "Where do you play?" answers. Steam is only a role; linking a gamertag is console only. */
export const PLATFORMS = [
  { id: "xbox", label: "Xbox", field: "xboxRoleId" },
  { id: "playstation", label: "PlayStation", field: "playstationRoleId" },
  { id: "steam", label: "Steam", field: "steamRoleId" },
] as const;
export type PlatformId = (typeof PLATFORMS)[number]["id"];

/** Each answer with its role, leaving out answers with no role set. */
export function platformRoles(s: Pick<OnboardingSettings, "xboxRoleId" | "playstationRoleId" | "steamRoleId">): { id: PlatformId; label: string; roleId: string }[] {
  return PLATFORMS.flatMap((p) => (s[p.field] ? [{ id: p.id, label: p.label, roleId: s[p.field]! }] : []));
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number.isFinite(n) ? n : lo)));

export interface TimeRole {
  roleId: string;
  minutes: number;
}

export function parseTimeRoles(raw: unknown): TimeRole[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is TimeRole => !!r && typeof r === "object" && typeof (r as TimeRole).roleId === "string" && /^\d{5,25}$/.test((r as TimeRole).roleId))
    .map((r) => ({ roleId: r.roleId, minutes: clamp(Number(r.minutes), 1, 525600) }))
    .slice(0, 10);
}

// ───────────── Text ─────────────

export interface WelcomeVars {
  userId: string;
  username: string;
  server: string;
  memberCount: number;
  inviterId?: string | null;
  inviteCount?: number;
}

/** Fills {user} {username} {server} {memberCount} {inviter} {inviteCount}. Unknown tokens stay as typed. */
export function fillWelcome(template: string, v: WelcomeVars): string {
  const map: Record<string, string> = {
    user: `<@${v.userId}>`,
    username: v.username,
    server: v.server,
    memberCount: v.memberCount.toLocaleString("en-US"),
    inviter: v.inviterId ? `<@${v.inviterId}>` : "someone",
    inviteCount: String(v.inviteCount ?? 0),
  };
  return template.replace(/\{(\w+)\}/g, (m, k: string) => map[k] ?? m);
}

// ───────────── Welcome card ─────────────

export const CARD_W = 1100;
export const CARD_H = 500;

export const CARD_PRESETS: Record<string, { name: string; from: string; to: string; accent: string }> = {
  ember: { name: "Ember", from: "#2a0000", to: "#0b0b0b", accent: "#f80801" },
  night: { name: "Night", from: "#141414", to: "#000000", accent: "#ffffff" },
  ocean: { name: "Ocean", from: "#03203a", to: "#050b14", accent: "#3aa0ff" },
  forest: { name: "Forest", from: "#0d2a12", to: "#060b07", accent: "#4ade80" },
  gold: { name: "Gold", from: "#2b1f00", to: "#0b0900", accent: "#f5b700" },
  neon: { name: "Neon", from: "#2a0636", to: "#08020c", accent: "#e14bff" },
};

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Shrinks the font until the text fits the width (rough average glyph width for sans-serif bold). */
export function fitFont(text: string, maxWidth: number, start: number, min = 28): number {
  let size = start;
  while (size > min && text.length * size * 0.66 > maxWidth) size -= 2;
  return size;
}

export interface CardInput {
  preset: string;
  greeting: string;
  username: string;
  memberCount: number;
  inviterName?: string | null;
  /** PNG/JPEG/WebP bytes of the member's avatar. */
  avatar?: Buffer | null;
  /** The server icon, drawn in the logo slot. */
  logo?: Buffer | null;
}

/** Draws the 1100x500 welcome card as a PNG. */
export async function renderWelcomeCard(c: CardInput): Promise<Buffer> {
  const p = CARD_PRESETS[c.preset] ?? CARD_PRESETS.ember!;
  const name = c.username.slice(0, 32);
  const nameSize = fitFont(name, 720, 72);
  const greeting = c.greeting.slice(0, 60).toUpperCase();
  const pill = `MEMBER #${c.memberCount.toLocaleString("en-US")}`;
  const pillW = pill.length * 15 + 48;
  const AV = 180;
  const avX = 90;
  const avY = (CARD_H - 40 - AV) / 2;
  const textX = avX + AV + 60;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient>
      <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#ffffff" fill-opacity="0.06"/></pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <rect width="100%" height="100%" fill="url(#dots)"/>
    <rect width="100%" height="100%" fill="#000" fill-opacity="0.35"/>
    <circle cx="${avX + AV / 2}" cy="${avY + AV / 2}" r="${AV / 2 + 8}" fill="none" stroke="${p.accent}" stroke-width="8"/>
    ${c.avatar ? "" : `<circle cx="${avX + AV / 2}" cy="${avY + AV / 2}" r="${AV / 2}" fill="#222"/>`}
    <text x="${textX}" y="${avY + 40}" font-family="DejaVu Sans, sans-serif" font-weight="700" font-size="24" letter-spacing="4" fill="${p.accent}">${esc(greeting)}</text>
    <text x="${textX}" y="${avY + 40 + nameSize + 14}" font-family="DejaVu Sans, sans-serif" font-weight="800" font-size="${nameSize}" fill="#fff">${esc(name)}</text>
    <rect x="${textX}" y="${avY + 130}" width="${pillW}" height="44" rx="22" fill="${p.accent}" fill-opacity="0.18" stroke="${p.accent}" stroke-width="2"/>
    <text x="${textX + pillW / 2}" y="${avY + 160}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="700" font-size="20" fill="#fff">${esc(pill)}</text>
    ${c.inviterName ? `<text x="${textX}" y="${avY + 214}" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#d4d4d4">Invited by ${esc(c.inviterName.slice(0, 32))}</text>` : ""}
    <rect y="${CARD_H - 40}" width="100%" height="40" fill="#000" fill-opacity="0.7"/>
    <text x="24" y="${CARD_H - 13}" font-family="DejaVu Sans, sans-serif" font-weight="700" font-size="16" fill="#fff">Powered by KOBAbot</text>
    <text x="${CARD_W - 24}" y="${CARD_H - 13}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="16" fill="#a3a3a3">${esc(BRAND.footer)}</text>
  </svg>`;
  const layers: OverlayOptions[] = [];
  if (c.avatar) {
    const mask = Buffer.from(`<svg width="${AV}" height="${AV}"><circle cx="${AV / 2}" cy="${AV / 2}" r="${AV / 2}" fill="#fff"/></svg>`);
    const round = await sharp(c.avatar).resize(AV, AV, { fit: "cover" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    layers.push({ input: round, left: avX, top: Math.round(avY) });
  }
  if (c.logo) {
    const L = 120;
    const mask = Buffer.from(`<svg width="${L}" height="${L}"><rect width="${L}" height="${L}" rx="24" fill="#fff"/></svg>`);
    const logo = await sharp(c.logo).resize(L, L, { fit: "cover" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    layers.push({ input: logo, left: CARD_W - L - 30, top: 30 });
  }
  return sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
}

// ───────────── Captcha ─────────────

/** No 0/O, 1/I/L: easy to read on a phone. */
const CAPTCHA_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newCaptchaCode(len = 5): string {
  let s = "";
  for (let n = 0; n < len; n++) s += CAPTCHA_CHARS[randomInt(CAPTCHA_CHARS.length)];
  return s;
}

export async function renderCaptcha(code: string): Promise<Buffer> {
  const W = 360;
  const H = 120;
  const noise = Array.from({ length: 8 }, () => `<line x1="${randomInt(W)}" y1="${randomInt(H)}" x2="${randomInt(W)}" y2="${randomInt(H)}" stroke="#f80801" stroke-opacity="0.5" stroke-width="${2 + randomInt(3)}"/>`).join("");
  const letters = [...code]
    .map((ch, n) => {
      const x = 40 + n * 62;
      const y = 78 + randomInt(16) - 8;
      const rot = randomInt(40) - 20;
      return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x + 18} ${y - 20})" font-family="DejaVu Sans, sans-serif" font-weight="800" font-size="56" fill="#fff">${ch}</text>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#111"/>${noise}${letters}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Starts a captcha for a member, or swaps in a new code (wrong tries so far are kept). */
export async function startChallenge(guildId: string, memberId: string): Promise<string> {
  const code = newCaptchaCode();
  await prisma.verifyChallenge.upsert({ where: { guildId_memberId: { guildId, memberId } }, create: { guildId, memberId, code }, update: { code, createdAt: new Date() } });
  return code;
}

export type ChallengeResult = { ok: true } | { ok: false; triesLeft: number; reason: "wrong" | "none" };

/** Checks an answer. Three wrong answers end the challenge (triesLeft 0). */
export async function answerChallenge(guildId: string, memberId: string, answer: string): Promise<ChallengeResult> {
  const c = await prisma.verifyChallenge.findUnique({ where: { guildId_memberId: { guildId, memberId } } });
  if (!c) return { ok: false, triesLeft: 0, reason: "none" };
  if (answer.trim().toUpperCase() === c.code) {
    await prisma.verifyChallenge.delete({ where: { guildId_memberId: { guildId, memberId } } });
    return { ok: true };
  }
  const tries = c.tries + 1;
  if (tries >= 3) {
    await prisma.verifyChallenge.delete({ where: { guildId_memberId: { guildId, memberId } } });
    return { ok: false, triesLeft: 0, reason: "wrong" };
  }
  await prisma.verifyChallenge.update({ where: { guildId_memberId: { guildId, memberId } }, data: { tries } });
  return { ok: false, triesLeft: 3 - tries, reason: "wrong" };
}

// ───────────── Invites ─────────────

/** Which invite was used: the one whose use count went up. Null when none or more than one did. */
export function usedInvite(before: Map<string, { uses: number; inviterId: string | null }>, after: Map<string, { uses: number; inviterId: string | null }>) {
  const bumped: { code: string; inviterId: string | null }[] = [];
  for (const [code, a] of after) {
    const b = before.get(code)?.uses ?? 0;
    if (a.uses > b) bumped.push({ code, inviterId: a.inviterId });
  }
  // A one-use invite disappears when used.
  if (bumped.length === 0) {
    const gone = [...before].filter(([code]) => !after.has(code));
    if (gone.length === 1) return { code: gone[0]![0], inviterId: gone[0]![1].inviterId };
  }
  return bumped.length === 1 ? bumped[0]! : null;
}

export async function recordInviteJoin(guildId: string, memberId: string, inviterId: string | null, code: string | null) {
  return prisma.inviteJoin.create({ data: { guildId, memberId, inviterId: inviterId === memberId ? null : inviterId, code } });
}

export async function recordInviteLeave(guildId: string, memberId: string) {
  await prisma.inviteJoin.updateMany({ where: { guildId, memberId, leftAt: null }, data: { leftAt: new Date() } });
}

/** Members this person brought in who are still here. */
export async function inviteCount(guildId: string, inviterId: string): Promise<number> {
  return prisma.inviteJoin.count({ where: { guildId, inviterId, leftAt: null } });
}

export async function inviteStats(guildId: string, userId: string) {
  const [active, left, mine, top] = await Promise.all([
    prisma.inviteJoin.count({ where: { guildId, inviterId: userId, leftAt: null } }),
    prisma.inviteJoin.count({ where: { guildId, inviterId: userId, leftAt: { not: null } } }),
    prisma.inviteJoin.findFirst({ where: { guildId, memberId: userId }, orderBy: { joinedAt: "desc" } }),
    prisma.inviteJoin.groupBy({ by: ["inviterId"], where: { guildId, leftAt: null, inviterId: { not: null } }, _count: { _all: true }, orderBy: { _count: { inviterId: "desc" } }, take: 10 }),
  ]);
  return { active, left, invitedBy: mine?.inviterId ?? null, top: top.map((t) => ({ inviterId: t.inviterId!, count: t._count._all })) };
}

/** Join and leave counts per day for the last `days` days (oldest first). */
export async function joinLeaveDays(guildId: string, days = 14) {
  const since = new Date(Date.now() - days * 86400_000);
  const rows = await prisma.inviteJoin.findMany({ where: { guildId, OR: [{ joinedAt: { gte: since } }, { leftAt: { gte: since } }] }, select: { joinedAt: true, leftAt: true } });
  const out = Array.from({ length: days }, (_, n) => ({ day: new Date(since.getTime() + (n + 1) * 86400_000).toISOString().slice(0, 10), joins: 0, leaves: 0 }));
  const idx = (d: Date) => out.findIndex((o) => o.day === d.toISOString().slice(0, 10));
  for (const r of rows) {
    const j = idx(r.joinedAt);
    if (j >= 0) out[j]!.joins++;
    if (r.leftAt) {
      const l = idx(r.leftAt);
      if (l >= 0) out[l]!.leaves++;
    }
  }
  return out;
}
