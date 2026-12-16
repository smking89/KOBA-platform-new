import type { LayoutInput, PermissionName } from "./layout";

/**
 * Server templates as modules. Each module adds the roles, categories and channels for one
 * part of KOBAbot. Sets are ready-made module lists. Owners can add or remove one module at a
 * time and recolour the roles. Browser-safe: no zod, Prisma or Node imports.
 */

export type ModuleId = "core" | "support" | "economy" | "games" | "pvp" | "community" | "progress" | "partners" | "creator" | "staff";

export interface ServerModule {
  id: ModuleId;
  name: string;
  icon: string;
  description: string;
  /** Always included; can't be removed. */
  required?: boolean;
  layout: { roles: NonNullable<LayoutInput["roles"]>; categories: NonNullable<LayoutInput["categories"]> };
}

export interface ModuleSet {
  id: string;
  name: string;
  description: string;
  modules: ModuleId[];
  /** Only for the official KOBA Discord: applies the official template instead. */
  officialTemplateId?: string;
}

const EVERYONE = "@everyone";
const STAFF: PermissionName[] = ["KickMembers", "BanMembers", "ModerateMembers", "ManageMessages", "ManageNicknames", "ViewAuditLog", "MuteMembers", "MoveMembers", "ManageThreads"];
const OWNER: PermissionName[] = [...STAFF, "ManageGuild", "ManageRoles", "ManageChannels", "MentionEveryone"];
const readOnly = (...posters: string[]) => [
  { role: EVERYONE, deny: ["SendMessages", "CreatePublicThreads"] as PermissionName[] },
  ...posters.map((role) => ({ role, allow: ["SendMessages"] as PermissionName[] })),
];
const privateTo = (...roles: string[]) => [
  { role: EVERYONE, deny: ["ViewChannel"] as PermissionName[] },
  ...roles.map((role) => ({ role, allow: ["ViewChannel", "SendMessages", "ReadMessageHistory", "Connect", "Speak"] as PermissionName[] })),
];
const STAFF_ROLES = ["Owner", "Admin", "Moderator"];

export const SERVER_MODULES: ServerModule[] = [
  {
    id: "core",
    name: "Core",
    icon: "home",
    required: true,
    description: "Start here (rules, verify, welcome, link your gamertag), the player panel and general chat.",
    layout: {
      roles: [
        { name: "Owner", color: "#E10600", hoist: true, permissions: OWNER },
        { name: "Admin", color: "#FF3B30", hoist: true, permissions: STAFF },
        { name: "Moderator", color: "#FF7A00", hoist: true, permissions: ["ManageMessages", "ModerateMembers", "MuteMembers", "ManageThreads"] },
        { name: "Veteran", color: "#F59E0B", hoist: true },
        { name: "Regular", color: "#60A5FA" },
        { name: "Linked", color: "#4ADE80" },
        { name: "Verified", color: "#E5E5E5" },
        { name: "Xbox", color: "#22C55E" },
        { name: "PlayStation", color: "#3B82F6" },
        { name: "Steam", color: "#94A3B8" },
        { name: "Member", color: "#A3A3A3" },
      ],
      categories: [
        {
          name: "Start here",
          channels: [
            { name: "rules", overwrites: readOnly("Owner", "Admin") },
            { name: "announcements", type: "announcement", overwrites: readOnly("Owner", "Admin") },
            { name: "verify", topic: "Press Verify, type the code, then pick where you play", panel: "verify", overwrites: readOnly() },
            { name: "welcome", overwrites: readOnly() },
            { name: "link-gamertag", topic: "Type /link and your gamertag to start earning", overwrites: readOnly() },
            { name: "wipe-info", overwrites: readOnly("Owner", "Admin") },
            { name: "server-status", overwrites: readOnly() },
          ],
        },
        {
          name: "Play",
          channels: [{ name: "player-panel", topic: "Everything players do: balance, pay, rank, daily, pass and more. Or type /menu", panel: "player", overwrites: readOnly() }],
        },
        { name: "Chat", channels: [{ name: "general" }, { name: "bot-commands", slowmode: 5 }, { name: "General", type: "voice" }] },
      ],
    },
  },
  {
    id: "support",
    name: "Support",
    icon: "chat",
    description: "The support ticket panel, a help channel and ticket logs for staff.",
    layout: {
      roles: [{ name: "Support Team", color: "#FFFFFF", hoist: true, permissions: ["ManageMessages", "ManageThreads", "MuteMembers"] }],
      categories: [
        { name: "Play", channels: [{ name: "support", topic: "Open a ticket to talk to staff", panel: "tickets", overwrites: readOnly() }] },
        { name: "Chat", channels: [{ name: "help-desk", slowmode: 10 }] },
        { name: "Staff", overwrites: privateTo(...STAFF_ROLES, "Support Team"), channels: [{ name: "ticket-logs" }, { name: "Support", type: "voice" }] },
      ],
    },
  },
  {
    id: "economy",
    name: "Economy",
    icon: "money",
    description: "The shop panels, purchases, trading and auctions with your server currencies.",
    layout: {
      roles: [{ name: "Banker", color: "#FFB800", permissions: [] }],
      categories: [
        { name: "Play", channels: [{ name: "shop", topic: "Buy kits and items. Or type /shop", panel: "shops", overwrites: readOnly() }] },
        { name: "Economy", channels: [{ name: "purchases", overwrites: readOnly() }, { name: "trading", slowmode: 30 }, { name: "auctions", overwrites: readOnly() }] },
        { name: "Staff", overwrites: privateTo(...STAFF_ROLES, "Banker"), channels: [{ name: "shop-logs" }] },
      ],
    },
  },
  {
    id: "games",
    name: "Games",
    icon: "games",
    description: "The games panel, game chat and a big-wins feed. Virtual currency only.",
    layout: {
      roles: [],
      categories: [
        { name: "Play", channels: [{ name: "games", topic: "Coin flip, slots, blackjack and more. Or type /play", panel: "games", overwrites: readOnly() }] },
        { name: "Games", channels: [{ name: "game-chat", slowmode: 3 }, { name: "big-wins", overwrites: readOnly() }] },
      ],
    },
  },
  {
    id: "pvp",
    name: "PvP",
    icon: "skull",
    description: "Killfeed, raid alerts, base protection info, bounties and clips.",
    layout: {
      roles: [{ name: "Raid Alerts", color: "#F43F5E", mentionable: true }],
      categories: [
        { name: "PvP", channels: [{ name: "killfeed", overwrites: readOnly() }, { name: "raid-alerts", overwrites: readOnly() }, { name: "base-protection", topic: "ZORP and ORP info", overwrites: readOnly("Owner", "Admin") }, { name: "bounties", overwrites: readOnly() }, { name: "pvp-clips", slowmode: 30 }] },
      ],
    },
  },
  {
    id: "community",
    name: "Community",
    icon: "users",
    description: "The looking-for-group panel, clans, media and squad voice rooms.",
    layout: {
      roles: [{ name: "Clan Leader", color: "#22D3EE", mentionable: true }],
      categories: [
        { name: "Play", channels: [{ name: "lfg", topic: "Find people to play with", panel: "lfg", overwrites: readOnly() }] },
        { name: "Community", channels: [{ name: "clans", slowmode: 30 }, { name: "media", slowmode: 30 }, { name: "Squad 1", type: "voice" }, { name: "Squad 2", type: "voice" }] },
      ],
    },
  },
  {
    id: "progress",
    name: "Progress",
    icon: "rank",
    description: "Leaderboards, level-ups, daily rewards and the battle pass.",
    layout: {
      roles: [{ name: "VIP", color: "#A855F7", hoist: true }],
      categories: [{ name: "Progress", channels: [{ name: "leaderboards", overwrites: readOnly() }, { name: "level-ups", overwrites: readOnly() }, { name: "daily-rewards", overwrites: readOnly() }, { name: "battle-pass", overwrites: readOnly() }] }],
    },
  },
  {
    id: "partners",
    name: "Partners",
    icon: "link",
    description: "Partner feed, shared events and a private partner chat, for a network of servers.",
    layout: {
      roles: [{ name: "Partner", color: "#38BDF8", hoist: true, mentionable: true }],
      categories: [
        { name: "Partners", channels: [{ name: "partner-feed", overwrites: readOnly("Owner", "Admin") }, { name: "partner-events", overwrites: readOnly("Owner", "Admin") }, { name: "partner-chat", overwrites: privateTo(...STAFF_ROLES, "Partner") }] },
      ],
    },
  },
  {
    id: "creator",
    name: "Creator",
    icon: "broadcast",
    description: "Going live alerts, clips and a private creator chat.",
    layout: {
      roles: [{ name: "Content Creator", color: "#EC4899", hoist: true, mentionable: true }, { name: "Live Alerts", color: "#F9A8D4", mentionable: true }],
      categories: [
        { name: "Creators", channels: [{ name: "going-live", overwrites: readOnly("Content Creator", "Owner") }, { name: "clips-and-media", slowmode: 30 }, { name: "creator-chat", overwrites: privateTo(...STAFF_ROLES, "Content Creator") }] },
      ],
    },
  },
  {
    id: "staff",
    name: "Staff",
    icon: "lock",
    required: true,
    description: "Private Staff area (staff panel, staff chat, staff log) and a private Owner area (owner panel, bot log).",
    layout: {
      roles: [],
      categories: [
        { name: "Staff", overwrites: privateTo(...STAFF_ROLES), channels: [{ name: "staff-panel", panel: "staff" }, { name: "staff-chat" }, { name: "staff-log" }, { name: "Staff", type: "voice" }] },
        { name: "Owner", overwrites: privateTo("Owner", "Admin"), channels: [{ name: "owner-panel", panel: "owner" }, { name: "bot-logs" }] },
      ],
    },
  },
];

/** Ready-made servers. Every one gets Start here, Play, Chat and the private Staff and Owner areas. */
export const MODULE_SETS: ModuleSet[] = [
  { id: "starter", name: "Starter", description: "A small server: Start here, the player panel, support tickets and the staff and owner panels.", modules: ["core", "support", "staff"] },
  { id: "pvp", name: "PvP server", description: "One RCE server: shops, games, killfeed, raids, bounties, LFG and the battle pass. The default.", modules: ["core", "support", "economy", "games", "pvp", "community", "progress", "staff"] },
  { id: "network", name: "Multi-server network", description: "Several servers or partners under one Discord, with shared events and a partner chat.", modules: ["core", "support", "economy", "games", "pvp", "community", "progress", "partners", "staff"] },
  { id: "creator", name: "Creator / community", description: "For streamers and communities: live alerts, clips, games, LFG and the battle pass.", modules: ["core", "support", "games", "community", "progress", "creator", "staff"] },
  { id: "koba-hq", name: "KOBA HQ", description: "The official KOBA Discord only.", modules: [], officialTemplateId: "koba-official" },
];
export const DEFAULT_SET = "pvp";

export function getModule(id: string): ServerModule | undefined {
  return SERVER_MODULES.find((m) => m.id === id);
}

/** Module ids in display order, required ones added, unknown ones dropped. */
export function normaliseModules(ids: readonly string[]): ModuleId[] {
  const want = new Set(ids);
  return SERVER_MODULES.filter((m) => m.required || want.has(m.id)).map((m) => m.id);
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Every role the modules create, with its default colour. */
export function moduleRoles(ids: readonly string[]): { name: string; color: string; module: ModuleId }[] {
  const out = new Map<string, { name: string; color: string; module: ModuleId }>();
  for (const id of normaliseModules(ids)) for (const r of getModule(id)!.layout.roles) if (!out.has(r.name)) out.set(r.name, { name: r.name, color: r.color ?? "#99AAB5", module: id });
  return [...out.values()];
}

/**
 * One layout from a list of modules. Roles are deduplicated by name (colours can be changed),
 * and categories with the same name are merged, keeping each channel once.
 */
export function composeLayout(ids: readonly string[], colors: Record<string, string> = {}): Required<Pick<LayoutInput, "roles" | "categories">> {
  const roles: NonNullable<LayoutInput["roles"]> = [];
  const cats = new Map<string, { name: string; overwrites: NonNullable<NonNullable<LayoutInput["categories"]>[number]["overwrites"]>; channels: NonNullable<NonNullable<LayoutInput["categories"]>[number]["channels"]> }>();
  for (const id of normaliseModules(ids)) {
    const m = getModule(id)!;
    for (const r of m.layout.roles) {
      if (roles.some((x) => x.name === r.name)) continue;
      const c = colors[r.name];
      roles.push({ ...r, color: c && HEX.test(c) ? c : r.color });
    }
    for (const c of m.layout.categories) {
      const have = cats.get(c.name.toLowerCase());
      if (!have) {
        cats.set(c.name.toLowerCase(), { name: c.name, overwrites: [...(c.overwrites ?? [])], channels: [...(c.channels ?? [])] });
        continue;
      }
      for (const o of c.overwrites ?? []) {
        const same = have.overwrites.find((x) => x.role === o.role);
        if (!same) have.overwrites.push(o);
        else {
          same.allow = [...new Set([...(same.allow ?? []), ...(o.allow ?? [])])];
          same.deny = [...new Set([...(same.deny ?? []), ...(o.deny ?? [])])];
        }
      }
      for (const ch of c.channels ?? []) if (!have.channels.some((x) => x.name === ch.name)) have.channels.push(ch);
    }
  }
  // The private Staff and Owner areas go last.
  const last = (n: string) => (n === "Owner" ? 2 : n === "Staff" ? 1 : 0);
  const categories = [...cats.values()].sort((a, b) => last(a.name) - last(b.name));
  // The staff panel sits at the top of Staff, above channels other modules added.
  for (const c of categories) if (c.name === "Staff") c.channels.sort((a, b) => Number(!a.panel) - Number(!b.panel));
  return { roles, categories };
}

/**
 * What removing one module takes away: its channels that no other installed module also uses,
 * and its categories once they'd be empty. Roles are kept, since members may hold them.
 */
export function moduleRemoval(installed: readonly string[], remove: string): { channels: { category: string; name: string; type: string }[]; categories: string[] } {
  const m = getModule(remove);
  if (!m || m.required) return { channels: [], categories: [] };
  const rest = composeLayout(normaliseModules(installed).filter((x) => x !== remove));
  const channels: { category: string; name: string; type: string }[] = [];
  const categories: string[] = [];
  for (const c of m.layout.categories) {
    const keep = rest.categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
    for (const ch of c.channels ?? []) if (!keep?.channels?.some((x) => x.name === ch.name)) channels.push({ category: c.name, name: ch.name, type: ch.type ?? "text" });
    if (!keep) categories.push(c.name);
  }
  return { channels, categories };
}
