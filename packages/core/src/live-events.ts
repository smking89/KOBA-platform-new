/**
 * Monuments and live events on a server's map.
 *
 * - Monuments come from the console command `world.monuments` (Owner-level RCON), which lists each monument with its
 *   name and position. They are pinned on the owner's real map picture, using the grid the owner lined up.
 * - Native events come from the console: "[EVENT ...]" lines when cargo, patrol heli, Chinook or an airdrop starts,
 *   `rf.listboardcaster` for oil rig crates (the rig broadcasts on a radio frequency once its crate is hacked), and
 *   `find_entity servergibs_*` for Bradley and heli wreckage.
 * - Custom events are made by owners: a marker, a timer and an announcement in Discord and in game.
 *
 * The exact console text is checked on a live RCE server before launch (test checklist section 11), so the parsers
 * here accept a few shapes of each line.
 */
import { prisma } from "./db";
import { gridRef } from "./maps";
import { notify } from "./messages";
import { fillWipe } from "./wipes";

// ---------- Catalog ----------

export type NativeEventType = "airdrop" | "cargo" | "chinook" | "heli" | "oilrig_small" | "oilrig_large" | "bradley_down" | "heli_down" | "halloween" | "xmas" | "easter";
export type EventType = NativeEventType | "custom";

export interface EventKind {
  type: EventType;
  label: string;
  /** How long it usually lasts, so the map can drop it if no end is seen. */
  minutes: number;
  /** Marker colour on the map. */
  color: string;
  /** Console codes that name it in "[EVENT" lines. */
  codes?: string[];
}

export const EVENT_KINDS: EventKind[] = [
  { type: "cargo", label: "Cargo Ship", minutes: 60, color: "#3b82f6", codes: ["event_cargoship"] },
  { type: "heli", label: "Patrol Helicopter", minutes: 30, color: "#f80801", codes: ["event_helicopter"] },
  { type: "chinook", label: "Chinook", minutes: 15, color: "#a855f7", codes: ["event_cargoheli"] },
  { type: "airdrop", label: "Airdrop", minutes: 15, color: "#22c55e", codes: ["event_airdrop"] },
  { type: "oilrig_small", label: "Small Oil Rig crate", minutes: 15, color: "#ffc531" },
  { type: "oilrig_large", label: "Large Oil Rig crate", minutes: 15, color: "#ff8a00" },
  { type: "bradley_down", label: "Bradley destroyed", minutes: 15, color: "#f80801" },
  { type: "heli_down", label: "Patrol Heli shot down", minutes: 15, color: "#f80801" },
  { type: "halloween", label: "Halloween", minutes: 60, color: "#ff8a00", codes: ["event_halloween"] },
  { type: "xmas", label: "Christmas", minutes: 60, color: "#22c55e", codes: ["event_xmas"] },
  { type: "easter", label: "Easter", minutes: 60, color: "#f472b6", codes: ["event_easter"] },
  { type: "custom", label: "KOBA event", minutes: 60, color: "#ffc531" },
];

export const eventKind = (type: string) => EVENT_KINDS.find((k) => k.type === type) ?? EVENT_KINDS.at(-1)!;

/** Oil rig radio frequencies (MHz) while their crate is being hacked. */
export const OILRIG_FREQUENCIES: Record<number, NativeEventType> = { 4765: "oilrig_small", 4768: "oilrig_large" };

// ---------- Monuments ----------

export interface ServerMonument {
  /** Name as the console prints it. */
  name: string;
  /** Friendly name for the map. */
  label: string;
  x: number;
  y: number;
  z: number;
}

const MONUMENT_LABELS: [RegExp, string][] = [
  [/launch/i, "Launch Site"],
  [/airfield/i, "Airfield"],
  [/military.?tunnel/i, "Military Tunnels"],
  [/power.?plant/i, "Power Plant"],
  [/water.?treatment/i, "Water Treatment Plant"],
  [/train.?yard/i, "Train Yard"],
  [/dome|sphere.?tank/i, "The Dome"],
  [/radtown_small|sewer/i, "Sewer Branch"],
  [/satellite|radar/i, "Satellite Dish"],
  [/radtown/i, "Radtown"],
  [/junkyard/i, "Junkyard"],
  [/bandit|swamp_c/i, "Bandit Camp"],
  [/compound|outpost/i, "Outpost"],
  [/large.?oil|oilrig_?1|oil_rig_1/i, "Large Oil Rig"],
  [/small.?oil|oilrig_?2|oil_rig_2/i, "Small Oil Rig"],
  [/harbor.?2|harbor_2/i, "Harbor"],
  [/harbor/i, "Harbor"],
  [/lighthouse/i, "Lighthouse"],
  [/gas.?station|oilrig_station/i, "Oxum's Gas Station"],
  [/supermarket/i, "Abandoned Supermarket"],
  [/warehouse/i, "Mining Outpost"],
  [/excavator/i, "Giant Excavator Pit"],
  [/quarry/i, "Quarry"],
  [/fishing.?village|fishing_village/i, "Fishing Village"],
  [/ranch|stables/i, "Ranch"],
  [/cave/i, "Cave"],
  [/underwater|uwl/i, "Underwater Lab"],
  [/arctic|research.?base/i, "Arctic Research Base"],
  [/ferry/i, "Ferry Terminal"],
  [/missile/i, "Missile Silo"],
  [/military.?base|desert.?military/i, "Abandoned Military Base"],
  [/sewer/i, "Sewer Branch"],
  [/water.?well/i, "Water Well"],
];

/** "assets/bundled/prefabs/autospawn/monument/large/launch_site_1.prefab" -> "Launch Site". */
export function monumentLabel(name: string): string {
  for (const [re, label] of MONUMENT_LABELS) if (re.test(name)) return label;
  const base = name.split("/").pop()!.replace(/\.prefab$/i, "").replace(/[_-]?\d+$/, "").replace(/[_-]+/g, " ").trim();
  return base.replace(/\b\w/g, (c) => c.toUpperCase()) || "ServerMonument";
}

const NUM = "(-?\\d+(?:\\.\\d+)?)";
/** Matches "(x, y, z)", "x, y, z" or "x y z" at the end of a line. */
const POS_RE = new RegExp(`[(\\[]?\\s*${NUM}\\s*[, ]\\s*${NUM}\\s*[, ]\\s*${NUM}\\s*[)\\]]?\\s*$`);

/**
 * Reads `world.monuments` output: one monument per line, its name then its position. Lines without a position
 * (headers, totals) are skipped. Monuments that are not on the map (y far below ground, like tunnel entrances
 * repeated many times) are kept: the map can filter them.
 */
export function parseMonuments(output: string): ServerMonument[] {
  const out: ServerMonument[] = [];
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = POS_RE.exec(line);
    if (!m) continue;
    const name = line
      .slice(0, m.index)
      .replace(/(?:position|pos|at)\s*[:=]?\s*$/i, "")
      .replace(/^[\s\-*\d.)]+/, "")
      .replace(/[\s:=,|-]+$/, "")
      .replace(/^name\s*[:=]\s*/i, "")
      .trim();
    if (!name) continue;
    const [x, y, z] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (![x, y, z].every(Number.isFinite)) continue;
    const r = (n: number) => Math.round(n * 10) / 10;
    out.push({ name, label: monumentLabel(name), x: r(x), y: r(y), z: r(z) });
  }
  return out;
}

/** Monuments worth a pin: one per spot, skipping small repeated bits (caves, wells, tunnel entrances). */
export function mapMonuments(list: ServerMonument[]): ServerMonument[] {
  const skip = /tunnel.?entrance|entrance|sewer|water.?well|power.?sub|substation|ice.?lake|swamp(?!_c)|cave/i;
  const out: ServerMonument[] = [];
  for (const m of list) {
    if (skip.test(m.name)) continue;
    if (out.some((o) => o.label === m.label && Math.hypot(o.x - m.x, o.z - m.z) < 150)) continue;
    out.push(m);
  }
  return out;
}

export function storedMonuments(raw: unknown): ServerMonument[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((m): m is ServerMonument => !!m && typeof m === "object" && typeof (m as ServerMonument).label === "string" && Number.isFinite((m as ServerMonument).x) && Number.isFinite((m as ServerMonument).z));
}

/**
 * Asks the server for its monuments and saves them: positions from `world.monuments` (when the console has it), and
 * which monuments spawned from `zones.listmonumentkillzones`. Returns how many of each were found.
 */
export async function refreshMonuments(serverId: string, send: (command: string) => Promise<string>, now = new Date()): Promise<{ positions: number; spawned: number }> {
  // One command failing (an unknown command) is fine; every command failing means the server can't be reached.
  let failed = 0;
  let lastError: unknown;
  const ask = (cmd: string) =>
    send(cmd).catch((err: unknown) => {
      failed++;
      lastError = err;
      return "";
    });
  const found = mapMonuments(parseMonuments(await ask("world.monuments")));
  const spawned = parseKillZones(await ask("zones.listmonumentkillzones"));
  const seed = parseConVarInt(await ask("server.seed"), "server.seed");
  const size = parseConVarInt(await ask("server.worldsize"), "server.worldsize");
  if (failed === 4) throw lastError instanceof Error ? lastError : new Error(String(lastError));
  const worldSize = size !== null && size >= 1000 && size <= 6000 ? size : null;
  await prisma.gameServer.update({ where: { id: serverId }, data: { lastSyncAt: now, ...(seed !== null ? { seed } : {}), ...(worldSize ? { worldSize } : {}) } });
  await fillWipe(serverId, { seed, worldSize, spawned });
  if (!found.length && !spawned.length) return { positions: 0, spawned: 0 };
  await prisma.gameServer.update({
    where: { id: serverId },
    data: { ...(found.length ? { monuments: found as unknown as object[] } : {}), ...(spawned.length ? { spawned: spawned as unknown as object[] } : {}), monumentsAt: now },
  });
  return { positions: found.length, spawned: spawned.length };
}

/**
 * Exact names for `zones.listmonumentkillzones` ids, in G-Portal's wording where it has one. Checked against koba's
 * G-Portal test server output (2026-12-09). Numbers on the end (lighthouse_2, gas_station_1_3) are extra copies.
 */
const KILLZONE_NAMES: [RegExp, string][] = [
  [/^harbor_1$/, "Large Harbour"],
  [/^harbor_2$/, "Small Harbour"],
  [/^oilrig_1$/, "Large Oil Rig"],
  [/^oilrig_2$/, "Oil Rig"],
  [/^underwater_lab/, "Underwater Lab"],
  [/^desert_military_base_(?:a|1)$/, "Abandoned Military Base A"],
  [/^desert_military_base_(?:b|2)$/, "Abandoned Military Base B"],
  [/^desert_military_base_(?:c|3)$/, "Abandoned Military Base C"],
  [/^desert_military_base_(?:d|4)$/, "Abandoned Military Base D"],
  [/^arctic_research_base/, "Arctic Research Base"],
  [/^launch_site/, "Launch Site"],
  [/^airfield/, "Airfield"],
  [/^military_tunnel/, "Military Tunnel"],
  [/^trainyard/, "Train Yard"],
  [/^water_treatment_plant/, "Water Treatment Plant"],
  [/^powerplant/, "Power Plant"],
  [/^junkyard/, "Junkyard"],
  [/^radtown_small/, "Sewer"],
  [/^radtown/, "Radtown"],
  [/^mining_quarry_a/, "Sulfur Quarry"],
  [/^mining_quarry_b/, "Stone Quarry"],
  [/^mining_quarry_c/, "HQM Quarry"],
  [/^sphere_tank/, "Dome"],
  [/^satellite_dish/, "Satellite Dish"],
  [/^water_well_([a-e])/, "Water Well $1"],
  [/^lighthouse/, "Lighthouse"],
  [/^gas_station/, "Oxum's Gas Station"],
  [/^supermarket/, "Abandoned Supermarket"],
  [/^cargoship/, "Cargo Ship"],
  [/^compound|^outpost/, "Outpost"],
  [/^bandit|^swamp_c/, "Bandit Camp"],
  [/^warehouse/, "Mining Outpost"],
  [/^fishing_village/, "Fishing Village"],
  [/^stables|^ranch/, "Ranch"],
  [/^large_barn|^stables_b/, "Large Barn"],
];
export type SpawnedMonument = { id: string; label: string };

/**
 * Reads `zones.listmonumentkillzones`: "Name [launch_site_1] Enabled [True]" per monument. Works on the console log
 * form too, with its log prefix and line breaks written as \n. Gives names only: this command has no positions.
 */
export function parseKillZones(output: string): SpawnedMonument[] {
  const out: SpawnedMonument[] = [];
  for (const m of output.matchAll(/Name \[([^\]]+)\]\s*Enabled \[(\w+)\]/gi)) {
    const id = m[1]!.trim().toLowerCase();
    let label = "";
    for (const [re, name] of KILLZONE_NAMES) {
      const hit = re.exec(id);
      if (hit) {
        label = name.replace("$1", (hit[1] ?? "").toUpperCase());
        break;
      }
    }
    out.push({ id, label: label || monumentLabel(id) });
  }
  return out;
}

/**
 * Reads a console variable reply, like `server.seed: "11412"`, `server.seed "11412"`, `server.seed = 11412` or a bare
 * `11412`, also with a console log prefix. Returns the whole number, or null.
 */
export function parseConVarInt(output: string, name: string): number | null {
  const esc = name.replace(/\./g, "\\.");
  const named = new RegExp(`${esc}\\s*[:=]?\\s*"?(-?\\d+)"?`, "i").exec(output);
  const v = named?.[1] ?? (/^\s*"?(-?\d+)"?\s*$/m.exec(output.replace(/^.*?LOG:\s*/gm, "")) ?? [])[1];
  const n = v === undefined ? NaN : Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

/** Spawned monuments as "Name" or "Name ×3", sorted by name. */
export function spawnedSummary(list: SpawnedMonument[]): string[] {
  const counts = new Map<string, number>();
  for (const m of list) counts.set(m.label, (counts.get(m.label) ?? 0) + 1);
  return [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([l, n]) => (n > 1 ? `${l} ×${n}` : l));
}

export function storedSpawned(raw: unknown): SpawnedMonument[] {
  return Array.isArray(raw) ? raw.filter((m): m is SpawnedMonument => !!m && typeof m === "object" && typeof (m as SpawnedMonument).label === "string") : [];
}

/** Servers whose monuments are missing or older than a day (a wipe can change the map). */
export async function serversNeedingMonuments(now = new Date()) {
  return prisma.gameServer.findMany({
    where: { enabled: true, OR: [{ monumentsAt: null }, { monumentsAt: { lt: new Date(now.getTime() - 24 * 3600_000) } }] },
    select: { id: true },
  });
}

// ---------- Native events from the console ----------

/** "[EVENT] event_cargoship started" -> "cargo". Also accepts lines that only name the code. */
export function parseEventLine(line: string): NativeEventType | null {
  const l = line.toLowerCase();
  if (!l.includes("event_")) return null;
  for (const k of EVENT_KINDS) if (k.codes?.some((c) => l.includes(c))) return k.type as NativeEventType;
  return null;
}

export interface Broadcast {
  frequency: number;
  x: number;
  y: number;
  z: number;
}

/** Reads `rf.listboardcaster`: "[4765 MHz] Position: (x, y, z), Range: n". */
export function parseBroadcasters(output: string): Broadcast[] {
  const out: Broadcast[] = [];
  const re = new RegExp(`\\[?(\\d+)\\s*MHz\\]?[^(\\d-]*\\(?\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(output))) out.push({ frequency: Number(m[1]), x: Number(m[2]), y: Number(m[3]), z: Number(m[4]) });
  return out;
}

/** True when `find_entity <name>` found at least one entity (its output names it). */
export function foundEntity(output: string, name: string): boolean {
  return output.toLowerCase().includes(name.toLowerCase());
}

/** First position in `find_entity` output, if it prints one. */
export function entityPosition(output: string): { x: number; z: number } | null {
  const m = new RegExp(`\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*\\)`).exec(output);
  return m ? { x: Number(m[1]), z: Number(m[3]) } : null;
}

/**
 * Records a native event unless the same one is already live on that server. Queues the "event.start" message
 * (in game and Discord, as the owner set it up). Returns the new event, or null when it was a repeat.
 */
export async function recordNativeEvent(serverId: string, type: NativeEventType, pos: { x: number; z: number } | null = null, now = new Date()) {
  const kind = eventKind(type);
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true, name: true, mapWorldSize: true } });
  if (!server) return null;
  const live = await prisma.serverEvent.findFirst({ where: { serverId, type, OR: [{ endsAt: null }, { endsAt: { gt: now } }], startsAt: { lte: now } } });
  if (live) return null;
  const ev = await prisma.serverEvent.create({
    data: {
      guildId: server.guildId,
      serverId,
      source: "native",
      type,
      title: kind.label,
      x: pos?.x ?? null,
      z: pos?.z ?? null,
      startsAt: now,
      endsAt: new Date(now.getTime() + kind.minutes * 60_000),
      announcedAt: now,
    },
  });
  await notify(server.guildId, "event.start", { ServerName: server.name, EventName: kind.label, Grid: pos ? gridRef(pos.x, pos.z, server.mapWorldSize) : "the map" }, { serverIds: [serverId] }).catch(() => null);
  return ev;
}

/** Ends native events of a type early (e.g. the rig stopped broadcasting). */
export async function endNativeEvent(serverId: string, type: NativeEventType, now = new Date()) {
  await prisma.serverEvent.updateMany({ where: { serverId, type, source: "native", OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, data: { endsAt: now } });
}

// ---------- Custom events ----------

export interface CustomEventInput {
  title: string;
  note?: string;
  x: number | null;
  z: number | null;
  startsAt: Date;
  minutes: number;
  announce: boolean;
}

export function cleanCustomEvent(raw: { title?: unknown; note?: unknown; x?: unknown; z?: unknown; startsAt?: unknown; minutes?: unknown; announce?: unknown }, worldSize: number, now = new Date()): CustomEventInput {
  const title = String(raw.title ?? "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  if (!title) throw new Error("Give the event a name.");
  const note = String(raw.note ?? "").replace(/[<>]/g, "").trim().slice(0, 200) || undefined;
  const half = worldSize / 2 + 200;
  const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
  let x = num(raw.x);
  let z = num(raw.z);
  if (x == null || z == null || !Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > half || Math.abs(z) > half) x = z = null;
  const start = raw.startsAt ? new Date(String(raw.startsAt)) : now;
  if (Number.isNaN(start.getTime())) throw new Error("That start time doesn't look right.");
  if (start.getTime() > now.getTime() + 30 * 86_400_000) throw new Error("Events can start up to 30 days ahead.");
  const minutes = Math.round(Number(raw.minutes ?? 60));
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 24 * 60) throw new Error("Events last from 5 minutes to 24 hours.");
  return { title, note, x, z, startsAt: start.getTime() < now.getTime() ? now : start, minutes, announce: raw.announce === true || raw.announce === "on" || raw.announce === "true" };
}

export const MAX_CUSTOM_EVENTS = 20;

export async function createCustomEvent(guildId: string, serverId: string, input: CustomEventInput, createdBy: string) {
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { id: true } });
  if (!server) throw new Error("Server not found.");
  const open = await prisma.serverEvent.count({ where: { serverId, source: "custom", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } });
  if (open >= MAX_CUSTOM_EVENTS) throw new Error(`Up to ${MAX_CUSTOM_EVENTS} upcoming events per server.`);
  return prisma.serverEvent.create({
    data: {
      guildId,
      serverId,
      source: "custom",
      type: "custom",
      title: input.title,
      note: input.note ?? null,
      x: input.x,
      z: input.z,
      startsAt: input.startsAt,
      endsAt: new Date(input.startsAt.getTime() + input.minutes * 60_000),
      announce: input.announce,
      createdBy,
    },
  });
}

export async function deleteCustomEvent(guildId: string, eventId: string) {
  await prisma.serverEvent.deleteMany({ where: { id: eventId, guildId, source: "custom" } });
}

/** Custom events whose start has come and that should be announced; marks them announced and queues the message. */
export async function announceDueEvents(now = new Date()) {
  const due = await prisma.serverEvent.findMany({
    where: { source: "custom", announce: true, announcedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    include: { server: { select: { name: true, mapWorldSize: true } } },
    take: 50,
  });
  for (const e of due) {
    const claimed = await prisma.serverEvent.updateMany({ where: { id: e.id, announcedAt: null }, data: { announcedAt: now } });
    if (!claimed.count) continue;
    await notify(e.guildId, "event.start", { ServerName: e.server.name, EventName: e.title, Grid: e.x != null && e.z != null ? gridRef(e.x, e.z, e.server.mapWorldSize) : "the map" }, { serverIds: [e.serverId] }).catch(() => null);
  }
  return due.length;
}

// ---------- Reading ----------

export interface LiveEvent {
  id: string;
  source: "native" | "custom";
  type: EventType;
  title: string;
  note: string | null;
  x: number | null;
  z: number | null;
  grid: string | null;
  color: string;
  startsAt: string;
  endsAt: string | null;
  live: boolean;
}

/** Events live now and custom ones coming up (next 7 days), for the map and the server page. */
export async function liveEvents(serverId: string, now = new Date()): Promise<LiveEvent[]> {
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { mapWorldSize: true } });
  if (!server) return [];
  const rows = await prisma.serverEvent.findMany({
    where: { serverId, OR: [{ endsAt: null }, { endsAt: { gt: now } }], startsAt: { lte: new Date(now.getTime() + 7 * 86_400_000) } },
    orderBy: { startsAt: "asc" },
    take: 50,
  });
  return rows.map((r) => ({
    id: r.id,
    source: r.source === "custom" ? "custom" : "native",
    type: r.type as EventType,
    title: r.title,
    note: r.note,
    x: r.x,
    z: r.z,
    grid: r.x != null && r.z != null ? gridRef(r.x, r.z, server.mapWorldSize) : null,
    color: eventKind(r.type).color,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt?.toISOString() ?? null,
    live: r.startsAt <= now,
  }));
}

/** Drops events that ended more than 30 days ago. */
export async function purgeOldEvents(now = new Date()) {
  await prisma.serverEvent.deleteMany({ where: { endsAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
}
