"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, WebRcon, encryptSecret, decryptSecret, getItem, prisma, refundPurchase } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

// ---------- form helpers ----------

function str(fd: FormData, key: string, max = 200): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}
function optStr(fd: FormData, key: string, max = 200): string | null {
  return str(fd, key, max) || null;
}
function int(fd: FormData, key: string, fallback = 0, min = 0): number {
  const n = Number.parseInt(String(fd.get(key) ?? ""), 10);
  return Number.isFinite(n) ? Math.max(min, n) : fallback;
}
function optInt(fd: FormData, key: string, min = 0): number | null {
  const raw = String(fd.get(key) ?? "").trim();
  if (raw === "") return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? Math.max(min, n) : null;
}
function bool(fd: FormData, key: string) {
  return fd.get(key) === "on";
}
function color(fd: FormData, key: string) {
  const c = str(fd, key, 7);
  return /^#[0-9a-f]{6}$/i.test(c) ? c : "#E10600";
}

async function audit(guildId: string, actorId: string, action: string, target?: string, details?: object) {
  await prisma.auditLog.create({ data: { guildId, actorId, action, target, details: details ?? undefined } });
}

// ---------- currencies ----------

export async function saveCurrency(guildId: string, currencyId: string | null, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const net = currencyId ? await prisma.currency.findFirst({ where: { id: currencyId, guildId, networkId: { not: null } } }) : null;
  if (net) redirect(`/dashboard/${guildId}/currencies?error=${encodeURIComponent(`${net.name} is a partner network currency. Manage it on the Partner networks page.`)}`);
  const endsAt = str(fd, "endsAt");
  const data = {
    name: str(fd, "name", 40) || "Coins",
    emoji: str(fd, "emoji", 8) || "🪙",
    color: color(fd, "color"),
    startingBalance: int(fd, "startingBalance"),
    maxBalance: optInt(fd, "maxBalance", 1),
    dailyMin: int(fd, "dailyMin"),
    dailyMax: int(fd, "dailyMax"),
    dailyCooldownHours: int(fd, "dailyCooldownHours", 24, 1),
    transferable: bool(fd, "transferable"),
    serverId: optStr(fd, "serverId"),
    endsAt: endsAt ? new Date(endsAt) : null,
  };
  if (data.serverId && !(await prisma.gameServer.findFirst({ where: { id: data.serverId, guildId } }))) data.serverId = null;
  const clash = await prisma.currency.findFirst({
    where: { guildId, name: { equals: data.name, mode: "insensitive" }, ...(currencyId ? { NOT: { id: currencyId } } : {}) },
  });
  if (clash) {
    redirect(`/dashboard/${guildId}/currencies?error=${encodeURIComponent(`You already have a currency called ${clash.name}.`)}`);
  }
  // Minted can be turned on here, but only a member vote turns it off.
  const was = currencyId ? await prisma.currency.findFirst({ where: { id: currencyId, guildId }, select: { minted: true } }) : null;
  const minted = !!was?.minted || bool(fd, "minted");
  if (currencyId) {
    await prisma.currency.update({ where: { id: currencyId, guildId }, data: { ...data, minted } });
  } else {
    await prisma.currency.create({ data: { ...data, minted, guildId } });
  }
  await audit(guildId, session.userId, currencyId ? "currency.update" : "currency.create", data.name);
  if (minted && !was?.minted) await audit(guildId, session.userId, "currency.minted_on", data.name);
  revalidatePath(`/dashboard/${guildId}/currencies`);
}

export async function archiveCurrency(guildId: string, currencyId: string) {
  const { session } = await requireGuild(guildId);
  const net = currencyId ? await prisma.currency.findFirst({ where: { id: currencyId, guildId, networkId: { not: null } } }) : null;
  if (net) redirect(`/dashboard/${guildId}/currencies?error=${encodeURIComponent(`${net.name} is a partner network currency. Manage it on the Partner networks page.`)}`);
  await prisma.currency.update({ where: { id: currencyId, guildId }, data: { archived: true } });
  await audit(guildId, session.userId, "currency.archive", currencyId);
  revalidatePath(`/dashboard/${guildId}/currencies`);
}

// ---------- game servers ----------

export async function addServer(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const name = str(fd, "name", 60);
  const host = str(fd, "host", 255);
  const rconPort = int(fd, "rconPort", 0, 1);
  const password = String(fd.get("password") ?? "");
  if (!name || !host || !rconPort || !password) return;
  await prisma.gameServer.create({
    data: { guildId, name, host, rconPort, rconPasswordEnc: encryptSecret(password) },
  });
  await audit(guildId, session.userId, "server.add", name);
  revalidatePath(`/dashboard/${guildId}/servers`);
}

export async function deleteServer(guildId: string, serverId: string) {
  const { session } = await requireGuild(guildId);
  await prisma.gameServer.delete({ where: { id: serverId, guildId } });
  await audit(guildId, session.userId, "server.delete", serverId);
  revalidatePath(`/dashboard/${guildId}/servers`);
}

export async function testServer(guildId: string, serverId: string): Promise<string> {
  await requireGuild(guildId);
  const server = await prisma.gameServer.findFirstOrThrow({ where: { id: serverId, guildId } });
  const rcon = new WebRcon({
    host: server.host,
    port: server.rconPort,
    password: decryptSecret(server.rconPasswordEnc),
    timeoutMs: 8000,
  });
  try {
    const reply = await rcon.send("serverinfo");
    return `Connected. ${reply.slice(0, 120)}`;
  } catch (e) {
    return `Couldn't connect: ${e instanceof Error ? e.message : String(e)}`;
  } finally {
    rcon.close();
  }
}

// ---------- shops ----------

export async function createShop(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const shop = await prisma.shop.create({
    data: { guildId, name: str(fd, "name", 60) || "New Shop", emoji: str(fd, "emoji", 8) },
  });
  await audit(guildId, session.userId, "shop.create", shop.name);
  redirect(`/dashboard/${guildId}/shops/${shop.id}`);
}

export async function updateShop(guildId: string, shopId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const serverId = optStr(fd, "serverId");
  await prisma.shop.update({
    where: { id: shopId, guildId },
    data: {
      name: str(fd, "name", 60) || "Shop",
      emoji: str(fd, "emoji", 8),
      description: str(fd, "description", 500),
      color: color(fd, "color"),
      allowedRoleIds: fd.getAll("allowedRoleIds").map(String).filter(Boolean),
      logChannelId: optStr(fd, "logChannelId"),
      serverId: serverId && (await prisma.gameServer.findFirst({ where: { id: serverId, guildId } })) ? serverId : null,
      autoDeliver: bool(fd, "autoDeliver"),
      enabled: bool(fd, "enabled"),
    },
  });
  await audit(guildId, session.userId, "shop.update", shopId);
  revalidatePath(`/dashboard/${guildId}/shops/${shopId}`);
  redirect(`/dashboard/${guildId}/shops/${shopId}?saved=1#settings`);
}

export async function deleteShop(guildId: string, shopId: string) {
  const { session } = await requireGuild(guildId);
  await prisma.shop.delete({ where: { id: shopId, guildId } });
  await audit(guildId, session.userId, "shop.delete", shopId);
  redirect(`/dashboard/${guildId}/shops`);
}

async function ownShop(guildId: string, shopId: string) {
  return prisma.shop.findFirstOrThrow({ where: { id: shopId, guildId, system: false } });
}

/** Touching the shop makes the bot refresh its posted panel. */
async function touchShop(shopId: string) {
  await prisma.shop.update({ where: { id: shopId }, data: { updatedAt: new Date() } });
}

export async function addCategory(guildId: string, shopId: string, fd: FormData) {
  await requireGuild(guildId);
  await ownShop(guildId, shopId);
  const count = await prisma.shopCategory.count({ where: { shopId } });
  await prisma.shopCategory.create({
    data: { shopId, name: str(fd, "name", 40) || "Category", emoji: str(fd, "emoji", 8), sortOrder: count },
  });
  await touchShop(shopId);
  revalidatePath(`/dashboard/${guildId}/shops/${shopId}`);
}

export async function deleteCategory(guildId: string, shopId: string, categoryId: string) {
  await requireGuild(guildId);
  await ownShop(guildId, shopId);
  await prisma.shopCategory.delete({ where: { id: categoryId, shopId } });
  await touchShop(shopId);
  revalidatePath(`/dashboard/${guildId}/shops/${shopId}`);
}

// ---------- shop items ----------

interface PickedItem {
  shortname: string;
  quantity: number;
}

export async function saveItem(guildId: string, shopId: string, itemId: string | null, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await ownShop(guildId, shopId);

  let picked: PickedItem[] = [];
  try {
    picked = (JSON.parse(String(fd.get("gameItems") ?? "[]")) as PickedItem[])
      .filter((p) => typeof p.shortname === "string" && /^[a-z0-9._-]+$/i.test(p.shortname))
      .map((p) => ({ shortname: p.shortname, quantity: Math.max(1, Math.min(100_000, Math.floor(Number(p.quantity) || 1))) }));
  } catch {
    throw new UserError("bad_items", "The picked items could not be read.");
  }
  const custom = await prisma.customItem.findMany({ where: { guildId }, select: { shortname: true } });
  const known = new Set(custom.map((c) => c.shortname));
  picked = picked.filter((p) => getItem(p.shortname) || known.has(p.shortname));

  const commands = str(fd, "commands", 4000)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 10);

  const currencies = await prisma.currency.findMany({ where: { guildId, archived: false } });
  const prices = currencies
    .map((c) => ({ currencyId: c.id, amount: optInt(fd, `price_${c.id}`) }))
    .filter((p): p is { currencyId: string; amount: number } => p.amount != null);

  const categoryId = optStr(fd, "categoryId");
  const data = {
    name: str(fd, "name", 80) || "Item",
    description: str(fd, "description", 500),
    imageUrl: optStr(fd, "imageUrl", 500),
    categoryId: categoryId && (await prisma.shopCategory.findFirst({ where: { id: categoryId, shopId } })) ? categoryId : null,
    stock: optInt(fd, "stock"),
    perPlayerLimit: optInt(fd, "perPlayerLimit", 1),
    cooldownMinutes: int(fd, "cooldownMinutes"),
    requiredRoleId: optStr(fd, "requiredRoleId"),
    grantRoleId: optStr(fd, "grantRoleId"),
    enabled: bool(fd, "enabled"),
  };

  await prisma.$transaction(async (tx) => {
    const item = itemId
      ? await tx.shopItem.update({ where: { id: itemId, shopId }, data })
      : await tx.shopItem.create({ data: { ...data, shopId } });
    await tx.itemPrice.deleteMany({ where: { shopItemId: item.id } });
    await tx.shopItemGameItem.deleteMany({ where: { shopItemId: item.id } });
    await tx.shopItemCommand.deleteMany({ where: { shopItemId: item.id } });
    if (prices.length) await tx.itemPrice.createMany({ data: prices.map((p) => ({ ...p, shopItemId: item.id })) });
    if (picked.length) await tx.shopItemGameItem.createMany({ data: picked.map((p) => ({ ...p, shopItemId: item.id })) });
    if (commands.length) await tx.shopItemCommand.createMany({ data: commands.map((template) => ({ template, shopItemId: item.id })) });
  });
  await touchShop(shopId);
  await audit(guildId, session.userId, itemId ? "item.update" : "item.create", data.name);
  redirect(`/dashboard/${guildId}/shops/${shopId}`);
}

export async function deleteItem(guildId: string, shopId: string, itemId: string) {
  const { session } = await requireGuild(guildId);
  await ownShop(guildId, shopId);
  await prisma.shopItem.delete({ where: { id: itemId, shopId } });
  await touchShop(shopId);
  await audit(guildId, session.userId, "item.delete", itemId);
  redirect(`/dashboard/${guildId}/shops/${shopId}`);
}

// ---------- purchases ----------

export async function refund(guildId: string, purchaseId: string) {
  const { session } = await requireGuild(guildId);
  await prisma.purchase.findFirstOrThrow({ where: { id: purchaseId, guildId } });
  await refundPurchase(purchaseId, session.userId);
  revalidatePath(`/dashboard/${guildId}/purchases`);
}

export async function retryDelivery(guildId: string, purchaseId: string) {
  const { session } = await requireGuild(guildId);
  await prisma.purchase.update({
    where: { id: purchaseId, guildId, status: "FAILED" },
    data: { status: "QUEUED", attempts: 0, error: null },
  });
  await audit(guildId, session.userId, "purchase.retry", purchaseId);
  revalidatePath(`/dashboard/${guildId}/purchases`);
}

// ---------- item list overrides ----------

export async function setItemHidden(guildId: string, shortname: string, hidden: boolean) {
  await requireGuild(guildId);
  await prisma.customItem.upsert({
    where: { guildId_shortname: { guildId, shortname } },
    create: { guildId, shortname, hidden },
    update: { hidden },
  });
  revalidatePath(`/dashboard/${guildId}/items`);
}

export async function addCustomItem(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const shortname = str(fd, "shortname", 80).toLowerCase();
  if (!/^[a-z0-9._-]+$/.test(shortname)) return;
  await prisma.customItem.upsert({
    where: { guildId_shortname: { guildId, shortname } },
    create: { guildId, shortname, name: optStr(fd, "name", 80), category: optStr(fd, "category", 40), iconUrl: optStr(fd, "iconUrl", 500) },
    update: { name: optStr(fd, "name", 80), category: optStr(fd, "category", 40), iconUrl: optStr(fd, "iconUrl", 500), hidden: false },
  });
  await audit(guildId, session.userId, "items.custom", shortname);
  revalidatePath(`/dashboard/${guildId}/items`);
}
