"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  UserError,
  addGroupEntry,
  createNodeBuild,
  prisma,
  rebuildNodeBuild,
  removeGroupEntry,
  saveSpawnGroup,
  setNodeRespawn,
  stopNodeBuild,
  type Vec3,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (guildId: string) => `/dashboard/${guildId}/builders`;
function go(guildId: string, p: Record<string, string | undefined>): never {
  redirect(`${path(guildId)}?${new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]))}`);
}
async function own(guildId: string, serverId: string) {
  const { session } = await requireGuild(guildId);
  const s = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { id: true } });
  if (!s) redirect(path(guildId));
  return session;
}
const msg = (e: unknown) => (e instanceof UserError ? e.message : e instanceof Error ? e.message : "Couldn't save.");

/** "x, y, z" → spot. */
export async function readSpot(v: FormDataEntryValue | null): Promise<Vec3 | null> {
  const n = String(v ?? "").replace(/[()]/g, "").split(/[\s,]+/).filter(Boolean).map(Number);
  return n.length === 3 && n.every(Number.isFinite) ? { x: n[0]!, y: n[1]!, z: n[2]! } : null;
}

const SHAPE_FIELDS = ["shape", "name", "gap", "size", "count", "radius", "width", "depth", "text", "rotation", "respawnHours", "respawnPercent", "spot", "to"] as const;

export async function createBuildAction(guildId: string, serverId: string, fd: FormData) {
  const session = await own(guildId, serverId);
  const keep = Object.fromEntries(SHAPE_FIELDS.map((k) => [k, String(fd.get(k) ?? "")]).concat([["kinds", fd.getAll("kinds").join(",")]]));
  try {
    const b = await createNodeBuild(
      serverId,
      {
        name: fd.get("name"),
        shape: fd.get("shape"),
        kinds: fd.getAll("kinds").map(String),
        origin: await readSpot(fd.get("spot")),
        to: await readSpot(fd.get("to")),
        gap: fd.get("gap"),
        size: fd.get("size"),
        count: fd.get("count"),
        radius: fd.get("radius"),
        width: fd.get("width"),
        depth: fd.get("depth"),
        text: fd.get("text"),
        rotation: fd.get("rotation"),
        respawnHours: fd.get("respawnHours"),
        respawnPercent: fd.get("respawnPercent"),
      },
      session.userId,
    );
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "builder.create", target: b.id, details: { name: b.name, shape: b.shape } } });
  } catch (e) {
    go(guildId, { server: serverId, tab: "nodes", ...keep, error: msg(e) });
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "nodes", saved: "build" });
}

export async function buildControlAction(guildId: string, serverId: string, buildId: string, what: "rebuild" | "stop" | "delete", _fd?: FormData) {
  const session = await own(guildId, serverId);
  let error = "";
  try {
    if (what === "rebuild") await rebuildNodeBuild(serverId, buildId);
    if (what === "stop") await stopNodeBuild(serverId, buildId);
    if (what === "delete") await prisma.nodeBuild.deleteMany({ where: { id: buildId, serverId } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: `builder.${what}`, target: buildId } });
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "nodes", ...(error ? { error } : { saved: what }) });
}

export async function respawnAction(guildId: string, serverId: string, buildId: string, fd: FormData) {
  await own(guildId, serverId);
  await setNodeRespawn(serverId, buildId, fd.get("respawnHours"), fd.get("respawnPercent"));
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "nodes", saved: "respawn" });
}

export async function saveGroupAction(guildId: string, serverId: string, groupId: string | null, fd: FormData) {
  const session = await own(guildId, serverId);
  let id = groupId ?? "new";
  let error = "";
  try {
    const g = await saveSpawnGroup(serverId, { name: fd.get("name"), scheduled: fd.get("scheduled") === "on", intervalMin: fd.get("intervalMin"), broadcast: fd.get("broadcast") }, groupId ?? undefined);
    id = g.id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: groupId ? "spawngroup.update" : "spawngroup.create", target: g.id, details: { name: g.name } } });
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "groups", edit: id, ...(error ? { error } : { saved: "group" }) });
}

export async function addEntryAction(guildId: string, serverId: string, groupId: string, fd: FormData) {
  await own(guildId, serverId);
  let error = "";
  try {
    const at = await readSpot(fd.get("spot"));
    if (!at) throw new UserError("no_spot", "Grab a spot from a player or type x, y, z.");
    const entity = String(fd.get("entity") ?? "") === "custom" ? String(fd.get("customEntity") ?? "").trim() : String(fd.get("entity") ?? "");
    await addGroupEntry(serverId, groupId, entity, at);
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "groups", edit: groupId, ...(error ? { error } : { saved: "entry" }) });
}

export async function removeEntryAction(guildId: string, serverId: string, groupId: string, index: number) {
  await own(guildId, serverId);
  await removeGroupEntry(serverId, groupId, index);
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "groups", edit: groupId, saved: "deleted" });
}

export async function groupControlAction(guildId: string, serverId: string, groupId: string, what: "spawn" | "delete") {
  const session = await own(guildId, serverId);
  if (what === "spawn") await prisma.spawnGroup.updateMany({ where: { id: groupId, serverId }, data: { spawnNow: true } });
  else await prisma.spawnGroup.deleteMany({ where: { id: groupId, serverId } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: `spawngroup.${what}`, target: groupId } });
  revalidatePath(path(guildId));
  go(guildId, { server: serverId, tab: "groups", ...(what === "spawn" ? { edit: groupId, saved: "spawning" } : { saved: "deleted" }) });
}
