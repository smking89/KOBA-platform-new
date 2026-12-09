import { prisma, storedSpawned } from "@kobabot/core";
import { MapsShell } from "@/components/maps/MapsShell";
import { MapStudio, type SyncedServer } from "@/components/tools/MapStudio";
import { getSession } from "@/lib/session";

export const metadata = { title: "KOBA Maps · Rust Console map seeds", description: "Preview Rust Console Edition map seeds, sizes and terrain settings with KOBA's own map generator." };

export default async function Page({ searchParams }: { searchParams: Promise<{ seed?: string; size?: string; style?: string; preset?: string; server?: string }> }) {
  const q = await searchParams;
  // Opened from a connected server's page: show the monuments that really spawned there, for its owner only.
  let synced: SyncedServer | null = null;
  if (q.server && /^[\w-]{1,40}$/.test(q.server)) {
    const session = await getSession();
    const s = session
      ? await prisma.gameServer.findFirst({ where: { id: q.server, guildId: { in: session.guildIds } }, select: { id: true, guildId: true, name: true, seed: true, worldSize: true, spawned: true } })
      : null;
    if (s) synced = { name: s.name, href: `/dashboard/${s.guildId}/servers/${s.id}#monuments`, monuments: storedSpawned(s.spawned).map((m) => m.label), seed: s.seed, size: s.worldSize };
  }
  return (
    <MapsShell active="/maps" title="Single map" intro="Try a seed, size and terrain preset, then download the picture, save it or share the link.">
      <MapStudio initial={q} synced={synced} />
    </MapsShell>
  );
}
