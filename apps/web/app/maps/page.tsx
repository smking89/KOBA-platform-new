import { MapsShell } from "@/components/maps/MapsShell";
import { MapStudio } from "@/components/tools/MapStudio";
import { mapServers } from "@/lib/map-servers";

export const metadata = { title: "KOBA Maps · Rust Console map seeds", description: "Preview Rust Console Edition map seeds, sizes and terrain settings with KOBA's own map generator." };

export default async function Page({ searchParams }: { searchParams: Promise<{ seed?: string; size?: string; style?: string; preset?: string; server?: string }> }) {
  const q = await searchParams;
  // Opened from a connected server (its page, the map builder or Your maps): show the monuments that really spawned
  // there, for people who manage that server only.
  const servers = await mapServers();
  const synced = q.server ? (servers.find((s) => s.id === q.server) ?? null) : null;
  return (
    <MapsShell active="/maps" title="Single map" intro="Try a seed, size and terrain preset, then download the picture, save it or share the link.">
      <MapStudio initial={q} synced={synced} servers={servers} />
    </MapsShell>
  );
}
