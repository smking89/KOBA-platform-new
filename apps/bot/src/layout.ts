import {
  ChannelType,
  OverwriteType,
  PermissionsBitField,
  type CategoryChannel,
  type Guild,
  type GuildBasedChannel,
  type OverwriteResolvable,
} from "discord.js";
import { EVERYONE, hexToColor, permissionBits, prisma, type Layout, type LayoutOverwrite, type PanelKind } from "@kobabot/core";
import { buildPlayerPanel } from "./panels/player";
import { buildShopPanel } from "./panels/shop";
import { buildStaffPanel } from "./panels/staff";
import { buildSetupPanel } from "./panels/setup";
import { buildGamesPanel } from "./panels/games";
import { buildLfgPanel } from "./panels/lfg";
import { buildTicketPanel } from "./panels/tickets";
import { ownerHubView } from "./panels/hub";
import { buildPlatformPanel, buildVerifyPanel } from "./onboarding";

export interface ApplyReport {
  created: string[];
  skipped: string[];
  failed: string[];
  panels: string[];
}

const TYPES = { text: ChannelType.GuildText, voice: ChannelType.GuildVoice, announcement: ChannelType.GuildAnnouncement } as const;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Applies a layout to a server. It only adds: roles, categories and channels that already
 * exist (same name) are left as they are, and nothing is ever deleted.
 */
export async function applyLayout(guild: Guild, layout: Layout, opts: { postPanels?: boolean } = {}): Promise<ApplyReport> {
  const report: ApplyReport = { created: [], skipped: [], failed: [], panels: [] };
  await guild.roles.fetch();
  await guild.channels.fetch();
  const me = await guild.members.fetchMe();
  const botTop = me.roles.highest.position;

  // Roles, top of the list first. New roles are created just under KOBAbot's own role.
  const roleIds = new Map<string, string>([[EVERYONE, guild.roles.everyone.id]]);
  for (const r of guild.roles.cache.values()) roleIds.set(r.name.toLowerCase(), r.id);
  for (const r of layout.roles) {
    const existing = guild.roles.cache.find((x) => same(x.name, r.name));
    if (existing) {
      roleIds.set(r.name.toLowerCase(), existing.id);
      report.skipped.push(`Role ${r.name}`);
      continue;
    }
    try {
      // The bot can only grant permissions it has itself.
      const perms = new PermissionsBitField(permissionBits(r.permissions)).remove(me.permissions.missing(permissionBits(r.permissions)));
      const created = await guild.roles.create({
        name: r.name,
        color: hexToColor(r.color),
        hoist: r.hoist,
        mentionable: r.mentionable,
        permissions: perms,
        reason: "KOBAbot template",
      });
      roleIds.set(r.name.toLowerCase(), created.id);
      report.created.push(`Role ${r.name}`);
    } catch (e) {
      report.failed.push(`Role ${r.name}: ${message(e)}`);
    }
  }
  // Keep the template's order (highest first), below KOBAbot's role.
  try {
    const ordered = layout.roles.map((r) => roleIds.get(r.name.toLowerCase())).filter((id): id is string => !!id);
    const positions = ordered
      .map((id, n) => ({ role: id, position: Math.max(1, botTop - 1 - n) }))
      .filter((p) => (guild.roles.cache.get(p.role)?.position ?? 0) < botTop);
    if (positions.length) await guild.roles.setPositions(positions);
  } catch {
    // Order is cosmetic; ignore if Discord refuses.
  }

  const overwrites = (list: LayoutOverwrite[]): OverwriteResolvable[] => {
    const merged = new Map<string, { allow: bigint; deny: bigint }>();
    for (const o of list) {
      const id = roleIds.get(o.role === EVERYONE ? EVERYONE : o.role.toLowerCase());
      if (!id) continue;
      const cur = merged.get(id) ?? { allow: 0n, deny: 0n };
      merged.set(id, { allow: cur.allow | permissionBits(o.allow), deny: cur.deny | permissionBits(o.deny) });
    }
    // KOBAbot must always see and post in channels it creates, or panels break.
    const botPerms = permissionBits(["ViewChannel", "SendMessages", "EmbedLinks", "ReadMessageHistory"]);
    return [
      ...[...merged].map(([id, o]) => ({ id, type: OverwriteType.Role, allow: o.allow, deny: o.deny })),
      { id: me.id, type: OverwriteType.Member, allow: botPerms },
    ];
  };

  const newPanels: { channelId: string; kind: PanelKind }[] = [];
  // A channel name used once in the layout also counts as there when it sits in another category
  // (for example #rules moved from Welcome to Start here), so rebuilding never makes a second one.
  const voiceKind = (voice: boolean, name: string) => `${voice ? "v" : "t"}:${name.toLowerCase()}`;
  const nameCount = new Map<string, number>();
  for (const c of layout.categories) for (const ch of c.channels) nameCount.set(voiceKind(ch.type === "voice", ch.name), (nameCount.get(voiceKind(ch.type === "voice", ch.name)) ?? 0) + 1);
  for (const cat of layout.categories) {
    let category = guild.channels.cache.find((c): c is CategoryChannel => c.type === ChannelType.GuildCategory && same(c.name, cat.name));
    if (category) report.skipped.push(`Category ${cat.name}`);
    else {
      try {
        category = await guild.channels.create({ name: cat.name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites(cat.overwrites), reason: "KOBAbot template" });
        report.created.push(`Category ${cat.name}`);
      } catch (e) {
        report.failed.push(`Category ${cat.name}: ${message(e)}`);
        continue;
      }
    }
    for (const ch of cat.channels) {
      const type = guild.features.includes("COMMUNITY") || ch.type !== "announcement" ? TYPES[ch.type] : ChannelType.GuildText;
      const isVoice = ch.type === "voice";
      const existing =
        guild.channels.cache.find((c: GuildBasedChannel) => c.parentId === category!.id && same(c.name, ch.name)) ??
        (nameCount.get(voiceKind(isVoice, ch.name)) === 1
          ? guild.channels.cache.find((c: GuildBasedChannel) => c.type !== ChannelType.GuildCategory && (c.type === ChannelType.GuildVoice) === isVoice && same(c.name, ch.name))
          : undefined);
      if (existing) {
        report.skipped.push(`Channel ${ch.name}`);
        continue;
      }
      try {
        const created = await guild.channels.create({
          name: ch.name,
          type: type as ChannelType.GuildText | ChannelType.GuildVoice | ChannelType.GuildAnnouncement,
          parent: category.id,
          ...(ch.topic && type !== ChannelType.GuildVoice ? { topic: ch.topic } : {}),
          ...(ch.slowmode && type === ChannelType.GuildText ? { rateLimitPerUser: ch.slowmode } : {}),
          // Category permissions first, then the channel's own on top.
          permissionOverwrites: overwrites([...cat.overwrites, ...ch.overwrites]),
          reason: "KOBAbot template",
        });
        report.created.push(`Channel ${ch.name}`);
        if (ch.panel) newPanels.push({ channelId: created.id, kind: ch.panel });
      } catch (e) {
        report.failed.push(`Channel ${ch.name}: ${message(e)}`);
      }
    }
  }

  if (opts.postPanels !== false) {
    for (const p of newPanels) {
      try {
        report.panels.push(...(await postPanel(guild, p.channelId, p.kind)));
      } catch (e) {
        report.failed.push(`${p.kind} panel: ${message(e)}`);
      }
    }
  }
  return report;
}

/** Posts a KOBAbot panel. Returns what was posted. */
export async function postPanel(guild: Guild, channelId: string, kind: PanelKind): Promise<string[]> {
  const channel = await guild.channels.fetch(channelId);
  if (!channel?.isSendable()) throw new Error("can't post in that channel");
  if (kind === "player") {
    await channel.send(buildPlayerPanel(guild.name));
    return [`Player panel in #${channel.name}`];
  }
  if (kind === "staff") {
    await channel.send(buildStaffPanel());
    return [`Staff panel in #${channel.name}`];
  }
  if (kind === "games") {
    await channel.send(buildGamesPanel());
    return [`Games panel in #${channel.name}`];
  }
  if (kind === "setup") {
    await channel.send(await buildSetupPanel(guild.id));
    return [`Setup panel in #${channel.name}`];
  }
  if (kind === "shops") {
    const shops = await prisma.shop.findMany({ where: { guildId: guild.id, enabled: true, panelMessageId: null }, orderBy: { sortOrder: "asc" } });
    const posted: string[] = [];
    for (const shop of shops) {
      const msg = await channel.send(await buildShopPanel(shop.id));
      await prisma.shop.update({ where: { id: shop.id }, data: { panelChannelId: msg.channelId, panelMessageId: msg.id } });
      posted.push(`${shop.name} panel in #${channel.name}`);
    }
    return posted;
  }
  if (kind === "lfg") {
    await channel.send(buildLfgPanel());
    return [`LFG panel in #${channel.name}`];
  }
  if (kind === "tickets") {
    await channel.send(buildTicketPanel());
    return [`Support ticket panel in #${channel.name}`];
  }
  if (kind === "verify") {
    await channel.send(buildVerifyPanel(guild.name));
    await channel.send(buildPlatformPanel());
    return [`Verify panel in #${channel.name}`, `Where do you play? in #${channel.name}`];
  }
  if (kind === "platform") {
    await channel.send(buildPlatformPanel());
    return [`Where do you play? in #${channel.name}`];
  }
  if (kind === "owner") {
    await channel.send(ownerHubView());
    return [`Owner panel in #${channel.name}`];
  }
  return [];
}

function message(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/Missing Permissions/i.test(m)) return "KOBAbot is missing permissions (needs Manage Roles and Manage Channels)";
  return m.slice(0, 200);
}
