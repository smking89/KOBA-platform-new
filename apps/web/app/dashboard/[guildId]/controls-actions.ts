"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CONTROL_SETTINGS, UserError, applyServerControls, prisma, resetServerControls, runQuickAction, saveServerControls } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (guildId: string) => `/dashboard/${guildId}/controls`;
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

async function step(guildId: string, serverId: string, action: string, fn: (userId: string) => Promise<unknown>, saved: string, details?: object) {
  const session = await own(guildId, serverId);
  let error = "";
  try {
    await fn(session.userId);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: `controls.${action}`, target: serverId, details: details as object | undefined } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error } : { saved }) });
}

/** Rates, time and world: one input per setting. Empty (or "Leave as is") = KOBA doesn't touch it. */
export async function saveSettingsAction(guildId: string, serverId: string, fd: FormData) {
  const settings: Record<string, string> = {};
  const groups = ["rates", "time", "world"] as const;
  for (const s of CONTROL_SETTINGS.filter((x) => (groups as readonly string[]).includes(x.group))) {
    const v = String(fd.get(s.id) ?? "").trim();
    if (v !== "") settings[s.id] = v;
  }
  const apply = fd.get("apply") === "1";
  await step(
    guildId,
    serverId,
    apply ? "settings.apply" : "settings",
    async (userId) => {
      await saveServerControls(serverId, { settings, settingsGroups: groups });
      if (apply) await applyServerControls(serverId, userId);
    },
    apply ? "applied" : "settings",
    { count: Object.keys(settings).length },
  );
}

export async function saveModifiersAction(guildId: string, serverId: string, fd: FormData) {
  const items = fd.getAll("modItem").map(String);
  const types = fd.getAll("modType").map(String);
  const values = fd.getAll("modValue").map(String);
  const modifiers = items.map((item, i) => ({ item, type: types[i], value: values[i] })).filter((m) => m.item.trim() && m.value?.trim());
  const apply = fd.get("apply") === "1";
  await step(
    guildId,
    serverId,
    "modifiers",
    async (userId) => {
      await saveServerControls(serverId, { modifiers });
      if (apply) await applyServerControls(serverId, userId);
    },
    apply ? "applied" : "modifiers",
    { count: modifiers.length },
  );
}

export async function saveBansAction(guildId: string, serverId: string, fd: FormData) {
  const rows = fd.getAll("banRow").map(String);
  const bans = rows
    .map((row) => ({ item: String(fd.get(`banItem-${row}`) ?? ""), options: fd.getAll(`banOpt-${row}`).map(String) }))
    .filter((b) => b.item.trim());
  const apply = fd.get("apply") === "1";
  await step(
    guildId,
    serverId,
    "bans",
    async (userId) => {
      await saveServerControls(serverId, { bans, banPresets: fd.getAll("preset").map(String) });
      if (apply) await applyServerControls(serverId, userId);
    },
    apply ? "applied" : "bans",
    { count: bans.length },
  );
}

export async function saveReapplyAction(guildId: string, serverId: string, fd: FormData) {
  await step(
    guildId,
    serverId,
    "reapply",
    () => saveServerControls(serverId, { reapplyAfterWipe: fd.get("reapplyAfterWipe") === "on", reapplyEveryHours: fd.get("reapplyEveryHours") }),
    "reapply",
  );
}

export async function applyAction(guildId: string, serverId: string) {
  await step(guildId, serverId, "apply", (userId) => applyServerControls(serverId, userId), "applied");
}

export async function resetAction(guildId: string, serverId: string) {
  await step(guildId, serverId, "reset", (userId) => resetServerControls(serverId, userId), "reset");
}

export async function quickAction(guildId: string, serverId: string, actionId: string) {
  await step(guildId, serverId, "quick", (userId) => runQuickAction(serverId, actionId, userId), "sent", { action: actionId });
}
