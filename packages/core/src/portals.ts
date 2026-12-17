import type { Portal } from "@prisma/client";
import { prisma } from "./db";
import { combatLeft } from "./combat";
import { giveKitCommand } from "./delivery";
import { UserError } from "./errors";
import { distance, killPlayerCommand, teleportCommand, type Vec3 } from "./emotes";
import { notify } from "./messages";
import { cooldownLeft, startCooldown } from "./travel";

/**
 * Walk-in portals. The bot calls portalTick() every few seconds for a server with portals: it asks the
 * console where each online player is (printpos) and sends anyone who has just stepped into an entry
 * (or, for two-way portals, the exit) to the other side. A portal only fires when the player walks IN:
 * standing in it, or arriving through it, does nothing until they step out and back in.
 */

export interface PortalDeps {
  send(command: string): Promise<unknown>;
  position(player: string): Promise<Vec3 | null>;
  hasRole(guildId: string, discordId: string, roleId: string): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now?: () => Date;
}

export const MAX_PORTALS = 30;
/** Players checked per tick: printpos is one console command each. */
export const MAX_PLAYERS_PER_TICK = 60;

const entryOf = (p: Portal): Vec3 => ({ x: p.entryX, y: p.entryY, z: p.entryZ });
const exitOf = (p: Portal): Vec3 => ({ x: p.exitX, y: p.exitY, z: p.exitZ });

/** Which side of a portal the position is in ("entry" / "exit"), or null. The exit only counts for two-way portals. */
export function portalSide(p: Pick<Portal, "entryX" | "entryY" | "entryZ" | "exitX" | "exitY" | "exitZ" | "radius" | "twoWay" | "kitOnly">, pos: Vec3): "entry" | "exit" | null {
  if (distance(pos, entryOf(p as Portal)) <= p.radius) return "entry";
  if (p.twoWay && !p.kitOnly && distance(pos, exitOf(p as Portal)) <= p.radius) return "exit";
  return null;
}

/** serverId -> "player|portal|side" for everyone standing in a portal at the last tick. */
const inside = new Map<string, Set<string>>();

export function resetPortalState(serverId?: string) {
  if (serverId) inside.delete(serverId);
  else inside.clear();
}

export async function portalTick(serverId: string, deps: PortalDeps): Promise<number> {
  const now = deps.now?.() ?? new Date();
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
  if (!server) return 0;
  const portals = await prisma.portal.findMany({ where: { serverId, enabled: true } });
  if (!portals.length) {
    inside.delete(serverId);
    return 0;
  }
  const players = await prisma.playerPresence.findMany({ where: { serverId, online: true }, orderBy: { lastSeen: "desc" }, take: MAX_PLAYERS_PER_TICK });
  const first = !inside.has(serverId);
  const before = inside.get(serverId) ?? new Set<string>();
  const after = new Set<string>();
  let used = 0;

  for (const pl of players) {
    const pos = await deps.position(pl.gamertag);
    if (!pos) continue;
    for (const p of portals) {
      const side = portalSide(p, pos);
      if (!side) continue;
      const tag = `${pl.key}|${p.id}|${side}`;
      after.add(tag);
      // Only on walking in; after a bot restart, nobody already standing in a portal is moved.
      if (first || before.has(tag)) continue;
      if (await usePortal(server.guildId, serverId, p, side, pl.gamertag, pl.key, now, deps)) {
        used++;
        // They land in the other side: mark it so a two-way portal doesn't bounce them straight back.
        after.add(`${pl.key}|${p.id}|${side === "entry" ? "exit" : "entry"}`);
      }
      break;
    }
  }
  inside.set(serverId, after);
  return used;
}

async function usePortal(guildId: string, serverId: string, p: Portal, side: "entry" | "exit", gamertag: string, key: string, now: Date, deps: PortalDeps): Promise<boolean> {
  const system = `portal:${p.id}`;
  if ((await cooldownLeft(serverId, key, system, now)) > 0) return false;
  if (!p.kitOnly && (await combatLeft(serverId, gamertag, "teleports", now)) > 0) return false;
  if (p.roleId) {
    const link = await prisma.playerLink.findFirst({ where: { guildId, gamertag: { equals: gamertag, mode: "insensitive" } } });
    if (!link || !(await deps.hasRole(guildId, link.discordId, p.roleId).catch(() => false))) return false;
  }
  await startCooldown(serverId, key, gamertag, system, p.cooldownMin, now);
  if (!p.kitOnly) {
    if (p.killFirst) {
      await deps.send(killPlayerCommand(gamertag));
      await deps.sleep(1500);
    }
    await deps.send(teleportCommand(gamertag, side === "entry" ? exitOf(p) : entryOf(p)));
  }
  if (p.kitName) {
    if (!p.kitOnly) await deps.sleep(500);
    await deps.send(giveKitCommand(gamertag, p.kitName));
  }
  await notify(guildId, "travel.portal", { PlayerName: gamertag, Place: p.name }, { serverIds: [serverId] });
  return true;
}

// ─── Dashboard ──────────────────────────────────────────────────────────────────────────────────────────

const num = (v: unknown, min: number, max: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const int = (v: unknown, min: number, max: number, d: number) => Math.round(num(v, min, max, d));
const text = (v: unknown, max: number) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
const COORD = 10_000;

export async function savePortal(serverId: string, input: Record<string, unknown>, id?: string) {
  const name = text(input.name, 40);
  if (!name) throw new UserError("bad_name", "Give the portal a name.");
  const coord = (k: string) => {
    const v = Number(input[k]);
    if (input[k] === "" || input[k] == null || !Number.isFinite(v)) throw new UserError("no_spot", "Set both spots (use Grab my spot or type the x, y, z).");
    return Math.min(COORD, Math.max(-COORD, v));
  };
  const kitOnly = input.kitOnly === true;
  const kitName = text(input.kitName, 60) || null;
  if (kitOnly && !kitName) throw new UserError("no_kit", "A kit-only portal needs a kit.");
  const entry = { entryX: coord("entryX"), entryY: coord("entryY"), entryZ: coord("entryZ") };
  const exit = kitOnly
    ? { exitX: entry.entryX, exitY: entry.entryY, exitZ: entry.entryZ }
    : { exitX: coord("exitX"), exitY: coord("exitY"), exitZ: coord("exitZ") };
  const radius = num(input.radius, 2, 50, 6);
  if (!kitOnly && distance({ x: entry.entryX, y: entry.entryY, z: entry.entryZ }, { x: exit.exitX, y: exit.exitY, z: exit.exitZ }) <= radius * 2) {
    throw new UserError("too_close", "The exit is inside the entry. Move one of the spots further away.");
  }
  const data = {
    name,
    enabled: input.enabled !== false,
    ...entry,
    ...exit,
    radius,
    twoWay: !kitOnly && input.twoWay === true,
    cooldownMin: int(input.cooldownMin, 0, 10080, 5),
    kitName,
    kitOnly,
    killFirst: !kitOnly && input.killFirst === true,
    roleId: /^\d{17,20}$/.test(String(input.roleId ?? "")) ? String(input.roleId) : null,
  };
  if (id) {
    if (!(await prisma.portal.findFirst({ where: { id, serverId } }))) throw new UserError("not_found", "That portal is gone.");
    return prisma.portal.update({ where: { id }, data });
  }
  if ((await prisma.portal.count({ where: { serverId } })) >= MAX_PORTALS) throw new UserError("too_many", `Up to ${MAX_PORTALS} portals per server.`);
  return prisma.portal.create({ data: { serverId, ...data } });
}
