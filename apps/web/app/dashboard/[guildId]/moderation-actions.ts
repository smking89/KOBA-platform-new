"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  CONTROL_SETTINGS,
  TEAM_LIST_COMMAND,
  UserError,
  applyServerControls,
  prisma,
  queueControlCommands,
  releasePrisoner,
  requestSpotFromPlayer,
  saveModeration,
  saveServerControls,
  sendToPrison,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (guildId: string) => `/dashboard/${guildId}/moderation`;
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

async function step(guildId: string, serverId: string, action: string, fn: (userId: string) => Promise<unknown>, saved: string, details?: object) {
  const session = await own(guildId, serverId);
  let error = "";
  try {
    await fn(session.userId);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: `moderation.${action}`, target: serverId, details: details as object | undefined } });
  } catch (e) {
    error = message(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error } : { saved }) });
}

export async function savePrisonAction(guildId: string, serverId: string, fd: FormData) {
  await step(
    guildId,
    serverId,
    "prison.settings",
    () =>
      saveModeration(serverId, {
        prisonX: fd.get("prisonX"),
        prisonY: fd.get("prisonY"),
        prisonZ: fd.get("prisonZ"),
        prisonRadius: fd.get("prisonRadius"),
        releaseMode: fd.get("releaseMode"),
        releaseX: fd.get("releaseX"),
        releaseY: fd.get("releaseY"),
        releaseZ: fd.get("releaseZ"),
        prisonMuteChat: on(fd, "prisonMuteChat"),
      }),
    "prison",
  );
}

export async function spotFromPlayerAction(guildId: string, serverId: string, kind: "prison" | "release", fd: FormData) {
  await step(guildId, serverId, "prison.spot", () => requestSpotFromPlayer(serverId, kind, String(fd.get("gamertag") ?? "")), "spot", { kind });
}

export async function jailAction(guildId: string, serverId: string, fd: FormData) {
  const gamertag = String(fd.get("gamertag") ?? "");
  await step(
    guildId,
    serverId,
    "prison.send",
    (userId) => sendToPrison({ serverId, gamertag, minutes: Number(fd.get("minutes") ?? 0), reason: String(fd.get("reason") ?? ""), byId: userId }),
    "jailed",
    { gamertag },
  );
}

export async function releaseAction(guildId: string, serverId: string, id: string) {
  await step(guildId, serverId, "prison.release", (userId) => releasePrisoner(serverId, id, userId), "released", { id });
}

export async function saveAfkAction(guildId: string, serverId: string, fd: FormData) {
  await step(
    guildId,
    serverId,
    "afk",
    () =>
      saveModeration(serverId, {
        afkEnabled: on(fd, "afkEnabled"),
        afkMinutes: fd.get("afkMinutes"),
        afkMinPlayers: fd.get("afkMinPlayers"),
        afkWarn: on(fd, "afkWarn"),
        afkExempt: String(fd.get("afkExempt") ?? ""),
      }),
    "afk",
  );
}

/** Team size and auth caps are server settings: saved with Server controls and sent now. */
export async function saveTeamsAction(guildId: string, serverId: string, fd: FormData) {
  const settings: Record<string, string> = {};
  for (const s of CONTROL_SETTINGS.filter((x) => x.group === "teams")) {
    const v = String(fd.get(s.id) ?? "").trim();
    if (v !== "") settings[s.id] = v;
  }
  await step(
    guildId,
    serverId,
    "teams",
    async (userId) => {
      await saveServerControls(serverId, { settings, settingsGroups: ["teams"] });
      if (Object.keys(settings).length) await applyServerControls(serverId, userId, "Team size");
    },
    "teams",
    settings,
  );
}

export async function listTeamsAction(guildId: string, serverId: string) {
  await step(guildId, serverId, "teams.list", (userId) => queueControlCommands(serverId, "Teams", [TEAM_LIST_COMMAND], userId), "teamlist");
}

export async function saveRaidAction(guildId: string, serverId: string, fd: FormData) {
  await step(guildId, serverId, "raid", () => saveModeration(serverId, { raidAlerts: on(fd, "raidAlerts"), raidCooldownMin: fd.get("raidCooldownMin") }), "raid");
}
