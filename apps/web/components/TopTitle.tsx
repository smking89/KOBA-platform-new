"use client";
import { usePathname } from "next/navigation";
import { LINKS } from "./nav-links";

/** The page name, centred in the top bar like the koba.games app. */
export function TopTitle() {
  const path = usePathname();
  const m = path.match(/^\/dashboard\/[^/]+(\/[^/]+)?/);
  let title = "Your servers";
  if (m) {
    const seg = m[1] ?? "";
    title = seg === "/more" ? "More" : seg === "" ? "Overview" : (LINKS.find((l) => l.href === seg)?.label ?? "KOBAbot");
  }
  return <h1 className="truncate text-center font-display text-[19px] font-bold text-white title-shadow">{title}</h1>;
}
