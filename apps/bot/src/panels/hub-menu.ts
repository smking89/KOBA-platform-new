import { ActionRowBuilder, StringSelectMenuBuilder } from "discord.js";
import { icon, type IconName } from "../icons";
import { cid } from "../ui";

/** Hub menu data, kept apart from the hub handlers so the player panel can add the row without an import loop. */

export interface Destination {
  id: string;
  label: string;
  icon: IconName;
  description: string;
}

export const PLAYER_DESTINATIONS: Destination[] = [
  { id: "shop", label: "Shop", icon: "shop", description: "Buy kits and items." },
  { id: "market", label: "Marketplace", icon: "shop", description: "Buy and sell with other players." },
  { id: "games", label: "Games", icon: "games", description: "Casino, arcade and 1v1 games." },
  { id: "daily", label: "Daily reward", icon: "daily", description: "Claim your free daily reward." },
  { id: "bal", label: "Wallet", icon: "balance", description: "All your currencies." },
  { id: "bag", label: "Bag", icon: "bag", description: "Claim what you bought or won." },
  { id: "top", label: "Leaderboards", icon: "top", description: "Top players." },
  { id: "pass", label: "Battle pass", icon: "top", description: "Your tier, XP and rewards." },
  { id: "badges", label: "Badges", icon: "gem", description: "Badges you've earned." },
  { id: "bounties", label: "Bounties", icon: "weapons", description: "See and place bounties." },
  { id: "lfg", label: "Looking for group", icon: "lfg", description: "Find people to play with." },
  { id: "team", label: "Clan", icon: "player", description: "Your KOBA clan." },
  { id: "roles", label: "Free roles", icon: "player", description: "Pick pings, platform and more." },
  { id: "network", label: "Partner network", icon: "balance", description: "Coins shared with partner servers." },
  { id: "orp", label: "Base protection", icon: "server", description: "Protect your base while offline." },
  { id: "strikes", label: "My strikes", icon: "warning", description: "See strikes and appeal them." },
  { id: "wipe", label: "Wipes", icon: "clock", description: "When each server last wiped." },
  { id: "link", label: "Link gamertag", icon: "link", description: "Connect your console gamertag." },
  { id: "ticket", label: "Support", icon: "ticket", description: "Open a private ticket with staff." },
];

export const opt = (d: Destination) => {
  const e = icon(d.icon);
  return { label: d.label, value: d.id, description: d.description.slice(0, 100), ...(e ? { emoji: e } : {}) };
};


/** The dropdown row added under the posted player panel and the private player hub. */
export function playerHubRow(destinations: Destination[] = PLAYER_DESTINATIONS) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(cid("hub", "go")).setPlaceholder("Everything else: pick where to go").addOptions(destinations.slice(0, 25).map(opt)),
  );
}

