"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "", label: "Home", icon: "🏠" },
  { href: "/shops", label: "Shops", icon: "🛒" },
  { href: "/currencies", label: "Money", icon: "🪙" },
  { href: "/servers", label: "Servers", icon: "🖥️" },
  { href: "/purchases", label: "Sales", icon: "🧾" },
  { href: "/items", label: "Items", icon: "📦" },
];

/** Sidebar on desktop, bottom tab bar on phones. */
export function GuildNav({ guildId, guildName }: { guildId: string; guildName: string }) {
  const path = usePathname();
  const base = `/dashboard/${guildId}`;
  const active = (href: string) => (href === "" ? path === base : path.startsWith(base + href));
  return (
    <>
      <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 border-r border-line p-3 md:block">
        <p className="mb-3 truncate px-2 text-xs uppercase tracking-wider text-muted">{guildName}</p>
        <nav className="space-y-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={base + l.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                active(l.href) ? "bg-koba-red font-semibold text-white" : "text-neutral-300 hover:bg-surface-2"
              }`}
            >
              <span aria-hidden>{l.icon}</span>
              {l.label}
            </Link>
          ))}
        </nav>
      </aside>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-koba-black/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={base + l.href}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${
              active(l.href) ? "text-koba-red" : "text-neutral-400"
            }`}
          >
            <span aria-hidden className="text-lg leading-none">
              {l.icon}
            </span>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
