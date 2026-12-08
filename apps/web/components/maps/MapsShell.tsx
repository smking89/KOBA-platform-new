import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";

export const MAP_TOOLS: { href: string; label: string; icon: IconName; about: string }[] = [
  { href: "/maps", label: "Single", icon: "map", about: "One seed and size, with grid and monuments." },
  { href: "/maps/builder", label: "Builder", icon: "edit", about: "Describe a map in words, get the boot commands." },
  { href: "/maps/presets", label: "Presets", icon: "templates", about: "Ready-made terrain settings." },
  { href: "/maps/shape", label: "Shape", icon: "style", about: "Draw a shape, find seeds that look like it." },
  { href: "/maps/saved", label: "Your maps", icon: "star", about: "Maps you saved on this device." },
  { href: "/wiki/maps", label: "Wiki", icon: "book", about: "World settings, sizes and the grid explained." },
  { href: "/maps/discover", label: "Discover", icon: "eye", about: "A new random map every minute." },
  { href: "/maps/servers", label: "Servers", icon: "servers", about: "KOBA servers and their current maps." },
  { href: "/maps/api", label: "API", icon: "code", about: "Map pictures and data for your bot or site, on KOBA Developers." },
];

/** KOBA Maps: side menu on wide screens, scrolling tabs on phones. */
export function MapsShell({ active, title, intro, children }: { active: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <PublicShell active="/maps" wide>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="KOBA Maps" className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          <p className="hidden px-3 pb-2 font-display text-lg font-bold lg:block">KOBA Maps</p>
          {MAP_TOOLS.map((t) => {
            const on = t.href === active;
            return (
              <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold lg:rounded-xl ${on ? "text-koba-red" : "text-soft hover:text-white"}`}>
                <Icon name={t.icon} size={18} active={on} className={on ? "" : "text-white"} />
                {t.label}
              </Link>
            );
          })}
        </nav>
        <div className="min-w-0">
          <h1 className="mb-1 font-display text-2xl font-bold title-shadow">{title}</h1>
          {intro ? <p className="mb-4 text-sm text-soft">{intro}</p> : null}
          {children}
        </div>
      </div>
    </PublicShell>
  );
}
