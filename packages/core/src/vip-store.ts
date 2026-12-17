import type { VipItem, VipPurchase, VipStoreSettings } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * VIP store (ASTRObot parity). Owners sell Discord roles (VIP, priority queue...) for real money on their
 * own payment page. KOBA never takes, holds or checks the payment: the buyer gets a private receipt
 * channel with the owner's pay link, staff check the payment themselves and press Deliver. Roles with
 * days run out by themselves; members get a reminder 3 days before.
 * Sell cosmetic or convenience perks only (Facepunch's rules for console servers).
 */

export type { VipItem, VipPurchase, VipStoreSettings };

export const MAX_VIP_ITEMS = 25;
const REMIND_MS = 3 * 86_400_000;

export async function getVipSettings(guildId: string): Promise<VipStoreSettings> {
  return (await prisma.vipStoreSettings.findUnique({ where: { guildId } })) ?? { guildId, enabled: false, payUrl: null, payNote: "Pay with the button, then post a screenshot here. Staff will deliver your role.", currencySign: "$", updatedAt: new Date(0) };
}

export function formatPrice(cents: number, sign = "$") {
  return `${sign}${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

/** The owner's pay link with {amount} filled in. Only https links are kept. */
export function payLink(settings: Pick<VipStoreSettings, "payUrl">, cents: number): string | null {
  if (!settings.payUrl) return null;
  const url = settings.payUrl.replaceAll("{amount}", (cents / 100).toFixed(cents % 100 ? 2 : 0));
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export async function saveVipSettings(guildId: string, input: { enabled: boolean; payUrl: string; payNote: string; currencySign: string }) {
  const raw = input.payUrl.trim();
  let payUrl: string | null = null;
  if (raw) {
    try {
      const u = new URL(raw.replaceAll("{amount}", "1"));
      if (u.protocol !== "https:") throw new Error();
      payUrl = raw.slice(0, 300);
    } catch {
      throw new UserError("pay_url", "The payment link has to be a full https:// link to your own payment page.");
    }
  }
  if (input.enabled && !payUrl) throw new UserError("pay_url", "Add your payment link before turning the store on.");
  const data = { enabled: input.enabled, payUrl, payNote: input.payNote.trim().slice(0, 500) || "Pay with the button, then post a screenshot here.", currencySign: input.currencySign.trim().slice(0, 4) || "$" };
  return prisma.vipStoreSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

export async function saveVipItem(guildId: string, input: { name: string; description: string; price: number; roleId: string; days: number; stock: number | null; enabled: boolean }, id?: string) {
  const name = input.name.trim().slice(0, 60);
  if (name.length < 2) throw new UserError("name", "Give the item a name.");
  const priceCents = Math.round(Number(input.price) * 100);
  if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 100_000_00) throw new UserError("price", "Set a price from 0 to 100,000.");
  if (!/^\d{5,25}$/.test(input.roleId)) throw new UserError("role", "Pick the role the item gives.");
  const data = {
    name,
    description: input.description.trim().slice(0, 300),
    priceCents,
    roleId: input.roleId,
    days: Math.max(0, Math.min(3650, Math.round(Number(input.days) || 0))),
    stock: input.stock == null || !Number.isFinite(input.stock) ? null : Math.max(0, Math.min(100_000, Math.round(input.stock))),
    enabled: input.enabled,
  };
  if (id) {
    const it = await prisma.vipItem.findFirst({ where: { id, guildId } });
    if (!it) throw new UserError("gone", "That item is gone.");
    return prisma.vipItem.update({ where: { id }, data });
  }
  if ((await prisma.vipItem.count({ where: { guildId } })) >= MAX_VIP_ITEMS) throw new UserError("too_many", `Up to ${MAX_VIP_ITEMS} VIP items.`);
  return prisma.vipItem.create({ data: { guildId, ...data } });
}

export const vipItems = (guildId: string, all = false) => prisma.vipItem.findMany({ where: { guildId, ...(all ? {} : { enabled: true }) }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });

/** Starts a purchase. The bot then makes the receipt channel and calls setVipChannel. */
export async function startVipPurchase(guildId: string, itemId: string, buyerId: string) {
  const s = await getVipSettings(guildId);
  if (!s.enabled) throw new UserError("off", "The VIP store is closed.");
  const item = await prisma.vipItem.findFirst({ where: { id: itemId, guildId, enabled: true } });
  if (!item) throw new UserError("gone", "That item isn't for sale any more.");
  if (item.stock !== null && item.stock <= 0) throw new UserError("sold_out", `${item.name} is sold out.`);
  const pending = await prisma.vipPurchase.findFirst({ where: { guildId, buyerId, itemId, status: "pending" } });
  if (pending) return { purchase: pending, item, settings: s, existing: true };
  const purchase = await prisma.vipPurchase.create({ data: { guildId, itemId, itemName: item.name, priceCents: item.priceCents, roleId: item.roleId, days: item.days, buyerId } });
  return { purchase, item, settings: s, existing: false };
}

export const setVipChannel = (id: string, channelId: string) => prisma.vipPurchase.update({ where: { id }, data: { channelId } });

/** Staff confirmed the payment: marks it delivered and takes one from stock. The bot adds the role. */
export async function deliverVipPurchase(guildId: string, id: string, staffId: string, now = new Date()) {
  const p = await prisma.vipPurchase.findFirst({ where: { id, guildId } });
  if (!p) throw new UserError("gone", "That purchase is gone.");
  const claimed = await prisma.vipPurchase.updateMany({
    where: { id, status: "pending" },
    data: { status: "delivered", deliveredBy: staffId, deliveredAt: now, expiresAt: p.days > 0 ? new Date(now.getTime() + p.days * 86_400_000) : null },
  });
  if (!claimed.count) throw new UserError("done", `This purchase is already ${p.status}.`);
  await prisma.vipItem.updateMany({ where: { id: p.itemId, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
  await prisma.auditLog.create({ data: { guildId, actorId: staffId, action: "vip.deliver", target: p.buyerId, details: { purchaseId: id, item: p.itemName, priceCents: p.priceCents } } });
  return prisma.vipPurchase.findUniqueOrThrow({ where: { id } });
}

export async function cancelVipPurchase(guildId: string, id: string, actorId: string) {
  const p = await prisma.vipPurchase.findFirst({ where: { id, guildId } });
  if (!p) throw new UserError("gone", "That purchase is gone.");
  const done = await prisma.vipPurchase.updateMany({ where: { id, status: "pending" }, data: { status: "cancelled" } });
  if (!done.count) throw new UserError("done", `This purchase is already ${p.status}.`);
  await prisma.auditLog.create({ data: { guildId, actorId, action: "vip.cancel", target: p.buyerId, details: { purchaseId: id } } });
  return p;
}

/** Marks a delivered purchase refunded and puts the stock back. The bot (or dashboard job) removes the role; the money is refunded by the owner. */
export async function refundVipPurchase(guildId: string, id: string, actorId: string) {
  const p = await prisma.vipPurchase.findFirst({ where: { id, guildId } });
  if (!p) throw new UserError("gone", "That purchase is gone.");
  const done = await prisma.vipPurchase.updateMany({ where: { id, status: "delivered" }, data: { status: "refunded" } });
  if (!done.count) throw new UserError("not_delivered", "Only a delivered purchase can be refunded.");
  await prisma.vipItem.updateMany({ where: { id: p.itemId, stock: { not: null } }, data: { stock: { increment: 1 } } });
  await prisma.auditLog.create({ data: { guildId, actorId, action: "vip.refund", target: p.buyerId, details: { purchaseId: id } } });
  return p;
}

/** Roles ending within 3 days that haven't had a reminder. */
export async function vipRemindersDue(now = new Date()) {
  return prisma.vipPurchase.findMany({ where: { status: "delivered", remindedAt: null, expiresAt: { gt: now, lte: new Date(now.getTime() + REMIND_MS) } }, take: 100 });
}
export const markVipReminded = (id: string, now = new Date()) => prisma.vipPurchase.update({ where: { id }, data: { remindedAt: now } });

/** Delivered roles whose time is up: marks them expired and returns them (the bot removes the role). */
export async function expireVipPurchases(now = new Date()) {
  const due = await prisma.vipPurchase.findMany({ where: { status: "delivered", expiresAt: { lte: now } }, take: 100 });
  const out = [];
  for (const p of due) if ((await prisma.vipPurchase.updateMany({ where: { id: p.id, status: "delivered" }, data: { status: "expired" } })).count) out.push(p);
  return out;
}

/** Refunded purchases whose role the bot still has to take away. Dashboard refunds land here. */
export const vipRefundsToClean = () => prisma.vipPurchase.findMany({ where: { status: "refunded", remindedAt: null }, take: 100 });
