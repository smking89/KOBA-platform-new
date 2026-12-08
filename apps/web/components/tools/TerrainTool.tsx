"use client";
import { useMemo, useState } from "react";
import { FLAT_NOISE, GEN_GROUPS, GEN_PARAMS, NOISE_PARAMS, checkGen, defaultGen, genCommands, type GenValues, type NoiseValue } from "@kobabot/core/tools";
import { Icon } from "../Icon";
import { CopyButton } from "./CopyButton";

const SAVE = "koba.terrain.v1";
const load = (): GenValues => {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(SAVE) : null;
    if (raw) {
      const d = defaultGen();
      const s = JSON.parse(raw) as Partial<GenValues>;
      return { params: { ...d.params, ...s.params }, noise: { ...d.noise, ...s.noise }, oceanLevel: typeof s.oceanLevel === "number" ? s.oceanLevel : 0 };
    }
  } catch {}
  return defaultGen();
};

export function TerrainTool() {
  const [v, setV] = useState<GenValues>(load);
  const [all, setAll] = useState(false);
  const update = (next: GenValues) => {
    setV(next);
    try {
      localStorage.setItem(SAVE, JSON.stringify(next));
    } catch {}
  };
  const setParam = (k: string, val: number) => update({ ...v, params: { ...v.params, [k]: val } });
  const setNoise = (k: string, part: keyof NoiseValue, val: number) => update({ ...v, noise: { ...v.noise, [k]: { ...v.noise[k]!, [part]: val } } });
  const problems = useMemo(() => checkGen(v), [v]);
  const lines = useMemo(() => genCommands(v, all), [v, all]);
  const flat = () => update({ ...v, noise: Object.fromEntries(NOISE_PARAMS.map((x) => [x.key, { ...FLAT_NOISE }])) });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <p className="card flex gap-2 text-sm">
          <Icon name="warning" size={18} className="shrink-0 text-koba-gold" />
          These settings can break map generation. Your host keeps them through wipes, so to undo one, enter its default again (turn on &quot;Include defaults&quot;). Generation settings apply on the next map, and the same seed can give a different map once you change them.
        </p>
        {GEN_GROUPS.map((g) => (
          <details key={g} className="card" open={g === "Height"}>
            <summary className="cursor-pointer font-display text-lg font-bold">{g}</summary>
            <div className="mt-3 space-y-4">
              {GEN_PARAMS.filter((x) => x.group === g).map((x) => {
                const val = v.params[x.key] ?? x.def;
                const toggle = x.max === 1 && x.step === 1;
                return (
                  <div key={x.key}>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={x.key} className="text-sm font-semibold">
                        {x.label}
                      </label>
                      {toggle ? (
                        <button id={x.key} type="button" role="switch" aria-checked={val === 1} onClick={() => setParam(x.key, val === 1 ? 0 : 1)} className={`h-7 w-12 rounded-full p-0.5 transition ${val === 1 ? "bg-koba-green" : "bg-white/15"}`}>
                          <span className={`block size-6 rounded-full bg-white transition ${val === 1 ? "translate-x-5" : ""}`} />
                        </button>
                      ) : (
                        <input type="number" value={val} step={x.step} min={x.min} max={x.max} onChange={(e) => setParam(x.key, Number(e.target.value))} aria-label={`${x.label} value`} className="field w-28 text-right" />
                      )}
                    </div>
                    {!toggle ? <input id={x.key} type="range" value={val} step={x.step} min={x.min} max={x.max} onChange={(e) => setParam(x.key, Number(e.target.value))} className="mt-1 w-full accent-koba-red" /> : null}
                    <p className="text-xs text-muted">
                      {x.hint} Default {x.def}.
                    </p>
                  </div>
                );
              })}
              {g === "Coast and water" ? (
                <div>
                  <label className="flex items-center justify-between gap-2 text-sm font-semibold">
                    Sea level
                    <input type="number" value={v.oceanLevel} min={0} max={1000} step={1} onChange={(e) => update({ ...v, oceanLevel: Number(e.target.value) })} className="field w-28 text-right" />
                  </label>
                  <p className="text-xs text-muted">0 is normal. 1 to 500 raises the sea (not recommended). 501 or more removes the ocean.</p>
                </div>
              ) : null}
            </div>
          </details>
        ))}
        <details className="card">
          <summary className="cursor-pointer font-display text-lg font-bold">Terrain noise (advanced)</summary>
          <button type="button" onClick={flat} className="btn-ghost mt-3">
            Make a flat map
          </button>
          <div className="mt-3 space-y-3">
            {NOISE_PARAMS.map((x) => (
              <fieldset key={x.key}>
                <legend className="text-sm font-semibold">{x.label}</legend>
                <div className="mt-1 grid grid-cols-4 gap-2">
                  {(["oct", "freq", "amp", "offset"] as const).map((part) => (
                    <label key={part} className="text-xs text-muted">
                      {{ oct: "Octaves", freq: "Frequency", amp: "Amplitude", offset: "Offset" }[part]}
                      <input type="number" step={part === "oct" ? 1 : 0.005} value={v.noise[x.key]![part]} onChange={(e) => setNoise(x.key, part, Number(e.target.value))} className="field mt-1" />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </details>
      </div>
      <aside className="space-y-3 lg:sticky lg:top-18 lg:self-start">
        <section className="card space-y-3">
          <h2 className="font-display text-lg font-bold">Boot commands</h2>
          {problems.map((p) => (
            <p key={p} className="flex gap-2 text-sm text-koba-gold">
              <Icon name="warning" size={16} className="shrink-0" /> {p}
            </p>
          ))}
          <pre className="max-h-80 overflow-auto rounded-xl bg-black/40 p-3 text-xs leading-relaxed whitespace-pre-wrap">{lines.length ? lines.join("\n") : "Nothing changed yet."}</pre>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-4 accent-koba-red" /> Include defaults
          </label>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={problems.length ? "" : lines.join("\n")} label="Copy commands" />
            <button type="button" onClick={() => update(defaultGen())} className="btn-ghost inline-flex items-center gap-2">
              <Icon name="reset" size={18} /> Reset
            </button>
          </div>
          <p className="text-xs text-muted">Paste into Custom Boot Commands in your host&apos;s panel, one per line, then restart.</p>
        </section>
      </aside>
    </div>
  );
}
