import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Footer } from "./Footer";
import { Icon, type IconName } from "./Icon";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/market", label: "Market", icon: "market" },
  { href: "/kits", label: "Kit builder", icon: "kit" },
  { href: "/maps", label: "Maps", icon: "map" },
  { href: "/tools", label: "Tools", icon: "toolbox" },
];

/** Header and footer for the public KOBA pages (no login needed). */
export function PublicShell({ children, active, wide }: { children: ReactNode; active?: string; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-koba-black/80 backdrop-blur-md">
        <div className={`mx-auto flex h-14 items-center gap-3 px-4 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>
          <Link href="/" aria-label="KOBA home" className="shrink-0">
            <Image src="/logo-icon.png" alt="" width={32} height={32} />
          </Link>
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto" aria-label="KOBA">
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
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 pt-4 pb-10 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>{children}</main>
      <Footer />
    </div>
  );
}
