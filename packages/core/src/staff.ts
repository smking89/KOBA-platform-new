import type { Prisma, StaffMember, StaffSettings, StaffShift } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * Staff programme for server owners (koba, 2026-12-09): staff roles, volunteer or paid, rules,
 * assignments and clock in/out. Clocking in needs the person on a game server or in a Discord
 * voice channel, and KOBAbot clocks out anyone who walks away. Pay is worked out here; paying it
 * (Stripe Connect payouts funded by the owner, KOBA only passes it on) is phase 2.
 */

export const STAFF_ROLES = [
  { id: "co_owner", label: "Co-owner" },
  { id: "head_admin", label: "Head admin" },
  { id: "admin", label: "Admin" },
  { id: "moderator", label: "Moderator" },
  { id: "support", label: "Support" },
  { id: "streamer", label: "Streamer" },
  { id: "partner", label: "Partner" },
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number]["id"];

export const PAY_TYPES = [
  { id: "hourly", label: "Hourly", hint: "Paid for every clocked-in hour." },
  { id: "weekly", label: "Weekly", hint: "A set amount each week." },
  { id: "active", label: "Active hours", hint: "Paid only for time on your game server while clocked in." },
] as const;

export type PayType = (typeof PAY_TYPES)[number]["id"];

export const PRESENCE_RULES = [
  { id: "either", label: "Game server or Discord voice" },
  { id: "server", label: "Game server only" },
  { id: "voice", label: "Discord voice only" },
] as const;

export function isStaffRole(v: string): v is StaffRole {
  return STAFF_ROLES.some((r) => r.id === v);
}
export function isPayType(v: string): v is PayType {
  return PAY_TYPES.some((p) => p.id === v);
}
export function staffRoleLabel(role: string): string {
  return STAFF_ROLES.find((r) => r.id === role)?.label ?? role;
}

/** Bump when the terms change: owners accept again before adding paid staff. */
export const STAFF_TERMS_VERSION = 1;
export const STAFF_TERMS = [
  "You, the server owner, are the one paying your staff. KOBA only passes your money on through Stripe and is not anyone's employer.",
  "You are responsible for taxes, contractor or employment rules, and any age rules where you and your staff live. Stripe sends US tax forms (1099) where they apply.",
  "You fund every payout yourself. KOBA does not lend, advance or guarantee pay.",
  "Pay disputes are between you and your staff. KOBA may pause payouts that look like fraud or break the KOBA terms.",
] as const;

const DEFAULTS = { presence: "either", awayMinutes: 15, roleMap: {}, termsVersion: 0, termsAcceptedBy: null, termsAcceptedAt: null, currency: "usd", strikesEnabled: false, strikeExpiryDays: null, strikeBan: true };

export async function getStaffSettings(guildId: string): Promise<StaffSettings> {
  const s = await prisma.staffSettings.findUnique({ where: { guildId } });
  return s ?? ({ guildId, ...DEFAULTS, updatedAt: new Date(0) } as StaffSettings);
}

export function termsAccepted(s: Pick<StaffSettings, "termsVersion">): boolean {
  return s.termsVersion >= STAFF_TERMS_VERSION;
}

export async function saveStaffSettings(
  guildId: string,
  input: { presence?: string; awayMinutes?: number; roleMap?: Record<string, string>; strikesEnabled?: boolean; strikeExpiryDays?: number | null; strikeBan?: boolean; currency?: string },
) {
  const data: Prisma.StaffSettingsUncheckedUpdateInput = {};
  if (input.presence !== undefined) data.presence = PRESENCE_RULES.some((p) => p.id === input.presence) ? input.presence : "either";
  if (input.awayMinutes !== undefined) data.awayMinutes = clamp(Math.round(input.awayMinutes), 5, 120);
  if (input.roleMap !== undefined) data.roleMap = Object.fromEntries(Object.entries(input.roleMap).filter(([k, v]) => isStaffRole(k) && /^\d{5,25}$/.test(v)));
  if (input.strikesEnabled !== undefined) data.strikesEnabled = input.strikesEnabled;
  if (input.strikeExpiryDays !== undefined) data.strikeExpiryDays = input.strikeExpiryDays == null ? null : clamp(Math.round(input.strikeExpiryDays), 1, 3650);
  if (input.strikeBan !== undefined) data.strikeBan = input.strikeBan;
  if (input.currency !== undefined && /^[a-z]{3}$/.test(input.currency)) data.currency = input.currency;
  return prisma.staffSettings.upsert({ where: { guildId }, create: { ...(data as Prisma.StaffSettingsUncheckedCreateInput), guildId }, update: data });
}

export async function acceptStaffTerms(guildId: string, userId: string, now = new Date()) {
  return prisma.staffSettings.upsert({
    where: { guildId },
    create: { guildId, termsVersion: STAFF_TERMS_VERSION, termsAcceptedBy: userId, termsAcceptedAt: now },
    update: { termsVersion: STAFF_TERMS_VERSION, termsAcceptedBy: userId, termsAcceptedAt: now },
  });
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
}

// ---------------------------------------------------------------- staff members

export interface StaffInput {
  role: string;
  paid: boolean;
  payType?: string;
  /** Cents per hour, or per week for weekly pay. */
  rateCents?: number;
  shiftHours?: number;
  weeklyHours?: number;
  note?: string | null;
}

function cleanStaffInput(input: StaffInput) {
  if (!isStaffRole(input.role)) throw new UserError("role", "Pick a staff role.");
  const payType = input.payType && isPayType(input.payType) ? input.payType : "hourly";
  const rateCents = input.paid ? clamp(Math.round(input.rateCents ?? 0), 0, payType === "weekly" ? 1_000_000 : 50_000) : 0;
  if (input.paid && rateCents <= 0) throw new UserError("rate", "Set how much this role is paid.");
  return {
    role: input.role,
    paid: input.paid,
    payType,
    rateCents,
    shiftHours: clamp(input.shiftHours ?? 4, 0.5, 24),
    weeklyHours: clamp(input.weeklyHours ?? 0, 0, 168),
    note: input.note?.trim().slice(0, 300) || null,
  };
}

/** Invites someone to the staff. Paid roles need the owner's pay terms first. Inviting a past member again starts over. */
export async function inviteStaff(guildId: string, actorId: string, person: { discordId: string; username: string }, input: StaffInput) {
  if (!/^\d{5,25}$/.test(person.discordId)) throw new UserError("user", "That isn't a Discord user.");
  const data = cleanStaffInput(input);
  if (data.paid && !termsAccepted(await getStaffSettings(guildId))) throw new UserError("terms", "Accept the staff pay terms before adding paid staff.");
  const existing = await prisma.staffMember.findUnique({ where: { guildId_discordId: { guildId, discordId: person.discordId } } });
  if (existing && (existing.status === "active" || existing.status === "invited")) throw new UserError("exists", `${existing.username} is already on your staff.`);
  const username = person.username.trim().slice(0, 64) || person.discordId;
  const fresh = { ...data, username, status: "invited", invitedBy: actorId, invitedAt: new Date(), acceptedAt: null, terminatedAt: null, terminatedBy: null, terminatedReason: null, roleSync: "none" };
  return existing
    ? prisma.staffMember.update({ where: { id: existing.id }, data: fresh })
    : prisma.staffMember.create({ data: { guildId, discordId: person.discordId, ...fresh } });
}

/** Changes role or pay. Open shifts keep the pay they started with. */
export async function updateStaff(guildId: string, staffId: string, input: StaffInput) {
  const data = cleanStaffInput(input);
  const member = await prisma.staffMember.findFirst({ where: { id: staffId, guildId } });
  if (!member) throw new UserError("missing", "That staff member is gone.");
  if (data.paid && !termsAccepted(await getStaffSettings(guildId))) throw new UserError("terms", "Accept the staff pay terms before adding paid staff.");
  const roleChanged = member.role !== data.role && member.status === "active";
  return prisma.staffMember.update({ where: { id: staffId }, data: { ...data, ...(roleChanged ? { roleSync: "add" } : {}) } });
}

/** The invited person says yes or no. Yes means they accept the server's staff rules too. */
export async function respondToInvite(guildId: string, discordId: string, accept: boolean, now = new Date()) {
  const member = await prisma.staffMember.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!member || member.status !== "invited") throw new UserError("no_invite", "There's no staff invite waiting for you here.");
  return prisma.staffMember.update({
    where: { id: member.id },
    data: accept ? { status: "active", acceptedAt: now, roleSync: "add" } : { status: "declined" },
  });
}

export async function terminateStaff(guildId: string, staffId: string, actorId: string, reason: string, now = new Date()) {
  const member = await prisma.staffMember.findFirst({ where: { id: staffId, guildId } });
  if (!member || member.status === "terminated") throw new UserError("missing", "That person isn't on your staff.");
  const why = reason.trim().slice(0, 300);
  if (why.length < 3) throw new UserError("reason", "Say why they are being let go. They will see it.");
  await endOpenShift(member, "terminated", now);
  return prisma.staffMember.update({
    where: { id: member.id },
    data: { status: "terminated", terminatedAt: now, terminatedBy: actorId, terminatedReason: why, roleSync: member.status === "active" ? "remove" : "none" },
  });
}

/** KOBAbot reports voice channel moves of staff here. */
export async function setStaffVoice(guildId: string, discordId: string, channelId: string | null, now = new Date()) {
  await prisma.staffMember.updateMany({ where: { guildId, discordId, status: { in: ["active", "invited"] } }, data: { voiceChannelId: channelId, voiceAt: now } });
}

/** Where the person is now: a game server of this Discord they are on (by linked gamertag) and whether they are in voice. */
export async function staffPresence(member: Pick<StaffMember, "guildId" | "discordId" | "voiceChannelId">): Promise<{ serverId: string | null; serverName: string | null; voice: boolean }> {
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId: member.guildId, discordId: member.discordId } } });
  const on = link
    ? await prisma.playerPresence.findFirst({ where: { key: link.gamertag.toLowerCase(), online: true, server: { guildId: member.guildId, enabled: true } }, include: { server: { select: { name: true } } } })
    : null;
  return { serverId: on?.serverId ?? null, serverName: on?.server.name ?? null, voice: !!member.voiceChannelId };
}

function presenceOk(rule: string, p: { serverId: string | null; voice: boolean }) {
  if (rule === "server") return !!p.serverId;
  if (rule === "voice") return p.voice;
  return !!p.serverId || p.voice;
}

function whereHint(rule: string) {
  if (rule === "server") return "Join one of the game servers first (with your linked gamertag).";
  if (rule === "voice") return "Join a voice channel in the Discord first.";
  return "Join one of the game servers (with your linked gamertag) or a Discord voice channel first.";
}

async function activeMember(guildId: string, discordId: string) {
  const member = await prisma.staffMember.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!member || member.status !== "active") throw new UserError("not_staff", "You aren't on the staff here.");
  return member;
}

export async function openShift(staffId: string) {
  return prisma.staffShift.findFirst({ where: { staffId, endedAt: null } });
}

export async function clockIn(guildId: string, discordId: string, now = new Date()) {
  const member = await activeMember(guildId, discordId);
  if (await openShift(member.id)) throw new UserError("clocked_in", "You're already clocked in.");
  const settings = await getStaffSettings(guildId);
  const p = await staffPresence(member);
  if (!presenceOk(settings.presence, p)) throw new UserError("not_present", whereHint(settings.presence));
  return prisma.staffShift.create({
    data: { guildId, staffId: member.id, startedAt: now, lastTickAt: now, startedVia: p.serverId ? "server" : "voice", paid: member.paid, payType: member.payType, rateCents: member.rateCents },
  });
}

export async function clockOut(guildId: string, discordId: string, now = new Date()) {
  const member = await activeMember(guildId, discordId);
  const shift = await endOpenShift(member, "self", now);
  if (!shift) throw new UserError("not_clocked_in", "You aren't clocked in.");
  return shift;
}

/** Owner ends someone's shift from the dashboard. */
export async function ownerClockOut(guildId: string, staffId: string, now = new Date()) {
  const member = await prisma.staffMember.findFirst({ where: { id: staffId, guildId } });
  if (!member) throw new UserError("missing", "That staff member is gone.");
  return endOpenShift(member, "owner", now);
}

/** Pay for a finished shift. Weekly pay is a flat weekly amount, so shifts earn nothing on their own. */
export function shiftPay(shift: Pick<StaffShift, "paid" | "payType" | "rateCents" | "activeMinutes">, minutes: number): number {
  if (!shift.paid || shift.rateCents <= 0) return 0;
  if (shift.payType === "hourly") return Math.floor((minutes * shift.rateCents) / 60);
  if (shift.payType === "active") return Math.floor((Math.min(shift.activeMinutes, minutes) * shift.rateCents) / 60);
  return 0;
}

async function endOpenShift(member: Pick<StaffMember, "id">, endedBy: string, now: Date) {
  const shift = await openShift(member.id);
  if (!shift) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - shift.startedAt.getTime()) / 60_000));
  const ended = await prisma.staffShift.updateMany({
    where: { id: shift.id, endedAt: null },
    data: { endedAt: now, endedBy, minutes, earnedCents: shiftPay(shift, minutes) },
  });
  if (ended.count === 0) return null; // the tick ended it first
  return prisma.staffShift.findUniqueOrThrow({ where: { id: shift.id } });
}

/**
 * Runs every minute in KOBAbot: counts active minutes on game servers, clocks out anyone who has
 * been away too long, and ends shifts when they are up.
 */
export async function staffTick(now = new Date()) {
  const open = await prisma.staffShift.findMany({ where: { endedAt: null }, include: { staff: true } });
  const settingsCache = new Map<string, StaffSettings>();
  const ended: { shiftId: string; staffId: string; guildId: string; discordId: string; endedBy: string }[] = [];
  for (const shift of open) {
    let settings = settingsCache.get(shift.guildId);
    if (!settings) settingsCache.set(shift.guildId, (settings = await getStaffSettings(shift.guildId)));
    const since = shift.lastTickAt ?? shift.startedAt;
    // Count at most 5 minutes per tick, so a bot restart doesn't hand out hours.
    const step = Math.min(5, Math.max(0, Math.floor((now.getTime() - since.getTime()) / 60_000)));
    const shiftEnd = new Date(shift.startedAt.getTime() + shift.staff.shiftHours * 3_600_000);
    let endedBy: string | null = null;
    if (shift.staff.status !== "active") endedBy = "terminated";
    else if (now >= shiftEnd) endedBy = "shift_over";
    if (step === 0 && !endedBy) continue;
    const p = await staffPresence(shift.staff);
    const here = presenceOk(settings.presence, p);
    const activeMinutes = shift.activeMinutes + (p.serverId ? step : 0);
    const awayMinutes = here ? 0 : shift.awayMinutes + step;
    if (!endedBy && awayMinutes >= settings.awayMinutes) endedBy = "away";
    const at = endedBy === "shift_over" ? shiftEnd : endedBy === "away" ? new Date(now.getTime() - awayMinutes * 60_000) : now;
    if (endedBy) {
      const end = at < shift.startedAt ? shift.startedAt : at;
      const minutes = Math.max(0, Math.floor((end.getTime() - shift.startedAt.getTime()) / 60_000));
      const done = await prisma.staffShift.updateMany({
        where: { id: shift.id, endedAt: null },
        data: { endedAt: end, endedBy, minutes, activeMinutes: Math.min(activeMinutes, minutes), awayMinutes, lastTickAt: now, earnedCents: shiftPay({ ...shift, activeMinutes: Math.min(activeMinutes, minutes) }, minutes) },
      });
      if (done.count) ended.push({ shiftId: shift.id, staffId: shift.staffId, guildId: shift.guildId, discordId: shift.staff.discordId, endedBy });
    } else {
      await prisma.staffShift.updateMany({ where: { id: shift.id, endedAt: null }, data: { activeMinutes, awayMinutes, lastTickAt: now } });
    }
  }
  return ended;
}

/** Monday 00:00 UTC of the week `now` is in. */
export function weekStart(now: Date): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - day * 86_400_000);
}

/** What a staff member has worked and earned: this week, all time, and the shift running now. */
export async function staffEarnings(staffId: string, now = new Date()) {
  const member = await prisma.staffMember.findUniqueOrThrow({ where: { id: staffId } });
  const week = weekStart(now);
  const shifts = await prisma.staffShift.findMany({ where: { staffId }, orderBy: { startedAt: "desc" } });
  const sum = (list: StaffShift[]) => ({
    minutes: list.reduce((a, s) => a + (s.minutes ?? 0), 0),
    activeMinutes: list.reduce((a, s) => a + s.activeMinutes, 0),
    earnedCents: list.reduce((a, s) => a + (s.earnedCents ?? 0), 0),
  });
  const done = shifts.filter((s) => s.endedAt);
  const thisWeek = sum(done.filter((s) => s.startedAt >= week));
  const open = shifts.find((s) => !s.endedAt) ?? null;
  const openMinutes = open ? Math.max(0, Math.floor((now.getTime() - open.startedAt.getTime()) / 60_000)) : 0;
  const openEarned = open ? shiftPay(open, openMinutes) : 0;
  const weeklyPay = member.paid && member.payType === "weekly" ? member.rateCents : 0;
  return {
    member,
    open: open ? { ...open, minutesSoFar: openMinutes, earnedSoFar: openEarned, endsAt: new Date(open.startedAt.getTime() + member.shiftHours * 3_600_000) } : null,
    week: { ...thisWeek, minutes: thisWeek.minutes + openMinutes, earnedCents: thisWeek.earnedCents + openEarned + weeklyPay },
    allTime: sum(done),
    recent: shifts.slice(0, 20),
  };
}

// ---------------------------------------------------------------- rules and assignments

export async function saveStaffRule(guildId: string, ruleId: string | null, input: { title: string; body: string; roles: string[]; order?: number }) {
  const title = input.title.trim().slice(0, 100);
  if (title.length < 2) throw new UserError("title", "Give the rule a title.");
  const data = { title, body: input.body.trim().slice(0, 2000), roles: input.roles.filter(isStaffRole), order: Math.round(input.order ?? 0) };
  if (ruleId) {
    const r = await prisma.staffRule.updateMany({ where: { id: ruleId, guildId }, data });
    if (!r.count) throw new UserError("missing", "That rule is gone.");
    return;
  }
  if ((await prisma.staffRule.count({ where: { guildId } })) >= 50) throw new UserError("limit", "You can have up to 50 staff rules.");
  await prisma.staffRule.create({ data: { guildId, ...data } });
}

export async function deleteStaffRule(guildId: string, ruleId: string) {
  await prisma.staffRule.deleteMany({ where: { id: ruleId, guildId } });
}

export async function staffRulesFor(guildId: string, role?: string) {
  const rules = await prisma.staffRule.findMany({ where: { guildId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  return role ? rules.filter((r) => r.roles.length === 0 || r.roles.includes(role)) : rules;
}

export async function createAssignment(guildId: string, actorId: string, input: { title: string; details?: string; staffId?: string | null; roles?: string[]; dueAt?: Date | null }) {
  const title = input.title.trim().slice(0, 120);
  if (title.length < 2) throw new UserError("title", "Give the assignment a title.");
  if (input.staffId && !(await prisma.staffMember.findFirst({ where: { id: input.staffId, guildId, status: { in: ["active", "invited"] } } }))) {
    throw new UserError("staff", "Pick someone on your staff.");
  }
  if ((await prisma.staffAssignment.count({ where: { guildId, status: "open" } })) >= 200) throw new UserError("limit", "You have 200 open assignments. Close some first.");
  return prisma.staffAssignment.create({
    data: { guildId, title, details: (input.details ?? "").trim().slice(0, 2000), staffId: input.staffId || null, roles: input.staffId ? [] : (input.roles ?? []).filter(isStaffRole), dueAt: input.dueAt ?? null, createdBy: actorId },
  });
}

/** Open and done assignments that are for this person: their own, plus ones for their role or for everyone. */
export async function assignmentsFor(member: Pick<StaffMember, "id" | "guildId" | "role">) {
  return prisma.staffAssignment.findMany({
    where: {
      guildId: member.guildId,
      status: { in: ["open", "done"] },
      OR: [{ staffId: member.id }, { staffId: null, roles: { isEmpty: true } }, { staffId: null, roles: { has: member.role } }],
    },
    orderBy: [{ status: "desc" }, { dueAt: "asc" }, { createdAt: "desc" }],
    take: 100,
  });
}

export async function completeAssignment(guildId: string, discordId: string, assignmentId: string, note = "", now = new Date()) {
  const member = await activeMember(guildId, discordId);
  const mine = (await assignmentsFor(member)).find((a) => a.id === assignmentId);
  if (!mine) throw new UserError("missing", "That assignment isn't yours.");
  if (mine.status !== "open") throw new UserError("done", "That assignment is already done.");
  await prisma.staffAssignment.updateMany({ where: { id: assignmentId, status: "open" }, data: { status: "done", doneBy: member.id, doneAt: now, doneNote: note.trim().slice(0, 500) || null } });
}

export async function setAssignmentStatus(guildId: string, assignmentId: string, status: "open" | "cancelled") {
  await prisma.staffAssignment.updateMany({ where: { id: assignmentId, guildId }, data: status === "open" ? { status, doneAt: null, doneBy: null, doneNote: null } : { status } });
}

// ---------------------------------------------------------------- Discord roles

/** Staff whose mapped Discord role KOBAbot still has to add or take. */
export async function pendingStaffRoleSyncs(guildIds: readonly string[]) {
  if (!guildIds.length) return [];
  const members = await prisma.staffMember.findMany({ where: { guildId: { in: [...guildIds] }, roleSync: { in: ["add", "remove"] } }, take: 50 });
  const out: { id: string; guildId: string; discordId: string; add: string[]; remove: string[] }[] = [];
  for (const m of members) {
    const map = (await getStaffSettings(m.guildId)).roleMap as Record<string, string>;
    const all = Object.values(map);
    const mine = map[m.role];
    if (m.roleSync === "add") out.push({ id: m.id, guildId: m.guildId, discordId: m.discordId, add: mine ? [mine] : [], remove: all.filter((r) => r !== mine) });
    else out.push({ id: m.id, guildId: m.guildId, discordId: m.discordId, add: [], remove: all });
  }
  return out;
}

export async function markStaffRoleSynced(id: string) {
  await prisma.staffMember.update({ where: { id }, data: { roleSync: "done" } });
}
