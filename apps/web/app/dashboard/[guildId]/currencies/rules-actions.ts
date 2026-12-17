"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, prisma, saveEconomyRules } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

/** Bank, death penalty, playtime pay, login streak and kill streak rewards. */
export async function saveEconomyRulesAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const on = (k: string) => fd.get(k) === "on";
  let error = "";
  try {
    const r = await saveEconomyRules(guildId, {
      bankOn: on("bankOn"),
      bankMax: fd.get("bankMax"),
      deathPct: fd.get("deathPct"),
      deathPvpOnly: on("deathPvpOnly"),
      deathCurrencyId: fd.get("deathCurrencyId"),
      playtimeOn: on("playtimeOn"),
      playtimeMinutes: fd.get("playtimeMinutes"),
      playtimeAmount: fd.get("playtimeAmount"),
      playtimeCurrencyId: fd.get("playtimeCurrencyId"),
      streakOn: on("streakOn"),
      streakMinutes: fd.get("streakMinutes"),
      streakMilestones: fd.get("streakMilestones"),
      streakCurrencyId: fd.get("streakCurrencyId"),
      killstreakOn: on("killstreakOn"),
      killstreakMilestones: fd.get("killstreakMilestones"),
      killstreakCurrencyId: fd.get("killstreakCurrencyId"),
    });
    await prisma.auditLog.create({
      data: { guildId, actorId: session.userId, action: "economy.rules", details: { bank: r.bankOn, deathPct: r.deathPct, playtime: r.playtimeOn, streak: r.streakOn, killstreak: r.killstreakOn } },
    });
  } catch (e) {
    error = e instanceof UserError ? e.message : "Couldn't save.";
  }
  revalidatePath(`/dashboard/${guildId}/currencies`);
  redirect(`/dashboard/${guildId}/currencies?${error ? `error=${encodeURIComponent(error)}` : "saved=rules"}#rules`);
}
