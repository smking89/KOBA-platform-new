"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DISCOVER_SIZES } from "@kobabot/core/map-tools";
import { Icon } from "@/components/Icon";
import { MapThumb } from "./MapThumb";

const N = 24;
const blank = () => new Array<number>(N * N).fill(0);
const fill = (f: (x: number, y: number) => boolean) => Array.from({ length: N * N }, (_, k) => (f((k % N) / (N - 1) - 0.5, Math.floor(k / N) / (N - 1) - 0.5) ? 1 : 0));
const STARTS: { name: string; cells: () => number[] }[] = [
  { name: "Round", cells: () => fill((x, y) => x * x + y * y < 0.13) },
  { name: "Wide", cells: () => fill((x, y) => (x * x) / 0.17 + (y * y) / 0.06 < 1) },
  { name: "Tall", cells: () => fill((x, y) => (x * x) / 0.06 + (y * y) / 0.17 < 1) },
  { name: "Two islands", cells: () => fill((x, y) => (x + 0.2) ** 2 + y * y < 0.05 || (x - 0.22) ** 2 + (y - 0.1) ** 2 < 0.04) },
  { name: "Crescent", cells: () => fill((x, y) => x * x + y * y < 0.16 && (x - 0.18) ** 2 + y * y > 0.07) },
];

/** Draw the island you want, and KOBA tries random seeds to find ones shaped like it. */
export function ShapeFinder() {
  const [cells, setCells] = useState<number[]>(STARTS[0]!.cells());
  const [size, setSize] = useState(3500);
  const [erase, setErase] = useState(false);
  const [best, setBest] = useState<{ seed: number; score: number }[]>([]);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const worker = useRef<Worker | null>(null);
  const drawing = useRef(false);
  const COUNT = 200;

  useEffect(() => () => worker.current?.terminate(), []);

  const paint = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * N);
    const j = Math.floor(((e.clientY - r.top) / r.height) * N);
    if (i < 0 || j < 0 || i >= N || j >= N) return;
    setCells((c) => {
      const next = c.slice();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ii = i + dx;
        const jj = j + dy;
        if (ii >= 0 && jj >= 0 && ii < N && jj < N) next[jj * N + ii] = erase ? 0 : 1;
      }
      return next;
    });
  };

  const search = () => {
    worker.current?.terminate();
    const w = new Worker(new URL("../tools/map-worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    setRunning(true);
    setBest([]);
    setDone(0);
    w.onmessage = (e: MessageEvent<{ done: number; best: { seed: number; score: number }[] }>) => {
      setDone(e.data.done);
      setBest(e.data.best);
      if (e.data.done >= COUNT) setRunning(false);
    };
    w.postMessage({ kind: "shape", id: 1, size, target: { n: N, cells }, count: COUNT });
  };

  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${on ? "border-white ring-1 ring-white font-bold text-white" : "border-line text-soft"}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <section className="card space-y-3">
        <div
          role="img"
          aria-label="Your island shape. Draw with your finger or mouse."
          className="grid aspect-square touch-none select-none overflow-hidden rounded-xl bg-[#24395a]"
          style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}
          onPointerDown={(e) => {
            drawing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            paint(e);
          }}
          onPointerMove={(e) => drawing.current && paint(e)}
          onPointerUp={() => (drawing.current = false)}
        >
          {cells.map((c, k) => (
            <span key={k} className={c ? "bg-[#cdbf94]" : ""} />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setErase(false)} aria-pressed={!erase} className={chip(!erase)}>
            Draw land
          </button>
          <button type="button" onClick={() => setErase(true)} aria-pressed={erase} className={chip(erase)}>
            Draw sea
          </button>
          <button type="button" onClick={() => setCells(blank())} className={chip(false)}>
            Clear
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {STARTS.map((s) => (
            <button key={s.name} type="button" onClick={() => setCells(s.cells())} className={chip(false)}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="World size">
          {DISCOVER_SIZES.map((s) => (
            <button key={s} type="button" onClick={() => setSize(s)} aria-pressed={size === s} className={chip(size === s)}>
              {s / 1000}k
            </button>
          ))}
        </div>
        <button type="button" onClick={search} disabled={running || !cells.some(Boolean)} className="btn-primary w-full">
          <Icon name="search" size={18} /> {running ? `Checking seeds… ${done} of ${COUNT}` : "Find seeds"}
        </button>
      </section>
      <section>
        {best.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {best.map((b) => (
              <li key={b.seed}>
                <Link href={`/maps?seed=${b.seed}&size=${size}`} className="card block space-y-1 p-2">
                  <MapThumb seed={b.seed} size={size} />
                  <p className="px-1 font-bold tabular-nums">{b.seed}</p>
                  <p className="px-1 text-xs text-muted">{Math.round(b.score * 100)}% match</p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card text-sm text-soft">Draw the island you want on the left (or pick a starting shape), then tap Find seeds. KOBA checks {COUNT} random seeds and shows the closest. Matches use KOBA&apos;s own generator, so check the real map in game.</p>
        )}
      </section>
    </div>
  );
}
