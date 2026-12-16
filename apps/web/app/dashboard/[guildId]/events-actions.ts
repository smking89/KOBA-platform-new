"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, prisma, saveGameEvent, startEvent, stopEvent } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (guildId: string) => `/dashboard/${guildId}/events`;
function go(guildId: string, p: Record<string, string | undefined>): never {
  const q = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]));
  redirect(`${path(guildId)}?${q}`);
}

async function own(guildId: string, serverId: string) {
  const { session } = await requireGuild(guildId);
  const s = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { id: true } });
  if (!s) redirect(path(guildId));
  return session;
}

const message = (e: unknown) => (e instanceof UserError ? e.message : e instanceof Error ? e.message : "Couldn't save.");
const on = (fd: FormData, k: string) => fd.get(k) === "on";
const lines = (v: FormDataEntryValue | null) => String(v ?? "").split(/\r?\n|,/).map((x) => x.trim()).filter(Boolean);

/** "x, y, z" → a spot, or null. */
function spot(v: FormDataEntryValue | null) {
  const n = String(v ?? "").replace(/[()]/g, "").split(/[\s,]+/).filter(Boolean).map(Number);
  return n.length === 3 && n.every(Number.isFinite) ? { x: n[0]!, y: n[1]!, z: n[2]! } : null;
}

function prize(fd: FormData, prefix: string, place?: number) {
  return { place, currencyId: String(fd.get("currencyId") ?? "") || null, amount: Number(fd.get(`${prefix}Amount`) ?? 0), kitName: String(fd.get(`${prefix}Kit`) ?? "") };
}

export async function saveEventAction(guildId: string, serverId: string, eventId: string | null, fd: FormData) {
  const session = await own(guildId, serverId);
  const type = String(fd.get("type") ?? "");
  let error = "";
  let id = eventId ?? undefined;
  const goals = [];
  if (on(fd, "goalKills")) goals.push({ kind: "kills", count: fd.get("goalKillsCount"), prize: prize(fd, "goalKills") });
  if (on(fd, "goalHeli")) goals.push({ kind: "heli", prize: prize(fd, "goalHeli") });
  if (on(fd, "goalMonument")) goals.push({ kind: "monument", monument: String(fd.get("goalMonumentName") ?? ""), emote: String(fd.get("goalMonumentEmote") ?? ""), prize: prize(fd, "goalMonument") });
  try {
    const e = await saveGameEvent(
      serverId,
      {
        name: fd.get("name"),
        type,
        enabled: on(fd, "enabled"),
        minPlayers: fd.get("minPlayers"),
        joinEmote: fd.get("joinEmote"),
        joinSec: fd.get("joinSec"),
        durationMin: fd.get("durationMin"),
        kitName: fd.get("kitName"),
        days: fd.getAll("days"),
        times: lines(fd.get("times")),
        timeZone: fd.get("timeZone"),
        prizes: [1, 2, 3].map((p) => prize(fd, `p${p}`, p)).filter((p) => p.kitName || p.amount > 0),
        settings: {
          center: spot(fd.get("center")),
          radius: fd.get("radius"),
          spawnA: spot(fd.get("spawnA")),
          spawnB: spot(fd.get("spawnB")),
          target: fd.get("target"),
          levels: lines(fd.get("levels")),
          kits: lines(fd.get("kits")),
          count: fd.get("count"),
          spot: spot(fd.get("spot")),
          goals,
        },
      },
      id,
    );
    id = e.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: eventId ? "events.update" : "events.create", target: e.id, details: { name: e.name, type: e.type } } });
  } catch (err) {
    error = message(err);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error, edit: id ?? "new", type } : { saved: "event" }) });
}

export async function deleteEventAction(guildId: string, serverId: string, eventId: string) {
  const session = await own(guildId, serverId);
  const n = await prisma.gameEvent.deleteMany({ where: { id: eventId, serverId } });
  if (n.count) await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "events.delete", target: eventId } });
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, saved: "deleted" });
}

export async function startEventAction(guildId: string, serverId: string, eventId: string) {
  const session = await own(guildId, serverId);
  let error = "";
  try {
    if (!(await prisma.gameEvent.findFirst({ where: { id: eventId, serverId } }))) throw new UserError("not_found", "That event is gone.");
    const run = await startEvent(eventId);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "events.start", target: eventId } });
    if (run.status === "cancelled") error = `Cancelled: ${(run.result as { reason?: string } | null)?.reason ?? "not enough players"}.`;
  } catch (err) {
    error = message(err);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, ...(error ? { error } : { saved: "started" }) });
}

export async function stopEventAction(guildId: string, serverId: string) {
  const session = await own(guildId, serverId);
  if (await stopEvent(serverId)) await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "events.stop", target: serverId } });
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, saved: "stopped" });
}
