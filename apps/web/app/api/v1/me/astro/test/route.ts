import { isAstroTester, requireScope } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** Whether this player sees the Astro test tools (KOBA staff and KOBA_TESTERS), like the Rivals app. */
export const GET = v1("/v1/me/astro/test", "oauth", async ({ caller }) => {
  requireScope(caller, "astro");
  return json({ tester: isAstroTester(caller.user!) });
});
