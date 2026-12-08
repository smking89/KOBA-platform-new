"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DISCOVER_EVERY_MS, DISCOVER_SIZES, discoverFeed } from "@kobabot/core/map-tools";
import { MapThumb } from "./MapThumb";

const ago = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
};

/** A new random map every minute, the same feed for everyone. */
export function Discover() {
  const [now, setNow] = useState(0);
  const [size, setSize] = useState<number | undefined>(undefined);
  const [count, setCount] = useState(16);
  const [land, setLand] = useState<Record<string, number>>({});
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), DISCOVER_EVERY_MS / 4);
    return () => clearInterval(t);
  }, []);
  if (!now) return <p className="text-sm text-muted">Loading…</p>;
  const feed = discoverFeed(now, count, size);
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${on ? "border-white ring-1 ring-white font-bold text-white" : "border-line text-soft"}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="World size">
        <button type="button" onClick={() => setSize(undefined)} aria-pressed={!size} className={chip(!size)}>
          All sizes
        </button>
        {DISCOVER_SIZES.map((s) => (
          <button key={s} type="button" onClick={() => setSize(s)} aria-pressed={size === s} className={chip(size === s)}>
            {s / 1000}k
          </button>
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {feed.map((m, n) => {
          const key = `${m.seed}-${m.size}`;
          return (
            <li key={key}>
              <Link href={`/maps?seed=${m.seed}&size=${m.size}`} className="card block space-y-2 p-2">
                <div className="relative">
                  <MapThumb seed={m.seed} size={m.size} onLand={(v) => setLand((x) => ({ ...x, [key]: v }))} />
                  {n === 0 ? <span className="absolute top-1.5 left-1.5 rounded-full bg-white px-2 text-[10px] font-bold text-[#050d22]">NEW</span> : null}
                </div>
                <p className="px-1 font-bold tabular-nums">{m.seed}</p>
                <p className="px-1 text-xs text-muted">
                  {m.size / 1000}k{land[key] !== undefined ? ` · ${Math.round(land[key]! * 100)}% land` : ""} · {ago(now - m.minute * DISCOVER_EVERY_MS)}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={() => setCount((c) => c + 16)} className="btn-ghost w-full">
        Show more
      </button>
    </div>
  );
}
