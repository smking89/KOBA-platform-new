"use server";

import { redirect } from "next/navigation";
import { UserError, appealStrike, clockIn, clockOut, completeAssignment, prisma, respondToInvite } from "@kobabot/core";
import { requireDiscordSession } from "@/lib/session";

async function go(guildId: string, page: "staff" | "strikes", fn: (userId: string) => Promise<unknown>, saved: string): Promise<never> {
  const session = await requireDiscordSession(`/me/${guildId}/${page}`);
  try {
    await fn(session.discordId);
  } catch (e) {
    if (e instanceof UserError) redirect(`/me/${guildId}/${page}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/me/${guildId}/${page}?saved=${saved}`);
}

const log = (guildId: string, actorId: string, action: string, target?: string) => prisma.auditLog.create({ data: { guildId, actorId, action, target } });

export async function answerInviteAction(guildId: string, accept: boolean, fd: FormData) {
  if (accept && fd.get("rules") !== "on") redirect(`/me/${guildId}/staff?error=${encodeURIComponent("Tick the box to say you've read the staff rules.")}`);
  await go(guildId, "staff", async (u) => {
    await respondToInvite(guildId, u, accept);
    await log(guildId, u, accept ? "staff.accept" : "staff.decline", u);
  }, accept ? "joined" : "declined");
}

export async function clockInAction(guildId: string) {
  await go(guildId, "staff", async (u) => {
    await clockIn(guildId, u);
    await log(guildId, u, "staff.clock_in", u);
  }, "in");
}

export async function clockOutAction(guildId: string) {
  await go(guildId, "staff", async (u) => {
    await clockOut(guildId, u);
    await log(guildId, u, "staff.clock_out", u);
  }, "out");
}

export async function completeAssignmentAction(guildId: string, id: string, fd: FormData) {
  await go(guildId, "staff", (u) => completeAssignment(guildId, u, id, String(fd.get("note") ?? "")), "done");
}

export async function appealStrikeAction(guildId: string, strikeId: string, fd: FormData) {
  await go(guildId, "strikes", (u) => appealStrike(guildId, u, strikeId, String(fd.get("text") ?? "")), "appealed");
}
