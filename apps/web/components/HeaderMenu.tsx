"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

export type MenuLink = { href: string; label: string; icon: IconName };

/** The hamburger at the right of the top bar. It holds the links that are not in the main nav, like the Wiki. */
export function HeaderMenu({ links, active }: { links: MenuLink[]; active?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();

  // Close on a page change, a tap outside, or Escape.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const here = links.some((l) => l.href === active);
  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Menu"
        className="grid size-10 place-items-center text-white hover:text-koba-gold"
      >
        <Icon name="menu" size={24} active={here && !open} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 min-w-48 rounded-xl border border-line bg-koba-black/95 p-1 shadow-xl backdrop-blur-md">
          {links.map((l) => {
            const on = active === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                role="menuitem"
                aria-current={on ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 font-display text-sm font-bold hover:bg-white/10 ${on ? "text-koba-red" : "text-koba-gold hover:text-white"}`}
              >
                <Icon name={l.icon} size={20} active={on} className={on ? "" : "text-white"} />
                {l.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
