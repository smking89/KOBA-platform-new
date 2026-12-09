"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  UserError,
  acceptStaffTerms,
  createAssignment,
  decideStrike,
  deleteStaffRule,
  issueStrike,
  ownerClockOut,
  prisma,
  retryStrikeBan,
  saveStaffRule,
  saveStaffSettings,
  setAssignmentStatus,
  STAFF_ROLES,
  terminateStaff,
  updateStaff,
  inviteStaff,
  type StaffInput,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildMember } from "@/lib/discord";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const num = (fd: FormData, k: string) => {
  const n = Number(String(fd.get(k) ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

async function audit(guildId: string, actorId: string, action: string, target?: string, details?: object) {
  await prisma.auditLog.create({ data: { guildId, actorId, action, target, details: details ?? undefined } });
}

/** Runs an action and comes back to the page with a message. */
async function run(guildId: string, page: string, fn: () => Promise<unknown>, saved = "1"): Promise<never> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof UserError) redirect(`/dashboard/${guildId}${page}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath(`/dashboard/${guildId}${page}`);
  redirect(`/dashboard/${guildId}${page}?saved=${saved}`);
}

function staffInput(fd: FormData): StaffInput {
  const paid = fd.get("paid") === "paid";
  return {
    role: str(fd, "role", 20),
    paid,
    payType: str(fd, "payType", 10),
    rateCents: Math.round(num(fd, "rate") * 100),
    shiftHours: num(fd, "shiftHours") || 4,
    weeklyHours: num(fd, "weeklyHours"),
    note: str(fd, "note", 300),
  };
}

// ---------- team

export async function saveStaffSettingsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const roleMap: Record<string, string> = {};
  for (const r of STAFF_ROLES) {
    const v = str(fd, `role_${r.id}`, 30);
    if (v) roleMap[r.id] = v;
  }
  await run(guildId, "/staff", async () => {
    await saveStaffSettings(guildId, { presence: str(fd, "presence", 10), awayMinutes: num(fd, "awayMinutes") || 15, roleMap, currency: str(fd, "currency", 3).toLowerCase() || "usd" });
    await audit(guildId, session.userId, "staff.settings");
  });
}

export async function acceptTermsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  if (fd.get("agree") !== "on") redirect(`/dashboard/${guildId}/staff?error=${encodeURIComponent("Tick the box to accept the terms.")}`);
  await run(guildId, "/staff", async () => {
    await acceptStaffTerms(guildId, session.userId);
    await audit(guildId, session.userId, "staff.terms_accept");
  }, "terms");
}

export async function inviteStaffAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const userId = str(fd, "userId", 30).replace(/[<@!>]/g, "");
  await run(guildId, "/staff", async () => {
    const member = await getGuildMember(guildId, userId);
    if (!member) throw new UserError("user", "Couldn't find that person in your Discord. Copy their user ID (Developer Mode, right-click, Copy User ID).");
    const m = await inviteStaff(guildId, session.userId, { discordId: member.id, username: member.displayName }, staffInput(fd));
    await audit(guildId, session.userId, "staff.invite", member.id, { role: m.role, paid: m.paid });
  }, "invited");
}

export async function updateStaffAction(guildId: string, staffId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/staff", async () => {
    const m = await updateStaff(guildId, staffId, staffInput(fd));
    await audit(guildId, session.userId, "staff.update", m.discordId, { role: m.role, paid: m.paid, payType: m.payType, rateCents: m.rateCents });
  });
}

export async function terminateStaffAction(guildId: string, staffId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/staff", async () => {
    const m = await terminateStaff(guildId, staffId, session.userId, str(fd, "reason", 300));
    await audit(guildId, session.userId, "staff.terminate", m.discordId, { reason: m.terminatedReason });
  }, "terminated");
}

export async function clockOutStaffAction(guildId: string, staffId: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/staff", async () => {
    await ownerClockOut(guildId, staffId);
    await audit(guildId, session.userId, "staff.clock_out_by_owner", staffId);
  });
}

// ---------- rules and assignments

export async function saveRuleAction(guildId: string, ruleId: string | null, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/staff/work", async () => {
    await saveStaffRule(guildId, ruleId, { title: str(fd, "title", 100), body: str(fd, "body", 2000), roles: fd.getAll("roles").map(String), order: num(fd, "order") });
    await audit(guildId, session.userId, ruleId ? "staff.rule_update" : "staff.rule_create", str(fd, "title", 100));
  });
}

export async function deleteRuleAction(guildId: string, ruleId: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/staff/work", async () => {
    await deleteStaffRule(guildId, ruleId);
    await audit(guildId, session.userId, "staff.rule_delete", ruleId);
  });
}

export async function createAssignmentAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const due = str(fd, "dueAt", 30);
  await run(guildId, "/staff/work", async () => {
    const who = str(fd, "who", 40);
    const a = await createAssignment(guildId, session.userId, {
      title: str(fd, "title", 120),
      details: str(fd, "details", 2000),
      staffId: who.startsWith("staff:") ? who.slice(6) : null,
      roles: who.startsWith("role:") ? [who.slice(5)] : [],
      dueAt: due ? new Date(due) : null,
    });
    await audit(guildId, session.userId, "staff.assignment_create", a.title);
  });
}

export async function assignmentStatusAction(guildId: string, id: string, status: "open" | "cancelled") {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/staff/work", async () => {
    await setAssignmentStatus(guildId, id, status);
    await audit(guildId, session.userId, `staff.assignment_${status === "open" ? "reopen" : "cancel"}`, id);
  });
}

// ---------- strikes

export async function saveStrikeSettingsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const days = num(fd, "expiryDays");
  await run(guildId, "/strikes", async () => {
    await saveStaffSettings(guildId, { strikesEnabled: fd.get("enabled") === "on", strikeBan: fd.get("ban") === "on", strikeExpiryDays: days > 0 ? days : null });
    await audit(guildId, session.userId, "strike.settings");
  });
}

export async function issueStrikeAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/strikes", async () => {
    const s = await issueStrike(guildId, session.userId, { gamertag: str(fd, "gamertag", 32), reason: str(fd, "reason", 500), proof: str(fd, "proof", 1000) });
    await audit(guildId, session.userId, "strike.issue", s.gamertag, { level: s.level, strikeId: s.id });
  }, "issued");
}

export async function decideStrikeAction(guildId: string, strikeId: string, overturn: boolean, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/strikes", async () => {
    const s = await decideStrike(guildId, strikeId, session.userId, overturn, str(fd, "note", 500));
    await audit(guildId, session.userId, overturn ? "strike.overturn" : "strike.uphold", s.gamertag, { strikeId });
  });
}

export async function retryBanAction(guildId: string, strikeId: string) {
  await requireGuild(guildId);
  await run(guildId, "/strikes", () => retryStrikeBan(guildId, strikeId));
}
