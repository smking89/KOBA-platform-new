import { prisma } from "./db";

export type ServerInfo = { players?: number; maxPlayers?: number; queued?: number; entities?: number; fps?: number; memoryMb?: number; saveCreated?: string; hostname?: string };
export const SENSOR_EVERY_MS = 5 * 60_000;
const KEEP_MS = 7 * 24 * 3600_000;

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : undefined;
};

/**
 * Reads a `serverinfo` reply. Rust sends JSON ({"Players":12,"EntityCount":...,"Framerate":...,"Memory":...});
 * a "Key: value" text reply is read too, in case Rust Console words it differently. Checked against koba's G-Portal
 * test server (2026-12-09): the console log shows it as `12/08/2026 21:37:36:LOG: {\n "Hostname": "KOBA 3X", ...}`
 * with a log prefix and the line breaks written as \n, and it has no seed or world size. SaveCreatedTime
 * ("12/08/2026 06:44:17") changes when the save is wiped.
 */
export function parseServerInfo(reply: string): ServerInfo {
  let o: Record<string, unknown> = {};
  const j = readJson(reply);
  if (j) o = j;
  else {
    for (const line of reply.split("\n")) {
      const m = /^\s*([\w ]+?)\s*[:=]\s*(.+?)\s*$/.exec(line);
      if (m) o[m[1]!.replace(/\s+/g, "")] = m[2];
    }
  }
  const get = (...keys: string[]) => {
    for (const k of Object.keys(o)) if (keys.includes(k.toLowerCase())) return o[k];
    return undefined;
  };
  return {
    hostname: get("hostname") === undefined ? undefined : String(get("hostname")),
    players: num(get("players")),
    maxPlayers: num(get("maxplayers")),
    queued: num(get("queued")),
    entities: num(get("entitycount", "entities")),
    fps: num(get("framerate", "fps")),
    memoryMb: num(get("memory", "memoryusagesystem")),
    saveCreated: get("savecreatedtime") === undefined ? undefined : String(get("savecreatedtime")),
  };
}

/** The JSON object in a reply, also when it has a console log prefix, escaped line breaks or is sent as a JSON string. */
function readJson(reply: string): Record<string, unknown> | null {
  const tries = [reply];
  const a = reply.indexOf("{");
  const b = reply.lastIndexOf("}");
  if (a >= 0 && b > a) {
    const body = reply.slice(a, b + 1);
    tries.push(body, body.replace(/\\r/g, "").replace(/\\n/g, "\n").replace(/\\"/g, '"'));
  }
  for (const t of tries) {
    try {
      let j = JSON.parse(t) as unknown;
      if (typeof j === "string") j = JSON.parse(j) as unknown;
      if (j && typeof j === "object" && !Array.isArray(j)) return j as Record<string, unknown>;
    } catch {
      // try the next form
    }
  }
  return null;
}

/** Stores one reading. When the save time changes (a wipe), the older readings are cleared first. */
export async function recordServerInfo(serverId: string, reply: string) {
  const i = parseServerInfo(reply);
  if (i.players === undefined && i.entities === undefined && i.fps === undefined && i.memoryMb === undefined) return null;
  const last = await prisma.serverMetric.findFirst({ where: { serverId }, orderBy: { createdAt: "desc" }, select: { saveCreated: true } });
  if (last?.saveCreated && i.saveCreated && last.saveCreated !== i.saveCreated) {
    // A wipe: start a fresh chart, and have the bot read the new seed, size and monuments on its next pass.
    await prisma.serverMetric.deleteMany({ where: { serverId } });
    await prisma.gameServer.update({ where: { id: serverId }, data: { monumentsAt: null } }).catch(() => undefined);
  }
  await prisma.serverMetric.deleteMany({ where: { serverId, createdAt: { lt: new Date(Date.now() - KEEP_MS) } } });
  return prisma.serverMetric.create({
    data: { serverId, players: i.players, maxPlayers: i.maxPlayers, queued: i.queued, entities: i.entities === undefined ? undefined : Math.round(i.entities), fps: i.fps, memoryMb: i.memoryMb === undefined ? undefined : Math.round(i.memoryMb), saveCreated: i.saveCreated },
  });
}

export const SENSOR_RANGES = { "1h": 3600_000, "6h": 6 * 3600_000, "24h": 24 * 3600_000, "7d": KEEP_MS } as const;
export type SensorRange = keyof typeof SENSOR_RANGES;

export async function serverMetrics(serverId: string, range: SensorRange) {
  return prisma.serverMetric.findMany({ where: { serverId, createdAt: { gte: new Date(Date.now() - SENSOR_RANGES[range]) } }, orderBy: { createdAt: "asc" }, take: 3000 });
}
