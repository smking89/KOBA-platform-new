"use client";
import { useState } from "react";

const GRID = 146.3;
const col = (n: number) => {
  let s = "";
  let i = n;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
};

/** Line the game grid up with the map picture: size in meters and the border around the map. */
export function MapCalibrator({ src, width, height, worldSize, border }: { src: string; width: number; height: number; worldSize: number; border: number }) {
  const [size, setSize] = useState(worldSize);
  const [edge, setEdge] = useState(border);
  const cells = Math.ceil(size / GRID);
  const inner = 1 - 2 * edge;
  const step = (GRID / size) * inner * 100;
  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="Your map" width={width} height={height} className="block h-auto w-full" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <rect x={edge * 100} y={edge * 100} width={inner * 100} height={inner * 100} fill="none" stroke="#ffc531" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
          {Array.from({ length: cells + 1 }, (_, n) => {
            const p = edge * 100 + Math.min(n * step, inner * 100);
            return (
              <g key={n} stroke="white" strokeOpacity="0.35" strokeWidth="1" vectorEffect="non-scaling-stroke">
                <line x1={p} y1={edge * 100} x2={p} y2={(1 - edge) * 100} vectorEffect="non-scaling-stroke" />
                <line x1={edge * 100} y1={p} x2={(1 - edge) * 100} y2={p} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0">
          {Array.from({ length: cells }, (_, n) => (
            <span key={`c${n}`} className="absolute font-display text-[10px] font-bold text-white [text-shadow:0_1px_2px_#000]" style={{ left: `${edge * 100 + n * step + 0.4}%`, top: `${edge * 100 + 0.3}%` }}>
              {col(n)}
              {n === 0 ? "0" : ""}
            </span>
          ))}
          {Array.from({ length: cells - 1 }, (_, n) => (
            <span key={`r${n}`} className="absolute font-display text-[10px] font-bold text-white [text-shadow:0_1px_2px_#000]" style={{ left: `${edge * 100 + 0.4}%`, top: `${edge * 100 + (n + 1) * step + 0.3}%` }}>
              {n + 1}
            </span>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="flex justify-between text-sm font-semibold">
          Map size <span className="text-koba-gold tabular-nums">{size} m</span>
        </span>
        <input type="range" name="worldSize" min={1000} max={6000} step={50} value={size} onChange={(e) => setSize(Number(e.target.value))} className="mt-2 w-full accent-koba-red" />
        <span className="text-xs text-muted">Shown in your server panel or the map file name, often 3000 to 4500.</span>
      </label>
      <label className="block">
        <span className="flex justify-between text-sm font-semibold">
          Border around the map <span className="text-koba-gold tabular-nums">{Math.round(edge * 1000) / 10}%</span>
        </span>
        <input type="range" name="border" min={0} max={0.3} step={0.002} value={edge} onChange={(e) => setEdge(Number(e.target.value))} className="mt-2 w-full accent-koba-red" />
        <span className="text-xs text-muted">Move it until the gold box sits on the edge of the land and the grid matches the game.</span>
      </label>
    </div>
  );
}
