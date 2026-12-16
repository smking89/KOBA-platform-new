import { MapsShell } from "@/components/maps/MapsShell";
import { MapBuilder } from "@/components/tools/MapBuilder";
import { mapServers } from "@/lib/map-servers";

export const metadata = { title: "Map builder · KOBA Maps", description: "Describe a Rust Console map in a few words and get the world generation boot commands, with a preview." };

export default async function Builder({ searchParams }: { searchParams: Promise<{ prompt?: string; seed?: string; size?: string; server?: string; want?: string }> }) {
  const q = await searchParams;
  const servers = await mapServers();
  return (
    <MapsShell active="/maps/builder" title="Map builder" intro="Describe your map. KOBA writes the boot commands and draws an approximate preview.">
      <MapBuilder servers={servers} initial={q} />
    </MapsShell>
  );
}
