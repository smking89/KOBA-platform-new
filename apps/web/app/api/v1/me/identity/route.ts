import { currentIdentityChallenge, identitiesOf, requireScope, startIdentityChallenge, verificationServers } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";
import { body } from "@/lib/api-dm";

export const OPTIONS = preflight;

/** The central KOBA gaming identity: what the KOBA app, Rivals and partner apps show under Linked accounts. */
export const GET = v1("/v1/me/identity", "oauth", async ({ caller }) => {
  requireScope(caller, "identity");
  const uid = caller.user!.id;
  const [identities, challenge, servers] = await Promise.all([identitiesOf(uid), currentIdentityChallenge(uid), verificationServers()]);
  return json({
    identities: identities.map((i) => ({ platform: i.platform, name: i.name, method: i.method, verified_at: i.verifiedAt })),
    challenge,
    servers,
  });
});

/** Starts KOBA's random in-game challenge. */
export const POST = v1("/v1/me/identity", "oauth", async ({ req, caller }) => {
  requireScope(caller, "identity");
  const b = await body(req);
  const c = await startIdentityChallenge(caller.user!.id, { platform: b.platform, name: b.name, serverId: b.server_id, source: b.source === "rivals" || b.source === "app" ? b.source : "app" });
  return json({ challenge: c }, { status: 201 });
});
