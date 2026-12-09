import { dmSettings, requireScope, saveDmSettings } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body } from "@/lib/api-dm";

export const OPTIONS = preflight;

/** Who can start a chat with the player: everyone or nobody. Same setting on the site and in every app. */
export const GET = v1("/v1/me/messages/settings", "oauth", async ({ caller }) => {
  requireScope(caller, "messages");
  return json(await dmSettings(caller.user!.id));
});

export const POST = v1("/v1/me/messages/settings", "oauth", async ({ req, caller }) => {
  requireScope(caller, "messages");
  await saveDmSettings(caller.user!.id, { allow: String((await body(req)).allow ?? "everyone") });
  return json(await dmSettings(caller.user!.id));
});
