"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";
import { LINKS } from "./nav-links";
import { TabIcon, type TabIconName } from "./TabIcon";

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
      <aside className="sticky top-[54px] hidden h-[calc(100dvh-54px)] w-56 shrink-0 p-3 md:block">
        <p className="stat-label mb-3 truncate px-2 text-koba-gold">{guildName}</p>
        <nav className="space-y-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={base + l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={`flex items-center gap-3 rounded-full px-3 py-2.5 font-display text-[15px] font-bold ${
                active(l.href) ? "bg-surface-2/70 text-white" : "text-soft hover:text-white"
              }`}
            >
              <Icon name={l.icon} active={active(l.href)} size={22} />
              {l.label}
            </Link>
          ))}
        </nav>
      </aside>
      {/* Phones: the Rivals-style tab bar. Each tab is its shiny icon shape (gold, red for the open tab), lifted above
          the bar, and the bar's top line rises to trace around it. */}
      <nav aria-label="Server" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 overflow-visible border-t border-line bg-tabbar px-1 pt-1 pb-[calc(6px+env(safe-area-inset-bottom))] md:hidden">
        {TABS.map((l) => {
          const on = active(l.href);
          return (
            <Link
              key={l.href}
              href={base + l.href}
              aria-current={on ? "page" : undefined}
              className={`relative flex flex-col items-center font-display text-[11.5px] font-bold ${on ? "text-koba-red" : "text-koba-gold"}`}
            >
              <span className={`-mt-[30px] grid size-14 place-items-center transition-transform duration-200 ${on ? "-translate-y-[3px]" : ""}`}>
                <TabIcon name={l.icon as TabIconName} active={on} edge={on ? 22 : 19} />
              </span>
              {l.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
