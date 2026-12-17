import { astroView, getAstro, requireScope } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** The player's KOBA Astro (central account): the same check-ins, spins and card looks in every KOBA app. */
export const GET = v1("/v1/me/astro", "oauth", async ({ req, caller }) => {
  requireScope(caller, "astro");
  const tz = req.nextUrl.searchParams.get("tz") ?? undefined;
  return json(astroView(await getAstro(caller.user!.id), Date.now(), tz));
});
