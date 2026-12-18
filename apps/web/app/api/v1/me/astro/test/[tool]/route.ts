import { ApiError, applyTest, astroView, changeAstro, isAstroTester, requireScope } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body } from "@/lib/api-dm";

export const OPTIONS = preflight;

/** One Astro test tool (points, spins, boosts, shields, unlock-looks, reset-rewards, streak, recheckin). Testers only. */
export const POST = v1<{ tool: string }>("/v1/me/astro/test/{tool}", "oauth", async ({ req, caller, params }) => {
  requireScope(caller, "astro");
  if (!isAstroTester(caller.user!)) throw new ApiError(404, "not_found", "Unknown API route.");
  const b = await body(req);
  const now = Date.now();
  const tz = typeof b.tz === "string" ? b.tz : undefined;
  const { state, result } = await changeAstro(caller.user!.id, (a) => applyTest(a, params.tool, b, now));
  console.info("astro test tool", caller.user!.id, params.tool);
  return json({ ...result, astro: astroView(state, now, tz) });
});
