/** Backup and restore against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
const run = url ? describe : describe.skip;

run("backup and restore (database)", async () => {
  const { prisma } = await import("../src/db");
  const { exportBackup, restoreConfig, parseBackup } = await import("../src/backup");
  const src = "g-backup-src";
  const dst = "g-backup-dst";

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: { in: [src, dst] } } });
    await prisma.guild.create({ data: { id: src, name: "Source", staffRoleIds: ["r-staff"], linkRoleId: "r-linked" } });
    await prisma.guild.create({ data: { id: dst, name: "Target" } });
    await prisma.gameServer.create({ data: { guildId: src, name: "Main", host: "1.2.3.4", rconPort: 28016, rconPasswordEnc: "secret" } });
    const coins = await prisma.currency.create({ data: { guildId: src, name: "Coins", dailyMin: 10, dailyMax: 20 } });
    const shop = await prisma.shop.create({ data: { guildId: src, name: "Weapons", allowedRoleIds: ["r-vip"], logChannelId: "c-logs" } });
    const cat = await prisma.shopCategory.create({ data: { shopId: shop.id, name: "Rifles" } });
    await prisma.shopItem.create({
      data: {
        shopId: shop.id,
        categoryId: cat.id,
        name: "AK kit",
        grantRoleId: "r-vip",
        prices: { create: [{ currencyId: coins.id, amount: 500 }] },
        gameItems: { create: [{ shortname: "rifle.ak", quantity: 1 }, { shortname: "ammo.rifle", quantity: 128 }] },
      },
    });
  });

  const names: Record<string, string> = { "r-staff": "Staff", "r-linked": "Linked", "r-vip": "VIP", "c-logs": "shop-logs" };

  it("exports names, not ids, and never the RCON password", async () => {
    const b = await exportBackup(src, { roleName: (id) => names[id] ?? null, channelName: (id) => names[id] ?? null }, null);
    const json = JSON.stringify(b);
    expect(json).not.toContain("secret");
    expect(json).not.toContain("r-vip");
    expect(b.config.staffRoles).toEqual(["Staff"]);
    expect(b.config.shops[0]!.items[0]!.prices).toEqual([{ currency: "Coins", amount: 500 }]);
    expect(parseBackup(JSON.parse(json))).toEqual(b);
  });

  it("restores into another server by name, twice without duplicates", async () => {
    const b = await exportBackup(src, { roleName: (id) => names[id] ?? null, channelName: (id) => names[id] ?? null }, null);
    const newIds: Record<string, string> = { staff: "n-staff", linked: "n-linked", vip: "n-vip", "shop-logs": "n-logs" };
    const ids = { roleId: (n: string) => newIds[n.toLowerCase()] ?? null, channelId: (n: string) => newIds[n.toLowerCase()] ?? null };
    const first = await restoreConfig(dst, b, ids);
    expect(first.created).toContain("Shop Weapons");
    expect(first.warnings.some((w) => w.includes("RCON password"))).toBe(true);
    await restoreConfig(dst, b, ids);

    const guild = await prisma.guild.findUniqueOrThrow({ where: { id: dst } });
    expect(guild.staffRoleIds).toEqual(["n-staff"]);
    expect(guild.linkRoleId).toBe("n-linked");
    expect(await prisma.shop.count({ where: { guildId: dst } })).toBe(1);
    const item = await prisma.shopItem.findFirstOrThrow({ where: { shop: { guildId: dst } }, include: { prices: true, gameItems: true, category: true } });
    expect(item.grantRoleId).toBe("n-vip");
    expect(item.category?.name).toBe("Rifles");
    expect(item.prices).toHaveLength(1);
    expect(item.gameItems).toHaveLength(2);
    const server = await prisma.gameServer.findFirstOrThrow({ where: { guildId: dst } });
    expect(server.enabled).toBe(false);
  });
});
