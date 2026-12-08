import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { WIKI } from "@/lib/wiki";

/** Wiki layout: sections down the side on wide screens, a scrolling row on phones. */
export function WikiShell({ section, children }: { section?: string; children: ReactNode }) {
  return (
    <PublicShell active="/wiki" wide>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Wiki sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          <Link href="/wiki" className="hidden px-3 pb-2 font-display text-lg font-bold lg:block">
            KOBA wiki
          </Link>
          {WIKI.map((s) => {
            const on = s.id === section;
            return (
              <Link key={s.id} href={`/wiki#${s.id}`} aria-current={on ? "true" : undefined} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold lg:rounded-xl ${on ? "text-koba-red" : "text-soft hover:text-white"}`}>
                <Icon name={s.icon} size={18} active={on} className={on ? "" : "text-white"} />
                {s.title}
              </Link>
            );
          })}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </PublicShell>
  );
}
