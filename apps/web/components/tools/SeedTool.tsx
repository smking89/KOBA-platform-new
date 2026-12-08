"use client";
import { useState } from "react";
import { WORLD_SIZES, isSeed, randomSeed } from "@kobabot/core/tools";
import { Icon } from "../Icon";
import { CopyButton } from "./CopyButton";

const secureRandom = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! / 2 ** 32;
};

export function SeedTool() {
  const [seed, setSeed] = useState<number | null>(null);
  const [size, setSize] = useState(3500);
  const [history, setHistory] = useState<number[]>([]);
  const [own, setOwn] = useState("");
  const roll = () => {
    const s = randomSeed(secureRandom);
    setSeed(s);
    setHistory((h) => [s, ...h].slice(0, 8));
  };
  return (
    <div className="space-y-4">
      <section className="card space-y-4 text-center">
        <p className="font-display text-sm font-bold text-koba-gold uppercase">Seed</p>
        <p className="font-display text-4xl font-bold tracking-wider tabular-nums title-shadow sm:text-5xl" aria-live="polite">
          {seed ?? "—"}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={roll} className="btn-primary inline-flex items-center gap-2">
            <Icon name="shuffle" size={18} /> New seed
          </button>
          {seed ? <CopyButton text={String(seed)} className="btn-ghost" /> : null}
        </div>
      </section>
      <section className="card space-y-3">
        <h2 className="font-display text-lg font-bold">World size</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="World size">
          {WORLD_SIZES.map((w) => (
            <button key={w} type="button" role="radio" aria-checked={size === w} onClick={() => setSize(w)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${size === w ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
              {w / 1000}k
            </button>
          ))}
        </div>
        <p className="text-sm text-soft">
          {size / 1000}k is about {((size / 1000) ** 2).toFixed(2)} km². Set the seed and size under Map settings in your host&apos;s panel. Changing either makes a new map and needs a full restart.
        </p>
      </section>
      <section className="card space-y-2">
        <h2 className="font-display text-lg font-bold">Check a seed</h2>
        <input value={own} onChange={(e) => setOwn(e.target.value)} inputMode="numeric" placeholder="Paste a seed" aria-label="Seed to check" className="field" />
        {own ? <p className={`text-sm ${isSeed(own) ? "text-koba-green" : "text-koba-gold"}`}>{isSeed(own) ? "Valid seed." : "Use a whole number from 0 to 2147483647."}</p> : null}
      </section>
      {history.length > 1 ? (
        <section className="card">
          <h2 className="mb-2 font-display text-lg font-bold">Recent</h2>
          <ul className="flex flex-wrap gap-2 text-sm tabular-nums">
            {history.slice(1).map((h) => (
              <li key={h}>
                <button type="button" onClick={() => setSeed(h)} className="min-h-9 rounded-full border border-line px-3">
                  {h}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
