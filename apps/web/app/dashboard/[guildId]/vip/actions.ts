"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, prisma, refundVipPurchase, saveVipItem, saveVipSettings } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const path = (g: string) => `/dashboard/${g}/vip`;
const back = (g: string, error: string, saved: string): never => redirect(`${path(g)}?${error ? `error=${encodeURIComponent(error)}` : `saved=${saved}`}`);
const msg = (e: unknown) => (e instanceof UserError ? e.message : "Couldn't save.");

export async function saveVipSettingsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  let error = "";
  try {
    const s = await saveVipSettings(guildId, { enabled: fd.get("enabled") === "on", payUrl: String(fd.get("payUrl") ?? ""), payNote: String(fd.get("payNote") ?? ""), currencySign: String(fd.get("currencySign") ?? "$") });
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

/** Marks a sale refunded; KOBAbot takes the role back within 10 minutes. The money is refunded by the owner. */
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
