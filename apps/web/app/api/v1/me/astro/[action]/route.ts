import { ApiError, type AstroState, applyBoost, applyCheckIn, applyEquip, applySpin, astroView, changeAstro, requireScope } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body } from "@/lib/api-dm";

export const OPTIONS = preflight;

/** checkin, spin, equip or boost. Every answer carries the new Astro state, so each app can redraw at once. */
export const POST = v1<{ action: string }>("/v1/me/astro/{action}", "oauth", async ({ req, caller, params }) => {
  requireScope(caller, "astro");
  const b = await body(req);
  const now = Date.now();
  const tz = typeof b.tz === "string" ? b.tz : undefined;
  type Run = (a: AstroState) => object;
  const runs: Record<string, Run> = {
    checkin: (a) => applyCheckIn(a, now, tz),
    spin: (a) => applySpin(a, now),
    equip: (a) => (applyEquip(a, b.kind, b.id), {}),
    boost: (a) => (applyBoost(a, now), {}),
  };
  const run = Object.hasOwn(runs, params.action) ? runs[params.action] : undefined;
  if (!run) throw new ApiError(404, "not_found", "Use checkin, spin, equip or boost.");
  const { state, result } = await changeAstro(caller.user!.id, run);
  return json({ ...result, astro: astroView(state, now, tz) });
});
