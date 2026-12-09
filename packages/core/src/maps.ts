import { prisma } from "./db";
import { checkUpload, type UploadContext } from "./uploads";
import { UserError } from "./errors";
import { cleanMark, hasPaidPlan } from "./map-mark";

/**
 * Server map pictures and heatmaps. The owner uploads their map (scanned and redrawn as WebP),
 * then calibrates it: map size in meters and the empty border around it. World positions from
 * the killfeed are then placed on the picture.
 */

/** Rust map grid squares are about 146.3 m across. */
export const GRID_METERS = 146.3;

export interface MapCalibration {
  worldSize: number;
  /** Empty border on each side, as a share of the picture (0–0.3). */
  border: number;
}

/** World meters (x east, z north, 0 at the centre) → share of the picture (0–1 from the top left). */
export function worldToMap(x: number, z: number, c: MapCalibration): { u: number; v: number } {
  const inner = 1 - 2 * c.border;
  return { u: c.border + ((x + c.worldSize / 2) / c.worldSize) * inner, v: c.border + ((c.worldSize / 2 - z) / c.worldSize) * inner };
}

/** Grid column letters: A … Z, then AA, AB … */
export function gridColumn(n: number): string {
  let s = "";
  let i = n;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
}

/** The grid square for a world position, e.g. "G7". */
export function gridRef(x: number, z: number, worldSize: number): string {
  const col = Math.floor((x + worldSize / 2) / GRID_METERS);
  const row = Math.floor((worldSize / 2 - z) / GRID_METERS);
  return `${gridColumn(Math.max(0, col))}${Math.max(0, row)}`;
}

export function clampCalibration(worldSize: number, border: number): MapCalibration {
  return {
    worldSize: Math.min(6000, Math.max(1000, Math.round(Number.isFinite(worldSize) ? worldSize : 3500))),
    border: Math.min(0.3, Math.max(0, Number.isFinite(border) ? border : 0)),
  };
}

export async function saveServerMap(ctx: Omit<UploadContext, "purpose"> & { guildId: string }, serverId: string, bytes: Uint8Array) {
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId: ctx.guildId }, select: { id: true } });
  if (!server) throw new UserError("no_server", "That server isn't in this Discord.");
  const checked = await checkUpload({ ...ctx, purpose: "server-map" }, bytes, "map");
  if (checked.kind !== "map") throw new UserError("map_type", "Only map pictures can be used.");
  await prisma.gameServer.update({
    where: { id: serverId },
    data: { mapImage: new Uint8Array(checked.webp), mapSha: checked.sha256, mapWidth: checked.width, mapHeight: checked.height },
  });
}

export type HeatRange = "24h" | "7d" | "30d";
const RANGE_MS: Record<HeatRange, number> = { "24h": 24 * 3600_000, "7d": 7 * 24 * 3600_000, "30d": 30 * 24 * 3600_000 };

/** Kill positions for a server's heatmap, newest first, at most 5,000. */
export async function heatPoints(serverId: string, range: HeatRange, layer: "pvp" | "pve" | "all", now = new Date()) {
  return prisma.killEvent.findMany({
    where: {
      serverId,
      x: { not: null },
      z: { not: null },
      createdAt: { gte: new Date(now.getTime() - RANGE_MS[range]) },
      ...(layer === "all" ? {} : { pve: layer === "pve" }),
    },
    select: { x: true, z: true, pve: true },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });
}

/** Pro/Max: the owner's own map watermark. Scanned and redrawn as PNG like every upload. */
export async function saveMapMark(ctx: Omit<UploadContext, "purpose"> & { guildId: string }, bytes: Uint8Array) {
  const g = await prisma.guild.findUnique({ where: { id: ctx.guildId }, select: { id: true, plan: true, planStatus: true, planLifetime: true } });
  if (!g || !hasPaidPlan(g)) throw new UserError("plan", "Your own watermark comes with Pro and Max.");
  const checked = await checkUpload({ ...ctx, purpose: "map-mark" }, bytes, "image");
  if (checked.kind !== "image") throw new UserError("mark_type", "Only pictures can be used.");
  await prisma.guild.update({ where: { id: ctx.guildId }, data: { mapMark: new Uint8Array(checked.png), mapMarkSha: checked.sha256 } });
}

/** The watermark a guild's maps use: their own on a paid plan, otherwise none (the KOBA mark is drawn). */
export async function guildMapMark(guildId: string) {
  const g = await prisma.guild.findUnique({ where: { id: guildId }, select: { id: true, plan: true, planStatus: true, planLifetime: true, mapMark: true, mapMarkOpacity: true, mapMarkSize: true, mapMarkPos: true } });
  if (!g?.mapMark || !hasPaidPlan(g)) return undefined;
  return { png: Buffer.from(g.mapMark), style: cleanMark({ opacity: g.mapMarkOpacity, size: g.mapMarkSize, position: g.mapMarkPos }) };
}
