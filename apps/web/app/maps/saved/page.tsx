import { MapsShell } from "@/components/maps/MapsShell";
import { SavedMaps } from "@/components/maps/SavedMaps";

export const metadata = { title: "Your maps · KOBA Maps" };

export default function Page() {
  return (
    <MapsShell active="/maps/saved" title="Your maps" intro="Maps you saved on this device.">
      <SavedMaps />
    </MapsShell>
  );
}
