import { ActionRowBuilder, StringSelectMenuBuilder } from "discord.js";
import { icon, type IconName } from "../icons";
import { cid } from "../ui";

/** Hub menu data, kept apart from the hub handlers so the player panel can add the rows without an import loop. */

export interface Destination {
  id: string;
  label: string;
  icon: IconName;
  description: string;
  /** a = money and games, b = me and community. Each becomes its own dropdown (25 options max). */
  group: "a" | "b";
}

/** Everything a player can do. /menu is the only player command besides /shop, /play and /link. */
export const PLAYER_DESTINATIONS: Destination[] = [
  { id: "shop", label: "Shop", icon: "shop", description: "Buy kits and items.", group: "a" },
  { id: "market", label: "Marketplace", icon: "shop", description: "Buy and sell with other players.", group: "a" },
  { id: "games", label: "Games", icon: "games", description: "Casino, arcade and 1v1 games.", group: "a" },
  { id: "daily", label: "Daily reward", icon: "daily", description: "Claim your free daily reward.", group: "a" },
  { id: "bal", label: "Wallet", icon: "balance", description: "All your currencies.", group: "a" },
  { id: "bag", label: "Bag", icon: "bag", description: "Claim what you bought or won.", group: "a" },
  { id: "bank", label: "Bank", icon: "balance", description: "Keep coins safe from death and kill steals.", group: "a" },
  { id: "playtime", label: "Playtime and streak", icon: "clock", description: "Time played, playtime pay and your login streak.", group: "a" },
  { id: "pay", label: "Pay a player", icon: "give", description: "Send currency to another member.", group: "a" },
  { id: "redeem", label: "Redeem a code", icon: "gem", description: "Use a redeem code.", group: "a" },
  { id: "top", label: "Leaderboards", icon: "top", description: "Top players.", group: "a" },
  { id: "rank", label: "My rank", icon: "top", description: "Your rank, level, XP and prestige.", group: "a" },
  { id: "pass", label: "Battle pass", icon: "top", description: "Your tier, XP and rewards.", group: "a" },
  { id: "badges", label: "Badges", icon: "gem", description: "Badges you've earned.", group: "a" },
  { id: "bounties", label: "Bounties", icon: "weapons", description: "See and place bounties.", group: "a" },
  { id: "rivals", label: "Rivals", icon: "duel", description: "Race a player to a number of kills.", group: "a" },
  { id: "network", label: "Partner network", icon: "balance", description: "Coins shared with partner servers.", group: "a" },
  { id: "link", label: "Link gamertag", icon: "link", description: "Connect your console gamertag.", group: "b" },
  { id: "unlink", label: "Unlink gamertag", icon: "cross", description: "Remove your linked gamertag here.", group: "b" },
  { id: "lfg", label: "Looking for group", icon: "lfg", description: "Find people to play with, or post a group.", group: "b" },
  { id: "team", label: "Clan", icon: "player", description: "Your KOBA clan.", group: "b" },
  { id: "tteam", label: "Team teleport", icon: "player", description: "Go to a clanmate, or summon one to you.", group: "b" },
  { id: "roles", label: "Free roles", icon: "player", description: "Pick pings, platform and more.", group: "b" },
  { id: "refer", label: "Referrals", icon: "link", description: "Your invite code, or use a friend's.", group: "b" },
  { id: "invites", label: "Invites", icon: "link", description: "Who you invited and the top inviters.", group: "b" },
  { id: "raid", label: "Raid alerts", icon: "warning", description: "Get a DM when your base's RF sensor goes off.", group: "b" },
  { id: "orp", label: "Base protection", icon: "server", description: "Protect your base while offline.", group: "b" },
  { id: "strikes", label: "My strikes", icon: "warning", description: "See strikes and appeal them.", group: "b" },
  { id: "wipe", label: "Wipes", icon: "clock", description: "When each server last wiped.", group: "b" },
  { id: "ticket", label: "Support", icon: "ticket", description: "Open a private ticket with staff.", group: "b" },
];

export const opt = (d: Destination | Omit<Destination, "group">) => {
  const e = icon(d.icon);
  return { label: d.label, value: d.id, description: d.description.slice(0, 100), ...(e ? { emoji: e } : {}) };
};

/** The two dropdown rows under the posted player panel and the private player menu. */
export function playerHubRows(destinations: Destination[] = PLAYER_DESTINATIONS) {
  const rows: ActionRowBuilder<StringSelectMenuBuilder>[] = [];
  for (const [group, placeholder] of [
    ["a", "Money, games and rewards"],
    ["b", "Me, community and support"],
  ] as const) {
    const list = destinations.filter((d) => d.group === group).slice(0, 25);
    if (list.length) rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(cid("hub", "go", group)).setPlaceholder(placeholder).addOptions(list.map(opt))));
  }
  return rows;
}
