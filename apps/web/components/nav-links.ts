import type { IconName } from "./Icon";

/** Every dashboard page. `tab` ones sit in the phone tab bar; the rest live under More. */
export const LINKS: { href: string; label: string; icon: IconName; tab?: boolean; hint?: string }[] = [
  { href: "", label: "Home", icon: "home", tab: true },
  { href: "/shops", label: "Shops", icon: "shops", tab: true },
  { href: "/currencies", label: "Money", icon: "money", tab: true },
  { href: "/purchases", label: "Sales", icon: "sales", tab: true },
  { href: "/public-page", label: "Public page", icon: "picture", hint: "Avatar, banner, about and social links" },
  { href: "/servers", label: "Servers", icon: "servers", hint: "Connect your RCE servers" },
  { href: "/items", label: "Items", icon: "items", hint: "Hide, rename or add items" },
  { href: "/games", label: "Games", icon: "games", hint: "Bets, limits, channels and your own art" },
  { href: "/killfeed", label: "Killfeed", icon: "weapons", hint: "Kill messages, streaks and money for kills" },
  { href: "/rankings", label: "Rankings", icon: "jackpot", hint: "KOBA Score, tiers and seasons" },
  { href: "/zones", label: "ZORP and ORP", icon: "shield", hint: "Raid protection for every base or each player" },
  { href: "/messages", label: "Messages", icon: "chat", hint: "In-game and Discord messages for every feature" },
  { href: "/broadcasts", label: "Broadcasts", icon: "broadcast", hint: "Send now and timed announcements" },
  { href: "/templates", label: "Templates", icon: "templates", hint: "Roles, channels and permissions in one tap" },
  { href: "/map-watermark", label: "Map watermark", icon: "picture", hint: "Your own mark on your maps (Pro and Max)" },
  { href: "/apps", label: "Connected apps", icon: "plug", hint: "Approve or revoke apps from other developers" },
  { href: "/backup", label: "Backup", icon: "backup", hint: "Download or restore everything" },
  { href: "/settings", label: "Settings", icon: "settings", hint: "Staff roles, link role, log channel" },
];
