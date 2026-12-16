import { z } from "zod";

/**
 * A Discord server layout: roles (with colours), categories and channels (with permissions).
 * Used by server templates and by backups. Roles are referred to by name so a layout can be
 * applied to any server. "@everyone" means the everyone role.
 */

/** Discord permissions a template may set, by name. Administrator is left out on purpose. */
export const PERMISSIONS = {
  CreateInstantInvite: 1n << 0n,
  KickMembers: 1n << 1n,
  BanMembers: 1n << 2n,
  ManageChannels: 1n << 4n,
  ManageGuild: 1n << 5n,
  AddReactions: 1n << 6n,
  ViewAuditLog: 1n << 7n,
  PrioritySpeaker: 1n << 8n,
  Stream: 1n << 9n,
  ViewChannel: 1n << 10n,
  SendMessages: 1n << 11n,
  ManageMessages: 1n << 13n,
  EmbedLinks: 1n << 14n,
  AttachFiles: 1n << 15n,
  ReadMessageHistory: 1n << 16n,
  MentionEveryone: 1n << 17n,
  UseExternalEmojis: 1n << 18n,
  Connect: 1n << 20n,
  Speak: 1n << 21n,
  MuteMembers: 1n << 22n,
  DeafenMembers: 1n << 23n,
  MoveMembers: 1n << 24n,
  UseVAD: 1n << 25n,
  ChangeNickname: 1n << 26n,
  ManageNicknames: 1n << 27n,
  ManageRoles: 1n << 28n,
  UseApplicationCommands: 1n << 31n,
  ManageThreads: 1n << 34n,
  CreatePublicThreads: 1n << 35n,
  SendMessagesInThreads: 1n << 38n,
  ModerateMembers: 1n << 40n,
} as const;

export type PermissionName = keyof typeof PERMISSIONS;
const PERMISSION_NAMES = Object.keys(PERMISSIONS) as [PermissionName, ...PermissionName[]];

export const EVERYONE = "@everyone";

/** Panels KOBAbot can post into a channel when it creates it. */
export const PANEL_KINDS = ["player", "shops", "lfg", "staff", "setup", "games", "tickets", "verify", "owner", "platform"] as const;
export type PanelKind = (typeof PANEL_KINDS)[number];

const name = z.string().trim().min(1).max(100);
const perms = z.array(z.enum(PERMISSION_NAMES)).max(PERMISSION_NAMES.length).default([]);
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Colours look like #E10600")
  .default("#99AAB5");

export const overwriteSchema = z.object({
  role: name,
  allow: perms,
  deny: perms,
});

export const channelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(100),
  type: z.enum(["text", "voice", "announcement"]).default("text"),
  topic: z.string().max(1024).optional(),
  slowmode: z.number().int().min(0).max(21600).optional(),
  overwrites: z.array(overwriteSchema).max(50).default([]),
  panel: z.enum(PANEL_KINDS).optional(),
});

export const categorySchema = z.object({
  name,
  overwrites: z.array(overwriteSchema).max(50).default([]),
  channels: z.array(channelSchema).max(50).default([]),
});

export const roleSchema = z.object({
  name,
  color,
  hoist: z.boolean().default(false),
  mentionable: z.boolean().default(false),
  permissions: perms,
});

export const layoutSchema = z.object({
  roles: z.array(roleSchema).max(100).default([]),
  categories: z.array(categorySchema).max(50).default([]),
});

export type LayoutRole = z.infer<typeof roleSchema>;
export type LayoutChannel = z.infer<typeof channelSchema>;
export type LayoutCategory = z.infer<typeof categorySchema>;
export type LayoutOverwrite = z.infer<typeof overwriteSchema>;
export type Layout = z.infer<typeof layoutSchema>;
export type LayoutInput = z.input<typeof layoutSchema>;

/** Discord allows 500 channels and 250 roles; we stay well under. */
export function layoutSize(layout: Layout) {
  return {
    roles: layout.roles.length,
    categories: layout.categories.length,
    channels: layout.categories.reduce((n, c) => n + c.channels.length, 0),
  };
}

export function parseLayout(input: unknown): Layout {
  return layoutSchema.parse(input);
}

/** Every role an overwrite names must be @everyone or a role in the layout (or already on the server). */
export function unknownRoles(layout: Layout, existingRoleNames: readonly string[] = []): string[] {
  const known = new Set([EVERYONE, ...layout.roles.map((r) => r.name.toLowerCase()), ...existingRoleNames.map((n) => n.toLowerCase())]);
  const missing = new Set<string>();
  const check = (o: LayoutOverwrite) => {
    if (o.role !== EVERYONE && !known.has(o.role.toLowerCase())) missing.add(o.role);
  };
  for (const c of layout.categories) {
    c.overwrites.forEach(check);
    for (const ch of c.channels) ch.overwrites.forEach(check);
  }
  return [...missing];
}

export function permissionBits(names: readonly PermissionName[]): bigint {
  return names.reduce((bits, n) => bits | PERMISSIONS[n], 0n);
}

export function permissionNames(bits: bigint | string): PermissionName[] {
  const b = BigInt(bits);
  return PERMISSION_NAMES.filter((n) => (b & PERMISSIONS[n]) === PERMISSIONS[n]);
}

export function colorToHex(color: number): string {
  return "#" + color.toString(16).padStart(6, "0").toUpperCase();
}

export function hexToColor(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

/** Raw Discord API shapes, as returned by GET /guilds/{id}/roles and /channels. */
export interface ApiRole {
  id: string;
  name: string;
  color: number;
  hoist: boolean;
  mentionable: boolean;
  permissions: string;
  position: number;
  managed: boolean;
}
export interface ApiOverwrite {
  id: string;
  type: number; // 0 = role, 1 = member
  allow: string;
  deny: string;
}
export interface ApiChannel {
  id: string;
  name: string;
  type: number; // 0 text, 2 voice, 4 category, 5 announcement
  position: number;
  parent_id?: string | null;
  topic?: string | null;
  rate_limit_per_user?: number;
  permission_overwrites?: ApiOverwrite[];
}

const CHANNEL_TYPES: Record<number, LayoutChannel["type"]> = { 0: "text", 2: "voice", 5: "announcement" };

/**
 * Turns a live server's roles and channels into a layout. Member-specific permissions and
 * bot-managed roles are left out; channels outside any category go in an "Uncategorized" group.
 */
export function captureLayout(guildId: string, roles: ApiRole[], channels: ApiChannel[]): Layout {
  const roleName = new Map(roles.map((r) => [r.id, r.id === guildId ? EVERYONE : r.name]));
  const keepRole = (r: ApiRole) => r.id !== guildId && !r.managed;
  const overwrites = (list: ApiOverwrite[] = []): LayoutOverwrite[] =>
    list
      .filter((o) => o.type === 0 && roleName.has(o.id) && roles.find((r) => r.id === o.id && (r.id === guildId || !r.managed)))
      .map((o) => ({ role: roleName.get(o.id)!, allow: permissionNames(o.allow), deny: permissionNames(o.deny) }))
      .filter((o) => o.allow.length || o.deny.length);
  const toChannel = (c: ApiChannel): LayoutChannel => ({
    name: c.name,
    type: CHANNEL_TYPES[c.type] ?? "text",
    ...(c.topic ? { topic: c.topic.slice(0, 1024) } : {}),
    ...(c.rate_limit_per_user ? { slowmode: c.rate_limit_per_user } : {}),
    overwrites: overwrites(c.permission_overwrites),
  });
  const byPos = (a: { position: number }, b: { position: number }) => a.position - b.position;
  const sorted = channels.filter((c) => c.type in CHANNEL_TYPES).sort(byPos);
  const cats = channels.filter((c) => c.type === 4).sort(byPos);
  const loose = sorted.filter((c) => !c.parent_id || !cats.some((k) => k.id === c.parent_id));

  return parseLayout({
    roles: roles
      .filter(keepRole)
      .sort((a, b) => b.position - a.position)
      .slice(0, 100)
      .map((r) => ({
        name: r.name,
        color: r.color ? colorToHex(r.color) : "#99AAB5",
        hoist: r.hoist,
        mentionable: r.mentionable,
        permissions: permissionNames(r.permissions),
      })),
    categories: [
      ...(loose.length ? [{ name: "Uncategorized", overwrites: [], channels: loose.slice(0, 50).map(toChannel) }] : []),
      ...cats.slice(0, 49).map((k) => ({
        name: k.name,
        overwrites: overwrites(k.permission_overwrites),
        channels: sorted.filter((c) => c.parent_id === k.id).slice(0, 50).map(toChannel),
      })),
    ],
  });
}
