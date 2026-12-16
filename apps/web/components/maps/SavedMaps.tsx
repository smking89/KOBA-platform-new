"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { type SavedMap, savedMapHref, savedMaps } from "./draw";

/** Maps saved in this browser. */
export function SavedMaps() {
  const [list, setList] = useState<SavedMap[] | null>(null);
  useEffect(() => setList(savedMaps.list()), []);
  if (!list) return <p className="text-sm text-muted">Loading…</p>;
  if (!list.length)
    return (
      <p className="card text-sm text-soft">
        Nothing saved yet. Open a map and tap Save. <Link href="/maps" className="underline">Open a map</Link>
      </p>
    );
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {list.map((m) => (
        <li key={`${m.seed}-${m.size}-${m.preset}`} className="card space-y-1 p-2">
          <Link href={savedMapHref(m)} className="block">
            <img src={m.thumb} alt={`Map ${m.name}`} width={160} height={160} className="block aspect-square w-full rounded-lg" />
            <p className="px-1 pt-1 font-bold tabular-nums">{m.seed}</p>
            <p className="px-1 text-xs text-muted">
              {m.size / 1000}k{m.preset !== "default" ? ` · ${m.preset}` : ""} · {new Date(m.savedAt).toLocaleDateString()}
            </p>
            {m.serverName ? (
              <p className="px-1 text-xs text-soft">
                {m.serverName}
                {m.monuments?.length ? ` · ${m.monuments.length} monuments` : ""}
              </p>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={() => {
              savedMaps.remove(m.seed, m.size, m.preset);
              setList(savedMaps.list());
            }}
            className="inline-flex min-h-9 items-center gap-1 px-1 text-xs text-soft"
          >
            <Icon name="close" size={14} /> Remove
          </button>
        </li>
      ))}
    </ul>
  );
}
