import type { TravelSettings } from "@prisma/client";
import { prisma } from "./db";
import type { KillLine } from "./killfeed-template";

/**
 * Combat Lock (ASTRObot parity). A PvP kill locks both players for a short time on that server. While
 * locked they can't teleport (home, teleport points, portals, team teleport and summon), call a
 * Dial-a-Ride vehicle or use kit binds and bag claims, each with its own switch. One lock row per
 * player in PlayerCooldown (system "combat"), so every feature reads the same lock.
 *
 * Only kill lines start a lock: RCE's console has no damage lines we can read.
 */

export const COMBAT_SYSTEM = "combat";
export type CombatFeature = "teleports" | "rides" | "kits";

type CombatRules = Pick<TravelSettings, "combatOn" | "combatSec" | "combatTeleports" | "combatRides" | "combatKits">;
export const DEFAULT_COMBAT: CombatRules = { combatOn: true, combatSec: 45, combatTeleports: true, combatRides: true, combatKits: true };

export async function combatRules(serverId: string): Promise<CombatRules> {
  const s = await prisma.travelSettings.findUnique({ where: { serverId }, select: { combatOn: true, combatSec: true, combatTeleports: true, combatRides: true, combatKits: true } });
  return s ?? DEFAULT_COMBAT;
}

export function combatCovers(rules: CombatRules, feature: CombatFeature): boolean {
  if (!rules.combatOn) return false;
  return feature === "teleports" ? rules.combatTeleports : feature === "rides" ? rules.combatRides : rules.combatKits;
}

/** Locks these players (gamertags) on a server. A longer lock already running is kept. */
export async function flagCombat(serverId: string, gamertags: string[], now = new Date(), rules?: CombatRules): Promise<string[]> {
  const r = rules ?? (await combatRules(serverId));
  if (!r.combatOn || r.combatSec <= 0) return [];
  const until = new Date(now.getTime() + r.combatSec * 1000);
  const names = [...new Map(gamertags.map((g) => g.trim()).filter(Boolean).map((g) => [g.toLowerCase(), g])).entries()];
  for (const [key, gamertag] of names) {
    const have = await prisma.playerCooldown.findUnique({ where: { serverId_key_system: { serverId, key, system: COMBAT_SYSTEM } } });
    if (have && have.until >= until) continue;
    await prisma.playerCooldown.upsert({
      where: { serverId_key_system: { serverId, key, system: COMBAT_SYSTEM } },
      create: { serverId, key, gamertag, system: COMBAT_SYSTEM, until },
      update: { gamertag, until },
    });
  }
  return names.map(([, g]) => g);
}

/** A PvP kill (both sides players, not a suicide) locks the killer and the victim. */
export async function combatFromKill(serverId: string, kill: Pick<KillLine, "killer" | "victim" | "pve" | "killerKind" | "victimKind">, now = new Date()): Promise<string[]> {
  if (kill.pve) return [];
  if ((kill.killerKind && kill.killerKind !== "player") || (kill.victimKind && kill.victimKind !== "player")) return [];
  if (kill.killer.trim().toLowerCase() === kill.victim.trim().toLowerCase()) return [];
  return flagCombat(serverId, [kill.killer, kill.victim], now);
}

/** Milliseconds of Combat Lock left for this player and feature; 0 when free or the switch is off. */
export async function combatLeft(serverId: string, gamertag: string, feature: CombatFeature, now = new Date(), rules?: CombatRules): Promise<number> {
  const r = rules ?? (await combatRules(serverId));
  if (!combatCovers(r, feature)) return 0;
  const row = await prisma.playerCooldown.findUnique({ where: { serverId_key_system: { serverId, key: gamertag.trim().toLowerCase(), system: COMBAT_SYSTEM } } });
  return row && row.until > now ? row.until.getTime() - now.getTime() : 0;
}

/** "12s" for a lock. */
export const combatSeconds = (ms: number) => `${Math.max(1, Math.ceil(ms / 1000))}s`;
