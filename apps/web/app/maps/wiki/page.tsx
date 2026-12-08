import { permanentRedirect } from "next/navigation";

/** The maps wiki moved into the site-wide wiki. */
export default function MapsWiki() {
  permanentRedirect("/wiki/maps");
}
