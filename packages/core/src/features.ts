import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * Feature switches and feature roles. Owners turn a player feature off for the whole server, or
 * lock it to chosen Discord roles. An empty role list means everyone. Staff always pass a role
 * lock, but a feature that is off is off for everyone. The Discord hub, the bot's commands and
 * buttons, and the dashboard all read this one list, so they can't drift.
 */

export type SwitchId =
  | "shop"
  | "market"
  | "games"
  | "daily"
  | "pay"
  | "leaderboards"
  | "pass"
  | "bounties"
  | "rivals"
  | "referrals"
  | "lfg"
  | "tickets"
  | "roles"
  | "teams"
  | "network"
  | "orp"
  | "giveaways"
  | "polls";

export interface FeatureInfo {
  id: SwitchId;
  name: string;
  description: string;
}

export const FEATURES: readonly FeatureInfo[] = [
  { id: "shop", name: "Shop", description: "Buy kits and items with server currency." },
  { id: "market", name: "Marketplace", description: "The KOBA player marketplace." },
  { id: "games", name: "Games", description: "Casino, arcade and 1v1 games." },
  { id: "daily", name: "Daily reward", description: "The free daily claim." },
  { id: "pay", name: "Pay", description: "Send currency to another player." },
  { id: "leaderboards", name: "Leaderboards", description: "Top players." },
  { id: "pass", name: "Battle pass", description: "Tiers, rewards and badges." },
  { id: "bounties", name: "Bounties", description: "Place and collect bounties." },
  { id: "rivals", name: "Rivals", description: "Rival challenges between players." },
  { id: "referrals", name: "Referrals", description: "Invite codes and rewards." },
  { id: "lfg", name: "Looking for group", description: "Find people to play with." },
  { id: "tickets", name: "Support tickets", description: "Private tickets with staff." },
  { id: "roles", name: "Free roles", description: "Self-assign role menus." },
  { id: "teams", name: "Clans", description: "KOBA clans." },
  { id: "network", name: "Partner network", description: "Coins shared with partner servers." },
  { id: "orp", name: "Base protection", description: "Offline raid protection (ORP)." },
  { id: "giveaways", name: "Giveaways", description: "Entering giveaways." },
  { id: "polls", name: "Polls", description: "Voting in polls." },
];

const IDS = new Set<string>(FEATURES.map((f) => f.id));

export function isFeatureId(id: string): id is SwitchId {
  return IDS.has(id);
}

export function featureInfo(id: SwitchId): FeatureInfo {
  return FEATURES.find((f) => f.id === id)!;
}

export interface FeatureSettings {
  off: SwitchId[];
  roles: Partial<Record<SwitchId, string[]>>;
}

/** Reads the stored JSON safely: unknown ids and bad values are dropped. */
export function parseFeatureRoles(raw: unknown): Partial<Record<SwitchId, string[]>> {
  const out: Partial<Record<SwitchId, string[]>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isFeatureId(k) || !Array.isArray(v)) continue;
    const ids = v.filter((x): x is string => typeof x === "string" && /^\d{5,25}$/.test(x)).slice(0, 25);
    if (ids.length) out[k] = ids;
  }
  return out;
}

export async function getFeatureSettings(guildId: string): Promise<FeatureSettings> {
  const g = await prisma.guild.findUnique({ where: { id: guildId }, select: { featuresOff: true, featureRoles: true } });
  return { off: (g?.featuresOff ?? []).filter(isFeatureId), roles: parseFeatureRoles(g?.featureRoles) };
}

/** Turns a feature on or off. Returns the new state (true = on). */
export async function setFeatureOn(guildId: string, id: SwitchId, on: boolean): Promise<boolean> {
  const s = await getFeatureSettings(guildId);
  const off = on ? s.off.filter((x) => x !== id) : [...new Set([...s.off, id])];
  await prisma.guild.update({ where: { id: guildId }, data: { featuresOff: off } });
  return on;
}

/** Sets the roles that may use a feature. An empty list opens it to everyone. */
export async function setFeatureRoles(guildId: string, id: SwitchId, roleIds: string[]): Promise<void> {
  const s = await getFeatureSettings(guildId);
  const roles = { ...s.roles };
  const clean = parseFeatureRoles({ [id]: roleIds })[id];
  if (clean?.length) roles[id] = clean;
  else delete roles[id];
  await prisma.guild.update({ where: { id: guildId }, data: { featureRoles: roles } });
}

/** Saves every switch and role list at once (the dashboard form). */
export async function saveFeatureSettings(guildId: string, s: FeatureSettings): Promise<void> {
  const off = [...new Set(s.off.filter(isFeatureId))];
  await prisma.guild.update({ where: { id: guildId }, data: { featuresOff: off, featureRoles: parseFeatureRoles(s.roles) } });
}

/** Why this member can't use the feature, or null when they can. */
export function featureBlock(s: FeatureSettings, id: SwitchId, roleIds: string[], staff: boolean): string | null {
  const f = featureInfo(id);
  if (s.off.includes(id)) return `${f.name} is turned off on this server.`;
  const need = s.roles[id];
  if (!need?.length || staff) return null;
  if (need.some((r) => roleIds.includes(r))) return null;
  return `${f.name} is only for ${need.map((r) => `<@&${r}>`).join(", ")}.`;
}

/** Throws a UserError when the member can't use the feature. */
export async function requireFeature(guildId: string, id: SwitchId, roleIds: string[], staff: boolean): Promise<void> {
  const why = featureBlock(await getFeatureSettings(guildId), id, roleIds, staff);
  if (why) throw new UserError("feature_blocked", why);
}
