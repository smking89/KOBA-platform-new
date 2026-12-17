import { prisma, storedSpawned } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** A connected server a map can sync from: its name, a link back, and the monuments that spawned this wipe. */
export type SyncedServer = { id: string; name: string; href: string; monuments: string[]; seed: number | null; size: number | null; readAt: string | null };

/**
 * The signed-in person's connected game servers, for the map pages: seed, world size and the monuments KOBA read
 * from each server's console. Empty when signed out. Only servers in Discord servers they manage.
 */
export async function mapServers(): Promise<SyncedServer[]> {
  const session = await getSession();
  if (!session?.guildIds?.length) return [];
  const rows = await prisma.gameServer.findMany({
    where: { guildId: { in: session.guildIds }, enabled: true },
    select: { id: true, guildId: true, name: true, seed: true, worldSize: true, spawned: true, monumentsAt: true },
    orderBy: { name: "asc" },
    take: 25,
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    href: `/dashboard/${s.guildId}/servers/${s.id}#monuments`,
    monuments: storedSpawned(s.spawned).map((m) => m.label),
    seed: s.seed,
    size: s.worldSize,
    readAt: s.monumentsAt ? s.monumentsAt.toISOString().slice(0, 10) : null,
  }));
}
