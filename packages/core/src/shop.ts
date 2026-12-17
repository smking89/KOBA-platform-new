import { emitEvent } from "./developer";
import type { Prisma, Purchase } from "@prisma/client";
import { prisma } from "./db";
import { combatLeft, combatSeconds } from "./combat";
import { applyChange, isCurrencyActive } from "./economy";
import { UserError } from "./errors";

export const shopItemInclude = {
  prices: { include: { currency: true } },
  gameItems: true,
  commands: true,
  category: true,
} satisfies Prisma.ShopItemInclude;

export type ShopItemFull = Prisma.ShopItemGetPayload<{ include: typeof shopItemInclude }>;

export interface Buyer {
  discordId: string;
  roleIds: readonly string[];
}

/** Can this member see and use the shop? Empty allowedRoleIds means everyone. */
export function canUseShop(shop: { allowedRoleIds: string[]; enabled: boolean }, roleIds: readonly string[]): boolean {
  if (!shop.enabled) return false;
  return shop.allowedRoleIds.length === 0 || shop.allowedRoleIds.some((r) => roleIds.includes(r));
}

/**
 * Checks everything about a purchase that doesn't need a lock: role, stock, limits, cooldown.
 * Pure, so it is easy to test. Balance and stock are re-checked atomically when buying.
 */
export function checkPurchaseRules(
  item: Pick<ShopItemFull, "enabled" | "requiredRoleId" | "stock" | "perPlayerLimit" | "cooldownMinutes" | "name">,
  buyer: Buyer,
  history: { count: number; lastAt: Date | null },
  now = new Date(),
): void {
  if (!item.enabled) throw new UserError("disabled", `${item.name} isn't for sale right now.`);
  if (item.requiredRoleId && !buyer.roleIds.includes(item.requiredRoleId)) {
    throw new UserError("missing_role", `You need the <@&${item.requiredRoleId}> role to buy ${item.name}.`);
  }
  if (item.stock != null && item.stock <= 0) throw new UserError("out_of_stock", `${item.name} is sold out.`);
  if (item.perPlayerLimit != null && history.count >= item.perPlayerLimit) {
    throw new UserError("limit_reached", `You've reached the limit of ${item.perPlayerLimit} for ${item.name}.`);
  }
  if (item.cooldownMinutes > 0 && history.lastAt) {
    const readyAt = history.lastAt.getTime() + item.cooldownMinutes * 60_000;
    if (readyAt > now.getTime()) {
      const mins = Math.ceil((readyAt - now.getTime()) / 60_000);
      throw new UserError("cooldown", `You can buy ${item.name} again in ${mins} minute${mins === 1 ? "" : "s"}.`);
    }
  }
}

export async function getShopItem(id: string): Promise<ShopItemFull | null> {
  return prisma.shopItem.findUnique({ where: { id }, include: shopItemInclude });
}

/**
 * Buys one shop item with one currency. Takes the money, lowers stock and records the purchase
 * in one transaction. Game items land in the buyer's bag (or the delivery queue if the shop
 * auto-delivers). Discord roles are granted by the caller, which has the Discord client.
 */
export async function purchase(opts: {
  shopItemId: string;
  currencyId: string;
  buyer: Buyer;
  serverId?: string | null;
  now?: Date;
}): Promise<{ purchase: Purchase; balance: number; item: ShopItemFull }> {
  const r = await purchaseInner(opts);
  await emitEvent(r.purchase.guildId, "purchase", { purchaseId: r.purchase.id, discordId: r.purchase.discordId, item: r.item.name, price: r.purchase.price, currencyId: r.purchase.currencyId, serverId: r.purchase.serverId });
  return r;
}

async function purchaseInner(opts: Parameters<typeof purchase>[0]): Promise<{ purchase: Purchase; balance: number; item: ShopItemFull }> {
  const now = opts.now ?? new Date();
  return prisma.$transaction(async (tx) => {
    const item = await tx.shopItem.findUnique({
      where: { id: opts.shopItemId },
      include: { ...shopItemInclude, shop: true },
    });
    if (!item) throw new UserError("not_found", "That item no longer exists.");
    if (!canUseShop(item.shop, opts.buyer.roleIds)) throw new UserError("no_access", "You can't use this shop.");

    const price = item.prices.find((p) => p.currencyId === opts.currencyId);
    if (!price) throw new UserError("no_price", `${item.name} can't be bought with that currency.`);
    if (!isCurrencyActive(price.currency, now)) {
      throw new UserError("inactive", `${price.currency.name} can no longer be spent.`);
    }

    const [count, last] = await Promise.all([
      tx.purchase.count({
        where: { shopItemId: item.id, discordId: opts.buyer.discordId, status: { not: "REFUNDED" } },
      }),
      tx.purchase.findFirst({
        where: { shopItemId: item.id, discordId: opts.buyer.discordId, status: { not: "REFUNDED" } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);
    checkPurchaseRules(item, opts.buyer, { count, lastAt: last?.createdAt ?? null }, now);

    if (item.stock != null) {
      const res = await tx.shopItem.updateMany({
        where: { id: item.id, stock: { gt: 0 } },
        data: { stock: { decrement: 1 } },
      });
      if (res.count === 0) throw new UserError("out_of_stock", `${item.name} is sold out.`);
    }

    const hasGameDelivery = item.gameItems.length > 0 || item.commands.length > 0;
    const serverId = item.shop.serverId ?? opts.serverId ?? null;
    const created = await tx.purchase.create({
      data: {
        guildId: item.shop.guildId,
        shopItemId: item.id,
        discordId: opts.buyer.discordId,
        currencyId: price.currencyId,
        price: price.amount,
        serverId,
        status: !hasGameDelivery ? "DELIVERED" : item.shop.autoDeliver && serverId ? "QUEUED" : "IN_BAG",
        deliveredAt: hasGameDelivery ? null : now,
      },
    });

    let balance = 0;
    if (price.amount > 0) {
      const wallet = await applyChange(tx, price.currency, opts.buyer.discordId, -price.amount, "purchase", {
        refId: created.id,
      });
      balance = wallet.balance;
    }
    const { shop: _shop, ...rest } = item;
    return { purchase: created, balance, item: rest };
  });
}

/** Moves bag items to the delivery queue for a server. Requires a linked gamertag. */
export async function claimBag(guildId: string, discordId: string, serverId: string, purchaseIds?: string[]) {
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!link) throw new UserError("not_linked", "Link your gamertag first so we know who to deliver to.");
  const locked = await combatLeft(serverId, link.gamertag, "kits");
  if (locked > 0) throw new UserError("combat_locked", `You're Combat Locked after a PvP fight. Try again in ${combatSeconds(locked)}.`);
  const res = await prisma.purchase.updateMany({
    where: {
      guildId,
      discordId,
      status: "IN_BAG",
      ...(purchaseIds ? { id: { in: purchaseIds } } : {}),
      OR: [{ serverId: null }, { serverId }],
    },
    data: { status: "QUEUED", serverId },
  });
  return res.count;
}

/** Refunds a purchase: returns the money, restocks the item and marks it refunded. */
export async function refundPurchase(purchaseId: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { shopItem: true } });
    if (p.status === "REFUNDED") throw new UserError("already_refunded", "That purchase was already refunded.");
    await tx.purchase.update({ where: { id: p.id }, data: { status: "REFUNDED" } });
    if (p.price > 0) {
      const currency = await tx.currency.findUniqueOrThrow({ where: { id: p.currencyId } });
      await applyChange(tx, currency, p.discordId, p.price, "refund", { refId: p.id, actorId });
    }
    if (p.shopItem.stock != null) {
      await tx.shopItem.update({ where: { id: p.shopItemId }, data: { stock: { increment: 1 } } });
    }
    await tx.auditLog.create({
      data: { guildId: p.guildId, actorId, action: "purchase.refund", target: p.discordId, details: { purchaseId } },
    });
  });
}

/** Items waiting in a member's bag. */
export function getBag(guildId: string, discordId: string) {
  return prisma.purchase.findMany({
    where: { guildId, discordId, status: { in: ["IN_BAG", "QUEUED", "FAILED"] } },
    include: { shopItem: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
}
