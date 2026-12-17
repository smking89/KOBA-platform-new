"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, createStripe, ensureSeller, prisma, refundVipPurchase, saveVipItem, saveVipSettings, setVipPayee } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildOwnerId } from "@/lib/discord";

const path = (g: string) => `/dashboard/${g}/vip`;
const back = (g: string, error: string, saved: string): never => redirect(`${path(g)}?${error ? `error=${encodeURIComponent(error)}` : `saved=${saved}`}`);
const msg = (e: unknown) => (e instanceof UserError ? e.message : "Couldn't save.");

export async function saveVipSettingsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  let error = "";
  try {
    const s = await saveVipSettings(guildId, { enabled: fd.get("enabled") === "on", currency: String(fd.get("currency") ?? "usd") });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "vip.settings", details: { enabled: s.enabled } } });
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path(guildId));
  back(guildId, error, "settings");
}

export async function saveVipItemAction(guildId: string, id: string | null, fd: FormData) {
  const { session } = await requireGuild(guildId);
  let error = "";
  try {
    const stockRaw = String(fd.get("stock") ?? "").trim();
    const it = await saveVipItem(
      guildId,
      {
        name: String(fd.get("name") ?? ""),
        description: String(fd.get("description") ?? ""),
        price: Number(fd.get("price")),
        roleId: String(fd.get("roleId") ?? ""),
        days: Number(fd.get("days")),
        stock: stockRaw ? Number(stockRaw) : null,
        enabled: fd.get("enabled") === "on",
      },
      id ?? undefined,
    );
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: id ? "vip.item.update" : "vip.item.create", target: it.name } });
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path(guildId));
  back(guildId, error, "item");
}

export async function deleteVipItemAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const it = await prisma.vipItem.findFirst({ where: { id, guildId } });
  if (it) {
    await prisma.vipItem.delete({ where: { id } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "vip.item.delete", target: it.name } });
  }
  revalidatePath(path(guildId));
  back(guildId, "", "deleted");
}

/**
 * Connects the signed-in user's Stripe account (the same Stripe Connect account they sell kits with) as the
 * VIP store's payee, then sends them to Stripe to finish setup if needed.
 */
export async function connectVipStripeAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  // VIP money goes to the payee's own Stripe account, so only the Discord server owner picks it.
  if ((await getGuildOwnerId(guildId)) !== session.userId) back(guildId, "Only the Discord server owner can connect the Stripe account VIP sales are paid to.", "");
  const seller = await ensureSeller(session.userId, session.username);
  const email = String(fd.get("email") ?? "").trim();
  const base = process.env.WEB_URL ?? "";
  let url = "";
  try {
    const stripe = createStripe();
    let account = seller.stripeAccountId;
    if (!account) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("email", "Enter the email for your Stripe account.");
      account = (await stripe.createSellerAccount({ email, name: seller.name })).id;
      await prisma.marketSeller.update({ where: { id: seller.id }, data: { stripeAccountId: account } });
    }
    await setVipPayee(guildId, seller.id);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "vip.payee", target: seller.id } });
    const back = `${base}/dashboard/${guildId}/vip/stripe`;
    url = seller.payoutsEnabled ? back : (await stripe.onboardingLink(account, back, `${back}?refresh=1`)).url;
  } catch (e) {
    back(guildId, e instanceof Error ? e.message : "Stripe couldn't start.", "");
  }
  redirect(url);
}

/** Refunds a sale through Stripe; KOBAbot takes the role back within 10 minutes. */
export async function refundVipAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  let error = "";
  try {
    await refundVipPurchase(guildId, id, session.userId);
  } catch (e) {
    error = msg(e);
  }
  revalidatePath(path(guildId));
  back(guildId, error, "refunded");
}
