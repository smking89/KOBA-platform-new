import { prisma } from "@kobabot/core";
import { intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/**
 * Server cards for the KOBA app: every enabled game server whose owner shows it in the app (GameServer.listed).
 * Public info only, never RCON details or addresses.
 */
export const GET = v1("/v1/servers", "servers:read", async ({ req, caller }) => {
  if (caller.sandbox) return json({ servers: [] });
  const limit = intParam(req.nextUrl.searchParams, "limit", 50, 1, 100);
  const rows = await prisma.gameServer.findMany({
    // Only servers whose Discord server still has KOBAbot in it.
    where: { enabled: true, listed: true, guild: { botLeftAt: null } },
    select: {
      id: true, name: true, ranked: true, mapSha: true, mapWorldSize: true, worldSize: true, seed: true, lastSyncAt: true,
      guild: { select: { id: true, name: true, iconUrl: true } },
      wipes: { select: { detectedAt: true }, orderBy: { detectedAt: "desc" }, take: 1 },
      _count: { select: { presence: { where: { online: true } } } },
    },
    take: 200,
  });
  const base = process.env.WEB_URL ?? "https://koba.games";
  const servers = rows
    .map((s) => ({
      id: s.id,
      name: s.name,
      community: { id: s.guild.id, name: s.guild.name, icon: s.guild.iconUrl },
      mapImage: s.mapSha ? `${base}/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}` : null,
      worldSize: s.worldSize ?? s.mapWorldSize,
      seed: s.seed,
      online: s._count.presence,
      ranked: s.ranked,
      lastWipeAt: s.wipes[0]?.detectedAt.toISOString() ?? null,
      syncedAt: s.lastSyncAt?.toISOString() ?? null,
    }))
    .sort((a, b) => b.online - a.online || a.name.localeCompare(b.name))
    .slice(0, limit);
  return json({ servers });
});
