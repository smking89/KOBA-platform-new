import { EVERYONE, parseLayout, type Layout, type LayoutInput, type PermissionName } from "./layout";

/**
 * Prebuilt Discord server templates. Each creates coloured roles, categories, channels and
 * permissions, and can post KOBAbot panels into the channels it creates. Applying a template
 * only adds what is missing: it never deletes or renames existing roles or channels.
 */
export interface PrebuiltTemplate {
  id: string;
  name: string;
  description: string;
  audience: string;
  /** Only the official KOBA Discord (KOBA_OFFICIAL_GUILD_ID) can use it. */
  officialOnly?: boolean;
  layout: Layout;
}

const STAFF_PERMS: PermissionName[] = ["KickMembers", "BanMembers", "ModerateMembers", "ManageMessages", "ManageNicknames", "ViewAuditLog", "MuteMembers", "MoveMembers", "ManageThreads"];
const OWNER_PERMS: PermissionName[] = [...STAFF_PERMS, "ManageGuild", "ManageRoles", "ManageChannels", "MentionEveryone"];

/** Everyone can read, only these roles can post. */
const readOnly = (...posters: string[]) => [
  { role: EVERYONE, deny: ["SendMessages", "CreatePublicThreads"] as PermissionName[] },
  ...posters.map((role) => ({ role, allow: ["SendMessages"] as PermissionName[] })),
];
/** Only these roles can see it. */
const privateTo = (...roles: string[]) => [
  { role: EVERYONE, deny: ["ViewChannel"] as PermissionName[] },
  ...roles.map((role) => ({ role, allow: ["ViewChannel", "SendMessages", "ReadMessageHistory", "Connect", "Speak"] as PermissionName[] })),
];
/** Members who linked their gamertag can see it; everyone else can't. */
const linkedOnly = (linkRole: string) => privateTo(linkRole);

function t(id: string, name: string, audience: string, description: string, layout: LayoutInput, officialOnly = false): PrebuiltTemplate {
  return { id, name, audience, description, officialOnly, layout: parseLayout(layout) };
}

export const PREBUILT_TEMPLATES: readonly PrebuiltTemplate[] = [
  t(
    "koba-official",
    "KOBA Official HQ",
    "The official KOBA Discord",
    "Home of KOBAbot: support, partner servers, creators, beta testing and staff tools.",
    {
      roles: [
        { name: "KOBA Founder", color: "#E10600", hoist: true, permissions: OWNER_PERMS },
        { name: "KOBA Dev", color: "#FF3B30", hoist: true, permissions: OWNER_PERMS },
        { name: "KOBA Staff", color: "#B00000", hoist: true, permissions: STAFF_PERMS },
        { name: "Support Team", color: "#FFFFFF", hoist: true, permissions: ["ManageMessages", "ManageThreads", "MuteMembers"] },
        { name: "Partner Server Owner", color: "#FFB800", hoist: true, mentionable: true },
        { name: "Content Creator", color: "#A855F7", hoist: true, mentionable: true },
        { name: "Beta Tester", color: "#22D3EE", mentionable: true },
        { name: "Linked", color: "#4ADE80" },
        { name: "Member", color: "#A3A3A3" },
      ],
      categories: [
        {
          name: "Welcome",
          channels: [
            { name: "rules", overwrites: readOnly("KOBA Founder", "KOBA Staff") },
            { name: "announcements", type: "announcement", overwrites: readOnly("KOBA Founder", "KOBA Dev") },
            { name: "changelog", type: "announcement", overwrites: readOnly("KOBA Dev") },
            { name: "roadmap", overwrites: readOnly("KOBA Founder", "KOBA Dev") },
          ],
        },
        {
          name: "KOBAbot",
          channels: [
            { name: "get-started", topic: "Set up KOBAbot on your server", panel: "setup", overwrites: readOnly() },
            { name: "player-panel", panel: "player", overwrites: readOnly() },
            { name: "showcase", topic: "Show off your shops and panels", slowmode: 30 },
          ],
        },
        {
          name: "Support",
          channels: [
            { name: "help", topic: "Ask anything about KOBAbot", slowmode: 10 },
            { name: "bug-reports", slowmode: 30 },
            { name: "feature-requests", slowmode: 60 },
            { name: "support-voice", type: "voice" },
          ],
        },
        {
          name: "Community",
          channels: [
            { name: "general" },
            { name: "lfg", panel: "lfg", overwrites: readOnly() },
            { name: "clips-and-media", slowmode: 30 },
            { name: "General", type: "voice" },
          ],
        },
        {
          name: "Partners",
          overwrites: privateTo("Partner Server Owner", "KOBA Staff"),
          channels: [{ name: "partner-chat" }, { name: "partner-updates", overwrites: readOnly("KOBA Founder", "KOBA Dev") }],
        },
        {
          name: "Creators",
          overwrites: privateTo("Content Creator", "KOBA Staff"),
          channels: [{ name: "creator-chat" }, { name: "going-live" }],
        },
        {
          name: "Beta",
          overwrites: privateTo("Beta Tester", "KOBA Dev"),
          channels: [{ name: "beta-chat" }, { name: "beta-bugs" }],
        },
        {
          name: "Staff",
          overwrites: privateTo("KOBA Founder", "KOBA Dev", "KOBA Staff", "Support Team"),
          channels: [{ name: "staff-chat" }, { name: "staff-panel", panel: "staff" }, { name: "bot-logs" }, { name: "Staff", type: "voice" }],
        },
      ],
    },
    true,
  ),
  t(
    "single-server",
    "Single server community",
    "One RCE server, small to medium community",
    "Everything a single server needs: rules, wipe news, shop, LFG, killfeed and staff area.",
    {
      roles: [
        { name: "Owner", color: "#E10600", hoist: true, permissions: OWNER_PERMS },
        { name: "Admin", color: "#FF5A36", hoist: true, permissions: STAFF_PERMS },
        { name: "Moderator", color: "#F59E0B", hoist: true, permissions: ["KickMembers", "ModerateMembers", "ManageMessages", "MuteMembers"] },
        { name: "VIP", color: "#FACC15", hoist: true, mentionable: true },
        { name: "Linked", color: "#4ADE80" },
        { name: "Player", color: "#A3A3A3" },
      ],
      categories: [
        {
          name: "Info",
          channels: [
            { name: "rules", overwrites: readOnly("Owner", "Admin") },
            { name: "announcements", type: "announcement", overwrites: readOnly("Owner", "Admin") },
            { name: "wipe-schedule", overwrites: readOnly("Owner", "Admin") },
            { name: "link-your-gamertag", panel: "player", overwrites: readOnly() },
          ],
        },
        {
          name: "Server",
          overwrites: linkedOnly("Linked"),
          channels: [
            { name: "shop", panel: "shops", overwrites: readOnly() },
            { name: "killfeed", overwrites: readOnly() },
            { name: "server-chat", overwrites: readOnly() },
          ],
        },
        {
          name: "Community",
          channels: [
            { name: "general" },
            { name: "lfg", panel: "lfg", overwrites: readOnly() },
            { name: "games", panel: "games", topic: "Coin flips, duels and more" },
            { name: "clips", slowmode: 30 },
            { name: "General", type: "voice" },
            { name: "Squad 1", type: "voice" },
            { name: "Squad 2", type: "voice" },
          ],
        },
        {
          name: "Staff",
          overwrites: privateTo("Owner", "Admin", "Moderator"),
          channels: [{ name: "staff-chat" }, { name: "staff-panel", panel: "staff" }, { name: "shop-logs" }, { name: "admin-feed" }],
        },
      ],
    },
  ),
  t(
    "multi-server",
    "Multi-server network",
    "Two or more RCE servers under one Discord",
    "A shared hub plus a category per server with its own shop, killfeed and chat. Rename the server categories after applying.",
    {
      roles: [
        { name: "Network Owner", color: "#E10600", hoist: true, permissions: OWNER_PERMS },
        { name: "Head Admin", color: "#FF5A36", hoist: true, permissions: STAFF_PERMS },
        { name: "Server Admin", color: "#F97316", hoist: true, permissions: STAFF_PERMS },
        { name: "Moderator", color: "#F59E0B", hoist: true, permissions: ["KickMembers", "ModerateMembers", "ManageMessages", "MuteMembers"] },
        { name: "VIP", color: "#FACC15", hoist: true, mentionable: true },
        { name: "Server 1 Player", color: "#60A5FA", mentionable: true },
        { name: "Server 2 Player", color: "#34D399", mentionable: true },
        { name: "Server 3 Player", color: "#C084FC", mentionable: true },
        { name: "Linked", color: "#4ADE80" },
      ],
      categories: [
        {
          name: "Network",
          channels: [
            { name: "rules", overwrites: readOnly("Network Owner", "Head Admin") },
            { name: "announcements", type: "announcement", overwrites: readOnly("Network Owner", "Head Admin") },
            { name: "server-list", overwrites: readOnly("Network Owner", "Head Admin") },
            { name: "player-panel", panel: "player", overwrites: readOnly() },
          ],
        },
        ...[1, 2, 3].map((n) => ({
          name: `Server ${n}`,
          channels: [
            { name: `s${n}-wipe-info`, overwrites: readOnly("Server Admin", "Head Admin") },
            { name: `s${n}-shop`, overwrites: readOnly() },
            { name: `s${n}-killfeed`, overwrites: readOnly() },
            { name: `s${n}-chat` },
          ],
        })),
        {
          name: "Community",
          channels: [
            { name: "general" },
            { name: "lfg", panel: "lfg", overwrites: readOnly() },
            { name: "trading", slowmode: 30 },
            { name: "games", panel: "games" },
            { name: "General", type: "voice" },
          ],
        },
        {
          name: "Staff",
          overwrites: privateTo("Network Owner", "Head Admin", "Server Admin", "Moderator"),
          channels: [{ name: "staff-chat" }, { name: "staff-panel", panel: "staff" }, { name: "shop-logs" }, { name: "admin-feed" }],
        },
      ],
    },
  ),
  t(
    "creator",
    "Creator or streamer",
    "Streamers and YouTubers who run a community server",
    "Go-live alerts, clips, subscriber perks and viewer games, plus your server's shop and LFG.",
    {
      roles: [
        { name: "Creator", color: "#E10600", hoist: true, permissions: OWNER_PERMS },
        { name: "Mod", color: "#F59E0B", hoist: true, permissions: STAFF_PERMS },
        { name: "Subscriber", color: "#A855F7", hoist: true, mentionable: true },
        { name: "Supporter", color: "#EC4899", hoist: true },
        { name: "Live Pings", color: "#F43F5E", mentionable: true },
        { name: "Linked", color: "#4ADE80" },
        { name: "Viewer", color: "#A3A3A3" },
      ],
      categories: [
        {
          name: "Start here",
          channels: [
            { name: "rules", overwrites: readOnly("Creator", "Mod") },
            { name: "going-live", type: "announcement", overwrites: readOnly("Creator") },
            { name: "socials", overwrites: readOnly("Creator") },
            { name: "player-panel", panel: "player", overwrites: readOnly() },
          ],
        },
        {
          name: "Community",
          channels: [
            { name: "chat" },
            { name: "clips", slowmode: 30 },
            { name: "viewer-games", panel: "lfg", overwrites: readOnly() },
            { name: "games", panel: "games", topic: "Coin flips, duels and more" },
            { name: "Hangout", type: "voice" },
          ],
        },
        {
          name: "Subscribers",
          overwrites: privateTo("Subscriber", "Supporter", "Creator", "Mod"),
          channels: [{ name: "sub-chat" }, { name: "sub-shop", panel: "shops", overwrites: readOnly() }, { name: "Sub Squad", type: "voice" }],
        },
        {
          name: "Staff",
          overwrites: privateTo("Creator", "Mod"),
          channels: [{ name: "mod-chat" }, { name: "staff-panel", panel: "staff" }, { name: "shop-logs" }],
        },
      ],
    },
  ),
  t(
    "competitive",
    "Competitive and clans",
    "Clan servers, scrims and tournaments",
    "Team roles, scrim booking, match results and a clan recruitment board.",
    {
      roles: [
        { name: "Organizer", color: "#E10600", hoist: true, permissions: OWNER_PERMS },
        { name: "Referee", color: "#F59E0B", hoist: true, permissions: STAFF_PERMS },
        { name: "Clan Leader", color: "#FFFFFF", hoist: true, mentionable: true },
        { name: "Team Red", color: "#DC2626", hoist: true, mentionable: true },
        { name: "Team Black", color: "#404040", hoist: true, mentionable: true },
        { name: "Free Agent", color: "#38BDF8", mentionable: true },
        { name: "Linked", color: "#4ADE80" },
      ],
      categories: [
        {
          name: "Info",
          channels: [
            { name: "rules", overwrites: readOnly("Organizer") },
            { name: "announcements", type: "announcement", overwrites: readOnly("Organizer") },
            { name: "match-results", overwrites: readOnly("Organizer", "Referee") },
            { name: "player-panel", panel: "player", overwrites: readOnly() },
          ],
        },
        {
          name: "Compete",
          channels: [
            { name: "scrim-requests", slowmode: 60 },
            { name: "clan-recruitment", panel: "lfg", overwrites: readOnly() },
            { name: "killfeed", overwrites: readOnly() },
            { name: "Team Red", type: "voice", overwrites: privateTo("Team Red", "Referee") },
            { name: "Team Black", type: "voice", overwrites: privateTo("Team Black", "Referee") },
          ],
        },
        {
          name: "Staff",
          overwrites: privateTo("Organizer", "Referee"),
          channels: [{ name: "staff-chat" }, { name: "staff-panel", panel: "staff" }, { name: "disputes" }],
        },
      ],
    },
  ),
  t(
    "trading",
    "Trading hub",
    "Economy-focused servers with many shops",
    "Several shop channels, a player market, auctions and trade logs.",
    {
      roles: [
        { name: "Owner", color: "#E10600", hoist: true, permissions: OWNER_PERMS },
        { name: "Banker", color: "#FACC15", hoist: true, permissions: ["ManageMessages", "ModerateMembers"] },
        { name: "Trusted Trader", color: "#4ADE80", hoist: true, mentionable: true },
        { name: "VIP", color: "#A855F7", hoist: true },
        { name: "Linked", color: "#86EFAC" },
      ],
      categories: [
        {
          name: "Info",
          channels: [
            { name: "rules", overwrites: readOnly("Owner") },
            { name: "price-updates", type: "announcement", overwrites: readOnly("Owner", "Banker") },
            { name: "player-panel", panel: "player", overwrites: readOnly() },
          ],
        },
        {
          name: "Shops",
          overwrites: linkedOnly("Linked"),
          channels: [
            { name: "main-shop", panel: "shops", overwrites: readOnly() },
            { name: "vip-shop", overwrites: [...readOnly(), { role: EVERYONE, deny: ["ViewChannel"] }, { role: "VIP", allow: ["ViewChannel"] }] },
            { name: "event-shop", overwrites: readOnly() },
          ],
        },
        {
          name: "Market",
          channels: [{ name: "buying", slowmode: 60 }, { name: "selling", slowmode: 60 }, { name: "auctions", overwrites: readOnly() }, { name: "trade-log", overwrites: readOnly() }],
        },
        {
          name: "Staff",
          overwrites: privateTo("Owner", "Banker"),
          channels: [{ name: "staff-chat" }, { name: "staff-panel", panel: "staff" }, { name: "shop-logs" }],
        },
      ],
    },
  ),
];

export function getPrebuiltTemplate(id: string): PrebuiltTemplate | undefined {
  return PREBUILT_TEMPLATES.find((t) => t.id === id);
}

/** The official template is locked to the guild in KOBA_OFFICIAL_GUILD_ID. */
export function canUseTemplate(template: Pick<PrebuiltTemplate, "officialOnly">, guildId: string): boolean {
  if (!template.officialOnly) return true;
  const official = process.env.KOBA_OFFICIAL_GUILD_ID;
  return Boolean(official) && official === guildId;
}
