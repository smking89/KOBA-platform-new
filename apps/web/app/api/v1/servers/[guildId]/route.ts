import { ApiError, hasPaidPlan, prisma } from "@kobabot/core";
import { SANDBOX, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** Public info only: never RCON details or addresses. */
export const GET = v1<{ guildId: string }>("/v1/servers/{guildId}", "servers:read", async ({ params, caller }) => {
  if (caller.sandbox) return json({ sandbox: true, ...SANDBOX.server });
  if (!/^\d{1,25}$/.test(params.guildId)) throw new ApiError(400, "bad_param", "guildId must be a Discord server id.");
  const g = await prisma.guild.findUnique({ where: { id: params.guildId }, include: { servers: { where: { enabled: true }, select: { id: true, name: true, mapWorldSize: true, ranked: true } } } });
  if (!g) throw new ApiError(404, "not_found", "No server with KOBAbot has that id.");
  return json(
    { id: g.id, name: g.name, iconUrl: g.iconUrl, plan: hasPaidPlan(g) ? g.plan : "basic", servers: g.servers.map((s) => ({ id: s.id, name: s.name, worldSize: s.mapWorldSize, ranked: s.ranked })) },
    { cache: "public, max-age=60" },
  );
});
