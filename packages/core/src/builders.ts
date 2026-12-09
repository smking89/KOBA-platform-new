import type { NodeBuild, SpawnGroup } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { spawnCommand, type Vec3 } from "./emotes";
import { inGameSay } from "./ingame";
import { NODE_ENTITIES, SHAPES, buildShape, cleanSignText, type NodeKind, type ShapeId, type ShapeOptions } from "./node-shapes";

/**
 * Node builds (pyramids, signs...) and spawn groups. The dashboard saves what to spawn; the bot's builder
 * loop sends the spawn commands a few at a time, so a 600-node pyramid doesn't flood the console.
 */

export interface BuildSpot extends Vec3 {
  e: string;
}

const KINDS = Object.keys(NODE_ENTITIES) as NodeKind[];
export const MAX_BUILDS = 60;
export const MAX_GROUPS = 40;
export const MAX_GROUP_ENTRIES = 50;
/** Spawn commands per bot tick (2 s) per server. */
export const SPAWNS_PER_TICK = 12;

export function spotsOf(json: unknown): BuildSpot[] {
  return (Array.isArray(json) ? json : []).filter((s): s is BuildSpot => !!s && typeof s.e === "string" && [s.x, s.y, s.z].every((v: unknown) => typeof v === "number" && Number.isFinite(v)));
}

export interface BuildInput {
  name?: unknown;
  shape?: unknown;
  kinds?: unknown;
  origin?: Vec3 | null;
  to?: Vec3 | null;
  gap?: unknown;
  size?: unknown;
  count?: unknown;
  radius?: unknown;
  width?: unknown;
  depth?: unknown;
  text?: unknown;
  rotation?: unknown;
  respawnHours?: unknown;
  respawnPercent?: unknown;
}

const nOrU = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));

/** Turns the dashboard form into shape options, checking what each shape needs. */
export function shapeOptions(input: BuildInput): ShapeOptions {
  const shape = SHAPES.find((s) => s === input.shape);
  if (!shape) throw new UserError("bad_shape", "Pick a shape.");
  if (shape === "bridge" && !input.to) throw new UserError("no_end", "A bridge needs a second spot for its far end.");
  if (shape === "sign" && !cleanSignText(String(input.text ?? "")).length) throw new UserError("no_text", "Type the sign's text (A–Z, 0–9 and simple punctuation).");
  return {
    shape,
    gap: nOrU(input.gap),
    size: nOrU(input.size),
    count: nOrU(input.count),
    radius: nOrU(input.radius),
    width: nOrU(input.width),
    depth: nOrU(input.depth),
    to: input.to ?? undefined,
    text: shape === "sign" ? cleanSignText(String(input.text ?? "")).join("\n") : undefined,
    rotation: nOrU(input.rotation),
  };
}

/** Each spot gets one of the picked node kinds, at random. */
export function assignKinds(points: Vec3[], kinds: NodeKind[], rand: () => number = Math.random): BuildSpot[] {
  const list = kinds.length ? kinds : (["stone"] as NodeKind[]);
  return points.map((p) => ({ ...p, e: NODE_ENTITIES[list[Math.floor(rand() * list.length)]!] }));
}

export async function createNodeBuild(serverId: string, input: BuildInput, actorId: string | null): Promise<NodeBuild> {
  if (!input.origin) throw new UserError("no_origin", "Pick where to build: grab a player's spot or type x, y, z.");
  const opts = shapeOptions(input);
  const kinds = (Array.isArray(input.kinds) ? input.kinds : []).filter((k): k is NodeKind => KINDS.includes(k as NodeKind));
  if (!kinds.length) throw new UserError("no_kinds", "Pick at least one node type.");
  const points = buildShape(input.origin, opts);
  if (!points.length) throw new UserError("empty", "That shape has no nodes. Check its size or text.");
  if ((await prisma.nodeBuild.count({ where: { serverId } })) >= MAX_BUILDS) throw new UserError("too_many", `Up to ${MAX_BUILDS} saved builds per server. Delete an old one first.`);
  const spots = assignKinds(points, kinds);
  const name = String(input.name ?? "").trim().slice(0, 40) || defaultName(opts.shape, opts.text);
  return prisma.nodeBuild.create({
    data: {
      serverId,
      name,
      shape: opts.shape,
      kinds,
      options: { ...opts, origin: input.origin } as object,
      spots: spots as unknown as object,
      runSpots: spots as unknown as object,
      status: "queued",
      respawnHours: clamp(input.respawnHours, 0, 48, 0),
      respawnPercent: clamp(input.respawnPercent, 1, 100, 100),
      createdBy: actorId,
    },
  });
}

const clamp = (v: unknown, min: number, max: number, d: number) => {
  const n = Number.parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

function defaultName(shape: ShapeId, text?: string) {
  if (shape === "sign" && text) return `Sign: ${text.replace(/\n/g, " ")}`.slice(0, 40);
  return { scatter: "Scattered nodes", pyramid: "Pyramid", spiral: "Spiral pyramid", bridge: "Bridge", house: "Node house", arena: "Arena", sign: "Sign" }[shape];
}

/** Spawn the saved spots again now (all of them). */
export async function rebuildNodeBuild(serverId: string, id: string) {
  const b = await prisma.nodeBuild.findFirst({ where: { id, serverId } });
  if (!b) throw new UserError("not_found", "That build is gone.");
  return prisma.nodeBuild.update({ where: { id }, data: { status: "queued", progress: 0, runSpots: b.spots as object } });
}

export async function stopNodeBuild(serverId: string, id: string) {
  return prisma.nodeBuild.updateMany({ where: { id, serverId, status: { in: ["queued", "spawning"] } }, data: { status: "stopped" } });
}

export async function setNodeRespawn(serverId: string, id: string, hours: unknown, percent: unknown) {
  return prisma.nodeBuild.updateMany({ where: { id, serverId }, data: { respawnHours: clamp(hours, 0, 48, 0), respawnPercent: clamp(percent, 1, 100, 100) } });
}

/** Builds due to respawn get a new run: all spots, or a random share. */
export async function queueNodeRespawns(now = new Date(), rand: () => number = Math.random) {
  const due = await prisma.nodeBuild.findMany({ where: { respawnHours: { gt: 0 }, status: { in: ["idle", "stopped"] } } });
  let n = 0;
  for (const b of due) {
    if (b.lastSpawnAt && now.getTime() - b.lastSpawnAt.getTime() < b.respawnHours * 3600_000) continue;
    const all = spotsOf(b.spots);
    const run = b.respawnPercent >= 100 ? all : all.filter(() => rand() * 100 < b.respawnPercent);
    const ok = await prisma.nodeBuild.updateMany({ where: { id: b.id, status: b.status }, data: { status: "queued", progress: 0, runSpots: run as unknown as object } });
    n += ok.count;
  }
  return n;
}

/**
 * One builder tick for a server: sends up to SPAWNS_PER_TICK spawn commands from the oldest queued build.
 * `send` throws when the server is offline; the build then waits for the next tick.
 */
export async function builderTick(serverId: string, send: (cmd: string) => Promise<unknown>, now = new Date()): Promise<number> {
  const b = await prisma.nodeBuild.findFirst({ where: { serverId, status: { in: ["queued", "spawning"] } }, orderBy: { createdAt: "asc" } });
  if (!b) return 0;
  const run = spotsOf(b.runSpots ?? b.spots);
  const batch = run.slice(b.progress, b.progress + SPAWNS_PER_TICK);
  let sent = 0;
  for (const s of batch) {
    await send(spawnCommand(s.e, s));
    sent++;
  }
  const progress = b.progress + sent;
  const done = progress >= run.length;
  // Only move on if nobody pressed Stop meanwhile.
  await prisma.nodeBuild.updateMany({ where: { id: b.id, status: { in: ["queued", "spawning"] } }, data: done ? { status: "idle", progress, lastSpawnAt: now } : { status: "spawning", progress } });
  return sent;
}

// ─── Spawn groups ───────────────────────────────────────────────────────────────────────────────────────

export interface GroupEntry extends Vec3 {
  entity: string;
}

export function groupEntries(json: unknown): GroupEntry[] {
  return (Array.isArray(json) ? json : []).filter((s): s is GroupEntry => !!s && typeof s.entity === "string" && [s.x, s.y, s.z].every((v: unknown) => typeof v === "number" && Number.isFinite(v)));
}

export async function saveSpawnGroup(serverId: string, input: { name?: unknown; scheduled?: unknown; intervalMin?: unknown; broadcast?: unknown }, id?: string): Promise<SpawnGroup> {
  const name = String(input.name ?? "").trim().slice(0, 40);
  if (!name) throw new UserError("bad_name", "Give the group a name.");
  const broadcast = String(input.broadcast ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200) || null;
  if (broadcast && !inGameSay(broadcast)) throw new UserError("too_long", "That message is too long for the game.");
  const data = { name, scheduled: input.scheduled === true, intervalMin: clamp(input.intervalMin, 5, 10080, 60), broadcast };
  if (id) {
    const g = await prisma.spawnGroup.findFirst({ where: { id, serverId } });
    if (!g) throw new UserError("not_found", "That group is gone.");
    return prisma.spawnGroup.update({ where: { id }, data });
  }
  if ((await prisma.spawnGroup.count({ where: { serverId } })) >= MAX_GROUPS) throw new UserError("too_many", `Up to ${MAX_GROUPS} spawn groups per server.`);
  return prisma.spawnGroup.create({ data: { serverId, ...data } });
}

export async function addGroupEntry(serverId: string, groupId: string, entity: string, at: Vec3) {
  const g = await prisma.spawnGroup.findFirst({ where: { id: groupId, serverId } });
  if (!g) throw new UserError("not_found", "That group is gone.");
  spawnCommand(entity, at); // checks the name
  const list = groupEntries(g.entries);
  if (list.length >= MAX_GROUP_ENTRIES) throw new UserError("too_many", `Up to ${MAX_GROUP_ENTRIES} things per group.`);
  list.push({ entity, x: at.x, y: at.y, z: at.z });
  return prisma.spawnGroup.update({ where: { id: g.id }, data: { entries: list as unknown as object } });
}

export async function removeGroupEntry(serverId: string, groupId: string, index: number) {
  const g = await prisma.spawnGroup.findFirst({ where: { id: groupId, serverId } });
  if (!g) return null;
  const list = groupEntries(g.entries);
  list.splice(index, 1);
  return prisma.spawnGroup.update({ where: { id: g.id }, data: { entries: list as unknown as object } });
}

/** Groups that should spawn now (timer due, or Spawn now pressed). Claims them so two bots can't both send. */
export async function dueSpawnGroups(now = new Date()): Promise<SpawnGroup[]> {
  const all = await prisma.spawnGroup.findMany({ where: { OR: [{ spawnNow: true }, { scheduled: true }] } });
  const out: SpawnGroup[] = [];
  for (const g of all) {
    const due = g.spawnNow || !g.lastSpawnAt || now.getTime() - g.lastSpawnAt.getTime() >= g.intervalMin * 60_000;
    if (!due || !groupEntries(g.entries).length) continue;
    const ok = await prisma.spawnGroup.updateMany({ where: { id: g.id, lastSpawnAt: g.lastSpawnAt, spawnNow: g.spawnNow }, data: { lastSpawnAt: now, spawnNow: false } });
    if (ok.count) out.push(g);
  }
  return out;
}

/** The commands one group sends: each spawn, then the broadcast. */
export function groupCommands(g: Pick<SpawnGroup, "entries" | "broadcast">): string[] {
  const cmds = groupEntries(g.entries).map((e) => spawnCommand(e.entity, e));
  const say = g.broadcast ? inGameSay(g.broadcast) : null;
  return say ? [...cmds, say] : cmds;
}
