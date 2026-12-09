import { prisma } from "./db";
import { UserError } from "./errors";

/** Giveaways, polls and self-assign role menus. The bot posts and updates the messages. */

const snowflake = (v: string | null | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);
const oneLine = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

// ── Giveaways ──

export const GIVEAWAY_LIMITS = { prize: 100, details: 500, maxWinners: 20, minMinutes: 1, maxDays: 30 } as const;

/** "30m", "2h", "1d 12h", or a bare number of minutes. */
export function parseDuration(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s) * 60_000;
  let ms = 0;
  let matched = false;
  for (const m of s.matchAll(/(\d+)\s*(d|h|m)/g)) {
    matched = true;
    ms += Number(m[1]) * (m[2] === "d" ? 86_400_000 : m[2] === "h" ? 3_600_000 : 60_000);
  }
  return matched && ms > 0 ? ms : null;
}

export function checkGiveaway(input: { prize: string; details?: string; winnerCount: number; durationMs: number; requiredRoleId?: string | null }) {
  const prize = oneLine(input.prize, GIVEAWAY_LIMITS.prize);
  if (prize.length < 2) throw new UserError("prize", "Say what the prize is.");
  const winnerCount = Math.round(input.winnerCount);
  if (!(winnerCount >= 1 && winnerCount <= GIVEAWAY_LIMITS.maxWinners)) throw new UserError("winners", `Winners must be 1 to ${GIVEAWAY_LIMITS.maxWinners}.`);
  if (!(input.durationMs >= GIVEAWAY_LIMITS.minMinutes * 60_000 && input.durationMs <= GIVEAWAY_LIMITS.maxDays * 86_400_000)) throw new UserError("duration", "A giveaway runs from 1 minute to 30 days, like 30m, 2h or 3d.");
  return { prize, details: (input.details ?? "").trim().slice(0, GIVEAWAY_LIMITS.details), winnerCount, durationMs: input.durationMs, requiredRoleId: snowflake(input.requiredRoleId) };
}

export async function createGiveaway(guildId: string, hostId: string, channelId: string, input: Parameters<typeof checkGiveaway>[0], now = new Date()) {
  const g = checkGiveaway(input);
  if (!snowflake(channelId)) throw new UserError("channel", "Pick a channel.");
  return prisma.giveaway.create({
    data: { guildId, hostId, channelId, prize: g.prize, details: g.details, winnerCount: g.winnerCount, requiredRoleId: g.requiredRoleId, endsAt: new Date(now.getTime() + g.durationMs), createdAt: now },
  });
}

/** Adds or removes an entry. Returns whether the member is now entered. */
export async function toggleGiveawayEntry(guildId: string, giveawayId: string, userId: string, memberRoleIds: readonly string[]) {
  const g = await prisma.giveaway.findFirst({ where: { id: giveawayId, guildId } });
  if (!g || g.status !== "open" || g.endsAt <= new Date()) throw new UserError("ended", "This giveaway has ended.");
  if (g.entries.includes(userId)) {
    const updated = await prisma.giveaway.update({ where: { id: g.id }, data: { entries: g.entries.filter((e) => e !== userId) } });
    return { entered: false, giveaway: updated };
  }
  if (g.requiredRoleId && !memberRoleIds.includes(g.requiredRoleId)) throw new UserError("role", `You need the <@&${g.requiredRoleId}> role to enter.`);
  const updated = await prisma.giveaway.update({ where: { id: g.id }, data: { entries: { push: userId } } });
  return { entered: true, giveaway: updated };
}

/** Picks `n` different entries at random. */
export function drawWinners(entries: readonly string[], n: number, exclude: readonly string[] = [], random = Math.random): string[] {
  const pool = [...new Set(entries)].filter((e) => !exclude.includes(e));
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
  return out;
}

export async function endGiveaway(guildId: string, giveawayId: string) {
  const g = await prisma.giveaway.findFirst({ where: { id: giveawayId, guildId } });
  if (!g || g.status !== "open") throw new UserError("ended", "This giveaway has already ended.");
  const winnerIds = drawWinners(g.entries, g.winnerCount);
  const res = await prisma.giveaway.updateMany({ where: { id: g.id, status: "open" }, data: { status: "ended", winnerIds, endsAt: g.endsAt > new Date() ? new Date() : g.endsAt } });
  if (!res.count) throw new UserError("ended", "This giveaway has already ended.");
  return prisma.giveaway.findUniqueOrThrow({ where: { id: g.id } });
}

/** Draws one new winner who hasn't won this giveaway yet. */
export async function rerollGiveaway(guildId: string, giveawayId: string) {
  const g = await prisma.giveaway.findFirst({ where: { id: giveawayId, guildId } });
  if (!g || g.status !== "ended") throw new UserError("not_ended", "End the giveaway before rerolling.");
  const [pick] = drawWinners(g.entries, 1, g.winnerIds);
  if (!pick) throw new UserError("no_entries", "Everyone who entered has already won.");
  return { giveaway: await prisma.giveaway.update({ where: { id: g.id }, data: { winnerIds: { push: pick } } }), winnerId: pick };
}

export async function cancelGiveaway(guildId: string, giveawayId: string) {
  await prisma.giveaway.updateMany({ where: { id: giveawayId, guildId, status: "open" }, data: { status: "cancelled", endsAt: new Date() } });
  return prisma.giveaway.findFirst({ where: { id: giveawayId, guildId } });
}

export function dueGiveaways(now = new Date()) {
  return prisma.giveaway.findMany({ where: { status: "open", endsAt: { lte: now }, messageId: { not: null } }, take: 50 });
}

// ── Polls ──

export const POLL_LIMITS = { question: 200, choice: 80, maxChoices: 10 } as const;

export function checkPoll(input: { question: string; choices: string[]; durationMs?: number | null }) {
  const question = oneLine(input.question, POLL_LIMITS.question);
  if (question.length < 3) throw new UserError("question", "Write the question.");
  const choices = [...new Set(input.choices.map((c) => oneLine(c, POLL_LIMITS.choice)).filter(Boolean))];
  if (choices.length < 2) throw new UserError("choices", "A poll needs at least 2 different choices.");
  if (choices.length > POLL_LIMITS.maxChoices) throw new UserError("choices", `A poll can have up to ${POLL_LIMITS.maxChoices} choices.`);
  const d = input.durationMs ?? null;
  if (d !== null && !(d >= 60_000 && d <= 30 * 86_400_000)) throw new UserError("duration", "A poll runs from 1 minute to 30 days, or leave it open.");
  return { question, choices, durationMs: d };
}

/** "Red | Blue | Green", or one per line. */
export const splitChoices = (raw: string) => raw.split(/\||\n/);

export async function createPoll(guildId: string, createdBy: string, channelId: string, input: Parameters<typeof checkPoll>[0], now = new Date()) {
  const p = checkPoll(input);
  if (!snowflake(channelId)) throw new UserError("channel", "Pick a channel.");
  return prisma.poll.create({ data: { guildId, createdBy, channelId, question: p.question, choices: p.choices, endsAt: p.durationMs ? new Date(now.getTime() + p.durationMs) : null, createdAt: now } });
}

export async function votePoll(guildId: string, pollId: string, userId: string, choice: number) {
  const p = await prisma.poll.findFirst({ where: { id: pollId, guildId } });
  if (!p || p.status !== "open" || (p.endsAt && p.endsAt <= new Date())) throw new UserError("ended", "This poll has ended.");
  if (!(choice >= 0 && choice < p.choices.length)) throw new UserError("choice", "That choice isn't on this poll.");
  await prisma.pollVote.upsert({ where: { pollId_userId: { pollId, userId } }, create: { pollId, userId, choice }, update: { choice } });
  return p;
}

/** Votes per choice, in choice order. */
export async function pollTally(pollId: string, choiceCount: number) {
  const rows = await prisma.pollVote.groupBy({ by: ["choice"], where: { pollId }, _count: { _all: true } });
  const counts = Array.from({ length: choiceCount }, () => 0);
  for (const r of rows) if (r.choice < choiceCount) counts[r.choice] = r._count._all;
  return counts;
}

export async function endPoll(guildId: string, pollId: string) {
  await prisma.poll.updateMany({ where: { id: pollId, guildId, status: "open" }, data: { status: "ended", endsAt: new Date() } });
  const p = await prisma.poll.findFirst({ where: { id: pollId, guildId } });
  if (!p) throw new UserError("no_poll", "That poll doesn't exist.");
  return p;
}

export function duePolls(now = new Date()) {
  return prisma.poll.findMany({ where: { status: "open", endsAt: { lte: now }, messageId: { not: null } }, take: 50 });
}

// ── Role menus (reaction roles and free roles) ──

export const ROLE_MENU_LIMITS = { name: 60, description: 300, roles: 20 } as const;

export function checkRoleMenu(input: { name: string; description?: string; roleIds: string[]; maxPick?: number }) {
  const name = oneLine(input.name, ROLE_MENU_LIMITS.name);
  if (name.length < 2) throw new UserError("name", "Give the menu a name, like Pings or Platforms.");
  const roleIds = [...new Set(input.roleIds.map(snowflake).filter((r): r is string => !!r))];
  if (!roleIds.length) throw new UserError("roles", "Pick at least one role.");
  if (roleIds.length > ROLE_MENU_LIMITS.roles) throw new UserError("roles", `A menu can have up to ${ROLE_MENU_LIMITS.roles} roles.`);
  const maxPick = Math.max(0, Math.min(roleIds.length, Math.round(input.maxPick ?? 0)));
  return { name, description: (input.description ?? "").trim().slice(0, ROLE_MENU_LIMITS.description), roleIds, maxPick: maxPick >= roleIds.length ? 0 : maxPick };
}

export async function saveRoleMenu(guildId: string, id: string | null, input: Parameters<typeof checkRoleMenu>[0]) {
  const data = checkRoleMenu(input);
  const clash = await prisma.roleMenu.findFirst({ where: { guildId, name: data.name, ...(id ? { NOT: { id } } : {}) } });
  if (clash) throw new UserError("name", "Another menu already has that name.");
  if (id) {
    const existing = await prisma.roleMenu.findFirst({ where: { id, guildId } });
    if (!existing) throw new UserError("no_menu", "That menu doesn't exist.");
    // A posted menu is updated in Discord too.
    return prisma.roleMenu.update({ where: { id }, data: { ...data, needsPost: !!existing.messageId } });
  }
  return prisma.roleMenu.create({ data: { guildId, ...data } });
}

/** Ask the bot to post (or move) the menu to a channel. */
export async function requestRoleMenuPost(guildId: string, id: string, channelId: string) {
  if (!snowflake(channelId)) throw new UserError("channel", "Pick a channel.");
  const menu = await prisma.roleMenu.findFirst({ where: { id, guildId } });
  if (!menu) throw new UserError("no_menu", "That menu doesn't exist.");
  return prisma.roleMenu.update({ where: { id }, data: { channelId, messageId: menu.channelId === channelId ? menu.messageId : null, needsPost: true } });
}

/**
 * What to change when a member presses a role button: add or remove it, and with a pick limit, drop the
 * oldest picks from the same menu to stay under it.
 */
export function roleToggle(menu: { roleIds: string[]; maxPick: number }, has: readonly string[], roleId: string): { add: string[]; remove: string[] } {
  if (!menu.roleIds.includes(roleId)) return { add: [], remove: [] };
  if (has.includes(roleId)) return { add: [], remove: [roleId] };
  const held = menu.roleIds.filter((r) => has.includes(r));
  const remove = menu.maxPick > 0 && held.length >= menu.maxPick ? held.slice(0, held.length - menu.maxPick + 1) : [];
  return { add: [roleId], remove };
}
