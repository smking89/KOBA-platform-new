"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, prisma, requestAutomationRun, saveAutomation, saveSkipNight } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (guildId: string) => `/dashboard/${guildId}/automations`;
function go(guildId: string, p: Record<string, string | undefined>): never {
  const q = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]));
  redirect(`${path(guildId)}?${q}`);
}

async function own(guildId: string, serverId: string) {
  const { session } = await requireGuild(guildId);
  if (!(await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { id: true } }))) redirect(path(guildId));
  return session;
}

const message = (e: unknown) => (e instanceof UserError ? e.message : e instanceof Error ? e.message : "Couldn't save.");
const on = (fd: FormData, k: string) => fd.get(k) === "on";

/** The step rows of the form: kind, text and number at the same index. */
function steps(fd: FormData) {
  const kinds = fd.getAll("stepKind").map(String);
  const texts = fd.getAll("stepText").map(String);
  const nums = fd.getAll("stepNum").map(String);
  return kinds
    .map((kind, i) => {
      const text = texts[i] ?? "";
      const n = Number(nums[i] ?? 0);
      if (kind === "wait") return { kind, seconds: n };
      if (kind === "kitAll") return { kind, kit: text };
      if (kind === "kitRandom") return { kind, kit: text, count: n || 1 };
      return { kind, text };
    });
  // Empty rows and half-filled ones are dropped by core's automationSteps().
}

export async function saveAutomationAction(guildId: string, serverId: string, id: string | null, fd: FormData) {
  const session = await own(guildId, serverId);
  let error = "";
  let saved = id ?? undefined;
  try {
    const a = await saveAutomation(
      serverId,
      {
        name: fd.get("name"),
        enabled: on(fd, "enabled"),
        trigger: fd.get("trigger"),
        steps: steps(fd),
        days: fd.getAll("days"),
        times: String(fd.get("times") ?? "").split(/[,\s]+/).filter(Boolean),
        timeZone: fd.get("timeZone"),
        everyMinutes: fd.get("everyMinutes"),
        wipeDelayMin: fd.get("wipeDelayMin"),
        minPlayers: fd.get("minPlayers"),
      },
      saved,
    );
    saved = a.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: id ? "automation.update" : "automation.create", target: a.id, details: { name: a.name, trigger: a.trigger } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error, edit: saved ?? "new" } : { saved: "automation" }) });
}

export async function deleteAutomationAction(guildId: string, serverId: string, id: string) {
  const session = await own(guildId, serverId);
  const n = await prisma.automation.deleteMany({ where: { id, serverId } });
  if (n.count) await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "automation.delete", target: id } });
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, saved: "deleted" });
}

export async function runAutomationAction(guildId: string, serverId: string, id: string) {
  const session = await own(guildId, serverId);
  let error = "";
  try {
    await requestAutomationRun(serverId, id);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "automation.run", target: id } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error } : { saved: "run" }) });
}

export async function saveSkipNightAction(guildId: string, serverId: string, fd: FormData) {
  const session = await own(guildId, serverId);
  let error = "";
  try {
    const s = await saveSkipNight(serverId, {
      enabled: on(fd, "enabled"),
      emote: fd.get("emote"),
      percent: fd.get("percent"),
      minVotes: fd.get("minVotes"),
      windowSec: fd.get("windowSec"),
      command: fd.get("command"),
      cooldownMin: fd.get("cooldownMin"),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "automation.skipnight", target: serverId, details: { enabled: s.enabled } } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error } : { saved: "skipnight" }) });
}
