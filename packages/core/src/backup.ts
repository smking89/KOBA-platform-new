import { z } from "zod";
import { prisma } from "./db";
import type { Prisma } from "@prisma/client";
import { encryptSecret } from "./crypto";
import { layoutSchema, type Layout } from "./layout";

/**
 * A KOBAbot backup file: the Discord layout plus all bot config, so an owner can restore it
 * to the same server or move it to a new one. Discord roles and channels are stored by name,
 * not id. RCON passwords and player balances are never included.
 */

const str = (max: number) => z.string().max(max);
const optStr = (max: number) => z.string().max(max).nullable().default(null);
const int = z.number().int();

const currencySchema = z.object({
  name: str(40).min(1),
  emoji: str(64).default("🪙"),
  color: str(9).default("#E10600"),
  startingBalance: int.min(0).default(0),
  maxBalance: int.min(1).nullable().default(null),
  dailyMin: int.min(0).default(0),
  dailyMax: int.min(0).default(0),
  dailyCooldownHours: int.min(1).max(720).default(24),
  transferable: z.boolean().default(true),
  endsAt: z.iso.datetime().nullable().default(null),
  archived: z.boolean().default(false),
  sortOrder: int.default(0),
  server: optStr(100),
});

const itemSchema = z.object({
  name: str(80).min(1),
  description: str(500).default(""),
  imageUrl: optStr(500),
  category: optStr(80),
  grantRole: optStr(100),
  requiredRole: optStr(100),
  stock: int.min(0).nullable().default(null),
  perPlayerLimit: int.min(1).nullable().default(null),
  cooldownMinutes: int.min(0).default(0),
  enabled: z.boolean().default(true),
  sortOrder: int.default(0),
  prices: z.array(z.object({ currency: str(40), amount: int.min(0) })).max(10).default([]),
  gameItems: z.array(z.object({ shortname: str(80).min(1), quantity: int.min(1).max(100000) })).max(30).default([]),
  commands: z.array(z.object({ template: str(500).min(1) })).max(10).default([]),
});

const shopSchema = z.object({
  name: str(60).min(1),
  description: str(500).default(""),
  emoji: str(64).default(""),
  color: str(9).default("#E10600"),
  allowedRoles: z.array(str(100)).max(25).default([]),
  logChannel: optStr(100),
  autoDeliver: z.boolean().default(false),
  enabled: z.boolean().default(true),
  sortOrder: int.default(0),
  server: optStr(100),
  categories: z.array(z.object({ name: str(80).min(1), emoji: str(64).default(""), sortOrder: int.default(0) })).max(25).default([]),
  items: z.array(itemSchema).max(500).default([]),
});

export const backupSchema = z.object({
  kind: z.literal("kobabot-backup"),
  version: z.literal(1),
  exportedAt: z.string(),
  guild: z.object({ name: str(100) }),
  layout: layoutSchema.nullable().default(null),
  /** Pictures of the owner's marketplace kits, kept with the backup (not restored: KOBA makes them again). */
  kitImages: z
    .array(z.object({ listingId: str(40), title: str(120), kitName: str(120), uploaded: z.boolean().default(false), webp: z.string().max(400_000).regex(/^[A-Za-z0-9+/=]*$/) }))
    .max(25)
    .default([]),
  config: z.object({
    /** Server modules turned on, and role colours the owner picked. */
    modules: z.array(str(20)).max(20).default([]),
    roleColors: z.record(z.string().max(100), z.string().regex(/^#[0-9a-fA-F]{6}$/)).default({}),
    /** Per-feature message settings (channel by name). */
    messages: z
      .array(
        z.object({
          key: str(64).min(1),
          ingameEnabled: z.boolean(),
          ingameTemplate: str(500),
          discordEnabled: z.boolean(),
          channel: optStr(100),
          embed: z.record(z.string(), z.any()).default({}),
        }),
      )
      .max(200)
      .default([]),
    staffRoles: z.array(str(100)).max(25).default([]),
    linkRole: optStr(100),
    logChannel: optStr(100),
    servers: z
      .array(z.object({ name: str(60).min(1), host: str(255).min(1), rconPort: int.min(1).max(65535), enabled: z.boolean().default(true) }))
      .max(25)
      .default([]),
    currencies: z.array(currencySchema).max(25).default([]),
    shops: z.array(shopSchema).max(25).default([]),
    customItems: z
      .array(
        z.object({
          shortname: str(80).min(1),
          name: optStr(80),
          category: optStr(40),
          iconUrl: optStr(500),
          hidden: z.boolean().default(false),
        }),
      )
      .max(1000)
      .default([]),
  }),
});

export type Backup = z.infer<typeof backupSchema>;

export function parseBackup(input: unknown): Backup {
  return backupSchema.parse(input);
}

/** id → name lookups for the guild's roles and channels when exporting. */
export interface NameMaps {
  roleName(id: string): string | null;
  channelName(id: string): string | null;
}

export async function exportBackup(guildId: string, maps: NameMaps, layout: Layout | null, kitImages: Backup["kitImages"] = []): Promise<Backup> {
  const guild = await prisma.guild.findUniqueOrThrow({
    where: { id: guildId },
    include: {
      servers: { orderBy: { name: "asc" } },
      currencies: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { server: true } },
      shops: {
        where: { system: false },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          server: true,
          categories: { orderBy: { sortOrder: "asc" } },
          items: {
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
            include: { category: true, prices: { include: { currency: true } }, gameItems: true, commands: true },
          },
        },
      },
      customItems: true,
      messages: true,
    },
  });
  const roles = (ids: string[]) => ids.map((id) => maps.roleName(id)).filter((n): n is string => !!n);
  const role = (id: string | null) => (id ? maps.roleName(id) : null);
  const channel = (id: string | null) => (id ? maps.channelName(id) : null);

  return parseBackup({
    kind: "kobabot-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    guild: { name: guild.name },
    layout,
    kitImages,
    config: {
      modules: guild.modules,
      roleColors: (guild.roleColors ?? {}) as Record<string, string>,
      messages: guild.messages.map((m) => ({
        key: m.key,
        ingameEnabled: m.ingameEnabled,
        ingameTemplate: m.ingameTemplate,
        discordEnabled: m.discordEnabled,
        channel: channel(m.channelId),
        embed: (m.embed ?? {}) as Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
      })),
      staffRoles: roles(guild.staffRoleIds),
      linkRole: role(guild.linkRoleId),
      logChannel: channel(guild.logChannelId),
      servers: guild.servers.map((s) => ({ name: s.name, host: s.host, rconPort: s.rconPort, enabled: s.enabled })),
      // Partner network copies belong to the network, not this server.
      currencies: guild.currencies.filter((c) => !c.networkId).map((c) => ({
        name: c.name,
        emoji: c.emoji,
        color: c.color,
        startingBalance: c.startingBalance,
        maxBalance: c.maxBalance,
        dailyMin: c.dailyMin,
        dailyMax: c.dailyMax,
        dailyCooldownHours: c.dailyCooldownHours,
        transferable: c.transferable,
        endsAt: c.endsAt?.toISOString() ?? null,
        archived: c.archived,
        sortOrder: c.sortOrder,
        server: c.server?.name ?? null,
      })),
      shops: guild.shops.map((s) => ({
        name: s.name,
        description: s.description,
        emoji: s.emoji,
        color: s.color,
        allowedRoles: roles(s.allowedRoleIds),
        logChannel: channel(s.logChannelId),
        autoDeliver: s.autoDeliver,
        enabled: s.enabled,
        sortOrder: s.sortOrder,
        server: s.server?.name ?? null,
        categories: s.categories.map((c) => ({ name: c.name, emoji: c.emoji, sortOrder: c.sortOrder })),
        items: s.items.map((i) => ({
          name: i.name,
          description: i.description,
          imageUrl: i.imageUrl,
          category: i.category?.name ?? null,
          grantRole: role(i.grantRoleId),
          requiredRole: role(i.requiredRoleId),
          stock: i.stock,
          perPlayerLimit: i.perPlayerLimit,
          cooldownMinutes: i.cooldownMinutes,
          enabled: i.enabled,
          sortOrder: i.sortOrder,
          prices: i.prices.map((p) => ({ currency: p.currency.name, amount: p.amount })),
          gameItems: i.gameItems.map((g) => ({ shortname: g.shortname, quantity: g.quantity })),
          commands: i.commands.map((c) => ({ template: c.template })),
        })),
      })),
      customItems: guild.customItems.map((c) => ({ shortname: c.shortname, name: c.name, category: c.category, iconUrl: c.iconUrl, hidden: c.hidden })),
    },
  });
}

/** name → id lookups on the server being restored to. Names are matched without case. */
export interface IdMaps {
  roleId(name: string): string | null;
  channelId(name: string): string | null;
}

export interface RestoreReport {
  created: string[];
  updated: string[];
  warnings: string[];
}

/**
 * Restores bot config from a backup. It merges by name: currencies, shops, categories and
 * items with the same name are updated, new ones are created, and nothing is deleted.
 * Wallets and purchase history are untouched. Restored game servers need their RCON
 * password entered again and stay switched off until then.
 */
export async function restoreConfig(guildId: string, backup: Backup, ids: IdMaps): Promise<RestoreReport> {
  const report: RestoreReport = { created: [], updated: [], warnings: [] };
  const cfg = backup.config;
  const roleIds = (names: string[]) =>
    names.flatMap((n) => {
      const id = ids.roleId(n);
      if (!id) report.warnings.push(`Role "${n}" not found`);
      return id ? [id] : [];
    });
  const roleId = (n: string | null) => (n ? (roleIds([n])[0] ?? null) : null);
  const channelId = (n: string | null) => {
    if (!n) return null;
    const id = ids.channelId(n);
    if (!id) report.warnings.push(`Channel "#${n}" not found`);
    return id;
  };

  await prisma.$transaction(
    async (tx) => {
      await tx.guild.update({
        where: { id: guildId },
        data: {
          staffRoleIds: roleIds(cfg.staffRoles),
          linkRoleId: roleId(cfg.linkRole),
          logChannelId: channelId(cfg.logChannel),
          ...(cfg.modules.length ? { modules: cfg.modules, roleColors: cfg.roleColors } : {}),
        },
      });
      for (const m of cfg.messages) {
        const data = {
          ingameEnabled: m.ingameEnabled,
          ingameTemplate: m.ingameTemplate,
          discordEnabled: m.discordEnabled,
          channelId: channelId(m.channel),
          embed: m.embed as Prisma.InputJsonValue,
        };
        await tx.messageSetting.upsert({ where: { guildId_key: { guildId, key: m.key } }, create: { guildId, key: m.key, ...data }, update: data });
      }

      const servers = new Map<string, string>();
      for (const s of cfg.servers) {
        const existing = await tx.gameServer.findFirst({ where: { guildId, OR: [{ name: s.name }, { host: s.host, rconPort: s.rconPort }] } });
        if (existing) {
          servers.set(s.name, existing.id);
          continue;
        }
        const created = await tx.gameServer.create({
          data: { guildId, name: s.name, host: s.host, rconPort: s.rconPort, rconPasswordEnc: encryptSecret(""), enabled: false },
        });
        servers.set(s.name, created.id);
        report.created.push(`Server ${s.name}`);
        report.warnings.push(`Server "${s.name}" needs its RCON password before it can be switched on`);
      }
      const serverId = (n: string | null) => (n ? (servers.get(n) ?? null) : null);

      const currencies = new Map<string, string>();
      for (const c of cfg.currencies) {
        const data = {
          emoji: c.emoji,
          color: c.color,
          startingBalance: c.startingBalance,
          maxBalance: c.maxBalance,
          dailyMin: c.dailyMin,
          dailyMax: Math.max(c.dailyMin, c.dailyMax),
          dailyCooldownHours: c.dailyCooldownHours,
          transferable: c.transferable,
          endsAt: c.endsAt ? new Date(c.endsAt) : null,
          archived: c.archived,
          sortOrder: c.sortOrder,
          serverId: serverId(c.server),
        };
        const existing = await tx.currency.findUnique({ where: { guildId_name: { guildId, name: c.name } } });
        if (existing?.networkId) {
          currencies.set(c.name.toLowerCase(), existing.id);
          report.warnings.push(`Currency ${c.name} is a partner network currency here, so it was left as it is`);
          continue;
        }
        const row = existing
          ? await tx.currency.update({ where: { id: existing.id }, data })
          : await tx.currency.create({ data: { guildId, name: c.name, ...data } });
        currencies.set(c.name.toLowerCase(), row.id);
        (existing ? report.updated : report.created).push(`Currency ${c.name}`);
      }

      for (const s of cfg.shops) {
        const data = {
          description: s.description,
          emoji: s.emoji,
          color: s.color,
          allowedRoleIds: roleIds(s.allowedRoles),
          logChannelId: channelId(s.logChannel),
          autoDeliver: s.autoDeliver,
          enabled: s.enabled,
          sortOrder: s.sortOrder,
          serverId: serverId(s.server),
        };
        const existing = await tx.shop.findFirst({ where: { guildId, name: s.name } });
        const shop = existing
          ? await tx.shop.update({ where: { id: existing.id }, data })
          : await tx.shop.create({ data: { guildId, name: s.name, ...data } });
        (existing ? report.updated : report.created).push(`Shop ${s.name}`);

        const cats = new Map<string, string>();
        for (const c of s.categories) {
          const found = await tx.shopCategory.findFirst({ where: { shopId: shop.id, name: c.name } });
          const row = found
            ? await tx.shopCategory.update({ where: { id: found.id }, data: { emoji: c.emoji, sortOrder: c.sortOrder } })
            : await tx.shopCategory.create({ data: { shopId: shop.id, name: c.name, emoji: c.emoji, sortOrder: c.sortOrder } });
          cats.set(c.name.toLowerCase(), row.id);
        }

        for (const i of s.items) {
          const prices = i.prices.flatMap((p) => {
            const currencyId = currencies.get(p.currency.toLowerCase());
            if (!currencyId) report.warnings.push(`"${i.name}" price in unknown currency "${p.currency}" skipped`);
            return currencyId ? [{ currencyId, amount: p.amount }] : [];
          });
          const data = {
            description: i.description,
            imageUrl: i.imageUrl,
            categoryId: i.category ? (cats.get(i.category.toLowerCase()) ?? null) : null,
            grantRoleId: roleId(i.grantRole),
            requiredRoleId: roleId(i.requiredRole),
            stock: i.stock,
            perPlayerLimit: i.perPlayerLimit,
            cooldownMinutes: i.cooldownMinutes,
            enabled: i.enabled,
            sortOrder: i.sortOrder,
          };
          const found = await tx.shopItem.findFirst({ where: { shopId: shop.id, name: i.name } });
          const item = found
            ? await tx.shopItem.update({ where: { id: found.id }, data })
            : await tx.shopItem.create({ data: { shopId: shop.id, name: i.name, ...data } });
          await tx.itemPrice.deleteMany({ where: { shopItemId: item.id } });
          await tx.shopItemGameItem.deleteMany({ where: { shopItemId: item.id } });
          await tx.shopItemCommand.deleteMany({ where: { shopItemId: item.id } });
          if (prices.length) await tx.itemPrice.createMany({ data: prices.map((p) => ({ ...p, shopItemId: item.id })) });
          if (i.gameItems.length) await tx.shopItemGameItem.createMany({ data: i.gameItems.map((g) => ({ ...g, shopItemId: item.id })) });
          if (i.commands.length) await tx.shopItemCommand.createMany({ data: i.commands.map((c) => ({ ...c, shopItemId: item.id })) });
        }
      }

      for (const c of cfg.customItems) {
        const data = { name: c.name, category: c.category, iconUrl: c.iconUrl, hidden: c.hidden };
        await tx.customItem.upsert({ where: { guildId_shortname: { guildId, shortname: c.shortname } }, create: { guildId, shortname: c.shortname, ...data }, update: data });
      }
    },
    { timeout: 60_000 },
  );

  return report;
}
