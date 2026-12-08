import { Discover } from "@/components/maps/Discover";
import { MapsShell } from "@/components/maps/MapsShell";

export const metadata = { title: "Discover · KOBA Maps" };

export default function Page() {
  return (
    <MapsShell active="/maps/discover" title="Discover" intro="A new random map every minute. Tap one to open it with the grid and monuments. Previews are KOBA's own drawing, not the exact in-game map.">
      <Discover />
    </MapsShell>
  );
}
