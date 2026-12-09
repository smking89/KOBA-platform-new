import { ApiError, prisma, serverWipes } from "@kobabot/core";
import { intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

const SANDBOX_WIPES = {
  current: [{ serverId: "srv_sandbox_1", name: "Sandbox EU 2x", synced: "2m ago", wiped: "3h ago", seed: 1203214132, size: 4000, monuments: ["Launch Site", "Oil Rig", "Airfield"] }],
  past: [{ serverId: "srv_sandbox_1", saveCreated: "12/08/2026 18:00:00", seed: 1203214132, worldSize: 4000, detectedAt: "2026-12-08T18:02:00.000Z" }],
};

/** Each game server's current wipe (seed, size, monuments, "Synced 2m ago") and the last few wipes. Public facts only. */
export const GET = v1<{ guildId: string }>("/v1/servers/{guildId}/wipes", "servers:read", async ({ req, params, caller }) => {
  if (caller.sandbox) return json({ sandbox: true, ...SANDBOX_WIPES });
  if (!/^\d{1,25}$/.test(params.guildId)) throw new ApiError(400, "bad_param", "guildId must be a Discord server id.");
  const history = intParam(req.nextUrl.searchParams, "history", 5, 0, 20);
  if (!(await prisma.guild.findUnique({ where: { id: params.guildId }, select: { id: true } }))) throw new ApiError(404, "not_found", "No server with KOBAbot has that id.");
  return json(await serverWipes(params.guildId, history), { cache: "public, max-age=60" });
});
