"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";
import { LINKS } from "./nav-links";

const TABS = [...LINKS.filter((l) => l.tab), { href: "/more", label: "More", icon: "more" as IconName }];
const MORE = LINKS.filter((l) => !l.tab).map((l) => l.href);

/** Sidebar on desktop, bottom tab bar on phones. */
export function GuildNav({ guildId, guildName }: { guildId: string; guildName: string }) {
  const path = usePathname();
  const base = `/dashboard/${guildId}`;
  const active = (href: string) =>
    href === "" ? path === base : href === "/more" ? path === base + "/more" || MORE.some((m) => path.startsWith(base + m)) : path.startsWith(base + href);
  return (
    <>
      <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 border-r border-line p-3 md:block">
        <p className="mb-3 truncate px-2 text-xs uppercase tracking-wider text-muted">{guildName}</p>
        <nav className="space-y-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={base + l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg border-l-2 px-3 py-2.5 text-sm ${
                active(l.href) ? "border-koba-red bg-surface-2 font-semibold text-white" : "border-transparent text-neutral-400 hover:bg-surface-2 hover:text-white"
              }`}
            >
              <Icon name={l.icon} active={active(l.href)} size={22} />
              {l.label}
            </Link>
          ))}
        </nav>
      </aside>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-koba-black/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {TABS.map((l) => (
          <Link
            key={l.href}
            href={base + l.href}
            aria-current={active(l.href) ? "page" : undefined}
            className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${
              active(l.href) ? "font-semibold text-white" : "text-neutral-400"
            }`}
          >
            {active(l.href) ? <span className="absolute top-0 h-0.5 w-8 rounded-full bg-koba-red" aria-hidden /> : null}
            <Icon name={l.icon} active={active(l.href)} size={26} />
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
