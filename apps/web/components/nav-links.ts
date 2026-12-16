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
  { href: "/travel", label: "Teleports and binds", icon: "map", hint: "Home, teleport points and emote binds in game" },
  { href: "/builders", label: "World builders", icon: "construction", hint: "Node pyramids, signs, bridges and spawn groups" },
  { href: "/automations", label: "Automation", icon: "clock", hint: "Wipe-day scripts, random drops, restart warnings, Skip Night" },
  { href: "/events", label: "KOBA events", icon: "flag", hint: "King of the Ring, Gun Game, Wipe Day Race, Mystery Box and more" },
  { href: "/messages", label: "Messages", icon: "chat", hint: "In-game and Discord messages for every feature" },
  { href: "/lfg", label: "Looking for group", icon: "users", hint: "LFG channel, ping role, group size" },
  { href: "/tickets", label: "Support tickets", icon: "chat", hint: "Private help channels, topics and transcripts" },
  { href: "/giveaways", label: "Giveaways", icon: "gift", hint: "Prizes, winners, entry role" },
  { href: "/polls", label: "Polls", icon: "chat", hint: "Questions with vote buttons" },
  { href: "/roles", label: "Self-assign roles", icon: "users", hint: "Role menus players pick from" },
  { href: "/pass", label: "Battle pass", icon: "rank", hint: "Seasons, XP and tier rewards" },
  { href: "/partners", label: "Partnerships", icon: "users", hint: "Team up with other servers" },
  { href: "/networks", label: "Partner networks", icon: "money", hint: "One currency shared with partner servers" },
  { href: "/rewards", label: "Referrals, codes and bounties", icon: "tag", hint: "Invite rewards, redeem codes, bounty rules" },
  { href: "/broadcasts", label: "Broadcasts", icon: "broadcast", hint: "Send now and timed announcements" },
  { href: "/templates", label: "Templates", icon: "templates", hint: "Roles, channels and permissions in one tap" },
  { href: "/map-watermark", label: "Map watermark", icon: "picture", hint: "Your own mark on your maps (Pro and Max)" },
  { href: "/apps", label: "Connected apps", icon: "plug", hint: "Approve or revoke apps from other developers" },
  { href: "/backup", label: "Backup", icon: "backup", hint: "Download or restore everything" },
  { href: "/staff", label: "Staff", icon: "users", hint: "Roles, volunteer or paid, shifts, clock-in and assignments" },
  { href: "/strikes", label: "Strikes", icon: "warning", hint: "3-strike rule, proof and appeals" },
  { href: "/settings", label: "Settings", icon: "settings", hint: "Staff roles, link role, log channel" },
];

/** KOBA's free tools. They are public pages, linked from the dashboard too. */
export const TOOLS: { href: string; icon: IconName; title: string; text: string }[] = [
  { href: "/kits", icon: "kit", title: "Kit builder", text: "Build kits by picture with skins, copy the commands or send them to your server." },
  { href: "/tools/gradient-text", icon: "style", title: "Text styler", text: "Gradients, colours and sizes for in-game messages, with a live preview." },
  { href: "/maps", icon: "map", title: "KOBA Maps", text: "Preview seeds, sizes and terrain settings on a map with a grid. Download or share it." },
  { href: "/maps/builder", icon: "edit", title: "Map builder", text: "Describe a map in a few words, like big snowy island with rivers, and get the boot commands." },
  { href: "/tools/seed", icon: "seed", title: "Seed generator", text: "Roll a random map seed and pick a world size." },
  { href: "/tools/terrain", icon: "map", title: "Terrain settings", text: "Tune hills, coasts, biomes and rivers, then copy the boot commands." },
  { href: "/tools/parser", icon: "code", title: "Log parser generator", text: "Turn a console line into a pattern with named fields for bots and scripts." },
];
