import { redirect } from "next/navigation";
import { devUrl } from "@/lib/dev-url";

export const dynamic = "force-dynamic";

/** The map API moved to the developer portal (developer.koba.games). */
export default function MapApiMoved() {
  redirect(devUrl("/reference#maps"));
}
