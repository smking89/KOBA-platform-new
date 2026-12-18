import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackButton } from "./BackButton";
import { Footer } from "./Footer";
import { HeaderMenu, type MenuLink } from "./HeaderMenu";
import { Icon, type IconName } from "./Icon";
import { TabBarSpacer, TabIcon, type TabIconName } from "./TabIcon";

const NAV: { href: string; label: string; short: string; icon: IconName; tab: TabIconName }[] = [
  { href: "/market", label: "Market", short: "Market", icon: "market", tab: "market" },
  { href: "/kits", label: "Kit builder", short: "Kits", icon: "kit", tab: "kit" },
  { href: "/maps", label: "Maps", short: "Maps", icon: "map", tab: "map" },
  { href: "/tools", label: "Tools", short: "Tools", icon: "toolbox", tab: "tools" },
  { href: "/me/messages", label: "DM", short: "DM", icon: "dm", tab: "dm" },
];

/** Links in the hamburger menu at the top right. */
const MENU: MenuLink[] = [
  { href: "/", label: "KOBA home", icon: "home" },
  { href: "/me", label: "My dashboard", icon: "users" },
  { href: "/shop", label: "Cosmetics shop", icon: "style" },
  { href: "/dashboard", label: "Server dashboard", icon: "servers" },
  { href: "/wiki", label: "Wiki", icon: "book" },
];

/** Header and footer for the public KOBA pages (no login needed). */
export function PublicShell({ children, active, wide }: { children: ReactNode; active?: string; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-koba-black/80 backdrop-blur-md">
        <div className={`mx-auto flex h-14 items-center gap-2 px-2 sm:gap-3 sm:px-4 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>
          <BackButton className="-mr-1" />
          <Link href="/" aria-label="KOBA home" className="shrink-0">
            <Image src="/brand/k-icon.png" alt="" width={32} height={32} />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 overflow-x-auto md:flex" aria-label="KOBA">
            {NAV.map((n) => {
              const on = active === n.href;
              return (
                <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex min-h-10 shrink-0 items-center gap-1.5 px-2.5 font-display text-sm font-bold ${on ? "text-koba-red" : "text-koba-gold hover:text-white"}`}>
                  <Icon name={n.icon} size={20} active={on} className={on ? "" : "text-white"} />
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <Link href="/me/coins" className="ml-auto flex min-h-10 shrink-0 items-center gap-1.5 px-2.5 font-display text-sm font-bold text-koba-gold hover:text-white" aria-label="KOBA coins">
            <Icon name="coin" size={20} className="text-white" />
            <span className="hidden sm:inline">KOBA coins</span>
          </Link>
          <HeaderMenu links={MENU} active={active} />
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 pt-4 pb-10 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>{children}</main>
      <Footer />
      {/* Phones: the Rivals-style tab bar with shiny icon shapes lifted above the bar. It is pinned to the bottom edge of
          the screen and never moves while you scroll; the spacer keeps the footer clear of it. */}
      <TabBarSpacer />
      <nav aria-label="KOBA" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 overflow-visible border-t border-line bg-tabbar px-1 pt-1 pb-[calc(6px+env(safe-area-inset-bottom))] md:hidden">
        {NAV.map((n) => {
          const on = active === n.href;
          return (
            <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center font-display text-[11.5px] font-bold ${on ? "text-koba-red" : "text-koba-gold"}`}>
              <span className={`-mt-[30px] grid size-14 place-items-center transition-transform duration-200 ${on ? "-translate-y-[3px]" : ""}`}>
                <TabIcon name={n.tab} active={on} edge={on ? 22 : 19} />
              </span>
              {n.short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
