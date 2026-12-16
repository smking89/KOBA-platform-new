import type { ChatInputCommandInteraction, Interaction } from "discord.js";
import { type SwitchId, featureBlock, getFeatureSettings } from "@kobabot/core";
import { errorEmbed, isStaff, memberRoleIds, PRIVATE } from "./ui";

/**
 * Maps a slash command or a panel button to the feature it belongs to, so a feature that is
 * off (or locked to roles) is blocked everywhere: commands, posted panels and the hub.
 * Commands and buttons not listed here (link, balance, bag, help, staff tools) are never blocked.
 */

const COMMAND_FEATURE: Record<string, SwitchId> = {
  play: "games",
  pay: "pay",
  top: "leaderboards",
  team: "teams",
  lfg: "lfg",
  ticket: "tickets",
  roles: "roles",
  refer: "referrals",
  bounty: "bounties",
  rival: "rivals",
};

const ME_FEATURE: Record<string, SwitchId> = { daily: "daily", pass: "pass", badges: "pass", network: "network", orp: "orp" };

/** customId prefix (kb:<prefix>:...) → feature. */
const COMPONENT_FEATURE: Record<string, SwitchId> = {
  buy: "shop",
  buyok: "shop",
  shop: "shop",
  g: "games",
  a: "games",
  lfg: "lfg",
  bt: "bounties",
  rv: "rivals",
  bp: "pass",
  nw: "network",
  gw: "giveaways",
  pl: "polls",
  rm: "roles",
  top: "leaderboards",
};

/** Player panel buttons (kb:p:<action>) → feature. */
const PLAYER_BUTTON_FEATURE: Record<string, SwitchId> = {
  shop: "shop",
  daily: "daily",
  top: "leaderboards",
  games: "games",
  orp: "orp",
  orpoff: "orp",
  roles: "roles",
  network: "network",
};

/** Hub destinations → feature (see panels/hub.ts). */
export const HUB_FEATURE: Record<string, SwitchId> = {
  shop: "shop",
  market: "market",
  games: "games",
  daily: "daily",
  top: "leaderboards",
  pass: "pass",
  badges: "pass",
  bounties: "bounties",
  lfg: "lfg",
  ticket: "tickets",
  roles: "roles",
  team: "teams",
  network: "network",
  orp: "orp",
};

function commandFeature(i: ChatInputCommandInteraction): SwitchId | null {
  if (i.commandName === "me") return ME_FEATURE[i.options.getSubcommand(false) ?? ""] ?? null;
  if (i.commandName === "shop") return i.options.getSubcommand(false) === "market" ? "market" : "shop";
  return COMMAND_FEATURE[i.commandName] ?? null;
}

export function interactionFeature(i: Interaction): SwitchId | null {
  if (i.isChatInputCommand()) return commandFeature(i);
  if (!("customId" in i) || typeof i.customId !== "string" || !i.customId.startsWith("kb:")) return null;
  const parts = i.customId.split(":").slice(1);
  // Ticket staff buttons (claim, close) stay usable; only opening a ticket is a player feature.
  if (parts[0] === "tk") return parts[1] === "open" ? "tickets" : null;
  if (parts[0] === "p") return PLAYER_BUTTON_FEATURE[parts[1] ?? ""] ?? null;
  if (parts[0] === "hub" && parts[1] === "go" && i.isStringSelectMenu()) return HUB_FEATURE[i.values[0] ?? ""] ?? null;
  return COMPONENT_FEATURE[parts[0] ?? ""] ?? null;
}

/**
 * Replies with the reason and returns true when the interaction's feature is blocked for this
 * member. Staff are only looked up when a role lock applies.
 */
export async function blockedByFeature(i: Interaction): Promise<boolean> {
  if (!i.inGuild() || !i.isRepliable()) return false;
  const feature = interactionFeature(i);
  if (!feature) return false;
  const s = await getFeatureSettings(i.guildId);
  if (!s.off.includes(feature) && !s.roles[feature]?.length) return false;
  const staff = s.off.includes(feature) ? false : await isStaff(i.guildId, i.member, i.memberPermissions);
  const why = featureBlock(s, feature, memberRoleIds(i.member), staff);
  if (!why) return false;
  await i.reply({ embeds: [errorEmbed(why)], allowedMentions: { parse: [] }, ...PRIVATE }).catch(() => {});
  return true;
}
