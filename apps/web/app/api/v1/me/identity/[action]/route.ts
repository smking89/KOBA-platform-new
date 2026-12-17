import { ApiError, cancelIdentityChallenge, isPlatform, requireScope, unlinkIdentity } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body } from "@/lib/api-dm";

export const OPTIONS = preflight;

/** cancel: stops the running challenge. unlink: removes one platform from the central identity. */
export const POST = v1<{ action: string }>("/v1/me/identity/{action}", "oauth", async ({ req, caller, params }) => {
  requireScope(caller, "identity");
  const uid = caller.user!.id;
  if (params.action === "cancel") {
    await cancelIdentityChallenge(uid);
    return json({ ok: true });
  }
  if (params.action === "unlink") {
    const b = await body(req);
    if (!isPlatform(b.platform)) throw new ApiError(400, "platform", "platform must be xbox or psn.");
    await unlinkIdentity(uid, b.platform);
    return json({ ok: true });
  }
  throw new ApiError(404, "not_found", "Use cancel or unlink.");
});
