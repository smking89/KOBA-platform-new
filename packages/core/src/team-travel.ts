import type { PlayerLink, TravelSettings } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { combatLeft, combatSeconds } from "./combat";
import { teleportCommand, type Vec3 } from "./emotes";
import { cooldownLeft, startCooldown, timeLeft } from "./travel";

/**
 * Team teleport and team summon (ASTRObot parity), from the player panel in Discord.
 * "Go" moves you to a clanmate. "Summon" asks a clanmate to come to you; they accept in Discord.
 * Teammates are members of the same KOBA clan. Both have to be linked and online on the same game
 * server (both positions read with printpos; a position is never guessed). Combat Lock blocks both.
 */

export type TeamMode = "go" | "summon";

export interface TeamDeps {
  send(serverId: string, command: string): Promise<unknown>;
  /** printpos; null when the console didn't answer. */
  position(serverId: string, player: string): Promise<Vec3 | null>;
  hasRole(guildId: string, discordId: string, roleId: string): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now?: () => Date;
}

const TEAM_SYSTEM = "team";
const STILL_METRES = 2;
const modeName = (m: TeamMode) => (m === "go" ? "Team teleport" : "Team summon");

/** Checks everything that doesn't need the game server: same clan, both linked, the feature is on somewhere, role. */
export async function teamCheck(guildId: string, actorId: string, otherId: string, mode: TeamMode, hasRole: TeamDeps["hasRole"]) {
  if (actorId === otherId) throw new UserError("self", "Pick a clanmate, not yourself.");
  const [a, b] = await Promise.all([prisma.clanMember.findUnique({ where: { userId: actorId } }), prisma.clanMember.findUnique({ where: { userId: otherId } })]);
  if (!a) throw new UserError("no_clan", "Join a clan first: Clan in /menu. Team teleports only work between clanmates.");
  if (!b || b.clanId !== a.clanId) throw new UserError("not_team", "That player isn't in your clan.");
  const [me, them] = await Promise.all([
    prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: actorId } } }),
    prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: otherId } } }),
  ]);
  if (!me) throw new UserError("link", "Link your gamertag first: /link.");
  if (!them) throw new UserError("link_other", "That clanmate hasn't linked a gamertag here.");
  const servers = await prisma.travelSettings.findMany({ where: { server: { guildId }, ...(mode === "go" ? { teamTpOn: true } : { teamSummonOn: true }) } });
  if (!servers.length) throw new UserError("off", `${modeName(mode)} is off on this server.`);
  const roleId = servers.find((s) => s.teamRoleId)?.teamRoleId;
  if (roleId && servers.every((s) => s.teamRoleId) && !(await hasRole(guildId, actorId, roleId).catch(() => false))) {
    throw new UserError("role", `${modeName(mode)} needs the <@&${roleId}> role.`);
  }
  return { me, them, servers };
}

/** Finds the game server where both players are online now (positions from printpos). */
async function sharedServer(servers: TravelSettings[], me: PlayerLink, them: PlayerLink, deps: TeamDeps) {
  for (const s of servers) {
    const [a, b] = await Promise.all([deps.position(s.serverId, me.gamertag), deps.position(s.serverId, them.gamertag)]);
    if (a && b) return { settings: s, mine: a, theirs: b };
  }
  return null;
}

/**
 * Runs the teleport. For "go" the actor moves to the other player; for "summon" the other player (who
 * accepted) moves to the actor. The cooldown is the actor's. Returns what to tell the actor.
 */
export async function teamTeleport(guildId: string, actorId: string, otherId: string, mode: TeamMode, deps: TeamDeps): Promise<string> {
  const now = deps.now?.() ?? new Date();
  const { me, them, servers } = await teamCheck(guildId, actorId, otherId, mode, deps.hasRole);
  const found = await sharedServer(servers, me, them, deps);
  if (!found) throw new UserError("offline", `You and **${them.gamertag}** both need to be online on the same server.`);
  const { settings: s } = found;
  if (s.teamRoleId && !(await deps.hasRole(guildId, actorId, s.teamRoleId).catch(() => false))) throw new UserError("role", `${modeName(mode)} needs the <@&${s.teamRoleId}> role on that server.`);

  const cool = await cooldownLeft(s.serverId, me.gamertag.toLowerCase(), TEAM_SYSTEM, now);
  if (cool > 0) throw new UserError("cooldown", `${modeName(mode)} is ready again in ${timeLeft(cool)}.`);
  const combat = async (at: Date) => {
    for (const p of [me, them]) {
      const left = await combatLeft(s.serverId, p.gamertag, "teleports", at);
      if (left > 0) throw new UserError("combat_locked", `**${p.gamertag}** is Combat Locked after a PvP fight. Try again in ${combatSeconds(left)}.`);
    }
  };
  await combat(now);

  const moved = mode === "go" ? me : them;
  const target = mode === "go" ? them : me;
  const start = mode === "go" ? found.mine : found.theirs;
  await startCooldown(s.serverId, me.gamertag.toLowerCase(), me.gamertag, TEAM_SYSTEM, s.teamCooldownMin, now);
  const clear = () => prisma.playerCooldown.deleteMany({ where: { serverId: s.serverId, key: me.gamertag.toLowerCase(), system: TEAM_SYSTEM } });
  try {
    if (s.teamDelaySec > 0) {
      await deps.send(s.serverId, `say ${moved.gamertag}, teleporting in ${s.teamDelaySec}s. Stand still.`).catch(() => {});
      await deps.sleep(s.teamDelaySec * 1000);
      await combat(new Date(now.getTime() + s.teamDelaySec * 1000));
      const after = await deps.position(s.serverId, moved.gamertag);
      if (!after) throw new UserError("offline", `Couldn't find **${moved.gamertag}** on the server any more.`);
      if (Math.hypot(after.x - start.x, after.y - start.y, after.z - start.z) > STILL_METRES) throw new UserError("moved", `Teleport cancelled: **${moved.gamertag}** moved. Stand still during the wait.`);
    }
    // Where the target is now, not where they were before the wait.
    const dest = await deps.position(s.serverId, target.gamertag);
    if (!dest) throw new UserError("offline", `Couldn't find **${target.gamertag}** on the server any more.`);
    await deps.send(s.serverId, teleportCommand(moved.gamertag, dest));
  } catch (e) {
    await clear();
    throw e;
  }
  return mode === "go" ? `Teleported you to **${them.gamertag}**.` : `**${them.gamertag}** was teleported to you.`;
}

export async function saveTeamCombatSettings(serverId: string, input: Record<string, unknown>) {
  const int = (v: unknown, min: number, max: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const role = typeof input.teamRoleId === "string" && /^\d{5,25}$/.test(input.teamRoleId) ? input.teamRoleId : null;
  const data = {
    combatOn: input.combatOn === true,
    combatSec: int(input.combatSec, 5, 600, 45),
    combatTeleports: input.combatTeleports === true,
    combatRides: input.combatRides === true,
    combatKits: input.combatKits === true,
    teamTpOn: input.teamTpOn === true,
    teamSummonOn: input.teamSummonOn === true,
    teamRoleId: role,
    teamDelaySec: int(input.teamDelaySec, 0, 60, 5),
    teamCooldownMin: int(input.teamCooldownMin, 0, 1440, 5),
  };
  return prisma.travelSettings.upsert({ where: { serverId }, create: { serverId, ...data }, update: data });
}
