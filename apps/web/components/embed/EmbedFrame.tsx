import Image from "next/image";
import type { ReactNode } from "react";
import { AutoRefresh } from "./AutoRefresh";

/**
 * The frame every KOBA widget sits in when another site embeds it: no site menus, a small "KOBA" credit that opens
 * koba.games in a new tab, and an optional see-through background (?bg=clear) for stream overlays.
 */
export function EmbedFrame({ children, clear, refresh, title, credit = "KOBA" }: { children: ReactNode; clear?: boolean; refresh?: number; title?: ReactNode; credit?: string }) {
  const site = process.env.WEB_URL ?? "/";
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3 p-3">
      {clear ? <style>{"html{background:transparent!important}body::before{display:none!important}"}</style> : null}
      {refresh ? <AutoRefresh seconds={refresh} /> : null}
      {title ? <div className="flex flex-wrap items-center gap-2">{title}</div> : null}
      <div className="min-w-0 flex-1">{children}</div>
      <a href={site} target="_blank" rel="noopener" className="flex items-center justify-end gap-1.5 text-[11px] font-semibold text-muted hover:text-white">
        <Image src="/flame.png" alt="" width={14} height={14} /> {credit} · koba.games
      </a>
    </div>
  );
}

export const isClear = (bg: string | string[] | undefined) => bg === "clear";
