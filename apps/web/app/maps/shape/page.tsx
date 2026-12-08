import { MapsShell } from "@/components/maps/MapsShell";
import { ShapeFinder } from "@/components/maps/ShapeFinder";

export const metadata = { title: "Shape finder · KOBA Maps" };

export default function Page() {
  return (
    <MapsShell active="/maps/shape" title="Shape finder" intro="Draw an island shape and find seeds that look like it.">
      <ShapeFinder />
    </MapsShell>
  );
}
