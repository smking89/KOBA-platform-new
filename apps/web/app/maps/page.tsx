import { MapsShell } from "@/components/maps/MapsShell";
import { MapStudio } from "@/components/tools/MapStudio";

export const metadata = { title: "KOBA Maps · Rust Console map seeds", description: "Preview Rust Console Edition map seeds, sizes and terrain settings with KOBA's own map generator." };

export default async function Page({ searchParams }: { searchParams: Promise<{ seed?: string; size?: string; style?: string; preset?: string }> }) {
  const q = await searchParams;
  return (
    <MapsShell active="/maps" title="Single map" intro="Try a seed, size and terrain preset, then download the picture, save it or share the link.">
      <MapStudio initial={q} />
    </MapsShell>
  );
}
