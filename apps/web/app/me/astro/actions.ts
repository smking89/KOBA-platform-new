"use server";

import { redirect } from "next/navigation";
import { type AstroState, UserError, applyBoost, applyCheckIn, applyEquip, applyEquipCreator, applySpin, astroView, changeAstro, setAstroPassRenewal, startAstroPass } from "@kobabot/core";
import { requireSession } from "@/lib/session";

export type AstroView = ReturnType<typeof astroView>;
export type AstroResult = { ok: true; astro: AstroView; checkin?: ReturnType<typeof applyCheckIn>; spin?: ReturnType<typeof applySpin> } | { ok: false; error: string };

/**
 * KOBA Astro on the site: the same central store (AstroProfile) and the same rules as the KOBA app and Rivals,
 * so a check-in, spin or look here shows up there at once.
 */
async function run(change: (a: AstroState, now: number) => Partial<AstroResult & { ok: true }>, tz?: string): Promise<AstroResult> {
  const s = await requireSession("/me/astro");
  const now = Date.now();
  try {
    const { state, result } = await changeAstro(s.userId, (a) => change(a, now));
    return { ok: true, ...result, astro: astroView(state, now, tz) } as AstroResult;
  } catch (e) {
    return { ok: false, error: e instanceof UserError ? e.message : "Something went wrong. Try again." };
  }
}

export async function checkInAction(tz: string) {
  return run((a, now) => ({ checkin: applyCheckIn(a, now, tz) }), tz);
}
export async function spinAction(tz: string) {
  return run((a, now) => ({ spin: applySpin(a, now) }), tz);
}
export async function equipAction(kind: string, id: string | null, tz: string) {
  return run((a, now) => (applyEquip(a, kind, id, now), {}), tz);
}
export async function equipCreatorAction(kind: string, id: string | null, tz: string) {
  return run((a) => (applyEquipCreator(a, kind, id), {}), tz);
}
export async function boostAction(tz: string) {
  return run((a, now) => (applyBoost(a, now), {}), tz);
}

/** Get the Astro pass: Stripe Checkout (a monthly subscription). The pass turns on once Stripe says it's paid. */
export async function startPassAction() {
  const s = await requireSession("/me/astro");
  const base = process.env.WEB_URL ?? "";
  let url: string;
  try {
    url = (await startAstroPass(s.userId, { success: `${base}/me/astro?pass=welcome`, cancel: `${base}/me/astro?pass=cancelled` })).url;
  } catch (e) {
    redirect(`/me/astro?${new URLSearchParams({ error: e instanceof UserError ? e.message : "Checkout couldn't start. Try again." })}#pass`);
  }
  redirect(url);
}

/** Stop renewing at the end of the paid month, or keep renewing. */
export async function passRenewalAction(renew: boolean) {
  const s = await requireSession("/me/astro");
  try {
    await setAstroPassRenewal(s.userId, renew);
  } catch (e) {
    redirect(`/me/astro?${new URLSearchParams({ error: e instanceof UserError ? e.message : "That didn't work. Try again." })}#pass`);
  }
  redirect(`/me/astro?${new URLSearchParams({ pass: renew ? "renewing" : "cancelling" })}#pass`);
}
