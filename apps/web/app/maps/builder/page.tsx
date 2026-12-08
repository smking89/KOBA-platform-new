import { MapsShell } from "@/components/maps/MapsShell";
import { MapBuilder } from "@/components/tools/MapBuilder";

export const metadata = { title: "Map builder · KOBA Maps", description: "Describe a Rust Console map in a few words and get the world generation boot commands, with a preview." };

export default function Builder() {
  return (
    <MapsShell active="/maps/builder" title="Map builder" intro="Describe your map. KOBA writes the boot commands and draws an approximate preview.">
      <MapBuilder />
    </MapsShell>
  );
}
