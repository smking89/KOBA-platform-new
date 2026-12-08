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

/**
 * Tap your base on the server map. Turns the tap into world meters using the owner's
 * calibration (map size and border), the inverse of core's worldToMap.
 */
export function BasePicker({
  src,
  width,
  height,
  worldSize,
  border,
  radius,
  taken,
}: {
  src: string | null;
  width: number;
  height: number;
  worldSize: number;
  border: number;
  radius: number;
  taken: { x: number; z: number }[];
}) {
  const [pt, setPt] = useState<{ x: number; z: number } | null>(null);
  const inner = 1 - 2 * border;
  const toUV = (x: number, z: number) => ({ u: border + ((x + worldSize / 2) / worldSize) * inner, v: border + ((worldSize / 2 - z) / worldSize) * inner });
  const grid = pt ? `${col(Math.floor((pt.x + worldSize / 2) / GRID))}${Math.floor((worldSize / 2 - pt.z) / GRID)}` : null;
  const r = (radius / worldSize) * inner * 100;

  const onTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const u = (e.clientX - box.left) / box.width;
    const v = (e.clientY - box.top) / box.height;
    const x = ((u - border) / inner) * worldSize - worldSize / 2;
    const z = worldSize / 2 - ((v - border) / inner) * worldSize;
    if (Math.abs(x) > worldSize / 2 || Math.abs(z) > worldSize / 2) return;
    setPt({ x: Math.round(x), z: Math.round(z) });
  };

  return (
    <div className="space-y-2">
      <input type="hidden" name="x" value={pt?.x ?? ""} />
      <input type="hidden" name="z" value={pt?.z ?? ""} />
      <div onClick={onTap} className="relative cursor-crosshair overflow-hidden rounded-2xl border border-line bg-[#0d1433]" style={{ aspectRatio: src ? `${width}/${height}` : "1/1" }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Server map" width={width} height={height} className="block h-auto w-full select-none" draggable={false} />
        ) : null}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          {!src ? <rect x={border * 100} y={border * 100} width={inner * 100} height={inner * 100} fill="none" stroke="#ffc531" strokeWidth="0.4" vectorEffect="non-scaling-stroke" /> : null}
          {taken.map((t, i) => {
            const { u, v } = toUV(t.x, t.z);
            return <rect key={i} x={u * 100 - r} y={v * 100 - r} width={r * 2} height={r * 2} fill="#ffffff22" stroke="#ffffff88" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />;
          })}
          {pt
            ? (() => {
                const { u, v } = toUV(pt.x, pt.z);
                return <rect x={u * 100 - r} y={v * 100 - r} width={r * 2} height={r * 2} fill="#22c55e44" stroke="#22c55e" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />;
              })()
            : null}
        </svg>
      </div>
      <p className="text-sm text-soft">{pt ? `Base at ${grid} (${pt.x}, ${pt.z}). Tap again to move it.` : "Tap the middle of your base on the map."}{taken.length ? " Grey squares are other players' ORPs." : ""}</p>
    </div>
  );
}
