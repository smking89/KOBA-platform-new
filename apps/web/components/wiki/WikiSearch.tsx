"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";

export interface WikiHit {
  slug: string;
  title: string;
  section: string;
  summary: string;
  soon: boolean;
  text: string;
}

/** Search every wiki article as you type. All words must match; title matches come first. */
export function WikiSearch({ index }: { index: WikiHit[] }) {
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return index
      .filter((a) => words.every((w) => a.text.includes(w)))
      .map((a) => ({ a, score: words.filter((w) => a.title.toLowerCase().includes(w)).length * 2 + (a.soon ? 0 : 1) }))
      .sort((x, y) => y.score - x.score)
      .slice(0, 12)
      .map((x) => x.a);
  }, [q, index]);
  return (
    <div className="space-y-2">
      <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-[#0d1433] px-4 focus-within:border-white/70">
        <Icon name="search" size={20} className="text-white" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search the wiki: shops, killfeed, seeds…"
          aria-label="Search the wiki"
          className="w-full appearance-none bg-transparent py-3 text-base text-white outline-none focus-visible:outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {q.trim() && (
        <ul className="card divide-y divide-white/8 p-0" aria-live="polite">
          {hits.length ? (
            hits.map((h) => (
              <li key={h.slug}>
                <Link href={`/wiki/${h.slug}`} className="grid gap-0.5 p-3 hover:bg-white/5">
                  <span className="text-xs font-bold uppercase tracking-wide text-koba-gold">{h.section}</span>
                  <span className="font-semibold text-white">
                    {h.title}
                    {h.soon && <span className="ml-2 text-xs font-normal text-muted">Coming soon</span>}
                  </span>
                  <span className="text-sm text-soft">{h.summary}</span>
                </Link>
              </li>
            ))
          ) : (
            <li className="p-3 text-sm text-soft">Nothing matches that yet. Try another word.</li>
          )}
        </ul>
      )}
    </div>
  );
}
